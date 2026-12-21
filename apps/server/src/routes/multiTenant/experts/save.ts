import { Router } from "express";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { skillExpertsListSchema, skillExpertsRevisionSchema } from "@toonflow/multi-tenant-experts/config";
import u from "@/utils";

export default Router().put("/", validateFields({
  items: skillExpertsListSchema,
  revision: skillExpertsRevisionSchema,
}), async (req, res) => {
  res.json(success(await u.multiTenant.saveSkillExperts(req, req.body.items, req.body.revision)));
});
