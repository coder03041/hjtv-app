import { Router } from "express";
import { pointsConfigRevisionSchema, pointsConfigSchema } from "@toonflow/multi-tenant-billing/config";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().put("/", validateFields({ config: pointsConfigSchema, revision: pointsConfigRevisionSchema }), async (req, res) => {
  res.set("Cache-Control", "no-store").json(success(await u.multiTenant.savePointsConfig(req, req.body.config, req.body.revision)));
});
