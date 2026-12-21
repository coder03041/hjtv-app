import { Router } from "express";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { orgExportQuerySchema } from "@/utils/multiTenant/management";

export default Router().get("/", validateFields(orgExportQuerySchema, "query"), async (req, res) => {
  const csv = await u.multiTenant.exportOrgLedgerCsv(req, orgExportQuerySchema.parse(req.query));
  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": "attachment; filename=\"hjtv-org-ledger.csv\"",
    "Cache-Control": "no-store",
  }).send(csv);
});
