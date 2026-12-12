import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import u from "@/utils";
import { providerHeadersSchema } from "@/utils/ai/provider";
import { connectionIdSchema } from "@/utils/gateway/connections";

const optionalHttpUrlSchema = z.string().trim().refine(value => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return /^https?:$/i.test(url.protocol) && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}, "请填写不含查询参数或凭据的 HTTP/HTTPS 地址").optional();

export default Router().post("/", validateFields({
  fileName: u.mediaProvider.mediaProviderFileSchema.optional(),
  apiUrl: optionalHttpUrlSchema,
  apiKey: z.string().max(8192).optional(),
  modelsUrl: optionalHttpUrlSchema,
  fallbackUrls: z.array(z.url({ protocol: /^https?$/ })).max(5).optional(),
  headers: providerHeadersSchema.optional(),
  connectionId: z.union([z.literal(""), connectionIdSchema]).optional(),
}), async (req, res) => {
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  const body = req.body as {
    fileName?: string;
    apiUrl?: string;
    apiKey?: string;
    modelsUrl?: string;
    fallbackUrls?: string[];
    headers?: Record<string, string>;
    connectionId?: string;
  };
  res.json(success(await u.mediaProvider.discoverMediaProviderModels({
    ...body,
    connectionId: body.connectionId?.trim() || undefined,
    apiUrl: body.apiUrl?.trim() || undefined,
    modelsUrl: body.modelsUrl?.trim() || undefined,
  }, controller.signal)));
});
