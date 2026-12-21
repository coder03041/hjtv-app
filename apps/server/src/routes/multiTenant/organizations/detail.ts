import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().get("/", validateFields({ id: z.uuid() }, "query"), async (req, res) => {
  const result = await u.multiTenant.getOrganizationDetail(req, String(req.query.id));
  res.set("Cache-Control", "no-store").json(success(result));
});
