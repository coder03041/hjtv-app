import type { AudioRequest, ImageRequest, MediaAsset, ProviderTaskData, VideoRequest } from "@toonflow/providers";

export type MediaType = "image" | "video" | "audio";

export interface MediaAdapterContext {
  apiKey: string;
  baseUrls: string[];
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxRetries?: number;
  signal?: AbortSignal;
  fetcher: typeof fetch;
  saveTaskData?: (data: ProviderTaskData) => Promise<void>;
  config: Record<string, unknown>;
}

export interface MediaProtocolAdapter {
  id: string;
  label: string;
  mediaType: MediaType;
  description: string;
  supportsResume?: boolean;
  generateImage?: (ctx: MediaAdapterContext, request: ImageRequest) => Promise<MediaAsset[]>;
  generateVideo?: (ctx: MediaAdapterContext, request: VideoRequest) => Promise<MediaAsset[]>;
  generateAudio?: (ctx: MediaAdapterContext, request: AudioRequest) => Promise<MediaAsset[]>;
  resumeTask?: (ctx: MediaAdapterContext, data: ProviderTaskData) => Promise<MediaAsset[]>;
}
