import { Router } from "express";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { orgMemberResetPasswordSchema } from "@/utils/multiTenant/management";

export default Router().post("/", validateFields(orgMemberResetPasswordSchema), async (req, res) => {
  const result = await u.multiTenant.resetOrgMemberPassword(req, orgMemberResetPasswordSchema.parse(req.body));
  res.set("Cache-Control", "no-store").json(success(result));
});
