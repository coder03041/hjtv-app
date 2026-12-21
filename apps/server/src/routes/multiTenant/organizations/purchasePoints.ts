import { Router } from "express";
import { purchaseOrgPointsSchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields(purchaseOrgPointsSchema), async (req, res) => {
  const input = purchaseOrgPointsSchema.parse(req.body);
  res.set("Cache-Control", "no-store").json(success(await u.multiTenant.purchaseOrgPoints(req, input)));
});
