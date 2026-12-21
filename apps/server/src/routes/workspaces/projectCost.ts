import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

const router = Router();

export default router.get("/", validateFields({ directory: z.string().min(1).max(4096) }, "query"), async (req, res) => {
  const cwd = await u.workspace.resolveWorkspace(req, req.query.directory as string);
  const projectName = u.workspace.workspaceProjectName(cwd);
  if (!projectName) throw Object.assign(new Error("无法识别当前项目名称"), { status: 400 });
  res.set("Cache-Control", "no-store");
  const user = u.multiTenant.requestIdentity(req);
  if (!u.multiTenant.modelGateway.enabled() || user?.role === "admin") {
    return res.json(success({
      enabled: false,
      projectName,
      requests: 0,
      pointsConsumed: "0",
      reservedPoints: "0",
      unitName: "积分",
      displayDecimals: 2,
    }));
  }
  return res.json(success({
    enabled: true,
    ...await u.multiTenant.getUserProjectCost(req, projectName),
  }));
});
