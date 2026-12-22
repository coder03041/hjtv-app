import { lstat, mkdir, readFile, rename, rm, writeAtomic } from "@toonflow/file";
import { basename, dirname, resolve } from "node:path";
import { loadSkillsFromDir, parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { readActiveExperts } from "@/utils/experts";
import * as skillFile from "@/utils/skills/files";
import { lockWorkspaceFiles } from "@/utils/workspace/files";

const skillNamePattern = /^[a-z][a-zA-Z0-9]{0,63}$/;

function invalid(message: string, status = 400): never {
  throw Object.assign(new Error(message), { status });
}

function metadataOf(frontmatter: Record<string, unknown>) {
  return frontmatter.metadata && typeof frontmatter.metadata === "object" && !Array.isArray(frontmatter.metadata)
    ? frontmatter.metadata as Record<string, unknown>
    : {};
}

export function validateSkillName(value: string) {
  if (!skillNamePattern.test(value)) invalid("技能名称必须是不超过 64 字符的小驼峰名称");
  return value;
}

function yamlString(value: string) {
  return JSON.stringify(value);
}

function generatedSkillMarkdown(name: string, displayName: string, description: string, body = "") {
  return `---
name: ${name}
description: ${yamlString(description)}
metadata:
  version: "1.0.0"
  displayName: ${yamlString(displayName)}
  author: "汇境TV"
---

${body.trim() || `# ${displayName}`}
`;
}

async function templateBody(template: string | undefined) {
  if (!template || template === "blank") return "";
  const path = resolve(skillFile.directory(), template, "SKILL.md");
  const content = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  if (!content) return "";
  const match = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(content);
  if (!match) invalid("内置技能模板主文件格式无效", 503);
  return content.slice(match[0].length);
}

export async function listAdminSkills(builtinNames: ReadonlySet<string>) {
  const root = skillFile.directory();
  const { skills } = loadSkillsFromDir({ dir: root, source: "user" });
  const experts = (await readActiveExperts()).items;
  const items = [];
  for (const skill of skills) {
    let frontmatter: Record<string, unknown> = {};
    try {
      ({ frontmatter } = parseFrontmatter(await readFile(skill.filePath, "utf8")));
    } catch {
      frontmatter = {};
    }
    const metadata = metadataOf(frontmatter);
    const files = await skillFile.list(skill.name).catch(() => ({ files: [] }));
    items.push({
      name: skill.name,
      displayName: typeof metadata.displayName === "string" && metadata.displayName.trim() ? metadata.displayName.trim() : skill.name,
      description: typeof frontmatter.description === "string" ? frontmatter.description : skill.description,
      version: typeof metadata.version === "string" ? metadata.version : "",
      author: typeof metadata.author === "string" ? metadata.author : "",
      enabled: skillFile.isEnabled(skill.name),
      builtin: builtinNames.has(skill.name),
      fileCount: files.files.length,
      isDirectorySkill: basename(skill.filePath) === "SKILL.md" && dirname(dirname(skill.filePath)) === root,
      boundExperts: experts.filter(expert => expert.skillNames.includes(skill.name)).map(expert => ({ id: expert.id, name: expert.name })),
    });
  }
  return { items };
}

export async function removeAdminSkill(name: string) {
  const release = lockWorkspaceFiles([skillFile.directory()]);
  try {
    await skillFile.uninstall(name);
  } finally {
    release();
  }
  return { name };
}

export async function createAdminSkill(input: {
  name: string;
  displayName?: string;
  description: string;
  template?: "blank" | "ecommerceLive" | "vlogOral" | "tvcCommercial" | "aiComicDrama" | "aiPetDrama" | "healingPictureBook" | "knowledgeExplainer" | "seedanceDirector" | "viralRemake";
}) {
  const name = validateSkillName(input.name);
  const displayName = input.displayName?.trim().slice(0, 128) || name;
  const description = input.description.trim();
  if (!description || description.length > 1024) invalid("技能描述必须为 1 至 1024 字符");
  const root = skillFile.directory();
  await mkdir(root, { recursive: true });
  const target = resolve(root, name);
  const release = lockWorkspaceFiles([root]);
  let temporary: string | undefined;
  try {
    const exists = await lstat(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (exists) invalid("同名技能目录已存在", 409);
    const body = await templateBody(input.template);
    temporary = resolve(root, `.skillCreate${crypto.randomUUID()}`);
    await mkdir(temporary, { recursive: false });
    await writeAtomic(resolve(temporary, "SKILL.md"), generatedSkillMarkdown(name, displayName, description, body), { exclusive: true });
    await rename(temporary, target);
    temporary = undefined;
    return { name, displayName, description, template: input.template ?? "blank" };
  } finally {
    if (temporary) await rm(temporary, { recursive: true, force: true }).catch(() => {});
    release();
  }
}
