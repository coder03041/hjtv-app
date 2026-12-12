import type { AudioRequest, MediaAsset } from "@toonflow/providers";
import { extractErrorMessage, gatewayFetch } from "@/utils/gateway/httpClient";
import { buildAuthHeaders } from "./shared";
import type { MediaProtocolAdapter } from "./types";

const formatMimes: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  opus: "audio/opus",
  aac: "audio/aac",
  flac: "audio/flac",
  pcm: "audio/pcm",
};

export const openaiAudioAdapter: MediaProtocolAdapter = {
  id: "openai-audio",
  label: "OpenAI 兼容语音合成 (/audio/speech)",
  mediaType: "audio",
  description: "标准 OpenAI /v1/audio/speech 文本转语音接口，支持音色、语速与格式设置。",
  async generateAudio(ctx, request: AudioRequest): Promise<MediaAsset[]> {
    const input = ("text" in request && typeof request.text === "string" && request.text.trim())
      ? request.text
      : ("prompt" in request && typeof request.prompt === "string" ? request.prompt : "");
    if (!input.trim()) {
      throw new Error("请填写需要合成的音频文本");
    }
    const format = typeof request.format === "string" && formatMimes[request.format.toLowerCase()]
      ? request.format.toLowerCase()
      : "mp3";
    const body: Record<string, unknown> = {
      model: request.model,
      input,
      voice: typeof request.voice === "string" && request.voice.trim() ? request.voice.trim() : "alloy",
      response_format: format,
    };
    if (typeof request.speed === "number" && Number.isFinite(request.speed) && request.speed > 0) {
      body.speed = request.speed;
    }

    const { response } = await gatewayFetch(
      ctx.baseUrls,
      "/audio/speech",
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
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`语音合成失败：${extractErrorMessage(text, response.status, [ctx.apiKey])}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.byteLength) throw new Error("未返回有效的音频数据");
    const responseMime = (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase();
    const mimeAlias: Record<string, string> = {
      "audio/mp3": "audio/mpeg",
      "audio/x-wav": "audio/wav",
      "audio/wave": "audio/wav",
      "audio/x-flac": "audio/flac",
    };
    const mappedMime = mimeAlias[responseMime] ?? responseMime;
    const mimeType = mappedMime && mappedMime.startsWith("audio/")
      ? mappedMime
      : formatMimes[format] ?? "audio/mpeg";
    return [{ mediaType: "audio", type: "binary", data: bytes, mimeType }];
  },
};
