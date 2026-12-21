import { Router } from "express";
import { readFile } from "@toonflow/file";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { error, success } from "@/lib/responseFormat";

export default Router().post("/", validateFields({
  name: z.string().min(1).max(64),
  path: z.string().min(1).max(1024).optional(),
}), async (req, res) => {
  await u.multiTenant.authorize(req);
  const { target, isMain } = await u.skillFile.locate(req.body.name, req.body.path);
  const bytes = await readFile(target);
  if (bytes.includes(0)) {
    return res.status(415).json(error("二进制文件不支持在线文本编辑", null, 415));
  }
  let content: string;
  try {
    content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return res.status(415).json(error("文件不是有效的 UTF-8 文本，不支持在线编辑", null, 415));
  }
  res.set("Cache-Control", "no-store").json(success({ path: req.body.path ?? "SKILL.md", content, isMain }));
});
