import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

const schema = z.strictObject({ orgId: z.uuid(), requestId: z.uuid(), reason: z.string().trim().min(1).max(256) });

export default Router().post("/", validateFields(schema), async (req, res) => {
  const input = schema.parse(req.body);
  const result = await u.multiTenant.releaseOrgReservation(req, input.orgId, input.requestId, input.reason);
  res.set("Cache-Control", "no-store").json(success(result));
});
