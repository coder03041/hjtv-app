import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields({
  page: z.number().int().min(1).max(100000000).optional(),
  limit: z.number().int().min(1).max(50).optional(),
  type: z.enum(["all", "skill", "node", "tool", "ext"]).optional(),
  searchKeyword: z.string().trim().max(1000).optional(),
}), async (req, res) => {
  const identity = u.multiTenant.requestIdentity(req);
  const canInstall = !u.multiTenant.isEnabled() || identity?.role === "admin";
  res.set("Cache-Control", "no-store").json(success(await u.privatePluginMarket.listPrivateMarketForClient(req.body, canInstall)));
});
