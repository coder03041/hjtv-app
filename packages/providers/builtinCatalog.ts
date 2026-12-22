export type BuiltinVendorKind = "language" | "media";

export interface BuiltinVendor {
  id: string;
  name: string;
  description: string;
  updateTime: number;
  version?: string;
}

export interface BuiltinLanguageModel {
  id: string;
  label: string;
  contextWindow?: number;
  maxOutputTokens?: number;
}

export interface BuiltinLanguagePreset extends BuiltinVendor {
  label: string;
  apiUrl: string;
  apiKey: string;
  protocol: "openai-completions" | "openai-responses" | "anthropic-messages";
  headers?: Record<string, string>;
  models: BuiltinLanguageModel[];
  readme?: string;
  rules?: Record<string, unknown>[];
  maxRequestImageBytes?: number;
  maxRequestBytes?: number;
}

export interface BuiltinMediaProviderData {
  fileName: string;
  id: string;
  label: string;
  version: string;
  readme: string;
  rules: Record<string, unknown>[];
  models: Array<{
    id: string;
    label: string;
    type: "text" | "image" | "video" | "audio";
    [key: string]: unknown;
  }>;
  capabilities: {
    image: boolean;
    video: boolean;
    audio: boolean;
    resume: boolean;
  };
  revision: string;
  loadError: string;
}

export interface BuiltinMediaPreset extends BuiltinVendor {
  provider: BuiltinMediaProviderData;
  source: string;
}

const localPresetUpdatedAt = 1796875200000;

