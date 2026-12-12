import axios from "axios";
import { settings } from "@/stores/settings";

export type GatewayConnectionItem = {
  id: string;
  label: string;
  apiUrl: string;
  apiKey: string;
  fallbackUrls?: string[];
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxRetries?: number;
  updatedAt?: string;
};

export type MediaProtocolOption = {
  id: string;
  label: string;
  mediaType: "image" | "video" | "audio";
  description: string;
  supportsResume: boolean;
};

export type CredentialPresetOption = {
  key: string;
  label: string;
  sourceLabel: string;
  connectionId?: string;
  apiUrl: string;
  apiKey: string;
  fallbackUrls?: string[];
  headers?: Record<string, string>;
};

export async function fetchGatewayConnections(signal?: AbortSignal) {
  const { data } = await axios.get<{ code: number; data: GatewayConnectionItem[]; message?: string }>(
    "/api/providers/connections/list",
    { signal },
  );
  if (data.code !== 200 || !Array.isArray(data.data)) {
    throw new Error(data.message || "读取连接渠道失败");
  }
  return data.data;
}

export async function saveGatewayConnection(
  payload: Omit<GatewayConnectionItem, "updatedAt">,
  signal?: AbortSignal,
) {
  const { data } = await axios.post<{ code: number; data: GatewayConnectionItem; message?: string }>(
    "/api/providers/connections/save",
    payload,
    { signal },
  );
  if (data.code !== 200 || !data.data) {
    throw new Error(data.message || "保存连接渠道失败");
  }
  return data.data;
}

export async function fetchMediaProtocolOptions(signal?: AbortSignal) {
  const { data } = await axios.get<{ code: number; data: MediaProtocolOption[]; message?: string }>(
    "/api/providers/media/protocols",
    { signal },
  );
  if (data.code !== 200 || !Array.isArray(data.data)) {
    throw new Error(data.message || "读取媒体协议适配器失败");
  }
  return data.data;
}

export function buildCredentialPresets(connections: GatewayConnectionItem[]): CredentialPresetOption[] {
  const items: CredentialPresetOption[] = [];
  for (const conn of connections) {
    items.push({
      key: `conn:${conn.id}`,
      label: conn.label || conn.id,
      sourceLabel: "共享渠道",
      connectionId: conn.id,
      apiUrl: conn.apiUrl,
      apiKey: conn.apiKey,
      fallbackUrls: conn.fallbackUrls,
      headers: conn.headers,
    });
  }
  const textProviders = Array.isArray(settings.value.customProviders) ? settings.value.customProviders : [];
  for (const item of textProviders) {
    if (!item || typeof item !== "object") continue;
    const provider = item as { id?: unknown; label?: unknown; apiUrl?: unknown; apiKey?: unknown; headers?: unknown };
    const id = typeof provider.id === "string" ? provider.id : "";
    const apiUrl = typeof provider.apiUrl === "string" ? provider.apiUrl.trim() : "";
    if (!id || id === "Toonflow" || !apiUrl) continue;
    items.push({
      key: `text:${id}`,
      label: typeof provider.label === "string" && provider.label ? provider.label : id,
      sourceLabel: "文本供应商",
      apiUrl,
      apiKey: typeof provider.apiKey === "string" ? provider.apiKey : "",
      headers: provider.headers && typeof provider.headers === "object" && !Array.isArray(provider.headers)
        ? provider.headers as Record<string, string>
        : undefined,
    });
  }
  const mediaConfigs = settings.value.mediaProviderConfigs;
  if (mediaConfigs && typeof mediaConfigs === "object" && !Array.isArray(mediaConfigs)) {
    for (const [id, rawConfig] of Object.entries(mediaConfigs)) {
      if (!rawConfig || typeof rawConfig !== "object" || Array.isArray(rawConfig)) continue;
      const cfg = rawConfig as Record<string, unknown>;
      const apiUrl = typeof cfg.apiUrl === "string" ? cfg.apiUrl.trim() : "";
      if (!apiUrl) continue;
      items.push({
        key: `media:${id}`,
        label: id,
        sourceLabel: "媒体配置",
        apiUrl,
        apiKey: typeof cfg.apiKey === "string" ? cfg.apiKey : "",
      });
    }
  }
  return items;
}
