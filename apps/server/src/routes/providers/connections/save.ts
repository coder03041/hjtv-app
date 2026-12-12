import { Router } from "express";
import u from "@/utils";
import { success } from "@/lib/responseFormat";

export default Router().post("/", async (req, res) => {
  res.json(success(await u.gatewayConnections.saveConnection(req.body)));
});
