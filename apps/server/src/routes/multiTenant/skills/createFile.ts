import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields({
  name: z.string().min(1).max(64),
  path: z.string().min(1).max(1024),
  content: z.string().optional(),
}), async (req, res) => {
  const actor = await u.multiTenant.authorize(req);
  if (Buffer.byteLength(req.body.content ?? "", "utf8") > u.skillFile.maxBytes) {
    throw Object.assign(new Error("技能文件不能超过 20 MB"), { status: 413 });
  }
  const release = u.workspaceFile.lockWorkspaceFiles([u.skillFile.directory()]);
  try {
    const target = await u.skillFile.resolveNewFile(req.body.name, req.body.path);
    await u.workspaceFile.writeWorkspaceFile(target, req.body.content ?? "", true);
  } finally {
    release();
  }
  await u.multiTenant.modelGateway.recordAudit({
    actorId: actor.id,
    action: "skill.createFile",
    targetType: "skill",
    targetId: req.body.name,
    summary: `新增技能文件 ${req.body.path}`,
    details: { path: req.body.path },
  });
  res.json(success(null, "技能文件已创建"));
});
