import { t } from "@/lib/i18n";
import { z } from "zod";
import { getProviderBaseUrl } from "@/utils/ai/provider";

const modelSchema = z.object({
  id: z.string().optional(), name: z.string().optional(),
  display_name: z.string().optional(), displayName: z.string().optional(),
  inputTokenLimit: z.number().int().positive().optional(),
  outputTokenLimit: z.number().int().positive().optional(),
});

function buildProviderHeaders(protocol: string, apiKey: string, customHeaders?: Record<string, string>) {
  const headers = new Headers({ Accept: "application/json" });
  if (protocol === "anthropic-messages") {
    headers.set("anthropic-version", "2023-06-01");
    if (apiKey) headers.set("x-api-key", apiKey);
  } else if (apiKey) {
    headers.set("Authorization", `Bearer ${apiKey}`);
  }
  for (const [name, value] of Object.entries(customHeaders ?? {})) headers.set(name, value);
  return headers;
}

export async function fetchProviderModels({ apiUrl, protocol, apiKey, headers: customHeaders, signal }: { apiUrl: string; protocol: string; apiKey: string; headers?: Record<string, string>; signal?: AbortSignal }) {
  const url = new URL(getProviderBaseUrl(apiUrl, protocol));
  url.pathname = `${url.pathname.replace(/\/+$/, "")}${protocol === "anthropic-messages" ? "/v1" : ""}/models`;
  const headers = buildProviderHeaders(protocol, apiKey, customHeaders);
  if (protocol === "anthropic-messages") url.searchParams.set("limit", "1000");

  const models = new Map<string, { id: string; label: string; contextWindow?: number; maxOutputTokens?: number }>();
  const cursors = new Set<string>();
  const timeoutSignal = AbortSignal.timeout(30000);
  const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  while (true) {
    const response = await fetch(url, { headers, signal: requestSignal, redirect: "error" });
    if (!response.ok) throw new Error(t`模型列表获取失败（HTTP ${response.status}），请检查 API 地址、连接协议和密钥是否正确。`);
    const result = z.object({
      data: z.array(modelSchema),
      has_more: z.boolean().optional(), last_id: z.string().nullable().optional(),
    }).parse(await response.json());
    const items = result.data;
    for (const item of items) {
      const id = item.id?.trim();
      if (!id) throw new Error("获取到的模型列表包含无效的模型 ID，无法正常加载。");
      models.set(id, { id, label: item.display_name || item.displayName || id, contextWindow: item.inputTokenLimit, maxOutputTokens: item.outputTokenLimit });
    }
    const cursor = protocol === "anthropic-messages" && result.has_more ? result.last_id : undefined;
    if (protocol === "anthropic-messages" && result.has_more && !cursor) throw new Error("模型列表缺少分页游标，无法继续获取后续模型。");
    if (!cursor) break;
    if (cursors.has(cursor)) throw new Error("模型列表返回了重复的分页游标，已停止获取后续模型。");
    cursors.add(cursor);
    url.searchParams.set("after_id", cursor);
  }
  return [...models.values()];
}

export async function testProviderConnection({
  apiUrl, protocol, apiKey, headers: customHeaders, modelIds = [], probeChat = false, signal,
}: {
  apiUrl: string;
  protocol: "openai-completions" | "openai-responses" | "anthropic-messages";
  apiKey: string;
  headers?: Record<string, string>;
  modelIds?: string[];
  probeChat?: boolean;
  signal?: AbortSignal;
}) {
  const startedAt = Date.now();
  const normalizedModels = [...new Set(modelIds.map(id => id.trim()).filter(Boolean))];

  if (!probeChat) {
    const remote = await fetchProviderModels({ apiUrl, protocol, apiKey, headers: customHeaders, signal });
    const remoteIds = new Set(remote.map(item => item.id));
    const matchedModels = normalizedModels.filter(id => remoteIds.has(id));
    const missingModels = normalizedModels.filter(id => !remoteIds.has(id));
    return {
      ok: true,
      mode: "models" as const,
      latencyMs: Date.now() - startedAt,
      remoteCount: remote.length,
      matchedModels,
      missingModels,
      message: normalizedModels.length
        ? missingModels.length
          ? `接口连通正常（发现 ${remote.length} 个模型），其中 ${missingModels.length} 个已配模型未在远端列表中`
          : `接口连通正常（发现 ${remote.length} 个模型），已配置的 ${matchedModels.length} 个模型均已匹配`
        : `接口连通正常，获取到 ${remote.length} 个可用模型`,
    };
  }

  const targetModel = normalizedModels[0];
  if (!targetModel) throw new Error("请先填写或选择一个模型 ID 再测试对话接口");
  const baseUrl = getProviderBaseUrl(apiUrl, protocol).replace(/\/+$/, "");
  const headers = buildProviderHeaders(protocol, apiKey, customHeaders);
  headers.set("Content-Type", "application/json");
  const endpoint = protocol === "anthropic-messages"
    ? `${baseUrl}/v1/messages`
    : protocol === "openai-responses"
      ? `${baseUrl}/responses`
      : `${baseUrl}/chat/completions`;
  const body = protocol === "anthropic-messages"
    ? { model: targetModel, max_tokens: 16, messages: [{ role: "user", content: "hi" }], stream: false }
    : protocol === "openai-responses"
      ? { model: targetModel, input: "hi", max_output_tokens: 16, stream: false }
      : { model: targetModel, messages: [{ role: "user", content: "hi" }], max_tokens: 16, stream: false };
  const timeoutSignal = AbortSignal.timeout(30000);
  const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  const response = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(body), signal: requestSignal, redirect: "error" });
  const rawText = await response.text();
  let payload: Record<string, unknown> | null = null;
  try { payload = JSON.parse(rawText) as Record<string, unknown>; } catch {}
  if (!response.ok) {
    const err = payload?.error as Record<string, unknown> | undefined;
    const msg = (typeof err?.message === "string" && err.message) || (typeof payload?.message === "string" && payload.message) || `HTTP ${response.status}`;
    throw new Error(t`对话探测失败（${targetModel}）：${msg}`);
  }
  return {
    ok: true,
    mode: "chat" as const,
    modelId: targetModel,
    latencyMs: Date.now() - startedAt,
    message: `模型 ${targetModel} 对话探测通过`,
  };
}
