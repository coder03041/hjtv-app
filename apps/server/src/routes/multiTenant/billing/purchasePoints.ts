import { Router } from "express";
import { billingPointsPurchaseSchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields(billingPointsPurchaseSchema), async (req, res) => {
  const input = billingPointsPurchaseSchema.parse(req.body);
  res.set("Cache-Control", "no-store").json(success(await u.multiTenant.purchaseUserPoints(req, input)));
});
