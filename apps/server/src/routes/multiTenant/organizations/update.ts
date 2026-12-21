import { Router } from "express";
import { updateOrganizationSchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().put("/", validateFields(updateOrganizationSchema), async (req, res) => {
  const input = updateOrganizationSchema.parse(req.body);
  res.set("Cache-Control", "no-store").json(success(await u.multiTenant.updateOrganization(req, input)));
});
