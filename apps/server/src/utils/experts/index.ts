import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import conf from "@/utils/conf";
import {
  getDefaultSkillExperts,
  normalizeSkillExperts,
  skillExpertsListSchema,
  type PublicSkillExpert,
  type SkillExpert,
} from "./config";

const expertsDirectory = resolve(dirname(conf.path), "experts");
const expertsFile = resolve(expertsDirectory, "config.json");

const storedExpertsSchema = z.object({
  version: z.literal(1),
  experts: skillExpertsListSchema,
});

function revisionOf(items: SkillExpert[]) {
  return createHash("sha256").update(JSON.stringify(items)).digest().readUInt32BE(0) % 2147483647;
}

function publicExpert(expert: SkillExpert): PublicSkillExpert {
  const { systemPrompt: _systemPrompt, visible: _visible, ...publicFields } = expert;
  return publicFields;
}

export async function readExpertSnapshot(): Promise<{ items: SkillExpert[]; revision: number }> {
  let raw: string;
  try {
    raw = await readFile(expertsFile, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const items = normalizeSkillExperts(getDefaultSkillExperts());
    return { items, revision: revisionOf(items) };
  }

  let parsed: z.infer<typeof storedExpertsSchema>;
  try {
    parsed = storedExpertsSchema.parse(JSON.parse(raw));
  } catch {
    throw Object.assign(new Error("专家配置文件已损坏，请检查 data/experts/config.json"), { status: 500 });
  }

  const items = normalizeSkillExperts(parsed.experts);
  return { items, revision: revisionOf(items) };
}

export async function saveExpertSnapshot(input: unknown, expectedRevision: number) {
  const current = await readExpertSnapshot();
  if (current.revision !== expectedRevision) {
    throw Object.assign(new Error("专家配置已在其他页面更新，请刷新后重试"), { status: 409, code: "EXPERT_REVISION_CONFLICT" });
  }

  const items = normalizeSkillExperts(skillExpertsListSchema.parse(input));
  await mkdir(expertsDirectory, { recursive: true });
  await writeFile(
    expertsFile,
    JSON.stringify({ version: 1, experts: items }, null, 2),
    { encoding: "utf8", mode: 0o600 },
  );
  return { items, revision: revisionOf(items) };
}

export async function listPublicExperts(): Promise<PublicSkillExpert[]> {
  const { items } = await readExpertSnapshot();
  return items.filter(item => item.visible).map(publicExpert);
}

export async function getExpertSystemPrompt(expertId: string | undefined): Promise<string> {
  if (!expertId) return "";
  const { items } = await readExpertSnapshot();
  const expert = items.find(item => item.id === expertId && item.visible);
  if (!expert) throw Object.assign(new Error("选择的技能专家不存在或已停用"), { status: 400 });

  const skills = expert.skillNames.length
    ? `\n\n优先使用以下已配置技能完成任务；调用前先确认技能说明和输入要求：\n${expert.skillNames.map(name => `- ${name}`).join("\n")}`
    : "";

  return [
    `## 当前创作专家：${expert.name}`,
    expert.subtitle ? `定位：${expert.subtitle}` : "",
    expert.systemPrompt.trim(),
    skills,
  ].filter(Boolean).join("\n\n");
}
