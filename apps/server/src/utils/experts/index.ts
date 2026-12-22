import { dirname, join, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { createReadStream, lstat, readFile, realpath, writeAtomic, withFileAccess } from "@toonflow/file";
import { loadSkillsFromDir, parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { getDefaultSkillExperts, normalizeSkillExperts, skillExpertsListSchema, skillExpertsRevisionSchema, toPublicSkillExperts } from "@toonflow/multi-tenant-experts";
import type { PublicSkillExpert, SkillExpert, SkillExpertSkillOption, SkillExpertsSnapshot } from "@toonflow/multi-tenant-experts";
import { readDataSourceStatus } from "@toonflow/multi-tenant-db";
import conf from "@/utils/conf";
import { isEnabled } from "@/utils/multiTenant/mode";
import { readSkillExpertsInternal, saveSkillExpertsStandalone } from "@/utils/multiTenant";
import { isEnabled as isSkillEnabled } from "@/utils/skills/files";
import { isWithin } from "@/utils/workspace/files";
import { genericAutoCreationDefaults } from "@/agent/runtime/prompt";

const standaloneExpertsSchema = z.strictObject({
  items: skillExpertsListSchema,
  revision: skillExpertsRevisionSchema,
});
const expertsPath = () => resolve(dirname(conf.path), "skillExperts.json");
const expertAutoDefaults: Record<string, string> = {
  ecommerceLive: "9:16 竖屏、30 秒、实拍商业高质感、黄金前 3 秒反转钩子 + 商品微距特写 + 痛点前后对比 + 清晰口播转化字幕",
  vlogOral: "9:16 竖屏、45 秒、自然生活胶片质感、3–5 秒 A/B-roll 切镜节奏 + 高亮动态字幕 + 人声主轨 BGM 避让",
  tvcCommercial: "16:9 横屏、30 秒、电影级影调光比、高概念视觉符号 + 产品 Hero Shot + 品牌 Slogan 落版",
  aiComicDrama: "9:16 竖屏、60 秒单集、精品国漫/二次元光影、主角三视图锁定 + 悬念开篇 + 强反转卡点",
  aiPetDrama: "9:16 竖屏、30 秒、写实毛发质感微距、宠物品种毛色与拟人穿搭固定锚点 + 反差萌剧情与趣配音",
  healingPictureBook: "9:16 竖屏、45 秒、温暖水彩手绘肌理、固定软萌 IP 形象 + 慢节奏情绪留白 + 治愈金句字幕",
  knowledgeExplainer: "9:16 竖屏、45 秒、电影级视觉奇观、3 秒反常识钩子 + 宏观/微观剖面可视化 + 信息图卡",
  seedanceDirector: "16:9 横屏、30 秒、21:9 电影感构图、5 段式逐秒运镜与多模态参考锚点提示词",
  viralRemake: "9:16 竖屏、15–30 秒、参考视频逐镜节奏复刻、角色/产品锚点锁定 + 首中尾关键帧反推 + 防穿帮动作适配 + 中英双语生成提示词",
};

const skillAutoDefaults: Record<string, string> = {
  ...expertAutoDefaults,
  workflow: "9:16 竖屏、30 秒、实拍商业高质感、黄金前 3 秒钩子 + 完整剧本/分镜与核心资产参考图 + 清晰卖点递进 + 配音字幕合成",
  v118workflow: "9:16 竖屏短剧、单集 60–90 秒、剧本总画布/资产画布/分集制作画布、统一角色场景锚点 + 逐镜台本与成片字幕",
  canvas: "9:16 竖屏、30 秒、按画布节点完成分镜与媒体资产，统一画幅适配并合成最终成片 mp4",
};

export function getExpertAutoDefaults(expertId?: string, prompt?: string) {
  const skillName = prompt?.match(/^\s*\/skill:([A-Za-z0-9_-]+)(?=\s|$)/)?.[1];
  if (skillName && Object.hasOwn(skillAutoDefaults, skillName)) return skillAutoDefaults[skillName]!;
  if (expertId) {
    if (Object.hasOwn(expertAutoDefaults, expertId)) return expertAutoDefaults[expertId]!;
    if (Object.hasOwn(skillAutoDefaults, expertId)) return skillAutoDefaults[expertId]!;
  }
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
export type ExpertPromptContext = { prompt: string; skillNames: string[] };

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
  return { prompt: lines.filter(Boolean).join("\n\n"), skillNames };
}

export async function buildExpertSystemPrompt(expertId: string, availableSkills: readonly ExpertAvailableSkill[], cwd?: string) {
  return (await buildExpertPromptContext(expertId, availableSkills, cwd)).prompt;
}
