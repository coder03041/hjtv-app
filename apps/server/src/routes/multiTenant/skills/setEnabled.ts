import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().put("/", validateFields({
  name: z.string().min(1).max(64),
  enabled: z.boolean(),
}), async (req, res) => {
  const actor = await u.multiTenant.authorize(req);
  await u.skillFile.setEnabled(req.body.name, req.body.enabled);
  await u.multiTenant.modelGateway.recordAudit({
    actorId: actor.id,
    action: req.body.enabled ? "skill.enabled" : "skill.disabled",
    targetType: "skill",
    targetId: req.body.name,
    summary: req.body.enabled ? "启用技能" : "停用技能",
    details: { enabled: req.body.enabled },
  });
  res.json(success({ name: req.body.name, enabled: req.body.enabled }, "技能状态已更新"));
});
