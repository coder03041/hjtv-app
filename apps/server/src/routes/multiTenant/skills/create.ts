import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { createAdminSkill, validateSkillName } from "@/utils/skills/admin";

const fields = {
  name: z.string().trim().regex(/^[a-z][a-zA-Z0-9]{0,63}$/),
  displayName: z.string().trim().min(1).max(128).optional(),
  description: z.string().trim().min(1).max(1024),
  template: z.enum(["blank", "ecommerceLive", "vlogOral", "tvcCommercial", "aiComicDrama", "aiPetDrama", "healingPictureBook", "knowledgeExplainer", "seedanceDirector", "viralRemake"]).optional(),
};

export default Router().post("/", validateFields(fields), async (req, res) => {
  const actor = await u.multiTenant.authorize(req);
  const { name, displayName, description, template } = req.body as {
    name: string;
    displayName?: string;
    description: string;
    template?: "blank" | "ecommerceLive" | "vlogOral" | "tvcCommercial" | "aiComicDrama" | "aiPetDrama" | "healingPictureBook" | "knowledgeExplainer" | "seedanceDirector" | "viralRemake";
  };
  const result = await createAdminSkill({
    name: validateSkillName(name),
    displayName,
    description,
    template,
  });
  await u.multiTenant.modelGateway.recordAudit({
    actorId: actor.id,
    action: "skill.create",
    targetType: "skill",
    targetId: result.name,
    summary: `创建技能 ${result.displayName}`,
    details: { template: result.template },
  });
  res.json(success(result, "技能已创建"));
});
