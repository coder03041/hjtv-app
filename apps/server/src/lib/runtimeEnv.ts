import { existsSync, readFileSync } from "@toonflow/file";
import { resolve } from "node:path";

export type AppEnv = "development" | "test" | "production";
export type ChannelMode = "local" | "remote";

const productionChannelBaseUrl = "https://api.huiyun-ai.cn";

function parseAppEnv(raw?: string): AppEnv | undefined {
  const value = raw?.trim().toLowerCase();
  if (!value) return undefined;
  if (value === "dev" || value === "development" || value === "local") return "development";
  if (value === "test" || value === "testing" || value === "staging") return "test";
  if (value === "prod" || value === "production") return "production";
  return undefined;
}

export function getAppEnv(): AppEnv {
  const fromToonflow = parseAppEnv(process.env.TOONFLOW_ENV);
  if (fromToonflow) return fromToonflow;
  const fromNode = parseAppEnv(process.env.NODE_ENV);
  if (fromNode) return fromNode;
  return import.meta.path.endsWith(".ts") ? "development" : "production";
}

export function isProductionEnv(): boolean {
  return getAppEnv() === "production";
}

export function getAppEnvLabel(env: AppEnv = getAppEnv()): string {
  if (env === "development") return "开发环境";
  if (env === "test") return "测试环境";
  return "正式环境";
}

function parseEnvContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const normalized = line.startsWith("export ") ? line.slice(7).trim() : line;
    const separator = normalized.indexOf("=");
    if (separator <= 0) continue;
    const key = normalized.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = normalized.slice(separator + 1).trim();
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      const commentIndex = value.search(/\s+#/);
      if (commentIndex >= 0) value = value.slice(0, commentIndex).trim();
    }
    result[key] = value;
  }
  return result;
}

/**
 * 按优先级从应用根目录加载对应环境的 .env 文件，绝不覆盖进程已显式注入的环境变量。
 * 优先级（高 -> 低）：process.env > .env.<env>.local > .env.<env> > .env.local > .env
 */
export function loadRuntimeEnv(appDirectory: string): AppEnv {
  const lockedKeys = new Set(Object.keys(process.env).filter(key => process.env[key] !== undefined));
  const env = getAppEnv();
  const candidates = [`.env.${env}.local`, `.env.${env}`, ".env.local", ".env"];
  for (const fileName of candidates) {
    const filePath = resolve(appDirectory, fileName);
    if (!existsSync(filePath)) continue;
    try {
      const entries = parseEnvContent(readFileSync(filePath, "utf8"));
      for (const [key, value] of Object.entries(entries)) {
        if (lockedKeys.has(key) || process.env[key] !== undefined) continue;
        process.env[key] = value;
      }
    } catch (error) {
      console.warn(`[环境配置] 读取 ${fileName} 失败：`, error instanceof Error ? error.message : String(error));
    }
  }
  return getAppEnv();
}

export function normalizeHttpBaseUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (!/^https?:\/\/[^/]/i.test(trimmed) || /[?#\\\s]/.test(trimmed) || !URL.canParse(trimmed)) return null;
  const url = new URL(trimmed);
  if (url.username || url.password) return null;
  return url.href.replace(/\/+$/, "");
}

/**
 * 解析渠道后端访问地址：
 * - 显式配置了 HJTV_API_BASE_URL 时，所有环境统一按该地址访问（支持本机调试自建渠道）；
 * - 未配置时，development / test 环境默认返回空串（本机调试模式，不强连未上线公网域名）；
 * - production 正式环境未显式配置时，回退至正式渠道域名。
 */
export function resolveChannelApiBaseUrl(): { url: string; invalid: boolean } {
  const configured = process.env.HJTV_API_BASE_URL?.trim() ?? "";
  if (configured) {
    const normalized = normalizeHttpBaseUrl(configured);
    return normalized === null ? { url: "", invalid: true } : { url: normalized, invalid: false };
  }
  if (!isProductionEnv()) return { url: "", invalid: false };
  return { url: productionChannelBaseUrl, invalid: false };
}

export function getChannelMode(): ChannelMode {
  const { url, invalid } = resolveChannelApiBaseUrl();
  return !invalid && url ? "remote" : "local";
}
