import type { ImageRequest, MediaAsset } from "@toonflow/providers";
import { extractErrorMessage, gatewayFetch } from "@/utils/gateway/httpClient";
import { buildAuthHeaders, toMediaDataUrl } from "./shared";
import type { MediaProtocolAdapter } from "./types";

const sizeMap: Record<string, string> = {
  "1:1": "1024x1024",
  "3:2": "1536x1024",
  "16:9": "1536x1024",
  "2:3": "1024x1536",
  "9:16": "1024x1536",
};

export const openaiImagesAdapter: MediaProtocolAdapter = {
  id: "openai-images",
  label: "OpenAI 兼容图像 (/images/generations)",
  mediaType: "image",
  description: "标准 OpenAI / Seedream / Qwen-Image / FLUX 图像生成接口，支持比例与尺寸映射。",
  async generateImage(ctx, request: ImageRequest): Promise<MediaAsset[]> {
    const size = (request.ratio && sizeMap[request.ratio])
      || (request.size && /^\d+x\d+$/.test(request.size) ? request.size : "1024x1024");
    const body: Record<string, unknown> = {
      model: request.model,
      prompt: request.prompt,
      size,
      n: typeof request.n === "number" && request.n > 0 ? Math.min(Math.round(request.n), 4) : 1,
    };
    const refUrl = request.images?.[0] ? toMediaDataUrl(request.images[0], "image/png") : "";
    if (refUrl) body.image = refUrl;

    const { response } = await gatewayFetch(
      ctx.baseUrls,
      "/images/generations",
      {
        method: "POST",
        headers: buildAuthHeaders(ctx, true),
        body: JSON.stringify(body),
      },
      {
        timeoutMs: ctx.timeoutMs ?? 120_000,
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
      throw new Error(`生成图片失败：${extractErrorMessage(text, response.status, [ctx.apiKey])}`);
    }
    const items = Array.isArray(payload?.data) ? payload.data as Array<Record<string, unknown>> : [];
    const results: MediaAsset[] = [];
    for (const item of items) {
      if (typeof item?.b64_json === "string" && item.b64_json) {
        results.push({ mediaType: "image", type: "base64", data: item.b64_json, mimeType: "image/png" });
      } else if (typeof item?.url === "string" && item.url) {
        results.push({ mediaType: "image", type: "url", url: item.url });
      }
    }
    if (!results.length) throw new Error("未返回有效的图片结果");
    return results;
  },
};
