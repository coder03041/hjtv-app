import { createHash, timingSafeEqual } from "node:crypto";
import { basename, dirname } from "node:path";
import { lstat, readFile } from "@toonflow/file";
import type { AdminDatabase, CreatePluginMarketItem, PluginMarketItem, PluginMarketType } from "@toonflow/multi-tenant-db";
import { openDatabase, readDataSourceStatus } from "@toonflow/multi-tenant-db";
import { loadSkillsFromDir, parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { zip } from "fflate";
import conf from "@/utils/conf";
import * as cos from "@/utils/cos";
import * as pluginInstall from "@/utils/plugins/install";
import * as skillFile from "@/utils/skills/files";
import { readNode } from "@/utils/plugins/nodes";
import { readTool } from "@/utils/plugins/tools";
import { readExt } from "@/utils/plugins/ext";

const maxSkillBytes = 20 * 1024 * 1024;
const maxScriptBytes = 10 * 1024 * 1024;
const maxCoverBytes = 5 * 1024 * 1024;
const maxVideoBytes = 20 * 1024 * 1024;
const identifierPattern = /^[a-z][a-zA-Z0-9]{0,127}$/;
const tagsLimit = 20;
const pluginMarketInitializations = new WeakMap<AdminDatabase, Promise<void>>();

export type PrivateMarketPublishInput = {
  type: PluginMarketType;
  identifier: string;
  name: string;
  version: string;
  description?: string;
  supplier?: string;
  tags?: string[];
  fileName: string;
  fileBase64: string;
  coverFileName?: string;
  coverBase64?: string;
  demoVideoFileName?: string;
  demoVideoBase64?: string;
};

export type PrivateMarketListOptions = {
  page?: number;
  limit?: number;
  type?: "all" | PluginMarketType;
  state?: "all" | "published" | "offline";
  searchKeyword?: string;
};

export type PublishSkillToMarketInput = {
  name: string;
  version: string;
  displayName?: string;
  description?: string;
  supplier?: string;
  tags?: string[];
};

type UploadPart = {
  fileName: string;
  bytes: Uint8Array;
  contentType: string;
};

function invalid(message: string, status = 400): never {
  throw Object.assign(new Error(message), { status });
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function normalizedTags(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(item => typeof item === "string")
    .map(item => item.trim())
    .filter(item => item && item.length <= 32))].slice(0, tagsLimit);
}

function parsedTags(value: string) {
  try {
    const parsed: unknown = JSON.parse(value);
    return normalizedTags(parsed);
  } catch {
    return [];
  }
}

function requireVersion(value: string) {
  const version = pluginInstall.parsePluginVersion(value);
  if (!version) invalid("插件版本必须是合法的 SemVer");
  if (version.length > 64) invalid("插件版本不能超过 64 字符");
  return version;
}

function requireIdentifier(value: string) {
  if (!identifierPattern.test(value)) invalid("插件标识必须是不超过 128 字符的小驼峰名称");
  return value;
}

function safeFileName(value: string, max = 255) {
  const name = basename(value.trim());
  if (!name || name !== value.trim() || name.length > max || /[\u0000-\u001f\u007f\\/]/.test(name)) {
    invalid("文件名无效，不能包含目录路径或控制字符");
  }
  return name;
}

function decodeBase64(value: string, limit: number, label: string) {
  if (!value || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    invalid(`${label}不是有效的 Base64 内容`);
  }
  const bytes = Buffer.from(value, "base64");
  if (!bytes.byteLength) invalid(`${label}不能为空`);
  if (bytes.byteLength > limit) invalid(`${label}不能超过 ${limit / 1024 / 1024} MB`, 413);
  return bytes;
}

function contentHash(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

function contentTypeFor(fileName: string) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".zip")) return "application/zip";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "application/javascript; charset=utf-8";
}

