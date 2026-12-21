import { Router } from "express";
import { z } from "zod";
import { success } from "@/lib/responseFormat";
import { resolveWorkspace } from "@/utils/workspace";
import { analyzeReferenceVideo } from "@/utils/viralRemake";

const schema = z.object({
  directory: z.string().trim().min(1).max(4096),
  videoPath: z.string().trim().min(1).max(4096),
  sceneThreshold: z.coerce.number().min(0.15).max(0.55).optional(),
  maxShots: z.coerce.number().int().min(4).max(24).optional(),
});

export default Router().post("/", async (req, res) => {
  const input = schema.parse(req.body);
  const cwd = await resolveWorkspace(req, input.directory);
  const operatorKey = `local:${req.ip ?? req.socket.remoteAddress ?? "unknown"}`;
  const controller = new AbortController();
  const abort = () => controller.abort(Object.assign(new Error("视频分析已取消"), { status: 499, code: "ABORT_ERR" }));
  res.once("close", abort);
  try {
    const result = await analyzeReferenceVideo({
      cwd,
      videoPath: input.videoPath,
      operatorKey,
      sceneThreshold: input.sceneThreshold,
      maxShots: input.maxShots,
      signal: controller.signal,
    });
    res.json(success(result, result.ffmpegReady ? "参考视频拉片完成" : "已保留参考视频"));
  } finally {
    res.off("close", abort);
  }
});