export const localLanguagePresets: BuiltinLanguagePreset[] = [
  {
    id: "hf-model",
    name: "汇境默认 (hf-model)",
    label: "hf-model",
    description: "默认推荐 OpenAI 兼容模型接口（https://token.ai-hf.cn/v1）",
    updateTime: localPresetUpdatedAt,
    version: "1.0.0",
    apiUrl: "https://token.ai-hf.cn/v1",
    apiKey: "",
    protocol: "openai-completions",
    models: [
      { id: "Deepseek-V4.1-Flash-1017", label: "Deepseek-V4.1-Flash-1017" },
      { id: "Qwen4-Max", label: "Qwen4-Max" },
      { id: "qwen3.8-omni-flash", label: "qwen3.8-omni-flash" },
      { id: "Deepseek-V4.1-Flash", label: "Deepseek-V4.1-Flash" },
    ],
    readme: "默认接口地址：`https://token.ai-hf.cn/v1`（协议：`openai-completions`）。\n\n已预置默认模型列表，填写 API Key 后即可添加；如需配置其他厂商，可在左侧直接切换。",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    label: "DeepSeek",
    description: "DeepSeek 官方开放平台接口",
    updateTime: localPresetUpdatedAt,
    version: "1.0.0",
    apiUrl: "https://api.deepseek.com/v1",
    apiKey: "",
    protocol: "openai-completions",
    models: [],
    readme: "接口地址：`https://api.deepseek.com/v1`。填写 DeepSeek API Key 后将自动拉取可用模型列表。",
  },
  {
    id: "openai",
    name: "OpenAI",
    label: "OpenAI",
    description: "OpenAI 官方 Responses / Chat 接口",
    updateTime: localPresetUpdatedAt,
    version: "1.0.0",
    apiUrl: "https://api.openai.com/v1",
    apiKey: "",
    protocol: "openai-responses",
    models: [],
    readme: "接口地址：`https://api.openai.com/v1`（协议：`openai-responses`）。填写 OpenAI API Key 后将自动拉取模型列表。",
  },
  {
    id: "anthropic",
    name: "Anthropic (Claude)",
    label: "Anthropic",
    description: "Anthropic Claude Messages 官方接口",
    updateTime: localPresetUpdatedAt,
    version: "1.0.0",
    apiUrl: "https://api.anthropic.com",
    apiKey: "",
    protocol: "anthropic-messages",
    models: [],
    readme: "接口地址：`https://api.anthropic.com`（协议：`anthropic-messages`）。填写 Anthropic API Key 后将自动拉取模型列表。",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    label: "Google Gemini",
    description: "Google Gemini OpenAI 兼容接口",
    updateTime: localPresetUpdatedAt,
    version: "1.0.0",
    apiUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiKey: "",
    protocol: "openai-completions",
    models: [],
    readme: "接口地址：`https://generativelanguage.googleapis.com/v1beta/openai`。填写 Gemini API Key 后将自动拉取模型列表。",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    label: "OpenRouter",
    description: "OpenRouter 多模型统一聚合网关",
    updateTime: localPresetUpdatedAt,
    version: "1.0.0",
    apiUrl: "https://openrouter.ai/api/v1",
    apiKey: "",
    protocol: "openai-completions",
    models: [],
    readme: "接口地址：`https://openrouter.ai/api/v1`。填写 OpenRouter API Key 后将自动拉取可用模型列表。",
  },
  {
    id: "siliconflow",
    name: "硅基流动 (SiliconFlow)",
    label: "硅基流动",
    description: "SiliconFlow 云端推理 API",
    updateTime: localPresetUpdatedAt,
    version: "1.0.0",
    apiUrl: "https://api.siliconflow.cn/v1",
    apiKey: "",
    protocol: "openai-completions",
    models: [],
    readme: "接口地址：`https://api.siliconflow.cn/v1`。填写 SiliconFlow API Key 后将自动拉取可用模型列表。",
  },
  {
    id: "alibaba",
    name: "阿里云百炼 (Qwen)",
    label: "阿里云百炼",
    description: "阿里云百炼 DashScope 兼容接口",
    updateTime: localPresetUpdatedAt,
    version: "1.0.0",
    apiUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    apiKey: "",
    protocol: "openai-completions",
    models: [],
    readme: "接口地址：`https://dashscope.aliyuncs.com/compatible-mode/v1`。填写百炼 API Key 后将自动拉取可用模型列表。",
  },
  {
    id: "bytedance",
    name: "火山方舟 (豆包)",
    label: "火山方舟",
    description: "字节跳动火山方舟 Ark 推理接口",
    updateTime: localPresetUpdatedAt,
    version: "1.0.0",
    apiUrl: "https://ark.cn-beijing.volces.com/api/v3",
    apiKey: "",
    protocol: "openai-completions",
    models: [],
    readme: "接口地址：`https://ark.cn-beijing.volces.com/api/v3`。填写方舟 API Key 后将自动拉取可用模型列表。",
  },
  {
    id: "kimi",
    name: "月之暗面 (Kimi)",
    label: "Kimi",
    description: "Moonshot AI 开放平台接口",
    updateTime: localPresetUpdatedAt,
    version: "1.0.0",
    apiUrl: "https://api.moonshot.cn/v1",
    apiKey: "",
    protocol: "openai-completions",
    models: [],
    readme: "接口地址：`https://api.moonshot.cn/v1`。填写 Moonshot API Key 后将自动拉取可用模型列表。",
  },
  {
    id: "chatglm",
    name: "智谱 AI (GLM)",
    label: "智谱 AI",
    description: "智谱开放平台大模型接口",
    updateTime: localPresetUpdatedAt,
    version: "1.0.0",
    apiUrl: "https://open.bigmodel.cn/api/paas/v4",
    apiKey: "",
    protocol: "openai-completions",
    models: [],
    readme: "接口地址：`https://open.bigmodel.cn/api/paas/v4`。填写智谱 API Key 后将自动拉取可用模型列表。",
  },
];

