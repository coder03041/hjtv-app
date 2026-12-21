import { Router } from "express";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { orgRedeemCodeSchema } from "@/utils/multiTenant/management";
import { withRedemptionRateLimit } from "@/utils/multiTenant/redemptionRateLimit";

export default Router().post("/", validateFields(orgRedeemCodeSchema), async (req, res) => {
  const user = u.multiTenant.requestIdentity(req);
  if (!user || user.role !== "user") {
    throw Object.assign(new Error("只有普通登录账号可以兑换企业充值码"), { status: 403 });
  }
  const result = await withRedemptionRateLimit(user.id, () => u.multiTenant.redeemOrgCode(req, req.body));
  res.set("Cache-Control", "no-store").json(success(result));
});
