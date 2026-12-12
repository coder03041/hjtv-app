import { t } from "@/lib/i18n";

export interface GatewayRetryOptions {
  timeoutMs?: number;
  maxRetries?: number;
  fallbackUrls?: string[];
  idempotent?: boolean;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RETRIES = 2;

export function normalizeBaseUrl(url: string) {
  return url.trim().replace(/\/+$/, "");
}

export function buildCandidateBaseUrls(primaryUrl: string, fallbackUrls: string[] = []) {
  const urls = [primaryUrl, ...fallbackUrls]
    .map(item => normalizeBaseUrl(item))
    .filter(item => /^https?:\/\//i.test(item));
  return [...new Set(urls)];
}

export function redactGatewayMessage(message: string, secrets: string[] = []) {
  let output = message;
  const normalized = [...new Set(secrets.map(s => s.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  for (const secret of normalized) {
    output = output.replaceAll(secret, "••••••");
    output = output.replaceAll(encodeURIComponent(secret), "••••••");
  }
  return output
    .replace(/((?:Bearer|Basic)\s+)[^\s"'<>]+/gi, "$1••••••")
    .replace(/(https?:\/\/)[^/\s@]+@/gi, "$1••••••@")
    .replace(/([?&][^=&#\s]+)=[^&#\s"'<>]*/g, "$1=••••••");
}

async function waitRetryDelay(ms: number, signal?: AbortSignal) {
  if (signal?.aborted) throw signal.reason;
  await new Promise<void>((resolve, reject) => {
    let onAbort: (() => void) | undefined;
    const timer = setTimeout(() => {
      if (signal && onAbort) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    if (signal) {
      onAbort = () => {
        clearTimeout(timer);
        reject(signal.reason);
      };
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

function isRetryableStatus(status: number) {
  return status === 408 || status === 429 || status >= 500;
}

/**
 * 统一网关 HTTP 请求：支持超时收敛、幂等请求退避重试与多节点故障切换。
 * 注意：非幂等请求（如 POST 创建生成任务）只允许在首包发出前切换节点，避免重复扣费。
 */
export async function gatewayFetch(
  baseUrls: string[],
  path: string,
  init: RequestInit = {},
  options: GatewayRetryOptions = {},
): Promise<{ response: Response; baseUrl: string; url: string }> {
  const fetcher = options.fetcher ?? fetch;
  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, 2000), 180_000);
  const method = (init.method ?? "GET").toUpperCase();
  const idempotent = options.idempotent ?? (method === "GET" || method === "HEAD");
  const maxRetries = idempotent ? Math.min(Math.max(options.maxRetries ?? DEFAULT_MAX_RETRIES, 0), 5) : 0;
  const candidates = baseUrls.map(normalizeBaseUrl).filter(Boolean);
  if (!candidates.length) {
    throw new Error("未配置有效的 HTTP API 地址");
  }
  const normalizedPath = path ? (path.startsWith("/") ? path : `/${path}`) : "";

  let lastError: unknown;
  let lastResult: { response: Response; baseUrl: string; url: string } | undefined;
  for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex++) {
    const baseUrl = candidates[candidateIndex]!;
    const hasFallback = candidateIndex < candidates.length - 1;
    const targetUrl = `${baseUrl}${normalizedPath}`;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      options.signal?.throwIfAborted();
      const timeoutSignal = AbortSignal.timeout(timeoutMs);
      const requestSignal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;
      try {
        const response = await fetcher(targetUrl, { ...init, signal: requestSignal });
        if (idempotent && isRetryableStatus(response.status)) {
          if (attempt < maxRetries) {
            await response.body?.cancel().catch(() => {});
            const backoff = Math.min(800 * Math.pow(2, attempt) + Math.floor(Math.random() * 250), 8000);
            await waitRetryDelay(backoff, options.signal);
            continue;
          }
          if (hasFallback) {
            await lastResult?.response.body?.cancel().catch(() => {});
            lastResult = { response, baseUrl, url: targetUrl };
            break;
          }
        }
        await lastResult?.response.body?.cancel().catch(() => {});
        return { response, baseUrl, url: targetUrl };
      } catch (error) {
        if (options.signal?.aborted) throw error;
        lastError = error;
        if (!idempotent || attempt >= maxRetries) {
          break;
        }
        const backoff = Math.min(800 * Math.pow(2, attempt) + Math.floor(Math.random() * 250), 8000);
        await waitRetryDelay(backoff, options.signal);
      }
    }
  }

  if (lastResult) {
    return lastResult;
  }

  const reason = lastError instanceof Error ? lastError.message : String(lastError ?? "未知网络错误");
  throw new Error(t`网关请求失败：${redactGatewayMessage(reason)}`);
}

export function extractErrorMessage(text: string, fallbackStatus: number, secrets: string[] = []) {
  let msg = "";
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const err = parsed?.error as Record<string, unknown> | undefined;
    const outerData = parsed?.data && typeof parsed.data === "object" ? parsed.data as Record<string, unknown> : undefined;
    msg = [
      err?.message,
      parsed?.message,
      parsed?.fail_reason,
      outerData?.fail_reason,
      outerData?.message,
    ].find((item): item is string => typeof item === "string" && item.trim().length > 0) ?? "";
  } catch {
    msg = text.trim().slice(0, 500);
  }
  const clean = redactGatewayMessage(msg || `HTTP ${fallbackStatus}`, secrets);
  return clean;
}
