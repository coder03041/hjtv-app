import type { AudioRequest, ImageRequest, Provider, ProviderTaskData, VideoRequest } from "@toonflow/providers";
import { buildCandidateBaseUrls } from "@/utils/gateway/httpClient";
import { openaiImagesAdapter } from "./openaiImages";
import { seedanceVideoAdapter } from "./seedanceVideo";
import { openaiVideosAdapter } from "./openaiVideos";
import { openaiAudioAdapter } from "./openaiAudio";
import type { MediaAdapterContext, MediaProtocolAdapter, MediaType } from "./types";

const adapters = new Map<string, MediaProtocolAdapter>();

export function registerMediaAdapter(adapter: MediaProtocolAdapter) {
  adapters.set(adapter.id, adapter);
}

registerMediaAdapter(openaiImagesAdapter);
registerMediaAdapter(seedanceVideoAdapter);
registerMediaAdapter(openaiVideosAdapter);
registerMediaAdapter(openaiAudioAdapter);

export function getMediaAdapter(id: string) {
  return adapters.get(id);
}

export function listMediaAdapters() {
  return [...adapters.values()].map(({ id, label, mediaType, description, supportsResume }) => ({
    id,
    label,
    mediaType,
    description,
    supportsResume: Boolean(supportsResume),
  }));
}

export interface ProtocolProviderDefinition {
  kind: "protocol";
  id: string;
  label: string;
  icon?: string;
  version?: string;
  readme?: string;
  modelsUrl?: string;
  connectionId?: string;
  defaultApiUrl?: string;
  fallbackUrls?: string[];
  timeoutMs?: number;
  maxRetries?: number;
  protocols: {
    image?: string;
    video?: string;
    audio?: string;
  };
  rules: Record<string, unknown>[];
  models: Array<{
    id: string;
    label: string;
    type: "text" | MediaType;
    rules?: Record<string, any>[];
    imageSizes?: string[];
    imageRatios?: string[];
    durationResolutionMap?: { duration: number[]; resolution: string[]; ratio?: string[] }[];
    voices?: { title: string; voice: string }[];
    [key: string]: any;
  }>;
}

export function inferMediaModelType(id: string, declaredType?: unknown): "image" | "video" | "audio" | "text" {
  if (declaredType === "image" || declaredType === "video" || declaredType === "audio" || declaredType === "text") {
    return declaredType;
  }
  const lower = id.toLowerCase();
  if (/(?:seedance|sora|veo|kling|vidu|runway|luma|hailuo|minimax-video|wanx?\d|wan-|cogvideo|mochi|pika|pixverse|happyhorse|video)/.test(lower)) {
    return "video";
  }
  if (/(?:^tts|[-_/]tts|speech|whisper|audio|suno|music|voice|cosyvoice|fish-speech)/.test(lower)) {
    return "audio";
  }
  if (/(?:seedream|flux|dall-e|gpt-image|kolors|hidream|qwen-image|imagen|ideogram|midjourney|sdxl|sd3|stable-diffusion|recraft|wanx-v|image)/.test(lower)) {
    return "image";
  }
  return "text";
}

export function buildDefaultMediaModel(item: {
  id: string;
  label?: string;
  type: "image" | "video" | "audio" | "text";
  modelInfo?: Record<string, unknown>;
}) {
  const id = item.id.trim();
  const label = (item.label ?? id).trim() || id;
  const info = item.modelInfo && typeof item.modelInfo === "object" ? item.modelInfo : {};
  if (item.type === "video") {
    return {
      mode: ["singleImage", "startEndRequired", "endFrameOptional", "startFrameOptional", "text"],
      // ACT: 新建自定义视频模型未声明能力时保守只给 480P/720P，避免向不支持 1080P 的 r2v 模型下发超限分辨率。
      durationResolutionMap: [{ duration: [5, 10, 15], resolution: ["480P", "720P"] }],
      audio: "optional" as const,
      ...info,
      id,
      label,
      type: "video" as const,
    };
  }
  if (item.type === "audio") {
    return {
      voices: [
        { title: "Alloy", voice: "alloy" },
        { title: "Echo", voice: "echo" },
        { title: "Fable", voice: "fable" },
        { title: "Onyx", voice: "onyx" },
        { title: "Nova", voice: "nova" },
        { title: "Shimmer", voice: "shimmer" },
      ],
      ...info,
      id,
      label,
      type: "audio" as const,
    };
  }
  if (item.type === "image") {
    return {
      mode: ["text", "singleImage"],
      imageSizes: ["1024x1024", "1536x1024", "1024x1536"],
      imageRatios: ["1:1", "3:2", "2:3", "16:9", "9:16"],
      ...info,
      id,
      label,
      type: "image" as const,
    };
  }
  return {
    ...info,
    id,
    label,
    type: "text" as const,
  };
}

