import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import u from "@/utils";
import { providerHeadersSchema } from "@/utils/ai/provider";

export default Router().post("/", validateFields({
  apiUrl: z.url().refine(value => {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash;
  }, "请填写不含查询参数的 HTTP API 基础地址"),
  protocol: z.enum(["openai-completions", "openai-responses", "anthropic-messages"]),
  apiKey: z.string().max(8192),
  headers: providerHeadersSchema.optional(),
  modelIds: z.array(z.string().max(256)).max(500).optional(),
  probeChat: z.boolean().optional(),
}), async (req, res) => {
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  const { apiUrl, protocol, apiKey, headers, modelIds, probeChat } = req.body as {
    apiUrl: string;
    protocol: "openai-completions" | "openai-responses" | "anthropic-messages";
    apiKey: string;
    headers?: Record<string, string>;
    modelIds?: string[];
    probeChat?: boolean;
  };
  res.json(success(await u.ai.testProviderConnection({ apiUrl, protocol, apiKey, headers, modelIds, probeChat, signal: controller.signal })));
});
