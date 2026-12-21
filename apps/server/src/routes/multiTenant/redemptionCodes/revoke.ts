import { Router } from "express";
import { revokeRedemptionCodeSchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields(revokeRedemptionCodeSchema.shape), async (req, res) => {
  const result = await u.multiTenant.revokeRedemptionCodes(req, revokeRedemptionCodeSchema.parse(req.body));
  res.set("Cache-Control", "no-store").json(success(result));
});
