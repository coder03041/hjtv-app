import { Router } from "express";
import u from "@/utils";
import { success } from "@/lib/responseFormat";

export default Router().post("/", async (req, res) => {
  const result = await u.multiTenant.leaveOrganization(req);
  res.set("Cache-Control", "no-store").json(success(result));
});
