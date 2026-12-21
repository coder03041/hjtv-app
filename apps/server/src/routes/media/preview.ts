import { raw, Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";
import u from "@/utils";

const kindSchema = z.enum(["video", "image", "audio"]);

export default Router().post("/",
  (req, _res, next) => { u.mcpControl.assertAppRequest(req); next(); },
  validateFields({ kind: kindSchema }, "query"),
  raw({ type: "application/octet-stream", limit: "100mb", inflate: false }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length || req.body.length > 100 * 1024 * 1024) {
      throw Object.assign(new Error("预览媒体须为不超过 100 MB 的非空二进制文件"), { status: 400 });
    }
    const controller = new AbortController();
    const close = () => controller.abort();
    res.once("close", close);
    req.once("aborted", close);
    req.socket.once("close", close);
    try {
      if (req.aborted || res.destroyed) controller.abort();
      // 预览只处理请求体中的自包含字节，不按客户端路径访问磁盘；这里仍解析账号工作区根，防止越界身份或符号链接工作区继续使用接口。
      const workspaceRoot = await u.workspace.getWorkspaceRoot(req);
      await u.workspace.resolveWorkspace(req, workspaceRoot);
      const preview = await u.mediaPreview.createPreview(req.body, kindSchema.parse(req.query.kind), controller.signal);
      controller.signal.throwIfAborted();
      res.set({ "Content-Type": preview.mimeType, "Cache-Control": "no-store" }).send(preview.data);
    } finally {
      res.off("close", close);
      req.off("aborted", close);
      req.socket.off("close", close);
    }
  });
