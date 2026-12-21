import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().get("/", validateFields({
  days: z.coerce.number().int().refine(value => [7, 30, 90].includes(value)).default(30),
}, "query"), async (req, res) => {
  const result = await u.multiTenant.getCommercialOverview(req, Number(req.query.days ?? 30) as 7 | 30 | 90);
  res.set("Cache-Control", "no-store").json(success(result));
});
