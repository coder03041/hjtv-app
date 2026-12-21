import { Router } from "express";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { userLedgerRouteQuerySchema } from "@/utils/multiTenant/management";

export default Router().get("/", validateFields(userLedgerRouteQuerySchema, "query"), async (req, res) => {
  const result = await u.multiTenant.getUserLedger(req, userLedgerRouteQuerySchema.parse(req.query));
  res.set("Cache-Control", "no-store").json(success(result));
});
