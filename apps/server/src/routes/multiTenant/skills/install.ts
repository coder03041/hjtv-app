import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

export default Router().post("/", validateFields({
  fileName: z.string().trim().min(1).max(255).regex(/\.(?:md|zip)$/i),
  fileBase64: z.string().min(1).max(Math.ceil(20 * 1024 * 1024 / 3) * 4).base64(),
  force: z.boolean().optional(),
}), async (req, res) => {
  const actor = await u.multiTenant.authorize(req);
  const bytes = Buffer.from(req.body.fileBase64, "base64");
  if (!bytes.byteLength || bytes.byteLength > u.skillFile.maxBytes) {
    throw Object.assign(new Error("技能包必须为 1 字节至 20 MB"), { status: 413 });
  }
  const result = await u.pluginInstall.installSkill(req.body.fileName, bytes, req.body.force === true);
  await u.multiTenant.modelGateway.recordAudit({
    actorId: actor.id,
    action: "skill.install",
    targetType: "skill",
    targetId: result.name,
    summary: `安装技能 ${result.name}`,
    details: { fileName: req.body.fileName, force: req.body.force === true },
  });
  res.json(success(result, "技能已安装"));
});
