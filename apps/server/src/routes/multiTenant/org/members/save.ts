import { Router } from "express";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { orgMemberSaveSchema } from "@/utils/multiTenant/management";

export default Router().post("/", validateFields(orgMemberSaveSchema), async (req, res) => {
  const result = await u.multiTenant.saveOrgMemberAsAdmin(req, orgMemberSaveSchema.parse(req.body));
  res.set("Cache-Control", "no-store").json(success(result));
});
