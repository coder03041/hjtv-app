import { dirname, join, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { createReadStream, lstat, readFile, realpath, writeAtomic, withFileAccess } from "@toonflow/file";
import { loadSkillsFromDir, parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { getDefaultSkillExperts, normalizeSkillExperts, skillAutoDefaults, skillExpertsListSchema, skillExpertsRevisionSchema, toPublicSkillExperts } from "@toonflow/multi-tenant-experts";
import type { PublicSkillExpert, SkillExpert, SkillExpertSkillOption, SkillExpertsSnapshot } from "@toonflow/multi-tenant-experts";
import { readDataSourceStatus } from "@toonflow/multi-tenant-db";
import conf from "@/utils/conf";
import { isEnabled } from "@/utils/multiTenant/mode";
import { readSkillExpertsInternal, saveSkillExpertsStandalone } from "@/utils/multiTenant";
import { isEnabled as isSkillEnabled } from "@/utils/skills/files";
import { isWithin } from "@/utils/workspace/files";
import { genericAutoCreationDefaults } from "@/agent/runtime/prompt";
import { generateExpertFields } from "./aiFill";
import type { ExpertAiFillInput, ExpertAiFillResult } from "./aiFill";

export { expertAiFillSchema } from "./aiFill";
export type { ExpertAiFillResult } from "./aiFill";

const standaloneExpertsSchema = z.strictObject({
  items: skillExpertsListSchema,
  revision: skillExpertsRevisionSchema,
});
const expertsPath = () => resolve(dirname(conf.path), "skillExperts.json");

export function getExpertAutoDefaults(expertId?: string, prompt?: string, expertDefaults?: string, skillNames?: readonly string[]) {
  const custom = expertDefaults?.trim();
  if (custom) return custom;
  const requestedSkill = prompt?.match(/^\s*\/skill:([A-Za-z0-9_-]+)(?=\s|$)/)?.[1];
  if (requestedSkill && Object.hasOwn(skillAutoDefaults, requestedSkill)) return skillAutoDefaults[requestedSkill]!;
  const boundSkill = skillNames?.find(name => Object.hasOwn(skillAutoDefaults, name));
  if (boundSkill) return skillAutoDefaults[boundSkill]!;
  if (expertId && Object.hasOwn(skillAutoDefaults, expertId)) return skillAutoDefaults[expertId]!;
  return genericAutoCreationDefaults;
}

async function readExpertDataSource() {
  const ds = await readDataSourceStatus(dirname(conf.path));
  if (ds.invalid) {
    throw Object.assign(new Error("多租户数据源配置文件损坏或不可读，请检查后重试"), { status: 503, code: "invalidDataSourceConfig" });
  }
  return ds;
}

export async function readStandaloneExperts(): Promise<SkillExpertsSnapshot> {
  let content: string;
  try {
    content = await readFile(expertsPath(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { items: getDefaultSkillExperts(), revision: 0 };
    }
    throw error;
  }
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw Object.assign(new Error("技能专家配置文件损坏，请检查后重试"), { status: 503 });
  }
  const parsed = standaloneExpertsSchema.safeParse(value);
  if (!parsed.success) {
    throw Object.assign(new Error("技能专家配置文件损坏，请检查后重试"), { status: 503 });
  }
  return {
    items: normalizeSkillExperts(parsed.data.items),
    revision: parsed.data.revision,
  };
}

export async function saveStandaloneExperts(items: unknown[], expectedRevision: number) {
  const normalized = normalizeSkillExperts(skillExpertsListSchema.parse(items));
  const revision = skillExpertsRevisionSchema.parse(expectedRevision);
  const path = expertsPath();
  // ACT: 使用独立写入队列串行 CAS，避免持有目标文件写锁后再次调用受管读取。
  return withFileAccess([`${path}.write`], "write", async () => {
    const current = await readStandaloneExperts();
    if (current.revision !== revision) {
      throw Object.assign(new Error("技能专家配置已被更新，请重新加载后再保存"), { status: 409 });
    }
    const saved = { items: normalized, revision: revision + 1 };
    await writeAtomic(path, JSON.stringify(saved, null, 2), { mode: 0o600 });
    return saved;
  });
}

export async function listInstalledSkillOptions(): Promise<SkillExpertSkillOption[]> {
  const directory = resolve(dirname(conf.path), "skills");
  try {
    if (!(await lstat(directory)).isDirectory()) return [];
  } catch {
    return [];
  }
  const { skills } = loadSkillsFromDir({ dir: directory, source: "user" });
  const options: SkillExpertSkillOption[] = [];
  for (const skill of skills) {
    try {
      const { frontmatter } = parseFrontmatter(await readFile(skill.filePath, "utf8"));
      const metadata = frontmatter.metadata && typeof frontmatter.metadata === "object" && !Array.isArray(frontmatter.metadata)
        ? frontmatter.metadata as Record<string, unknown>
        : {};
      options.push({
        name: skill.name,
        displayName: typeof metadata.displayName === "string" && metadata.displayName.trim() ? metadata.displayName.trim() : skill.name,
        description: typeof frontmatter.description === "string" ? frontmatter.description : skill.description,
        enabled: isSkillEnabled(skill.name),
      });
    } catch {
      options.push({
        name: skill.name,
        displayName: skill.name,
        description: skill.description,
        enabled: isSkillEnabled(skill.name),
      });
    }
  }
  return options;
}

export async function readActiveExperts() {
  const ds = await readExpertDataSource();
  return isEnabled() || ds.provider === "mysql" ? readSkillExpertsInternal() : readStandaloneExperts();
}

export async function saveActiveStandaloneExperts(items: SkillExpert[], expectedRevision: number) {
  const ds = await readExpertDataSource();
  if (ds.provider === "mysql") return saveSkillExpertsStandalone(items, expectedRevision);
  return saveStandaloneExperts(items, expectedRevision);
}

export async function getExpertStorageMode() {
  const ds = await readExpertDataSource();
  if (isEnabled() || ds.provider === "mysql") {
    return { provider: ds.provider ?? "sqlite" as const, target: ds.target };
  }
  return { provider: "file" as const, target: "skillExperts.json" };
}

export function getExpertStorageInfo() {
  return getExpertStorageMode();
}

export async function listPublicExpertCatalog() {
  const [snapshot, skillOptions] = await Promise.all([readActiveExperts(), listInstalledSkillOptions()]);
  const availableSkills = skillOptions.filter(skill => skill.enabled);
  const availableNames = new Set(availableSkills.map(skill => skill.name));
  return {
    items: toPublicSkillExperts(snapshot.items).map(expert => ({
      ...expert,
      skillNames: expert.skillNames.filter(name => availableNames.has(name)),
    })),
    skillLabels: Object.fromEntries(availableSkills.map(skill => [skill.name, skill.displayName])),
  };
}

export async function listPublicExperts(): Promise<PublicSkillExpert[]> {
  return (await listPublicExpertCatalog()).items;
}

const preloadSkillCharLimit = 12000;
const preloadSkillByteLimit = preloadSkillCharLimit * 4;
const preloadTotalCharLimit = 20000;
type ExpertAvailableSkill = { name: string; filePath?: string };
export type ExpertPromptContext = { prompt: string; skillNames: string[]; autoDefaults?: string };

async function resolveVerifiedSkillDocument(filePath: string, cwd?: string) {
  const roots = [join(dirname(conf.path), "skills"), ...(cwd ? [join(cwd, "skill")] : [])].map(root => resolve(root));
  for (const root of roots) {
    if (!isWithin(root, filePath)) continue;
    try {
      const rootInfo = await lstat(root);
      if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) return "";
      const actualRoot = await realpath(root);
      const offset = relative(root, filePath);
      const parts = offset.split(sep).filter(Boolean);
      if (!parts.length || parts.some(part => part === "." || part === "..")) return "";
      let current = root;
      for (const [index, part] of parts.entries()) {
        current = resolve(current, part);
        const info = await lstat(current);
        if (info.isSymbolicLink() || (index === parts.length - 1 ? !info.isFile() : !info.isDirectory())) return "";
      }
      if (!isWithin(actualRoot, await realpath(filePath))) return "";
      return filePath;
    } catch {
      return "";
    }
  }
  return "";
}

async function readBoundSkillDocument(skill: ExpertAvailableSkill, cwd?: string) {
  const filePath = await resolveVerifiedSkillDocument(skill.filePath ?? "", cwd);
  if (!filePath) return "";
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    // ACT: 多读 1 字节识别超限；流式读取避免 lstat 与读取之间的文件增长读入大文件。
    for await (const chunk of createReadStream(filePath, { end: preloadSkillByteLimit })) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.byteLength;
      if (size > preloadSkillByteLimit) return "";
      chunks.push(bytes);
    }
    const content = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, size)).trim();
    return content.length <= preloadSkillCharLimit ? content : "";
  } catch {
    return "";
  }
}

