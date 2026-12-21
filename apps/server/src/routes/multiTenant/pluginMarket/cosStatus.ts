import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().get("/", validateFields({
  probe: z.literal("1").optional(),
}, "query"), async (req, res) => {
  await u.multiTenant.authorize(req);
  res.set("Cache-Control", "no-store").json(success({
    status: u.cos.getCosStatus(),
    ...(req.query.probe === "1" ? { probe: await u.cos.probeCosConnection() } : {}),
  }));
});
