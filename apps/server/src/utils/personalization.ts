import { t, translateMessage } from "@/lib/i18n";
import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, realpath } from "@toonflow/file";
import { dirname, join } from "node:path";
import conf from "@/utils/conf";
import { isWithin, lockWorkspaceFiles, resolveWorkspacePath, writeWorkspaceFile } from "@/utils/workspace/files";
import { currentIdentity } from "@/utils/multiTenant/context";
import { isEnabled } from "@/utils/multiTenant/mode";
import { readUserSettings } from "@/utils/multiTenant";

export type PersonalizationDocument = "memory" | "agents";

const documents = { memory: "memories/memory.md", agents: "AGENTS.md" };
const labels = { memory: "全局记忆", agents: "全局 AGENTS.md" };
const accountIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const maxDocumentLength = 20000;

function memoryEnabled(value: unknown) {
  return !value || typeof value !== "object" || Array.isArray(value) || (value as Record<string, unknown>).memoryEnabled !== false;
}

export async function isMemoryEnabled() {
  const identity = currentIdentity();
  if (isEnabled()) {
    if (identity?.role === "user") {
      if (!accountIdPattern.test(identity.id)) throw Object.assign(new Error("个性化文档身份无效"), { status: 403 });
      const saved = await readUserSettings(identity.id);
      return memoryEnabled(saved.settings.personalization);
    }
    if (identity?.role !== "admin") throw Object.assign(new Error("请先登录 hjtv"), { status: 401 });
  }
  return memoryEnabled(conf.get("settings", {}).personalization);
}

function result(content: string) {
  return { content, revision: createHash("sha256").update(content).digest("hex") };
}

async function ensureTenantDirectory(parent: string, name: string) {
  const path = join(parent, name);
  await mkdir(path, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
  const info = await lstat(path);
  if (info.isSymbolicLink() || !info.isDirectory()) {
    throw Object.assign(new Error("个性化文档目录必须是普通目录"), { status: 403 });
  }
  const actual = await realpath(path);
  if (!isWithin(parent, actual)) throw Object.assign(new Error("个性化文档目录越出隔离根目录"), { status: 403 });
  return actual;
}

async function personalizationDirectory() {
  const identity = currentIdentity();
  if (!isEnabled()) return dirname(conf.path);
  if (identity?.role === "admin") return dirname(conf.path);
  if (identity?.role !== "user") throw Object.assign(new Error("请先登录 hjtv"), { status: 401 });
  if (!accountIdPattern.test(identity.id)) throw Object.assign(new Error("个性化文档身份无效"), { status: 403 });
  const dataDirectory = await realpath(dirname(conf.path));
  const multiTenantDirectory = await ensureTenantDirectory(dataDirectory, "multiTenant");
  const root = await ensureTenantDirectory(multiTenantDirectory, "personalization");
  return ensureTenantDirectory(root, identity.id);
}

async function documentPath(document: PersonalizationDocument) {
  if (!Object.hasOwn(documents, document)) throw Object.assign(new Error("个性化文档类型无效"), { status: 400 });
  const directory = await personalizationDirectory();
  await mkdir(directory, { recursive: true });
  const directories = [directory, ...(document === "memory" ? [join(directory, "memories")] : [])];
  for (const path of directories) {
    const info = await lstat(path).catch((err: NodeJS.ErrnoException) => { if (err.code === "ENOENT") return null; throw err; });
    if (info?.isSymbolicLink()) throw Object.assign(new Error("不能通过符号链接访问个性化文档"), { status: 403 });
    if (info && !info.isDirectory()) throw Object.assign(new Error("个性化文档所在路径不是目录"), { status: 400 });
  }
  return (await resolveWorkspacePath(await realpath(directory), documents[document], true)).path;
}

async function readContent(path: string) {
  const info = await lstat(path).catch((err: NodeJS.ErrnoException) => { if (err.code === "ENOENT") return null; throw err; });
  if (!info) return "";
  if (info.isSymbolicLink()) throw Object.assign(new Error("不能通过符号链接访问个性化文档"), { status: 403 });
  if (!info.isFile()) throw Object.assign(new Error("个性化文档必须是普通文件"), { status: 400 });
  if (info.size > maxDocumentLength * 3 + 3) throw Object.assign(new Error(t`个性化文档不能超过 ${maxDocumentLength} 个字符`), { status: 413 });
  const content = (await readFile(path, "utf8")).replace(/^\uFEFF/, "");
  if (content.length > maxDocumentLength) throw Object.assign(new Error(t`个性化文档不能超过 ${maxDocumentLength} 个字符`), { status: 413 });
  return content;
}

function documentError(action: "read" | "save", document: PersonalizationDocument, cause: unknown) {
  const err = cause as NodeJS.ErrnoException & { status?: number };
  const label = translateMessage(labels[document] ?? "个性化文档");
  const businessError = typeof err?.status === "number" && err.status >= 400 && err.status < 500;
  if (!businessError) {
    const message = translateMessage(action === "read" ? "读取失败，请重试" : "保存失败，请重试");
    return Object.assign(new Error(message, { cause }), {
      status: typeof err?.status === "number" && err.status >= 500 ? err.status : 500,
      code: "PERSONALIZATION_UNAVAILABLE",
    });
  }
  const message = translateMessage(err?.message ?? String(cause));
  return Object.assign(new Error(action === "read" ? t`读取${label}失败：${message}` : t`保存${label}失败：${message}`, { cause }), { status: err?.status, code: err?.code });
}

export async function readDocument(document: PersonalizationDocument) {
  try {
    return result(await readContent(await documentPath(document)));
  } catch (err) { throw documentError("read", document, err); }
}

export async function saveDocument(document: PersonalizationDocument, content: string, revision: string) {
  try {
    content = content.replace(/^\uFEFF/, "");
    if (content.length > maxDocumentLength) throw Object.assign(new Error(t`个性化文档不能超过 ${maxDocumentLength} 个字符`), { status: 413 });
    const path = await documentPath(document);
    const release = lockWorkspaceFiles([path]);
    try {
      const current = result(await readContent(path));
      if (revision !== current.revision) throw Object.assign(new Error("文档已被其他操作更新，请重新加载后再保存，避免覆盖最新内容"), { status: 409 });
      await mkdir(dirname(path), { recursive: true });
      await writeWorkspaceFile(await documentPath(document), content);
      return result(content);
    } finally { release(); }
  } catch (err) { throw documentError("save", document, err); }
}
