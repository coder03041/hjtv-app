import { Router } from "express";
import { success } from "@/lib/responseFormat";
import u from "@/utils";

export default Router().get("/", async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  const status = await u.ffmpeg.getStatus();
  const tenantRestricted = u.multiTenant.isEnabled() && u.multiTenant.requestIdentity(req)?.role !== "admin";
  if (!tenantRestricted) {
    res.set("Cache-Control", "no-store").json(success(status));
    return;
  }
  const unavailableMessage = "FFmpeg 暂不可用，请联系管理员";
  const sanitizeTool = (tool: typeof status.tools.ffmpeg) => {
    const { path, ...safe } = tool;
    return { ...safe, path: path ? "managed" : "", error: tool.error ? unavailableMessage : null };
  };
  res.set("Cache-Control", "no-store").json(success({
    ...status,
    directory: "",
    sources: [],
    download: status.download.error ? { ...status.download, error: unavailableMessage } : status.download,
    tools: {
      ffmpeg: sanitizeTool(status.tools.ffmpeg),
      ffprobe: sanitizeTool(status.tools.ffprobe),
    },
  }));
});
