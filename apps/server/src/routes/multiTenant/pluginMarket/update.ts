import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

const fields = {
  id: z.number().int().positive(),
  state: z.enum(["published", "offline"]).optional(),
  name: z.string().trim().min(1).max(128).optional(),
  description: z.string().trim().max(4000).optional(),
  supplier: z.string().trim().max(128).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(20).optional(),
};

export default Router().put("/", validateFields(z.strictObject(fields).refine(value =>
  value.state !== undefined || value.name !== undefined || value.description !== undefined
    || value.supplier !== undefined || value.tags !== undefined,
"至少提供一个待更新字段")), async (req, res) => {
  const actor = await u.multiTenant.authorize(req);
  const result = await u.privatePluginMarket.updatePrivateMarketItem(req.body);
  await u.multiTenant.modelGateway.recordAudit({
    actorId: actor.id,
    action: req.body.state === "offline" ? "pluginMarket.offline" : "pluginMarket.update",
    targetType: "pluginMarket",
    targetId: String(req.body.id),
    summary: req.body.state === "offline" ? "下架私有插件" : "更新私有插件",
    details: { state: req.body.state },
  });
  res.json(success(result, "私有插件已更新"));
});
