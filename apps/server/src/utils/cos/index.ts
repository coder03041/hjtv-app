import { createHash, createHmac } from "node:crypto";

const requiredEnvVars = [
  "TOONFLOW_COS_SECRET_ID",
  "TOONFLOW_COS_SECRET_KEY",
  "TOONFLOW_COS_BUCKET",
  "TOONFLOW_COS_REGION",
] as const;
const probeCacheTtlMs = 5_000;
const probeTimeoutMs = 3_000;

export type CosStatus = {
  configured: boolean;
  bucket: string;
  region: string;
  prefix: string;
  customDomain: string;
  signedUrlTtlSeconds: number;
  missingEnvVars: string[];
};

export type CosProbeResult = {
  configured: boolean;
  ok: boolean;
  statusCode?: number;
  latencyMs: number;
  message: string;
};

type CosConfig = {
  secretId: string;
  secretKey: string;
  bucket: string;
  region: string;
  prefix: string;
  customDomain: string;
  signedUrlTtlSeconds: number;
};

type ProbeCache = { expiresAt: number; result: Promise<CosProbeResult> };
let probeCache: ProbeCache | undefined;

function normalizedPrefix(value: string | undefined) {
  const raw = (value?.trim() || "plugins/").replace(/^\/+/, "");
  const prefix = raw.endsWith("/") ? raw : `${raw}/`;
  const parts = prefix.slice(0, -1).split("/");
  if (!prefix || prefix.includes("\\") || /[\u0000-\u001f\u007f]/.test(prefix)
    || parts.some(part => !part || part === "." || part === "..")) {
    throw new Error("TOONFLOW_COS_PREFIX 必须是安全的目录前缀");
  }
  return prefix;
}

function customDomain(value: string | undefined) {
  if (!value?.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return "";
    return url.origin;
  } catch {
    return "";
  }
}

function signedUrlTtl(value: string | undefined) {
  if (value === undefined || !value.trim()) return 600;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 60 && parsed <= 3600 ? parsed : 600;
}

function readConfig(): { config?: CosConfig; missingEnvVars: string[] } {
  const missingEnvVars: string[] = requiredEnvVars.filter(name => !process.env[name]?.trim());
  const bucket = process.env.TOONFLOW_COS_BUCKET?.trim().toLowerCase() ?? "";
  const region = process.env.TOONFLOW_COS_REGION?.trim().toLowerCase() ?? "";
  if (bucket && !/^[a-z0-9][a-z0-9.-]*$/.test(bucket)) missingEnvVars.push("TOONFLOW_COS_BUCKET");
  if (region && !/^[a-z0-9][a-z0-9.-]*$/.test(region)) missingEnvVars.push("TOONFLOW_COS_REGION");
  let prefix: string;
  try {
    prefix = normalizedPrefix(process.env.TOONFLOW_COS_PREFIX);
  } catch {
    missingEnvVars.push("TOONFLOW_COS_PREFIX");
    prefix = "plugins/";
  }
  if (missingEnvVars.length) return { missingEnvVars: [...new Set(missingEnvVars)] };
  return {
    missingEnvVars: [],
    config: {
      secretId: process.env.TOONFLOW_COS_SECRET_ID!.trim(),
      secretKey: process.env.TOONFLOW_COS_SECRET_KEY!.trim(),
      bucket,
      region,
      prefix,
      customDomain: customDomain(process.env.TOONFLOW_COS_PUBLIC_BASE_URL),
      signedUrlTtlSeconds: signedUrlTtl(process.env.TOONFLOW_COS_SIGNED_URL_TTL_SECONDS),
    },
  };
}

function requireConfig() {
  const state = readConfig();
  if (!state.config) {
    throw Object.assign(new Error(`未配置腾讯云 COS 环境变量：${state.missingEnvVars.join("、")}`), { status: 503 });
  }
  return state.config;
}

function safeSegments(value: string, label: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 1024 || value.includes("\\")
    || /[\u0000-\u001f\u007f]/.test(value)) {
    throw Object.assign(new Error(`${label}包含不安全的路径字符`), { status: 400 });
  }
  const normalized = value.replace(/^\/+|\/+$/g, "");
  const parts = normalized.split("/");
  if (!normalized || parts.some(part => !part || part === "." || part === "..")) {
    throw Object.assign(new Error(`${label}必须是安全的相对路径`), { status: 400 });
  }
  return normalized;
}

function hasValidKeyShape(key: string, prefix: string) {
  try {
    const normalized = safeSegments(key, "COS 对象 key");
    return normalized === key && key.startsWith(prefix) && key.length > prefix.length;
  } catch {
    return false;
  }
}

function requireObjectKey(key: string, config: CosConfig) {
  if (!hasValidKeyShape(key, config.prefix)) {
    throw Object.assign(new Error("COS 对象 key 不在允许的插件前缀内"), { status: 403 });
  }
  return key;
}

function cosOrigin(config: CosConfig) {
  return `https://${config.bucket}.cos.${config.region}.myqcloud.com`;
}

function hmacSha1(key: string | Buffer, value: string) {
  return createHmac("sha1", key).update(value).digest("hex");
}

