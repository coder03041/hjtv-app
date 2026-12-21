import { Router } from "express";
import { success } from "@/lib/responseFormat";
import u from "@/utils";
import { listPublicExperts } from "@/utils/experts";

export default Router().get("/", async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  res.set("Cache-Control", "no-store");
  res.json(success({ items: await listPublicExperts() }));
});
