import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields({
  name: z.string().trim().regex(/^[a-z][a-zA-Z0-9]{0,127}$/),
  version: z.string().trim().min(1).max(64),
  displayName: z.string().trim().min(1).max(128).optional(),
  description: z.string().trim().min(1).max(4000).optional(),
  supplier: z.string().trim().max(128).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(20).optional(),
}), async (req, res) => {
  const actor = await u.multiTenant.authorize(req);
  const result = await u.privatePluginMarket.publishSkillToMarket(req.body, actor.id);
  await u.multiTenant.modelGateway.recordAudit({
    actorId: actor.id,
    action: "skill.publishToMarket",
    targetType: "pluginMarket",
    targetId: `${req.body.name}@${req.body.version}`,
    summary: `发布技能 ${req.body.name} ${req.body.version}`,
    details: { tags: req.body.tags ?? [] },
  });
  res.json(success(result, "技能已发布到私有插件广场"));
});
