import type { MediaAsset, ProviderTaskData, VideoRequest } from "@toonflow/providers";
import { extractErrorMessage, gatewayFetch } from "@/utils/gateway/httpClient";
import { buildAuthHeaders, extractAsyncTaskId, inspectAsyncVideoPayload, toMediaDataUrl, waitWithSignal } from "./shared";
import type { MediaAdapterContext, MediaProtocolAdapter } from "./types";

function buildSeedanceContent(request: VideoRequest) {
  const content: Array<Record<string, unknown>> = [];
  if (typeof request.prompt === "string" && request.prompt.trim()) {
    content.push({ type: "text", text: request.prompt });
  }
  const firstFrameUrl = toMediaDataUrl(request.firstFrame, "image/png");
  if (firstFrameUrl) content.push({ type: "image_url", image_url: { url: firstFrameUrl }, role: "first_frame" });
  const lastFrameUrl = toMediaDataUrl(request.lastFrame, "image/png");
  if (lastFrameUrl) content.push({ type: "image_url", image_url: { url: lastFrameUrl }, role: "last_frame" });
  for (const img of request.images ?? []) {
    const url = toMediaDataUrl(img, "image/png");
    if (url) content.push({ type: "image_url", image_url: { url }, role: "reference_image" });
  }
  for (const vid of request.videos ?? []) {
    const url = toMediaDataUrl(vid, "video/mp4");
    if (url) content.push({ type: "video_url", video_url: { url }, role: "reference_video" });
  }
  for (const aud of request.audios ?? []) {
    const url = toMediaDataUrl(aud, "audio/mpeg");
    if (url) content.push({ type: "audio_url", audio_url: { url }, role: "reference_audio" });
  }
  return content;
}

async function pollSeedanceTask(ctx: MediaAdapterContext, taskId: string): Promise<MediaAsset[]> {
  const deadline = Date.now() + 900_000;
  let interval = 3000;
  let transientErrors = 0;

  while (Date.now() < deadline) {
    ctx.signal?.throwIfAborted();
    let response: Response;
    try {
      const res = await gatewayFetch(
        ctx.baseUrls,
        `/video/tasks/${encodeURIComponent(taskId)}`,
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

export const seedanceVideoAdapter: MediaProtocolAdapter = {
  id: "seedance-video",
  label: "Seedance 异步视频 (/video/tasks)",
  mediaType: "video",
  description: "豆包 Seedance / 火山方舟 / New-API 异步视频任务协议，支持首尾帧、参考图音视频与断点恢复。",
  supportsResume: true,
  async generateVideo(ctx, request: VideoRequest): Promise<MediaAsset[]> {
    const content = buildSeedanceContent(request);
    if (!content.length) {
      throw Object.assign(new Error("视频生成缺少提示词或参考素材"), { code: "MEDIA_TASK_FAILED" });
    }
    const body: Record<string, unknown> = { model: request.model, content };
    if (typeof request.ratio === "string" && request.ratio.trim()) body.ratio = request.ratio.trim();
    if (typeof request.duration === "number" && Number.isFinite(request.duration) && request.duration > 0) {
      body.duration = Math.round(request.duration);
    }
    if (typeof request.resolution === "string" && request.resolution.trim()) {
      body.resolution = request.resolution.trim().toLowerCase();
    }
    if (typeof request.generateAudio === "boolean") body.generate_audio = request.generateAudio;
    if (typeof request.watermark === "boolean") body.watermark = request.watermark;

    const { response } = await gatewayFetch(
      ctx.baseUrls,
      "/video/tasks",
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
    const taskId = extractAsyncTaskId(payload);
    if (!taskId) {
      throw new Error(extractErrorMessage(text, response.status, [ctx.apiKey]) || "创建视频任务未返回任务 ID");
    }
    if (ctx.saveTaskData) {
      await ctx.saveTaskData({ kind: "seedance-video", taskId, model: request.model });
    }
    return pollSeedanceTask(ctx, taskId);
  },
  async resumeTask(ctx, data: ProviderTaskData): Promise<MediaAsset[]> {
    const taskId = typeof data?.taskId === "string" ? data.taskId.trim() : "";
    if (!taskId) {
      throw Object.assign(new Error("缺少视频任务 ID，无法恢复任务"), { code: "MEDIA_TASK_FAILED" });
    }
    return pollSeedanceTask(ctx, taskId);
  },
};
