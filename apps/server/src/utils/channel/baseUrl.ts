export const OFFICIAL_CHANNEL_BASE_URL = "https://api.toonflow.net";
export const HJTV_PRODUCTION_CHANNEL_BASE_URL = "https://api.huiyun-ai.cn";

export function normalizeChannelBaseUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "";
  if (!/^https?:\/\/[^/]/i.test(value) || /[?#\\\s]/.test(value) || !URL.canParse(value)) return null;

  const url = new URL(value);
  if (url.username || url.password) return null;
  return url.href.replace(/\/+$/, "");
}

function isProductionEnvironment(env: NodeJS.ProcessEnv): boolean {
  return env.TOONFLOW_ENV?.trim().toLowerCase() === "production"
    || env.NODE_ENV?.trim().toLowerCase() === "production";
}

/**
 * 渠道服务地址解析：
 * 1. TOONFLOW_CHANNEL_BASE_URL / HJTV_API_BASE_URL 显式覆盖优先级最高；
 * 2. 显式选择 hjtv 渠道且处于生产环境时，使用旧版正式域名；
 * 3. 其余情况保持上游官方渠道默认值。
 *
 * 本地开发选择 hjtv 但未提供地址时快速失败，避免把开发数据误发到正式环境。
 */
export function resolveChannelBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.TOONFLOW_CHANNEL_BASE_URL?.trim() || env.HJTV_API_BASE_URL?.trim();
  if (explicit) {
    const normalized = normalizeChannelBaseUrl(explicit);
    if (normalized === null) {
      throw Object.assign(new Error("渠道服务地址配置无效，请检查 TOONFLOW_CHANNEL_BASE_URL 或 HJTV_API_BASE_URL"), { status: 500 });
    }
    if (!normalized) {
      throw Object.assign(new Error("渠道服务地址不能为空"), { status: 500 });
    }
    return normalized;
  }

  const channel = env.TOONFLOW_CHANNEL?.trim().toLowerCase();
  if (channel === "hjtv") {
    if (isProductionEnvironment(env)) return HJTV_PRODUCTION_CHANNEL_BASE_URL;
    throw Object.assign(new Error("当前为非生产环境，请配置 HJTV_API_BASE_URL 后再启用 hjtv 渠道"), { status: 503 });
  }

  return OFFICIAL_CHANNEL_BASE_URL;
}
