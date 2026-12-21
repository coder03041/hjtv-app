import { Router } from "express";
import { z } from "zod";
import { passwordSchema } from "@toonflow/multi-tenant-auth";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
}), async (req, res) => {
  const result = await u.multiTenant.changeUserPassword(req, res, req.body.currentPassword, req.body.newPassword);
  res.set("Cache-Control", "no-store").json(success(result));
});
