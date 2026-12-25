import { Router } from "express";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import u from "@/utils";

export default Router().post("/", validateFields(u.experts.expertAiFillSchema), async (req, res) => {
  await u.multiTenant.authorize(req);
  const controller = new AbortController();
  const abort = () => controller.abort();
  res.on("close", abort);
  try {
    const result = await u.experts.fillExpertFields(req.body as { brief?: string; skillNames?: string[] }, controller.signal);
    if (!res.destroyed) res.json(success(result));
  } finally {
    res.off("close", abort);
  }
});
