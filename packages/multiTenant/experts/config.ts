import { z } from "zod";
import defaults from "./defaults.json";

export const skillExpertIcons = ["shoppingCart", "video", "movie", "sparkles", "camera", "megaphone", "wand", "palette", "microphone", "bolt"] as const;
export const skillExpertIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
export const skillExpertColorPattern = /^#[0-9a-fA-F]{6}$/;
export function isSafeAvatarUrl(value: string): boolean {
  if (value.length > 1024 || /[\u0000-\u001f\\]/.test(value)) return false;
  if (value === "") return true;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
  } catch { return false; }
}
export const skillExpertSchema = z.strictObject({
  id: z.string().regex(skillExpertIdPattern), name: z.string().trim().min(1).max(40), subtitle: z.string().trim().max(80),
  icon: z.enum(skillExpertIcons), avatarUrl: z.string().trim().max(1024).refine(isSafeAvatarUrl, "封面图地址无效"),
  accentColor: z.string().regex(skillExpertColorPattern), skillNames: z.array(z.string().trim().min(1).max(64)).max(5),
  starterPrompts: z.array(z.string().trim().min(1).max(120)).max(6).default([]),
  systemPrompt: z.string().trim().max(8000), autoDefaults: z.string().trim().max(2000).default(""),
  placeholder: z.string().trim().max(200), visible: z.boolean(), isDefault: z.boolean(),
  sortOrder: z.number().int().min(0).max(9999),
});
export const skillExpertsListSchema = z.array(skillExpertSchema).max(50).superRefine((items, ctx) => {
  if (new Set(items.map(item => item.id)).size !== items.length) ctx.addIssue({ code: "custom", message: "专家 ID 不能重复" });
});
export const skillExpertsRevisionSchema = z.number().int().min(0).max(2147483646);
export type SkillExpertIcon = typeof skillExpertIcons[number];
export type SkillExpert = z.infer<typeof skillExpertSchema>;
export type PublicSkillExpert = Omit<SkillExpert, "systemPrompt" | "visible" | "autoDefaults">;
export type SkillExpertSkillOption = { name: string; displayName: string; description: string; enabled: boolean };
export type SkillExpertsSnapshot = { items: SkillExpert[]; revision: number };
export function normalizeSkillExperts(items: SkillExpert[]): SkillExpert[] {
  const normalized = items.map(item => ({
    ...item,
    skillNames: [...new Set(item.skillNames.map(name => name.trim()))],
    starterPrompts: [...new Set(item.starterPrompts.map(prompt => prompt.trim()).filter(Boolean))].slice(0, 6),
  }))
    .sort((a, b) => a.sortOrder - b.sortOrder).map((item, sortOrder) => ({ ...item, sortOrder, isDefault: item.visible && item.isDefault }));
  let found = false;
  return normalized.map(item => {
    if (!item.isDefault) return item;
    if (found) return { ...item, isDefault: false };
    found = true; return item;
  });
}
export function toPublicSkillExperts(items: SkillExpert[]): PublicSkillExpert[] {
  return items.filter(item => item.visible).sort((a, b) => a.sortOrder - b.sortOrder).map(({ systemPrompt, autoDefaults, visible, ...item }) => item);
}
const defaultConfig = z.object({
  experts: skillExpertsListSchema,
  skillDefaults: z.record(z.string(), z.string().trim().max(2000)),
}).parse(defaults);
export const skillAutoDefaults: Readonly<Record<string, string>> = Object.freeze({ ...defaultConfig.skillDefaults });
export function getDefaultSkillExperts(): SkillExpert[] {
  return defaultConfig.experts.map(item => ({ ...item, skillNames: [...item.skillNames], starterPrompts: [...item.starterPrompts] }));
}
