import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { removeAdminSkill } from "@/utils/skills/admin";

export default Router().delete("/", validateFields({
  name: z.string().trim().min(1).max(128),
}), async (req, res) => {
  const actor = await u.multiTenant.authorize(req);
  const name = (req.body.name as string).trim();
  const builtinNames = req.app.locals.builtinPlugins?.skill;
  if (builtinNames instanceof Set && builtinNames.has(name)) {
    throw Object.assign(new Error("内置技能不能删除，可停用或覆盖更新"), { status: 403 });
  }
  const result = await removeAdminSkill(name);
  await u.multiTenant.modelGateway.recordAudit({
    actorId: actor.id,
    action: "skill.delete",
    targetType: "skill",
    targetId: result.name,
    summary: `删除技能 ${result.name}`,
  });
  res.json(success(result, "技能已删除"));
});
