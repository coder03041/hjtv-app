import type { MediaInput } from "@toonflow/providers";
import type { MediaAdapterContext } from "./types";

export function buildAuthHeaders(ctx: MediaAdapterContext, jsonContentType = false): Record<string, string> {
  const headers: Record<string, string> = {
    ...(ctx.headers ?? {}),
  };
  if (jsonContentType && !Object.keys(headers).some(k => k.toLowerCase() === "content-type")) {
    headers["Content-Type"] = "application/json";
  }
  if (ctx.apiKey && !Object.keys(headers).some(k => k.toLowerCase() === "authorization")) {
    headers.Authorization = `Bearer ${ctx.apiKey}`;
  }
  return headers;
}

export function toMediaDataUrl(input: MediaInput | undefined, fallbackMime: string): string {
  if (!input || typeof input !== "object") return "";
  if (input.type === "url") return typeof input.url === "string" ? input.url.trim() : "";
  if (input.type === "base64" && typeof input.data === "string") {
    const data = input.data.trim();
    if (!data) return "";
    if (data.startsWith("data:")) return data;
    const mime = typeof input.mimeType === "string" && input.mimeType ? input.mimeType : fallbackMime;
    return `data:${mime};base64,${data}`;
  }
  if (input.type === "binary" && input.data && ArrayBuffer.isView(input.data)) {
    const mime = typeof input.mimeType === "string" && input.mimeType ? input.mimeType : fallbackMime;
    return `data:${mime};base64,${Buffer.from(input.data.buffer, input.data.byteOffset, input.data.byteLength).toString("base64")}`;
  }
  return "";
}

export async function waitWithSignal(ms: number, signal?: AbortSignal) {
  if (signal?.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error("生成已取消");
  }
  await new Promise<void>((resolve, reject) => {
    let onAbort: (() => void) | undefined;
    const timer = setTimeout(() => {
      if (signal && onAbort) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    if (signal) {
      onAbort = () => {
        clearTimeout(timer);
        reject(signal.reason instanceof Error ? signal.reason : new Error("生成已取消"));
      };
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

export function extractAsyncTaskId(payload: Record<string, unknown> | null): string {
  if (!payload) return "";
  const outerData = payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)
    ? payload.data as Record<string, unknown>
    : null;
  return [
    payload.id,
    payload.task_id,
    outerData?.id,
    outerData?.task_id,
    typeof payload.data === "string" ? payload.data : "",
  ].find((item): item is string => typeof item === "string" && item.trim().length > 0)?.trim() ?? "";
}

export function inspectAsyncVideoPayload(payload: Record<string, unknown> | null) {
  const outer = payload?.data && typeof payload.data === "object" && !Array.isArray(payload.data)
    ? payload.data as Record<string, unknown>
    : null;
  const inner = outer?.data && typeof outer.data === "object" && !Array.isArray(outer.data)
    ? outer.data as Record<string, unknown>
    : null;
  const statuses = [inner?.status, outer?.status, payload?.status]
    .map(item => (typeof item === "string" ? item.trim().toLowerCase() : ""))
    .filter(Boolean);
  const failedStates = new Set(["failed", "failure", "error", "rejected", "cancelled", "canceled", "expired"]);
  const succeededStates = new Set(["succeeded", "success", "completed", "done"]);

  if (statuses.some(item => failedStates.has(item))) {
    const innerErr = inner?.error as Record<string, unknown> | undefined;
    const outerErr = outer?.error as Record<string, unknown> | undefined;
    const topErr = payload?.error as Record<string, unknown> | undefined;
    const detail = [
      innerErr?.message,
      outerErr?.message,
      topErr?.message,
      outer?.fail_reason,
      payload?.fail_reason,
      innerErr?.code,
      outerErr?.code,
      topErr?.code,
      payload?.message,
    ].find((item): item is string => typeof item === "string" && item.trim().length > 0)
      || `任务状态为 ${statuses[0]}`;
    return { state: "failed" as const, error: detail.trim() };
  }

  if (statuses.some(item => succeededStates.has(item))) {
    const innerContent = inner?.content as Record<string, unknown> | undefined;
    const outerContent = outer?.content as Record<string, unknown> | undefined;
    const topContent = payload?.content as Record<string, unknown> | undefined;
    const videoUrl = [
      innerContent?.video_url,
      outerContent?.video_url,
      topContent?.video_url,
      outer?.result_url,
      payload?.result_url,
      inner?.result_url,
      inner?.video_url,
      outer?.video_url,
      payload?.video_url,
      inner?.url,
      outer?.url,
      payload?.url,
    ].find((item): item is string => typeof item === "string" && item.trim().length > 0);
    return { state: "succeeded" as const, videoUrl: videoUrl?.trim() ?? "" };
  }

  return { state: "pending" as const };
}
