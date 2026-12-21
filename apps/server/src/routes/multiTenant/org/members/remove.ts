import { Router } from "express";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { orgMemberRemoveSchema } from "@/utils/multiTenant/management";

export default Router().post("/", validateFields(orgMemberRemoveSchema), async (req, res) => {
  const result = await u.multiTenant.removeOrgMemberAsAdmin(req, orgMemberRemoveSchema.parse(req.body));
  res.set("Cache-Control", "no-store").json(success(result));
});
