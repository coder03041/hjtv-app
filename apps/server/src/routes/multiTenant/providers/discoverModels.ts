import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { providerHeadersSchema } from "@/utils/ai/provider";
import { inferMediaModelType } from "@/utils/media/adapters";
import u from "@/utils";

const inputSchema = z.object({
  kind: z.enum(["text", "media"]),
  source: z.string().min(1).max(2 * 1024 * 1024).optional(),
  config: z.record(z.string(), z.json()),
});
const textConfigSchema = z.object({
  apiUrl: z.url({ protocol: /^https?$/ }),
  protocol: z.enum(["openai-completions", "openai-responses", "anthropic-messages"]),
  apiKey: z.string().max(8192).default(""),
  headers: providerHeadersSchema.optional(),
});

export default Router().post("/", validateFields(inputSchema.shape), async (req, res) => {
  await u.multiTenant.authorize(req);
  const input = inputSchema.parse(req.body);
  const controller = new AbortController();
  const abort = () => controller.abort();
  res.on("close", abort);
  res.set("Cache-Control", "no-store");
  try {
    if (input.kind === "text") {
      const parsed = textConfigSchema.safeParse(input.config);
      if (!parsed.success) throw Object.assign(new Error("请填写接口地址"), { status: 400 });
      const models = await u.ai.fetchProviderModels({ ...parsed.data, signal: controller.signal });
      // ACT: 文本供应商的远端列表常混有图片/视频/音频模型，按 ID 推断类型供前端筛选，避免全部误标为文本。
      const result = {
        remoteCount: models.length,
        models: models.map(model => {
          const type = inferMediaModelType(model.id);
          return { ...model, type, likelyMedia: type !== "text" };
        }),
      };
      if (!res.destroyed) res.json(success(result));
      return;
    }
    if (!input.source) throw Object.assign(new Error("请先解析修改后的供应商代码"), { status: 400 });
    const result = await u.mediaProvider.discoverMediaProviderModels({ source: input.source, config: input.config }, controller.signal);
    if (!res.destroyed) res.json(success(result));
  } finally { res.off("close", abort); }
});
