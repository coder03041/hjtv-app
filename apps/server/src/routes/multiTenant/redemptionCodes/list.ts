import { Router } from "express";
import { z } from "zod";
import { listRedemptionCodesSchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

const schema = listRedemptionCodesSchema.extend({
  page: z.coerce.number().int().min(1).max(100000000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

export default Router().get("/", validateFields(schema, "query"), async (req, res) => {
  const result = await u.multiTenant.listRedemptionCodes(req, listRedemptionCodesSchema.parse({
    status: req.query.status,
    batchId: req.query.batchId,
    search: req.query.search,
    page: Number(req.query.page ?? 1),
    pageSize: Number(req.query.pageSize ?? 20),
  }));
  res.set("Cache-Control", "no-store").json(success(result));
});