function buildSeedanceVideoBlock(defaultBaseLiteral: string) {
  return `function readProviderAuth(config: Record<string, unknown>) {
  const apiKey = typeof config?.apiKey === "string" ? config.apiKey.trim() : "";
  if (!apiKey) throw new Error("请先填写 API Key");
  const rawUrl = typeof config?.apiUrl === "string" && config.apiUrl.trim() ? config.apiUrl.trim() : ${defaultBaseLiteral};
  return { apiKey, baseUrl: rawUrl.replace(/\\/+$/, "") };
}

function toMediaUrl(input: unknown, fallbackMime: string) {
  if (!input || typeof input !== "object") return "";
  const item = input as Record<string, unknown>;
  if (item.type === "url") return typeof item.url === "string" ? item.url.trim() : "";
  if (item.type === "base64" && typeof item.data === "string") {
    const data = item.data.trim();
    if (!data) return "";
    if (data.startsWith("data:")) return data;
    const mime = typeof item.mimeType === "string" && item.mimeType ? item.mimeType : fallbackMime;
    return \`data:\${mime};base64,\${data}\`;
  }
  if (item.type === "binary" && item.data && ArrayBuffer.isView(item.data)) {
    const mime = typeof item.mimeType === "string" && item.mimeType ? item.mimeType : fallbackMime;
    return \`data:\${mime};base64,\${Buffer.from(item.data.buffer, item.data.byteOffset, item.data.byteLength).toString("base64")}\`;
  }
  return "";
}

function buildSeedanceContent(request: Record<string, unknown>) {
  const content: Array<Record<string, unknown>> = [];
  if (typeof request.prompt === "string" && request.prompt.trim()) {
    content.push({ type: "text", text: request.prompt });
  }
  const firstFrameUrl = toMediaUrl(request.firstFrame, "image/png");
  if (firstFrameUrl) {
    content.push({ type: "image_url", image_url: { url: firstFrameUrl }, role: "first_frame" });
  }
  const lastFrameUrl = toMediaUrl(request.lastFrame, "image/png");
  if (lastFrameUrl) {
    content.push({ type: "image_url", image_url: { url: lastFrameUrl }, role: "last_frame" });
  }
  if (Array.isArray(request.images)) {
    for (const img of request.images) {
      const url = toMediaUrl(img, "image/png");
      if (url) content.push({ type: "image_url", image_url: { url }, role: "reference_image" });
    }
  }
  if (Array.isArray(request.videos)) {
    for (const vid of request.videos) {
      const url = toMediaUrl(vid, "video/mp4");
      if (url) content.push({ type: "video_url", video_url: { url }, role: "reference_video" });
    }
  }
  if (Array.isArray(request.audios)) {
    for (const aud of request.audios) {
      const url = toMediaUrl(aud, "audio/mpeg");
      if (url) content.push({ type: "audio_url", audio_url: { url }, role: "reference_audio" });
    }
  }
  return content;
}

async function waitWithSignal(ms: number, signal?: AbortSignal) {
  if (signal?.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error("生成已取消");
  }
  await new Promise<void>((resolve, reject) => {
    let onAbort: (() => void) | null = null;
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

async function pollSeedanceVideoTask(
  ctx: { signal?: AbortSignal; tool: { fetch: typeof fetch; errorMessage: (v: unknown) => string } },
  params: { apiKey: string; baseUrl: string; taskId: string },
) {
  const deadline = Date.now() + 900_000;
  let interval = 3000;
  let transientErrors = 0;

  while (Date.now() < deadline) {
    if (ctx.signal?.aborted) {
      throw ctx.signal.reason instanceof Error ? ctx.signal.reason : new Error("生成已取消");
    }
    let response: Response;
    try {
      response = await ctx.tool.fetch(\`\${params.baseUrl}/video/tasks/\${encodeURIComponent(params.taskId)}\`, {
        method: "GET",
        headers: {
          Authorization: \`Bearer \${params.apiKey}\`,
        },
        signal: ctx.signal,
      });
    } catch (error) {
      if (ctx.signal?.aborted) throw error;
      if (++transientErrors >= 5) {
        throw new Error(\`查询视频任务失败：\${ctx.tool.errorMessage(error) || "网络异常"}\`);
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
      const errObj = payload?.error as Record<string, unknown> | undefined;
      const msg = (typeof errObj?.message === "string" && errObj.message)
        || ctx.tool.errorMessage(text)
        || \`HTTP \${response.status}\`;
      throw new Error(\`查询视频任务失败：\${msg}\`);
    }

    transientErrors = 0;
    const outer = payload?.data && typeof payload.data === "object" && !Array.isArray(payload.data)
      ? (payload.data as Record<string, unknown>)
      : null;
    const inner = outer?.data && typeof outer.data === "object" && !Array.isArray(outer.data)
      ? (outer.data as Record<string, unknown>)
      : null;
    const statuses = [inner?.status, outer?.status, payload?.status]
      .map((item) => (typeof item === "string" ? item.trim().toLowerCase() : ""))
      .filter(Boolean);
    const failedStates = new Set(["failed", "failure", "error", "rejected", "cancelled", "canceled", "expired"]);
    const succeededStates = new Set(["succeeded", "success", "completed", "done"]);

    if (statuses.some((item) => failedStates.has(item))) {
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
        || \`任务状态为 \${statuses[0]}\`;
      throw Object.assign(new Error(\`生成视频失败：\${detail.trim()}\`), { code: "MEDIA_TASK_FAILED" });
    }

    if (statuses.some((item) => succeededStates.has(item))) {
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
      if (videoUrl) {
        return [{ mediaType: "video" as const, type: "url" as const, url: videoUrl.trim() }];
      }
      throw Object.assign(new Error("视频生成完成但未返回视频地址"), { code: "MEDIA_TASK_FAILED" });
    }

    await waitWithSignal(interval, ctx.signal);
    interval = Math.min(Math.round(interval * 1.5), 15000);
  }

  throw new Error("等待视频生成超时（超过 15 分钟），请到供应商控制台核对任务状态");
}\n\n`;
}