export async function buildExpertPromptContext(expertId: string, availableSkills: readonly ExpertAvailableSkill[], cwd?: string): Promise<ExpertPromptContext> {
  let snapshot: SkillExpertsSnapshot;
  try {
    snapshot = await readActiveExperts();
  } catch (error) {
    if ((error as { code?: unknown }).code === "invalidDataSourceConfig") throw error;
    console.warn("加载技能专家配置失败，跳过专家提示注入", error);
    return { prompt: "", skillNames: [] };
  }
  const expert = snapshot.items.find(item => item.id === expertId && item.visible);
  if (!expert) return { prompt: "", skillNames: [] };
  const available = new Map(availableSkills.map(skill => [skill.name, skill]));
  const skillNames = expert.skillNames.filter(name => available.has(name));
  const preloaded: string[] = [];
  const pending: string[] = [];
  let totalChars = 0;
  for (const name of skillNames) {
    const content = await readBoundSkillDocument(available.get(name)!, cwd);
    if (content && totalChars + content.length <= preloadTotalCharLimit) {
      totalChars += content.length;
      preloaded.push([
        `### 已预加载技能主文档：${name}`,
        "以下为该技能完整的 SKILL.md，直接遵循即可，无需再次读取主文件；其引用的 references 仍需通过 skillOperator(action=\"read\", ...) 按需读取。",
        content,
      ].join("\n\n"));
    } else {
      pending.push(name);
    }
  }
  const lines = [
    `## 当前创作专家：${expert.name}`,
    expert.systemPrompt,
    skillNames.length
      ? `请优先遵循以下绑定技能：${skillNames.join("、")}`
      : "",
    ...preloaded,
    pending.length
      ? `以下绑定技能主文档未预加载（体积较大或暂不可读），执行前请先用 skillOperator(action="read") 读取：${pending.join("、")}`
      : "",
  ];
  return { prompt: lines.filter(Boolean).join("\n\n"), skillNames, autoDefaults: expert.autoDefaults };
}

export async function buildExpertSystemPrompt(expertId: string, availableSkills: readonly ExpertAvailableSkill[], cwd?: string) {
  return (await buildExpertPromptContext(expertId, availableSkills, cwd)).prompt;
}

export async function fillExpertFields(input: ExpertAiFillInput, signal?: AbortSignal): Promise<ExpertAiFillResult> {
  return generateExpertFields(input, await listInstalledSkillOptions(), signal);
}
