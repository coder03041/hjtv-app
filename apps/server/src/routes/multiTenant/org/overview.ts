import { Router } from "express";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { orgOverviewQuerySchema } from "@/utils/multiTenant/management";

export default Router().get("/", validateFields(orgOverviewQuerySchema, "query"), async (req, res) => {
  const value = orgOverviewQuerySchema.parse(req.query);
  const result = await u.multiTenant.getOrgAdminOverview(req, Number(value.days ?? 30) as 7 | 30 | 90);
  res.set("Cache-Control", "no-store").json(success(result));
});
