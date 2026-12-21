import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { skillExpertsListSchema, skillExpertsRevisionSchema } from "@toonflow/multi-tenant-experts/config";
import u from "@/utils";

export default Router().put("/", validateFields({
  items: skillExpertsListSchema,
  revision: skillExpertsRevisionSchema,
}), async (req, res) => {
  if (u.multiTenant.isEnabled()) throw Object.assign(new Error("多租户模式不可用"), { status: 403 });
  if (!u.workspace.isLocalWorkspaceRequest(req)) throw Object.assign(new Error("仅允许本地工作区请求"), { status: 403 });
  res.json(success(await u.experts.saveActiveStandaloneExperts(req.body.items, req.body.revision)));
});
