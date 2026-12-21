import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().get("/", validateFields({
  page: z.coerce.number().int().min(1).max(100000000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  type: z.enum(["all", "skill", "node", "tool", "ext"]).optional(),
  state: z.enum(["all", "published", "offline"]).optional(),
  searchKeyword: z.string().trim().max(1000).optional(),
}, "query"), async (req, res) => {
  await u.multiTenant.authorize(req);
  res.set("Cache-Control", "no-store").json(success(await u.privatePluginMarket.listPrivateMarketForAdmin({
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 20),
    type: req.query.type as "all" | "skill" | "node" | "tool" | "ext" | undefined,
    state: req.query.state as "all" | "published" | "offline" | undefined,
    searchKeyword: req.query.searchKeyword as string | undefined,
  })));
});