function buildOpenAiCompatibleMediaPreset(config: {
  id: string;
  label: string;
  apiUrl: string;
  readme: string;
  editableApiUrl?: boolean;
  supportsSeedanceVideo?: boolean;
  disableWatermark?: boolean;
  models: Array<{ id: string; label: string; imageSizes: string[]; imageRatios: string[] }>;
  videoModels?: BuiltinMediaProviderData["models"];
  audioModels?: BuiltinMediaProviderData["models"];
}) {
  const rules: Record<string, unknown>[] = [
    ...(config.editableApiUrl ? [{
      type: "input",
      field: "apiUrl",
      title: "API 地址",
      value: config.apiUrl,
      props: { placeholder: config.apiUrl },
      validate: [{ required: true, message: "请填写 API 地址", trigger: "blur" }],
    }] : []),
    {
      type: "input",
      field: "apiKey",
      title: "API Key",
      value: "",
      props: { type: "password", showPassword: true, autocomplete: "off" },
      validate: [{ required: true, message: "请填写 API Key", trigger: "blur" }],
    },
  ];
  const modelsLiteral: BuiltinMediaProviderData["models"] = [
    ...config.models.map(item => ({
      id: item.id,
      label: item.label,
      type: "image" as const,
      mode: ["text", "singleImage"],
      imageSizes: item.imageSizes,
      imageRatios: item.imageRatios,
    })),
    ...(config.videoModels ?? []),
    ...(config.audioModels ?? []),
  ];
  const defaultBaseLiteral = JSON.stringify(config.apiUrl);
  const videoHelpers = config.supportsSeedanceVideo ? buildSeedanceVideoBlock(defaultBaseLiteral) : "";
  const videoMethods = config.supportsSeedanceVideo ? `,
  async generateVideo(request) {
    const { apiKey, baseUrl } = readProviderAuth(this.config);
    const content = buildSeedanceContent(request);
    if (!content.length) {
      throw Object.assign(new Error("视频生成缺少提示词或参考素材"), { code: "MEDIA_TASK_FAILED" });
    }
    const body = {
      model: request.model,
      content,
    };
    if (typeof request.ratio === "string" && request.ratio.trim()) {
      body.ratio = request.ratio.trim();
    }
    if (typeof request.duration === "number" && Number.isFinite(request.duration) && request.duration > 0) {
      body.duration = Math.round(request.duration);
    }
    if (typeof request.resolution === "string" && request.resolution.trim()) {
      body.resolution = request.resolution.trim().toLowerCase();
    }
    if (typeof request.generateAudio === "boolean") {
      body.generate_audio = request.generateAudio;
    }
    body.watermark = request.watermark === true;
    const response = await this.tool.fetch(\`\${baseUrl}/video/tasks\`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: \`Bearer \${apiKey}\`,
      },
      body: JSON.stringify(body),
      signal: this.signal,
    });
    const text = await response.text();
    let payload = null;
    try { payload = JSON.parse(text); } catch {}
    if (!response.ok) {
      const message = (payload && payload.error && typeof payload.error.message === "string" && payload.error.message)
        || this.tool.errorMessage(text)
        || \`HTTP \${response.status}\`;
      throw new Error(\`创建视频任务失败：\${message}\`);
    }
    const outerData = payload && payload.data && typeof payload.data === "object" ? payload.data : null;
    const taskId = [
      payload && payload.id,
      payload && payload.task_id,
      outerData && outerData.id,
      outerData && outerData.task_id,
      payload && typeof payload.data === "string" ? payload.data : "",
    ].find((item) => typeof item === "string" && item.trim().length > 0)?.trim() || "";
    if (!taskId) {
      const msg = (payload && typeof payload.message === "string" && payload.message.trim()) || "创建视频任务未返回任务 ID";
      throw new Error(msg);
    }
    if (typeof this.saveTaskData === "function") {
      await this.saveTaskData({
        kind: "seedance_video",
        taskId,
        model: request.model,
      });
    }
    return pollSeedanceVideoTask(this, { apiKey, baseUrl, taskId });
  },
  async resumeTask(data) {
    const taskId = data && typeof data.taskId === "string" ? data.taskId.trim() : "";
    if (!taskId) {
      throw Object.assign(new Error("缺少视频任务 ID，无法恢复任务"), { code: "MEDIA_TASK_FAILED" });
    }
    const { apiKey, baseUrl } = readProviderAuth(this.config);
    return pollSeedanceVideoTask(this, { apiKey, baseUrl, taskId });
  }` : "";
  const source = `${videoHelpers}export default {
  id: ${JSON.stringify(config.id)},
  label: ${JSON.stringify(config.label)},
  version: "2.0.0",
  readme: ${JSON.stringify(config.readme)},
  rules: ${JSON.stringify(rules, null, 2)},
  models: ${JSON.stringify(modelsLiteral, null, 2)},
  async generateImage(request) {
    const apiKey = typeof this.config.apiKey === "string" ? this.config.apiKey.trim() : "";
    if (!apiKey) throw new Error("请先填写 API Key");
    const rawUrl = typeof this.config.apiUrl === "string" && this.config.apiUrl.trim() ? this.config.apiUrl.trim() : ${defaultBaseLiteral};
    const baseUrl = rawUrl.replace(/\\/+$/, "");
    const sizeMap = {
      "1:1": "1024x1024",
      "3:2": "1536x1024",
      "16:9": "1536x1024",
      "2:3": "1024x1536",
      "9:16": "1024x1536",
    };
    const size = (request.ratio && sizeMap[request.ratio]) || (request.size && /^\\d+x\\d+$/.test(request.size) ? request.size : "1024x1024");
    const response = await this.tool.fetch(\`\${baseUrl}/images/generations\`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: \`Bearer \${apiKey}\`,
      },
      body: JSON.stringify({
        model: request.model,
        prompt: request.prompt,
        size,
        n: 1,${config.disableWatermark ? "\n        watermark: false," : ""}
      }),
      signal: this.signal,
    });
    const text = await response.text();
    let payload = null;
    try { payload = JSON.parse(text); } catch {}
    if (!response.ok) {
      const message = (payload && payload.error && typeof payload.error.message === "string" && payload.error.message)
        || this.tool.errorMessage(text)
        || \`HTTP \${response.status}\`;
      throw new Error(\`生成图片失败：\${message}\`);
    }
    const item = payload && Array.isArray(payload.data) ? payload.data[0] : null;
    if (item && typeof item.b64_json === "string" && item.b64_json) {
      return [{ mediaType: "image", type: "base64", data: item.b64_json, mimeType: "image/png" }];
    }
    if (item && typeof item.url === "string" && item.url) {
      return [{ mediaType: "image", type: "url", url: item.url }];
    }
    throw new Error("未返回有效的图片结果");
  },
  async generateAudio(request) {
    const apiKey = typeof this.config.apiKey === "string" ? this.config.apiKey.trim() : "";
    if (!apiKey) throw new Error("请先填写 API Key");
    const rawUrl = typeof this.config.apiUrl === "string" && this.config.apiUrl.trim() ? this.config.apiUrl.trim() : ${defaultBaseLiteral};
    const baseUrl = rawUrl.replace(/\\/+$/, "");
    const input = (typeof request.text === "string" && request.text.trim())
      ? request.text.trim()
      : (typeof request.prompt === "string" ? request.prompt.trim() : "");
    if (!input) throw new Error("请填写需要合成的配音文本");
    const formatMimes = { mp3: "audio/mpeg", wav: "audio/wav", opus: "audio/opus", aac: "audio/aac", flac: "audio/flac", pcm: "audio/pcm" };
    const requestedFormat = typeof request.format === "string" ? request.format.trim().toLowerCase() : "";
    const format = requestedFormat && formatMimes[requestedFormat] ? requestedFormat : "wav";
    const body = {
      model: request.model,
      input,
      voice: typeof request.voice === "string" && request.voice.trim() ? request.voice.trim() : "Cherry",
      response_format: format,
    };
    if (typeof request.speed === "number" && Number.isFinite(request.speed) && request.speed > 0) body.speed = request.speed;
    const response = await this.tool.fetch(\`\${baseUrl}/audio/speech\`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: \`Bearer \${apiKey}\` },
      body: JSON.stringify(body),
      signal: this.signal,
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(\`语音合成失败：\${this.tool.errorMessage(text) || \`HTTP \${response.status}\`}\`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.byteLength) throw new Error("未返回有效的音频数据");
    const responseMime = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const mimeAlias = { "audio/mp3": "audio/mpeg", "audio/x-wav": "audio/wav", "audio/wave": "audio/wav", "audio/x-flac": "audio/flac" };
    let mimeType = (responseMime && responseMime.startsWith("audio/") ? (mimeAlias[responseMime] ?? responseMime) : formatMimes[format]) || "audio/mpeg";
    if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45) mimeType = "audio/wav";
    return [{ mediaType: "audio", type: "binary", data: bytes, mimeType }];
  }${videoMethods},
};
`;
  const provider: BuiltinMediaProviderData = {
    fileName: `${config.id}.ts`,
    id: config.id,
    label: config.label,
    version: "2.0.0",
    readme: config.readme,
    rules,
    models: structuredClone(modelsLiteral),
    capabilities: {
      image: true,
      video: Boolean(config.supportsSeedanceVideo),
      audio: true,
      resume: Boolean(config.supportsSeedanceVideo),
    },
    revision: "",
    loadError: "",
  };
  return { source, provider };
}