function validateMainFile(type: PluginMarketType, identifier: string, fileName: string, bytes: Uint8Array) {
  if (type === "skill") {
    if (!/\.zip$/i.test(fileName)) invalid("Skill 主包必须是 .zip 文件");
    pluginInstall.skillPath(fileName);
    if (bytes.byteLength > maxSkillBytes) invalid("Skill 主包不能超过 20 MB", 413);
    const files = pluginInstall.skillZip(bytes);
    const manifests = [...files.keys()].filter(path => path === "SKILL.md" || path.endsWith("/SKILL.md"));
    if (manifests.length !== 1) invalid("Skill 主包必须包含且仅包含一个 SKILL.md");
    let frontmatter: Record<string, unknown>;
    try {
      ({ frontmatter } = parseFrontmatter(pluginInstall.decodeText(files.get(manifests[0]!)!)));
    } catch {
      invalid("SKILL.md 前言格式无效");
    }
    if (frontmatter.name !== identifier) {
      invalid(`SKILL.md frontmatter.name 必须与插件标识 ${identifier} 完全一致`);
    }
    return;
  }
  if (!fileName.toLowerCase().endsWith(".js")) invalid("Node、Tool、Ext 主包必须是 .js 文件");
  if (bytes.byteLength > maxScriptBytes) invalid("插件主包不能超过 10 MB", 413);
  const expected = type === "node" ? `${identifier}.umd.js`
    : type === "tool" ? `${identifier}.tool.js`
      : `${identifier}.ext.js`;
  if (fileName !== expected) invalid(`文件名必须为 ${expected}`);
}

function optionalUpload(fileName: string | undefined, base64: string | undefined, kind: "cover" | "video"): UploadPart | undefined {
  if (!fileName && !base64) return undefined;
  if (!fileName || !base64) invalid(`${kind === "cover" ? "封面" : "演示视频"}文件名和内容必须同时提供`);
  const safe = safeFileName(fileName);
  const lower = safe.toLowerCase();
  const allowed = kind === "cover" ? /\.(?:png|jpe?g|webp)$/i : /\.(?:mp4|webm)$/i;
  if (!allowed.test(lower)) invalid(kind === "cover" ? "封面仅支持 .png、.jpg、.jpeg 或 .webp" : "演示视频仅支持 .mp4 或 .webm");
  const bytes = decodeBase64(base64, kind === "cover" ? maxCoverBytes : maxVideoBytes, kind === "cover" ? "封面" : "演示视频");
  return { fileName: safe, bytes, contentType: contentTypeFor(safe) };
}

function objectKey(type: PluginMarketType, identifier: string, version: string, kind: string, fileName: string, hash: string) {
  return cos.buildCosObjectKey(`market/${type}/${identifier}/${version}/${hash.slice(0, 20)}/${kind}-${fileName}`);
}

async function requireDatabase() {
  try {
    const database = await openDatabase(dirname(conf.path), false);
    if (!database) throw Object.assign(new Error("多租户数据源未配置，私有插件广场暂时无法访问"), { status: 503 });
    let initialization = pluginMarketInitializations.get(database);
    if (!initialization) {
      initialization = database.initializePluginMarket();
      pluginMarketInitializations.set(database, initialization);
      void initialization.catch(() => {
        if (pluginMarketInitializations.get(database) === initialization) pluginMarketInitializations.delete(database);
      });
    }
    await initialization;
    return database;
  } catch (cause) {
    const status = (cause as { status?: unknown }).status;
    if (typeof status === "number" && status >= 400 && status <= 599) throw cause;
    const code = (cause as { code?: unknown }).code;
    throw Object.assign(new Error("多租户数据源不可用，私有插件广场暂时无法访问"), {
      status: 503,
      ...(typeof code === "string" && /^[a-zA-Z0-9_]{1,64}$/.test(code) ? { code } : {}),
    });
  }
}

async function optionalDatabase() {
  const status = await readDataSourceStatus(dirname(conf.path));
  if (!status.configured || status.invalid) return;
  try {
    return await requireDatabase();
  } catch {
    return;
  }
}

async function signedPreview(key: string) {
  if (!key || !cos.getCosStatus().configured) return undefined;
  try {
    return cos.signCosGetUrl(key);
  } catch {
    return undefined;
  }
}

async function marketItemView(item: PluginMarketItem) {
  return {
    ...item,
    tags: parsedTags(item.tagsJson),
    coverUrl: await signedPreview(item.coverObjectKey),
    demoVideoUrl: await signedPreview(item.demoVideoObjectKey),
  };
}

async function clientMarketItemView(item: PluginMarketItem) {
  const view = await marketItemView(item);
  return {
    id: view.id,
    type: view.type,
    identifier: view.identifier,
    name: view.name,
    version: view.version,
    description: view.description,
    supplier: view.supplier,
    tags: view.tags,
    fileName: view.fileName,
    sha256: view.sha256,
    sizeBytes: view.sizeBytes,
    state: view.state,
    downloadCount: view.downloadCount,
    createdAt: view.createdAt,
    updatedAt: view.updatedAt,
    coverUrl: view.coverUrl,
    demoVideoUrl: view.demoVideoUrl,
  };
}

