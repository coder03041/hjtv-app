import { Router } from "express";
import { success } from "@/lib/responseFormat";
import u from "@/utils";

export default Router().get("/", async (req, res) => {
  if (u.multiTenant.isEnabled()) throw Object.assign(new Error("多租户模式不可用"), { status: 403 });
  if (!u.workspace.isLocalWorkspaceRequest(req)) throw Object.assign(new Error("仅允许本地工作区请求"), { status: 403 });
  res.set("Cache-Control", "no-store");
  res.json(success({
    ...(await u.experts.readActiveExperts()),
    skills: await u.experts.listInstalledSkillOptions(),
    storage: await u.experts.getExpertStorageInfo(),
  }));
});
