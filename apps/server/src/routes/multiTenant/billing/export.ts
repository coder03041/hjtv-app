import { Router } from "express";
import { z } from "zod";
import { adminLedgerQuerySchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";

const querySchema = z.strictObject({
  userId: adminLedgerQuerySchema.shape.userId,
  kind: z.enum(["all", "credit", "model"]).optional(),
  status: z.enum(["all", "reserved", "settled", "released"]).optional(),
  currency: z.enum(["all", "POINTS", "CNY", "USD"]).optional(),
  startAt: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  endAt: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  page: z.coerce.number().int().min(1).max(100000000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
}).refine(value => value.startAt === undefined || value.endAt === undefined || value.startAt <= value.endAt, "开始时间不能晚于结束时间");

export default Router().get("/", validateFields(querySchema, "query"), async (req, res) => {
  const csv = await u.multiTenant.exportAdminLedgerCsv(req, adminLedgerQuerySchema.parse({
    ...req.query,
    startAt: req.query.startAt === undefined ? undefined : Number(req.query.startAt),
    endAt: req.query.endAt === undefined ? undefined : Number(req.query.endAt),
    page: req.query.page === undefined ? undefined : Number(req.query.page),
    pageSize: req.query.pageSize === undefined ? undefined : Number(req.query.pageSize),
  }));
  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": "attachment; filename=\"hjtv-billing-ledger.csv\"",
    "Cache-Control": "no-store",
  }).send(csv);
});