async function createRecord(database: AdminDatabase, record: CreatePluginMarketItem) {
  try {
    return await database.createPluginMarketItem(record);
  } catch (cause) {
    if ((cause as { status?: number }).status === 409) throw cause;
    const code = (cause as { code?: unknown; cause?: { code?: unknown } }).cause?.code
      ?? (cause as { code?: unknown }).code;
    throw Object.assign(new Error("私有插件记录保存失败，请检查数据库状态"), {
      status: 503,
      ...(typeof code === "string" && /^[a-zA-Z0-9_]{1,64}$/.test(code) ? { code } : {}),
    });
  }
}

function databaseFailure(cause: unknown): never {
  const status = (cause as { status?: unknown }).status;
  if (typeof status === "number" && status >= 400 && status <= 599) throw cause;
  const code = (cause as { code?: unknown; cause?: { code?: unknown } }).cause?.code
    ?? (cause as { code?: unknown }).code;
  throw Object.assign(new Error("私有插件数据库访问失败，请检查多租户数据源"), {
    status: 503,
    ...(typeof code === "string" && /^[a-zA-Z0-9_]{1,64}$/.test(code) ? { code } : {}),
  });
}

async function publishParts(input: {
  type: PluginMarketType;
  identifier: string;
  version: string;
  fileName: string;
  bytes: Uint8Array;
  cover?: UploadPart;
  video?: UploadPart;
}) {
  if (!cos.getCosStatus().configured) invalid("未配置腾讯云 COS 环境变量，不能发布私有插件", 503);
  const hash = contentHash(input.bytes);
  const key = objectKey(input.type, input.identifier, input.version, "package", input.fileName, hash);
  const uploaded = await cos.putCosObject(key, input.bytes, contentTypeFor(input.fileName));
  const coverKey = input.cover
    ? (await cos.putCosObject(
      objectKey(input.type, input.identifier, input.version, "cover", input.cover.fileName, contentHash(input.cover.bytes)),
      input.cover.bytes,
      input.cover.contentType,
    )).key
    : "";
  const demoVideoKey = input.video
    ? (await cos.putCosObject(
      objectKey(input.type, input.identifier, input.version, "video", input.video.fileName, contentHash(input.video.bytes)),
      input.video.bytes,
      input.video.contentType,
    )).key
    : "";
  return { hash, key: uploaded.key, coverKey, demoVideoKey };
}

export async function publishPrivateMarketPlugin(input: PrivateMarketPublishInput, createdBy: string) {
  const identifier = requireIdentifier(input.identifier);
  const version = requireVersion(input.version);
  const name = text(input.name, 128);
  const fileName = safeFileName(input.fileName);
  if (!name) invalid("插件名称不能为空");
  const mainBytes = decodeBase64(input.fileBase64, input.type === "skill" ? maxSkillBytes : maxScriptBytes, "插件主包");
  validateMainFile(input.type, identifier, fileName, mainBytes);
  const database = await requireDatabase();
  const cover = optionalUpload(input.coverFileName, input.coverBase64, "cover");
  const video = optionalUpload(input.demoVideoFileName, input.demoVideoBase64, "video");
  const parts = await publishParts({
    type: input.type,
    identifier,
    version,
    fileName,
    bytes: mainBytes,
    cover,
    video,
  });
  const now = Date.now();
  const record = await createRecord(database, {
    type: input.type,
    identifier,
    name,
    version,
    description: text(input.description, 4000),
    supplier: text(input.supplier, 128),
    tagsJson: JSON.stringify(normalizedTags(input.tags)),
    fileName,
    cosObjectKey: parts.key,
    coverObjectKey: parts.coverKey,
    demoVideoObjectKey: parts.demoVideoKey,
    sha256: parts.hash,
    sizeBytes: mainBytes.byteLength,
    state: "published",
    createdBy: text(createdBy, 128) || "admin",
    createdAt: now,
    updatedAt: now,
  });
  return marketItemView(record);
}

async function zipSkillFiles(files: Record<string, Uint8Array>) {
  return new Promise<Uint8Array>((resolve, reject) => {
    zip(files, { level: 6 }, (error, data) => error ? reject(error) : resolve(data));
  });
}

async function archiveInstalledSkill(name: string) {
  const { mainPath, files } = await skillFile.list(name);
  const archive: Record<string, Uint8Array> = Object.create(null);
  let total = 0;
  for (const filePath of files) {
    if (basename(filePath) === ".toonflowOrder.json") continue;
    const { target } = filePath === mainPath
      ? await skillFile.locate(name)
      : await skillFile.locate(name, filePath);
    const info = await lstat(target);
    if (!info.isFile() || info.isSymbolicLink()) invalid("技能目录只能包含普通文件，不能打包链接或特殊文件");
    total += info.size;
    if (total > maxSkillBytes) invalid("技能目录内容不能超过 20 MB", 413);
    archive[`${name}/${filePath}`] = await readFile(target);
  }
  if (!archive[`${name}/${mainPath}`]) invalid("技能缺少主文件", 404);
  const bytes = await zipSkillFiles(archive);
  if (bytes.byteLength > maxSkillBytes) invalid("技能 ZIP 不能超过 20 MB", 413);
  return bytes;
}

