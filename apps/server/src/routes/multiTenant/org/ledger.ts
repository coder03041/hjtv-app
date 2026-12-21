import { Router } from "express";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { orgLedgerRouteQuerySchema } from "@/utils/multiTenant/management";

export default Router().get("/", validateFields(orgLedgerRouteQuerySchema, "query"), async (req, res) => {
  const result = await u.multiTenant.queryOrgLedger(req, orgLedgerRouteQuerySchema.parse(req.query));
  res.set("Cache-Control", "no-store").json(success(result));
});
