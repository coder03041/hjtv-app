import { Router } from "express";
import u from "@/utils";
import { success } from "@/lib/responseFormat";
import { listAdminSkills } from "@/utils/skills/admin";

export default Router().get("/", async (req, res) => {
  await u.multiTenant.authorize(req);
  const builtinNames = req.app.locals.builtinPlugins?.skill instanceof Set
    ? req.app.locals.builtinPlugins.skill as ReadonlySet<string>
    : new Set<string>();
  res.set("Cache-Control", "no-store").json(success(await listAdminSkills(builtinNames)));
});