async function installedSkillMetadata(name: string) {
  const directory = skillFile.directory();
  const skill = loadSkillsFromDir({ dir: directory, source: "user" }).skills.find(item => item.name === name);
  if (!skill) invalid("技能不存在", 404);
  const content = await readFile(skill.filePath, "utf8");
  const { frontmatter } = parseFrontmatter(content);
  const metadata = frontmatter.metadata && typeof frontmatter.metadata === "object" && !Array.isArray(frontmatter.metadata)
    ? frontmatter.metadata as Record<string, unknown>
    : {};
  return {
    description: text(inputString(frontmatter.description), 4000),
    displayName: text(metadata.displayName, 128) || name,
  };
}

function inputString(value: unknown) {
  return typeof value === "string" ? value : "";
}

export async function publishSkillToMarket(input: PublishSkillToMarketInput, createdBy: string) {
  const database = await requireDatabase();
  const name = requireIdentifier(input.name);
  const version = requireVersion(input.version);
  const installed = await installedSkillMetadata(name);
  const description = text(input.description, 4000) || installed.description;
  if (!description) invalid("发布到市场的技能必须提供 description");
  const bytes = await archiveInstalledSkill(name);
  const fileName = `${name}-${version}.zip`;
  const parts = await publishParts({ type: "skill", identifier: name, version, fileName, bytes });
  const now = Date.now();
  const record = await createRecord(database, {
    type: "skill",
    identifier: name,
    name: text(input.displayName, 128) || installed.displayName,
    version,
    description,
    supplier: text(input.supplier, 128),
    tagsJson: JSON.stringify(normalizedTags(input.tags)),
    fileName,
    cosObjectKey: parts.key,
    coverObjectKey: "",
    demoVideoObjectKey: "",
    sha256: parts.hash,
    sizeBytes: bytes.byteLength,
    state: "published",
    createdBy: text(createdBy, 128) || "admin",
    createdAt: now,
    updatedAt: now,
  });
  return marketItemView(record);
}

export async function listPrivateMarketForAdmin(options: PrivateMarketListOptions) {
  const database = await requireDatabase();
  const page = Math.max(1, Number(options.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(options.limit) || 20));
  let result;
  try {
    result = await database.listPluginMarketItems({
      state: options.state ?? "all",
      type: options.type ?? "all",
      searchKeyword: text(options.searchKeyword, 1000) || undefined,
      page,
      limit,
    });
  } catch (cause) {
    return databaseFailure(cause);
  }
  return {
    list: await Promise.all(result.items.map(marketItemView)),
    total: result.total,
    page,
    limit,
    cosConfigured: cos.getCosStatus().configured,
  };
}

export async function updatePrivateMarketItem(input: {
  id: number;
  state?: "published" | "offline";
  name?: string;
  description?: string;
  supplier?: string;
  tags?: string[];
}) {
  const database = await requireDatabase();
  let current;
  try {
    current = await database.getPluginMarketItemById(input.id);
  } catch (cause) {
    return databaseFailure(cause);
  }
  if (!current) invalid("私有插件记录不存在", 404);
  const patch = {
    ...(input.state === undefined ? {} : { state: input.state }),
    ...(input.name === undefined ? {} : { name: text(input.name, 128) }),
    ...(input.description === undefined ? {} : { description: text(input.description, 4000) }),
    ...(input.supplier === undefined ? {} : { supplier: text(input.supplier, 128) }),
    ...(input.tags === undefined ? {} : { tagsJson: JSON.stringify(normalizedTags(input.tags)) }),
    updatedAt: Date.now(),
  };
  let updated;
  try {
    updated = await database.updatePluginMarketItem(input.id, patch);
  } catch (cause) {
    return databaseFailure(cause);
  }
  if (!updated) invalid("私有插件记录不存在", 404);
  return marketItemView(updated);
}