function signedUrl(method: "HEAD" | "PUT" | "GET", config: CosConfig, pathname: string, ttlSeconds: number) {
  const now = Math.floor(Date.now() / 1000);
  const keyTime = `${now};${now + ttlSeconds}`;
  const signKey = hmacSha1(config.secretKey, keyTime);
  const host = `${config.bucket}.cos.${config.region}.myqcloud.com`;
  const httpString = `${method.toLowerCase()}\n${pathname}\n\nhost=${host}\n`;
  const stringToSign = `sha1\n${keyTime}\n${createHash("sha1").update(httpString).digest("hex")}\n`;
  const signature = hmacSha1(signKey, stringToSign);
  const url = new URL(pathname, cosOrigin(config));
  if (method === "GET" && config.customDomain) {
    url.protocol = new URL(config.customDomain).protocol;
    url.host = new URL(config.customDomain).host;
  }
  url.searchParams.set("q-sign-algorithm", "sha1");
  url.searchParams.set("q-ak", config.secretId);
  url.searchParams.set("q-sign-time", keyTime);
  url.searchParams.set("q-key-time", keyTime);
  url.searchParams.set("q-header-list", "host");
  url.searchParams.set("q-url-param-list", "");
  url.searchParams.set("q-signature", signature);
  return url;
}

function cosSafeEncode(segment: string) {
  return encodeURIComponent(segment).replace(/[!'()*]/g, character => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

function objectPath(key: string) {
  return `/${key.split("/").map(cosSafeEncode).join("/")}`;
}

function responseError(action: string, response: Response) {
  return Object.assign(new Error(`腾讯云 COS ${action}失败（HTTP ${response.status}）`), { status: 502 });
}

export function getCosStatus(): CosStatus {
  const state = readConfig();
  return {
    configured: !!state.config,
    bucket: state.config?.bucket ?? "",
    region: state.config?.region ?? "",
    prefix: state.config?.prefix ?? "plugins/",
    customDomain: state.config?.customDomain ?? "",
    signedUrlTtlSeconds: state.config?.signedUrlTtlSeconds ?? signedUrlTtl(process.env.TOONFLOW_COS_SIGNED_URL_TTL_SECONDS),
    missingEnvVars: state.missingEnvVars,
  };
}

export function probeCosConnection(): Promise<CosProbeResult> {
  const config = readConfig();
  if (!config.config) {
    return Promise.resolve({
      configured: false,
      ok: false,
      latencyMs: 0,
      message: "未配置腾讯云 COS 环境变量",
    });
  }
  const now = Date.now();
  if (probeCache && probeCache.expiresAt > now) return probeCache.result;
  const result = (async () => {
    const startedAt = performance.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), probeTimeoutMs);
    try {
      const url = signedUrl("HEAD", config.config!, "/", 60);
      const response = await fetch(url, { method: "HEAD", signal: controller.signal, redirect: "error" });
      const latencyMs = Math.round(performance.now() - startedAt);
      await response.body?.cancel();
      return {
        configured: true,
        ok: response.ok,
        statusCode: response.status,
        latencyMs,
        message: response.ok ? "腾讯云 COS 连接正常" : `腾讯云 COS 返回 HTTP ${response.status}`,
      };
    } catch (error) {
      const latencyMs = Math.round(performance.now() - startedAt);
      return {
        configured: true,
        ok: false,
        latencyMs,
        message: error instanceof Error && error.name === "AbortError" ? "腾讯云 COS 连接超时" : "腾讯云 COS 连接失败",
      };
    } finally {
      clearTimeout(timeout);
    }
  })();
  probeCache = { expiresAt: now + probeCacheTtlMs, result };
  return result;
}

export function buildCosObjectKey(subPath: string) {
  const config = requireConfig();
  return `${config.prefix}${safeSegments(subPath, "COS 子路径")}`;
}

export async function putCosObject(key: string, body: Uint8Array, contentType: string) {
  const config = requireConfig();
  const objectKey = requireObjectKey(key, config);
  if (!(body instanceof Uint8Array) || body.byteLength === 0) {
    throw Object.assign(new Error("COS 上传内容不能为空"), { status: 400 });
  }
  if (!contentType.trim() || /[\u0000-\u001f\u007f]/.test(contentType)) {
    throw Object.assign(new Error("COS 上传类型无效"), { status: 400 });
  }
  const url = signedUrl("PUT", config, objectPath(objectKey), config.signedUrlTtlSeconds);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body: Uint8Array.from(body).buffer,
      redirect: "error",
    });
  } catch {
    throw Object.assign(new Error("腾讯云 COS 上传连接失败"), { status: 502 });
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw responseError("上传", response);
  }
  const etag = response.headers.get("etag")?.replace(/^"|"$/g, "") ?? "";
  await response.body?.cancel();
  return { key: objectKey, etag, sizeBytes: body.byteLength };
}

export function signCosGetUrl(key: string, ttlSeconds?: number) {
  const config = requireConfig();
  const objectKey = requireObjectKey(key, config);
  const ttl = ttlSeconds === undefined ? config.signedUrlTtlSeconds : Number(ttlSeconds);
  if (!Number.isInteger(ttl) || ttl < 60 || ttl > 3600) {
    throw Object.assign(new Error("COS 签名有效期必须在 60 到 3600 秒之间"), { status: 400 });
  }
  return signedUrl("GET", config, objectPath(objectKey), ttl).href;
}
