import { Router } from "express";
import { parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

const fields = {
  name: z.string().min(1).max(64),
  path: z.string().min(1).max(1024).optional(),
  content: z.string(),
};

export default Router().put("/", validateFields(fields), async (req, res) => {
  const actor = await u.multiTenant.authorize(req);
  const { name, path, content } = req.body as z.infer<z.ZodObject<typeof fields>>;
  if (Buffer.byteLength(content, "utf8") > u.skillFile.maxBytes) {
    throw Object.assign(new Error("技能文件不能超过 20 MB"), { status: 413 });
  }
  if (content.includes("\u0000")) throw Object.assign(new Error("内容不能包含空字符"), { status: 400 });
  const release = u.workspaceFile.lockWorkspaceFiles([u.skillFile.directory()]);
  let isMain = false;
  try {
    const located = await u.skillFile.locate(name, path);
    isMain = located.isMain;
    if (isMain) {
      try {
        const { frontmatter } = parseFrontmatter(content);
        if (frontmatter.name !== name || typeof frontmatter.description !== "string" || !frontmatter.description.trim()) {
          throw new Error("frontmatter");
        }
      } catch {
        throw Object.assign(new Error("SKILL.md 必须包含与原技能相同的小驼峰 name，以及非空 description"), { status: 400 });
      }
    }
    await u.workspaceFile.writeWorkspaceFile(located.target, content);
  } finally {
    release();
  }
  await u.multiTenant.modelGateway.recordAudit({
    actorId: actor.id,
    action: "skill.save",
    targetType: "skill",
    targetId: name,
    summary: `保存技能文件 ${path ?? "SKILL.md"}`,
    details: { path: path ?? "SKILL.md", isMain },
  });
  res.json(success(null, "技能文件已保存"));
});
