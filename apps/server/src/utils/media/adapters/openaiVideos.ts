import type { MediaAsset, ProviderTaskData, VideoRequest } from "@toonflow/providers";
import { extractErrorMessage, gatewayFetch } from "@/utils/gateway/httpClient";
import { buildAuthHeaders, extractAsyncTaskId, inspectAsyncVideoPayload, toMediaDataUrl, waitWithSignal } from "./shared";
import type { MediaAdapterContext, MediaProtocolAdapter } from "./types";

function resolveDimensions(resolution?: string, ratio?: string): { width?: number; height?: number } {
  const res = (resolution ?? "").toLowerCase();
  const base = res.includes("1080") ? 1080 : res.includes("480") ? 480 : res.includes("720") ? 720 : 0;
  if (!base) return {};
  const parts = (ratio ?? "16:9").split(":").map(Number);
  const rw = parts[0] && parts[1] ? parts[0] : 16;
  const rh = parts[0] && parts[1] ? parts[1] : 9;
  if (rw >= rh) {
    return { height: base, width: Math.round((base * rw) / rh / 2) * 2 };
  }
  return { width: base, height: Math.round((base * rh) / rw / 2) * 2 };
}

async function pollGenericVideo(ctx: MediaAdapterContext, taskId: string): Promise<MediaAsset[]> {
  const deadline = Date.now() + 900_000;
  let interval = 3000;
  let transientErrors = 0;

  while (Date.now() < deadline) {
    ctx.signal?.throwIfAborted();
    let response: Response;
    try {
      const res = await gatewayFetch(
        ctx.baseUrls,
        `/video/generations/${encodeURIComponent(taskId)}`,
        { method: "GET", headers: buildAuthHeaders(ctx, false) },
        {
          timeoutMs: ctx.timeoutMs ?? 30_000,
          maxRetries: ctx.maxRetries ?? 2,
          idempotent: true,
          signal: ctx.signal,
          fetcher: ctx.fetcher,
        },
      );
      response = res.response;
    } catch (error) {
      if (ctx.signal?.aborted) throw error;
      if (++transientErrors >= 5) {
        throw new Error(`查询视频任务失败：${error instanceof Error ? error.message : String(error)}`);
      }
      await waitWithSignal(interval, ctx.signal);
      interval = Math.min(Math.round(interval * 1.5), 15000);
      continue;
    }

    const text = await response.text();
    let payload: Record<string, unknown> | null = null;
    try { payload = JSON.parse(text) as Record<string, unknown>; } catch {}

    if (!response.ok) {
      if ((response.status === 429 || response.status >= 500) && ++transientErrors < 5) {
        await waitWithSignal(interval, ctx.signal);
        interval = Math.min(Math.round(interval * 1.5), 15000);
        continue;
      }
      throw new Error(`查询视频任务失败：${extractErrorMessage(text, response.status, [ctx.apiKey])}`);
    }

    transientErrors = 0;
    const status = inspectAsyncVideoPayload(payload);
    if (status.state === "failed") {
      throw Object.assign(new Error(`生成视频失败：${status.error}`), { code: "MEDIA_TASK_FAILED" });
    }
    if (status.state === "succeeded") {
      if (status.videoUrl) return [{ mediaType: "video", type: "url", url: status.videoUrl }];
      throw Object.assign(new Error("视频生成完成但未返回视频地址"), { code: "MEDIA_TASK_FAILED" });
    }

    await waitWithSignal(interval, ctx.signal);
    interval = Math.min(Math.round(interval * 1.5), 15000);
  }
  throw new Error("等待视频生成超时（超过 15 分钟），请到供应商控制台核对任务状态");
}

export const openaiVideosAdapter: MediaProtocolAdapter = {
  id: "openai-videos",
  label: "通用视频生成 (/video/generations)",
  mediaType: "video",
  description: "通用 OpenAI 风格异步视频接口（Wan / HiDream / Sora 等 /v1/video/generations 兼容网关）。",
  supportsResume: true,
  async generateVideo(ctx, request: VideoRequest): Promise<MediaAsset[]> {
    const body: Record<string, unknown> = {
      model: request.model,
      prompt: request.prompt,
    };
    const refImg = toMediaDataUrl(request.firstFrame ?? request.images?.[0], "image/png");
    if (refImg) body.image = refImg;
    if (typeof request.duration === "number" && Number.isFinite(request.duration) && request.duration > 0) {
      body.duration = Math.round(request.duration);
    }
    const dims = resolveDimensions(request.resolution, request.ratio);
    if (dims.width && dims.height) {
      body.width = dims.width;
      body.height = dims.height;
    }

    const { response } = await gatewayFetch(
      ctx.baseUrls,
      "/video/generations",
      {
        method: "POST",
        headers: buildAuthHeaders(ctx, true),
        body: JSON.stringify(body),
      },
      {
        timeoutMs: ctx.timeoutMs ?? 60_000,
        maxRetries: 0,
        idempotent: false,
        signal: ctx.signal,
        fetcher: ctx.fetcher,
      },
    );
    const text = await response.text();
    let payload: Record<string, unknown> | null = null;
    try { payload = JSON.parse(text) as Record<string, unknown>; } catch {}
    if (!response.ok) {
      throw new Error(`创建视频任务失败：${extractErrorMessage(text, response.status, [ctx.apiKey])}`);
    }
    const immediateUrl = inspectAsyncVideoPayload(payload);
    if (immediateUrl.state === "succeeded" && immediateUrl.videoUrl) {
      return [{ mediaType: "video", type: "url", url: immediateUrl.videoUrl }];
    }
    const taskId = extractAsyncTaskId(payload);
    if (!taskId) {
      throw new Error(extractErrorMessage(text, response.status, [ctx.apiKey]) || "创建视频任务未返回任务 ID");
    }
    if (ctx.saveTaskData) {
      await ctx.saveTaskData({ kind: "openai-videos", taskId, model: request.model });
    }
    return pollGenericVideo(ctx, taskId);
  },
  async resumeTask(ctx, data: ProviderTaskData): Promise<MediaAsset[]> {
    const taskId = typeof data?.taskId === "string" ? data.taskId.trim() : "";
    if (!taskId) {
      throw Object.assign(new Error("缺少视频任务 ID，无法恢复任务"), { code: "MEDIA_TASK_FAILED" });
    }
    return pollGenericVideo(ctx, taskId);
  },
};
