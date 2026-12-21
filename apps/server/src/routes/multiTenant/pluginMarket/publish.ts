import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

const maxBase64 = Math.ceil(20 * 1024 * 1024 / 3) * 4;
const fields = {
  type: z.enum(["skill", "node", "tool", "ext"]),
  identifier: z.string().trim().regex(/^[a-z][a-zA-Z0-9]{0,127}$/),
  name: z.string().trim().min(1).max(128),
  version: z.string().trim().min(1).max(64),
  description: z.string().trim().max(4000).optional(),
  supplier: z.string().trim().max(128).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(20).optional(),
  fileName: z.string().trim().min(1).max(255),
  fileBase64: z.string().min(1).max(maxBase64).base64(),
  coverFileName: z.string().trim().min(1).max(255).optional(),
  coverBase64: z.string().min(1).max(Math.ceil(5 * 1024 * 1024 / 3) * 4).base64().optional(),
  demoVideoFileName: z.string().trim().min(1).max(255).optional(),
  demoVideoBase64: z.string().min(1).max(maxBase64).base64().optional(),
};

export default Router().post("/", validateFields(fields), async (req, res) => {
  const actor = await u.multiTenant.authorize(req);
  const result = await u.privatePluginMarket.publishPrivateMarketPlugin(req.body, actor.id);
  await u.multiTenant.modelGateway.recordAudit({
    actorId: actor.id,
    action: "pluginMarket.publish",
    targetType: "pluginMarket",
    targetId: `${req.body.type}:${req.body.identifier}@${req.body.version}`,
    summary: `发布私有插件 ${result.name} ${result.version}`,
    details: { type: req.body.type, tags: req.body.tags ?? [] },
  });
  res.json(success(result, "私有插件已发布"));
});
