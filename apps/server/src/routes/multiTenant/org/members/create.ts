import { Router } from "express";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { orgMemberCreateSchema } from "@/utils/multiTenant/management";

export default Router().post("/", validateFields(orgMemberCreateSchema), async (req, res) => {
  const result = await u.multiTenant.createOrgMember(req, orgMemberCreateSchema.parse(req.body));
  res.set("Cache-Control", "no-store").json(success(result));
});