async function installedVersion(item: PluginMarketItem) {
  try {
    if (item.type === "skill") {
      const skill = loadSkillsFromDir({ dir: skillFile.directory(), source: "user" })
        .skills.find(candidate => candidate.name === item.identifier);
      if (skill) {
        const { frontmatter } = parseFrontmatter(await readFile(skill.filePath, "utf8"));
        const version = (frontmatter.metadata as Record<string, unknown> | undefined)?.version;
        return typeof version === "string" ? version : "";
      }
      return "";
    }
    if (item.type === "node") return (await readNode(item.identifier)).version;
    if (item.type === "tool") return (await readTool(item.identifier)).metadata.version;
    const extName = item.identifier.startsWith("ext-") ? item.identifier : `ext-${item.identifier}`;
    return (await readExt(extName)).version;
  } catch {
    return "";
  }
}

export async function listPrivateMarketForClient(options: PrivateMarketListOptions, canInstall: boolean) {
  const page = Math.max(1, Number(options.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(options.limit) || 20));
  const database = await optionalDatabase();
  if (!database) {
    return { list: [], total: 0, page: 1, limit: 20, configured: false, cosConfigured: cos.getCosStatus().configured };
  }
  try {
    const result = await database.listPluginMarketItems({
      state: "published",
      type: options.type ?? "all",
      searchKeyword: text(options.searchKeyword, 1000) || undefined,
      page,
      limit,
    });
    const list = await Promise.all(result.items.map(async item => {
      const version = await installedVersion(item);
      return {
        ...await clientMarketItemView(item),
        installedVersion: version || undefined,
        installed: !!version,
        canInstall,
      };
    }));
    return { list, total: result.total, page, limit, configured: true, cosConfigured: cos.getCosStatus().configured };
  } catch {
    return { list: [], total: 0, page: 1, limit: 20, configured: false, cosConfigured: cos.getCosStatus().configured };
  }
}

async function readBounded(response: Response, limit: number) {
  const announced = Number(response.headers.get("content-length"));
  if (Number.isFinite(announced) && announced > limit) invalid("私有插件下载内容超过允许大小", 413);
  if (!response.body) invalid("私有插件下载响应没有内容", 502);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) invalid("私有插件下载内容超过允许大小", 413);
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function installRecord(record: PluginMarketItem, force: boolean, signal?: AbortSignal) {
  const limit = record.type === "skill" ? maxSkillBytes : maxScriptBytes;
  const downloadTimeout = AbortSignal.timeout(60_000);
  const downloadSignal = signal ? AbortSignal.any([signal, downloadTimeout]) : downloadTimeout;
  let response: Response;
  try {
    response = await fetch(cos.signCosGetUrl(record.cosObjectKey, 300), { signal: downloadSignal, redirect: "error" });
  } catch (error) {
    if (downloadSignal.aborted || (error instanceof Error && error.name === "TimeoutError")) {
      invalid("私有插件下载超时或已取消", 504);
    }
    invalid("私有插件下载连接失败", 502);
  }
  if (!response.ok) {
    await response.body?.cancel();
    invalid(`私有插件下载失败（HTTP ${response.status}）`, 502);
  }
  const bytes = await readBounded(response, limit);
  if (bytes.byteLength !== record.sizeBytes) invalid("私有插件下载内容大小与发布记录不一致", 502);
  const actual = Buffer.from(createHash("sha256").update(bytes).digest("hex"), "hex");
  const expected = Buffer.from(record.sha256, "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    invalid("私有插件下载内容 SHA-256 校验失败", 502);
  }
  if (record.type === "skill") {
    return pluginInstall.installSkill(record.fileName, bytes, force, record.version, signal, record.identifier);
  }
  const source = pluginInstall.decodeText(bytes);
  return record.type === "node"
    ? pluginInstall.installNode(record.fileName, source, force, record.version, signal)
    : record.type === "tool"
      ? pluginInstall.installTool(record.fileName, source, force, record.version, signal)
      : pluginInstall.installExt(record.fileName, source, force, record.version, signal);
}

export async function installPrivateMarketPlugin(id: number, force = false, signal?: AbortSignal) {
  const database = await requireDatabase();
  let record;
  try {
    record = await database.getPluginMarketItemById(id);
  } catch (cause) {
    return databaseFailure(cause);
  }
  if (!record) invalid("私有插件不存在", 404);
  if (record.state !== "published") invalid("该插件已下架，不能安装", 409);
  const result = await installRecord(record, force, signal);
  let incremented = false;
  try {
    incremented = await database.incrementPluginMarketDownloadCount(id);
  } catch (cause) {
    return databaseFailure(cause);
  }
  if (!incremented) {
    throw Object.assign(new Error("插件已安装，但下载计数更新失败"), { status: 503 });
  }
  return { type: record.type, name: result.name, version: record.version };
}
