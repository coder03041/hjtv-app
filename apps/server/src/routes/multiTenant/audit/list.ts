import { Router } from "express";
import { z } from "zod";
import { auditLogQuerySchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

const querySchema = z.strictObject({
  action: z.string().trim().min(1).max(64).optional(),
  actorId: z.string().trim().min(1).max(64).optional(),
  startAt: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  endAt: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  page: z.coerce.number().int().min(1).max(100000000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
}).refine(value => value.startAt === undefined || value.endAt === undefined || value.startAt <= value.endAt, "开始时间不能晚于结束时间");

export default Router().get("/", validateFields(querySchema, "query"), async (req, res) => {
  const result = await u.multiTenant.listAudits(req, auditLogQuerySchema.parse({
    ...req.query,
    startAt: req.query.startAt === undefined ? undefined : Number(req.query.startAt),
    endAt: req.query.endAt === undefined ? undefined : Number(req.query.endAt),
    page: req.query.page === undefined ? undefined : Number(req.query.page),
    pageSize: req.query.pageSize === undefined ? undefined : Number(req.query.pageSize),
  }));
  res.set("Cache-Control", "no-store").json(success(result));
});
