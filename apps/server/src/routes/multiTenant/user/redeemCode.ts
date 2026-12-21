import { Router } from "express";
import { redeemCodeInputSchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { withRedemptionRateLimit } from "@/utils/multiTenant/redemptionRateLimit";

export default Router().post("/", validateFields(redeemCodeInputSchema.shape), async (req, res) => {
  const user = u.multiTenant.requestIdentity(req);
  if (!user || user.role !== "user") {
    throw Object.assign(new Error("只有普通账号可以兑换充值码"), { status: 403 });
  }
  const result = await withRedemptionRateLimit(user.id, () =>
    u.multiTenant.redeemUserCode(req, redeemCodeInputSchema.parse(req.body).code));
  res.set("Cache-Control", "no-store").json(success(result));
});
