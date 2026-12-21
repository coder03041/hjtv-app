export const skillExpertIcons = [
  "shoppingCart",
  "video",
  "movie",
  "sparkles",
  "camera",
  "megaphone",
  "wand",
  "palette",
  "microphone",
  "bolt",
] as const;

export const skillExpertIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
export const skillExpertColorPattern = /^#[0-9a-fA-F]{6}$/;

export function isSafeAvatarUrl(value: string): boolean {
  if (value.length > 1024 || /[\u0000-\u001f\\]/.test(value)) return false;
  if (value === "") return true;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

export type SkillExpertIcon = (typeof skillExpertIcons)[number];

export type SkillExpert = {
  id: string;
  name: string;
  subtitle: string;
  icon: SkillExpertIcon;
  avatarUrl: string;
  accentColor: string;
  skillNames: string[];
  starterPrompts: string[];
  systemPrompt: string;
  placeholder: string;
  visible: boolean;
  isDefault: boolean;
  sortOrder: number;
};

export type PublicSkillExpert = Omit<SkillExpert, "systemPrompt" | "visible">;

export type SkillExpertSkillOption = {
  name: string;
  displayName: string;
  description: string;
  enabled: boolean;
};

export type SkillExpertsSnapshot = {
  items: SkillExpert[];
  revision: number;
};

export type ExpertSnapshot = SkillExpertsSnapshot & {
  skills?: SkillExpertSkillOption[];
  storage?: {
    provider?: "mysql" | "sqlite" | "file";
    target?: string;
    mode?: string;
    path?: string;
  };
};