const hfMediaBuilt = buildOpenAiCompatibleMediaPreset({
  id: "hfMedia",
  label: "汇境默认媒体 (hf-model)",
  apiUrl: "https://token.ai-hf.cn/v1",
  editableApiUrl: true,
  supportsSeedanceVideo: true,
  disableWatermark: true,
  readme: "默认接入 `https://token.ai-hf.cn/v1`：图像走 `/images/generations`，Seedance 视频走 `/video/tasks` 异步任务接口，语音合成走 `/audio/speech`。填写 API Key 后即可使用；可在编辑模型中增删或调整参数。",
  models: [
    { id: "doubao-seedream-5-0-pro-260628", label: "Doubao Seedream 5.0 Pro", imageSizes: ["1024x1024", "1536x1024", "1024x1536"], imageRatios: ["1:1", "3:2", "2:3", "16:9", "9:16"] },
    { id: "doubao-seedream-5-0-260128", label: "Doubao Seedream 5.0", imageSizes: ["1024x1024", "1536x1024", "1024x1536"], imageRatios: ["1:1", "3:2", "2:3", "16:9", "9:16"] },
    { id: "qwen-image-2.0-pro-2026-04-22", label: "Qwen Image 2.0 Pro", imageSizes: ["1024x1024", "1536x1024", "1024x1536"], imageRatios: ["1:1", "3:2", "2:3", "16:9", "9:16"] },
    { id: "qwen-image-2.0", label: "Qwen Image 2.0", imageSizes: ["1024x1024", "1536x1024", "1024x1536"], imageRatios: ["1:1", "3:2", "2:3", "16:9", "9:16"] },
    { id: "hidream-H4.5-image", label: "HiDream H4.5", imageSizes: ["1024x1024", "1536x1024", "1024x1536"], imageRatios: ["1:1", "3:2", "2:3", "16:9", "9:16"] },
  ],
  videoModels: [
    {
      id: "doubao-seedance-2-5-260628",
      label: "Doubao Seedance 2.5",
      type: "video",
      durationResolutionMap: [{ duration: [15], resolution: ["480P", "720P"] }],
      mode: ["singleImage", "startEndRequired", "endFrameOptional", "text", "startFrameOptional"],
      audio: "optional",
    },
    {
      id: "doubao-seedance-2-0-260128",
      label: "Doubao Seedance 2.0",
      type: "video",
      durationResolutionMap: [{ duration: [15], resolution: ["480P", "720P", "1080P"] }],
      mode: ["singleImage", "startEndRequired", "endFrameOptional", "startFrameOptional", "text"],
      audio: "optional",
    },
  ],
  audioModels: [
    {
      id: "qwen3-tts-flash",
      label: "Qwen3 TTS Flash",
      type: "audio",
      voices: [
        { title: "Cherry", voice: "Cherry" },
        { title: "Serena", voice: "Serena" },
        { title: "Ethan", voice: "Ethan" },
        { title: "Chelsie", voice: "Chelsie" },
        { title: "Dylan", voice: "Dylan" },
        { title: "Jada", voice: "Jada" },
        { title: "Kiki", voice: "Kiki" },
        { title: "Ryan", voice: "Ryan" },
      ],
    },
  ],
});

