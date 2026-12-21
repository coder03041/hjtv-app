import { Router } from "express";
import { createOrganizationSchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields(createOrganizationSchema), async (req, res) => {
  const input = createOrganizationSchema.parse(req.body);
  res.set("Cache-Control", "no-store").json(success(await u.multiTenant.createOrganization(req, input)));
});
