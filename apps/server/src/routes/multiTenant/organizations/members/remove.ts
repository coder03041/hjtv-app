import { Router } from "express";
import { removeOrgMemberSchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields(removeOrgMemberSchema), async (req, res) => {
  const input = removeOrgMemberSchema.parse(req.body);
  res.set("Cache-Control", "no-store").json(success(await u.multiTenant.removeOrgMember(req, input)));
});