const openaiMediaBuilt = buildOpenAiCompatibleMediaPreset({
  id: "openai",
  label: "OpenAI Images",
  apiUrl: "https://api.openai.com/v1",
  readme: "OpenAI 官方图像生成接口（`https://api.openai.com/v1/images/generations`），填写 OpenAI API Key 即可使用。",
  models: [
    { id: "gpt-image-1", label: "GPT Image 1", imageSizes: ["1024x1024", "1536x1024", "1024x1536"], imageRatios: ["1:1", "3:2", "2:3"] },
    { id: "dall-e-3", label: "DALL·E 3", imageSizes: ["1024x1024", "1792x1024", "1024x1792"], imageRatios: ["1:1", "16:9", "9:16"] },
  ],
});

const siliconflowMediaBuilt = buildOpenAiCompatibleMediaPreset({
  id: "siliconflow",
  label: "硅基流动 (SiliconFlow)",
  apiUrl: "https://api.siliconflow.cn/v1",
  readme: "硅基流动开放平台图像生成接口（`https://api.siliconflow.cn/v1/images/generations`），填写 SiliconFlow API Key 即可使用。",
  models: [
    { id: "Kwai-Kolors/Kolors", label: "Kolors 可图", imageSizes: ["1024x1024", "1280x720", "720x1280"], imageRatios: ["1:1", "16:9", "9:16"] },
    { id: "black-forest-labs/FLUX.1-schnell", label: "FLUX.1 schnell", imageSizes: ["1024x1024", "1280x720", "720x1280"], imageRatios: ["1:1", "16:9", "9:16"] },
  ],
});

