import { Router } from "express";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import u from "@/utils";

export default Router().post("/", validateFields(u.experts.expertAiFillSchema), async (req, res) => {
  if (u.multiTenant.isEnabled()) throw Object.assign(new Error("多租户模式不可用"), { status: 403 });
  if (!u.workspace.isLocalWorkspaceRequest(req)) throw Object.assign(new Error("仅允许本地工作区请求"), { status: 403 });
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
