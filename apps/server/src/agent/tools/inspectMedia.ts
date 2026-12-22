import { z } from "zod";
import type { ToolDefinition } from "@earendil-works/pi-coding-agent";
import { inspectMedia, inspectMediaSchema } from "@/utils/media/compose";

export function createInspectMediaTool(cwd: string): ToolDefinition {
  return {
    name: "inspectMedia", label: "媒体质检抽帧",
    description: "读取当前工作区图片、视频或音频的类型、宽高、时长、帧率与音频流信息；对视频可按指定秒数或均匀时间点抽取最多 6 张 JPEG 画面帧保存到 assets/qc/ 并随结果返回图片，便于直接查看质检。frames=0 时只读取元数据，图片和音频只返回元数据。",
    promptSnippet: "读取媒体元信息并抽取视频关键帧质检。",
    promptGuidelines: [
      "视频或图片生成完成后，可用 inspectMedia 抽查关键时间点的画面，查看返回图片确认主体、文字、构图是否异常；失败或明显异常按规则最多自动修正重试 1 次。",
      "frames=0 只返回元数据；图片和音频只返回元数据。",
    ],
    parameters: z.toJSONSchema(inspectMediaSchema, { io: "input", target: "draft-07" }),
    async execute(_toolCallId, params, signal) {
      signal?.throwIfAborted();
      const input = inspectMediaSchema.parse(params);
      const { result, images } = await inspectMedia(cwd, input, signal);
      return { content: [{ type: "text", text: JSON.stringify(result) }, ...images], details: result };
    },
  };
}
