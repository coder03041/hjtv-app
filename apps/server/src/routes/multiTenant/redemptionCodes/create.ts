import { Router } from "express";
import { createRedemptionBatchSchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields(createRedemptionBatchSchema.shape), async (req, res) => {
  const result = await u.multiTenant.createRedemptionCodes(req, createRedemptionBatchSchema.parse(req.body));
  res.set("Cache-Control", "no-store").json(success(result));
});
