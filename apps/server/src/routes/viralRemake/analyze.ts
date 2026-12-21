import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

const fields = {
  directory: z.string().trim().min(1).max(4096),
  videoPath: z.string().trim().min(1).max(4096),
  sceneThreshold: z.coerce.number().min(0.15).max(0.55).optional(),
  maxShots: z.coerce.number().int().min(4).max(24).optional(),
};
const schema = z.object(fields);

export default Router().post("/", validateFields(schema), async (req, res) => {
  const input = schema.parse(req.body);
  const identity = u.multiTenant.requestIdentity(req);
  const operatorKey = identity?.id
    ? `user:${identity.id}`
    : `ip:${req.ip ?? req.socket.remoteAddress ?? "unknown"}`;
  const cwd = await u.workspace.resolveWorkspace(req, input.directory);
  const controller = new AbortController();
  const abort = () => controller.abort(Object.assign(new Error("视频分析已取消"), { status: 499, code: "ABORT_ERR" }));
  res.once("close", abort);
  try {
    const result = await u.viralRemake.analyzeReferenceVideo({
      cwd,
      videoPath: input.videoPath,
      operatorKey,
      sceneThreshold: input.sceneThreshold,
      maxShots: input.maxShots,
      signal: controller.signal,
    });
    res.json(success(result, result.ffmpegReady ? "参考视频拉片完成" : "已保留参考视频"));
  } catch (error) {
    if (controller.signal.aborted && res.destroyed) return;
    throw error;
  } finally {
    res.off("close", abort);
  }
});
