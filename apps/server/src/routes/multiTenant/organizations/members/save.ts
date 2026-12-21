import { Router } from "express";
import { saveOrgMemberSchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields(saveOrgMemberSchema), async (req, res) => {
  const input = saveOrgMemberSchema.parse(req.body);
  res.set("Cache-Control", "no-store").json(success(await u.multiTenant.saveOrgMember(req, input)));
});