export const localMediaPresets: BuiltinMediaPreset[] = [
  {
    id: hfMediaBuilt.provider.id,
    name: hfMediaBuilt.provider.label,
    description: "默认图片（/images/generations）与 Seedance 视频（/video/tasks）接口（https://token.ai-hf.cn/v1）",
    updateTime: localPresetUpdatedAt,
    version: "2.0.0",
    ...hfMediaBuilt,
  },
  {
    id: openaiMediaBuilt.provider.id,
    name: openaiMediaBuilt.provider.label,
    description: "OpenAI 官方 GPT Image / DALL·E 接口",
    updateTime: localPresetUpdatedAt,
    version: "2.0.0",
    ...openaiMediaBuilt,
  },
  {
    id: siliconflowMediaBuilt.provider.id,
    name: siliconflowMediaBuilt.provider.label,
    description: "硅基流动 Kolors / FLUX 图像生成接口",
    updateTime: localPresetUpdatedAt,
    version: "2.0.0",
    ...siliconflowMediaBuilt,
  },
];

export function getLocalVendorList(kind: BuiltinVendorKind): BuiltinVendor[] {
  const sourceList = kind === "language" ? localLanguagePresets : localMediaPresets;
  return sourceList.map(({ id, name, description, updateTime, version }) => ({
    id,
    name,
    description,
    updateTime,
    version,
  }));
}

export function getLocalLanguageProvider(id: string): Omit<BuiltinLanguagePreset, "name" | "description" | "updateTime"> | undefined {
  const preset = localLanguagePresets.find(item => item.id === id);
  if (!preset) return undefined;
  return {
    id: preset.id,
    label: preset.label,
    version: preset.version,
    apiUrl: preset.apiUrl,
    apiKey: "",
    protocol: preset.protocol,
    ...(preset.headers ? { headers: structuredClone(preset.headers) } : {}),
    models: structuredClone(preset.models),
    readme: preset.readme,
    ...(preset.rules ? { rules: structuredClone(preset.rules) } : {}),
    ...(preset.maxRequestImageBytes !== undefined ? { maxRequestImageBytes: preset.maxRequestImageBytes } : {}),
    ...(preset.maxRequestBytes !== undefined ? { maxRequestBytes: preset.maxRequestBytes } : {}),
  };
}

export function getLocalMediaPreset(id: string): { source: string; provider: BuiltinMediaProviderData } | undefined {
  const preset = localMediaPresets.find(item => item.id === id);
  if (!preset) return undefined;
  return { source: preset.source, provider: structuredClone(preset.provider) };
}
