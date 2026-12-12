export type MediaProviderModel = {
  id: string;
  label: string;
  type: "text" | "image" | "video" | "audio";
  [key: string]: unknown;
};

export type MediaProvider = {
  fileName: string;
  id: string;
  label: string;
  icon?: string;
  version?: string;
  readme?: string;
  modelsUrl?: string;
  kind?: "protocol" | "script";
  protocols?: {
    image?: string;
    video?: string;
    audio?: string;
  };
  connectionId?: string;
  defaultApiUrl?: string;
  fallbackUrls?: string[];
  timeoutMs?: number;
  maxRetries?: number;
  rules?: Record<string, unknown>[];
  models: MediaProviderModel[];
  capabilities?: {
    image: boolean;
    video: boolean;
    audio: boolean;
    resume: boolean;
  };
  revision: string;
  loadError?: string;
};
