import { Router } from "express";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().delete("/", validateFields({
  id: u.gatewayConnections.connectionIdSchema,
}), async (req, res) => {
  await u.gatewayConnections.deleteConnection(req.body.id);
  res.json(success());
});