export function compileProtocolProvider(
  definition: ProtocolProviderDefinition,
  config: Record<string, unknown>,
  signal: AbortSignal | undefined,
  fetcher: typeof fetch,
  saveTaskData?: (data: ProviderTaskData) => Promise<void>,
): Provider & { config: Record<string, unknown>; capabilities: { image: boolean; video: boolean; audio: boolean; resume: boolean } } {
  const imageAdapter = definition.protocols.image ? getMediaAdapter(definition.protocols.image) : undefined;
  const videoAdapter = definition.protocols.video ? getMediaAdapter(definition.protocols.video) : undefined;
  const audioAdapter = definition.protocols.audio ? getMediaAdapter(definition.protocols.audio) : undefined;

  function buildContext(): MediaAdapterContext {
    const rawKey = typeof config.apiKey === "string" ? config.apiKey.trim().replace(/^Bearer\s+/i, "").trim() : "";
    const primaryUrl = typeof config.apiUrl === "string" && config.apiUrl.trim()
      ? config.apiUrl.trim()
      : (definition.defaultApiUrl ?? "");
    const configFallbacks = Array.isArray(config.fallbackUrls)
      ? config.fallbackUrls.filter((u): u is string => typeof u === "string")
      : (definition.fallbackUrls ?? []);
    const baseUrls = buildCandidateBaseUrls(primaryUrl, configFallbacks);
    const headers = config.headers && typeof config.headers === "object" && !Array.isArray(config.headers)
      ? Object.fromEntries(Object.entries(config.headers).filter(([, v]) => typeof v === "string")) as Record<string, string>
      : undefined;
    if (!rawKey && !headers) {
      throw new Error("请先填写 API Key");
    }
    return {
      apiKey: rawKey,
      baseUrls,
      headers,
      timeoutMs: typeof config.timeoutMs === "number" ? config.timeoutMs : definition.timeoutMs,
      maxRetries: typeof config.maxRetries === "number" ? config.maxRetries : definition.maxRetries,
      signal,
      fetcher,
      saveTaskData,
      config,
    };
  }

  const resumeAdapters = [videoAdapter, imageAdapter, audioAdapter].filter(
    (adapter): adapter is MediaProtocolAdapter => Boolean(adapter?.resumeTask),
  );

  return {
    id: definition.id,
    label: definition.label,
    icon: definition.icon,
    version: definition.version,
    modelsUrl: definition.modelsUrl,
    readme: definition.readme,
    rules: definition.rules as unknown as Provider["rules"],
    models: definition.models as unknown as Provider["models"],
    config,
    capabilities: {
      image: Boolean(imageAdapter?.generateImage),
      video: Boolean(videoAdapter?.generateVideo),
      audio: Boolean(audioAdapter?.generateAudio),
      resume: resumeAdapters.length > 0,
    },
    ...(imageAdapter?.generateImage ? {
      async generateImage(this: { signal?: AbortSignal; tool?: { fetch?: typeof fetch }; saveTaskData?: (d: ProviderTaskData) => Promise<void> }, req: ImageRequest) {
        const ctx = buildContext();
        if (this.signal) ctx.signal = this.signal;
        if (this.tool?.fetch) ctx.fetcher = this.tool.fetch;
        if (this.saveTaskData) ctx.saveTaskData = this.saveTaskData;
        return imageAdapter.generateImage!(ctx, req);
      },
    } : {}),
    ...(videoAdapter?.generateVideo ? {
      async generateVideo(this: { signal?: AbortSignal; tool?: { fetch?: typeof fetch }; saveTaskData?: (d: ProviderTaskData) => Promise<void> }, req: VideoRequest) {
        const ctx = buildContext();
        if (this.signal) ctx.signal = this.signal;
        if (this.tool?.fetch) ctx.fetcher = this.tool.fetch;
        if (this.saveTaskData) ctx.saveTaskData = this.saveTaskData;
        return videoAdapter.generateVideo!(ctx, req);
      },
    } : {}),
    ...(audioAdapter?.generateAudio ? {
      async generateAudio(this: { signal?: AbortSignal; tool?: { fetch?: typeof fetch }; saveTaskData?: (d: ProviderTaskData) => Promise<void> }, req: AudioRequest) {
        const ctx = buildContext();
        if (this.signal) ctx.signal = this.signal;
        if (this.tool?.fetch) ctx.fetcher = this.tool.fetch;
        if (this.saveTaskData) ctx.saveTaskData = this.saveTaskData;
        return audioAdapter.generateAudio!(ctx, req);
      },
    } : {}),
    ...(resumeAdapters.length ? {
      async resumeTask(this: { signal?: AbortSignal; tool?: { fetch?: typeof fetch }; saveTaskData?: (d: ProviderTaskData) => Promise<void> }, data: ProviderTaskData) {
        const ctx = buildContext();
        if (this.signal) ctx.signal = this.signal;
        if (this.tool?.fetch) ctx.fetcher = this.tool.fetch;
        if (this.saveTaskData) ctx.saveTaskData = this.saveTaskData;
        const kind = typeof data?.kind === "string" ? data.kind : "";
        const target = resumeAdapters.find(adapter => adapter.id === kind) ?? resumeAdapters[0]!;
        return target.resumeTask!(ctx, data);
      },
    } : {}),
  };
}
