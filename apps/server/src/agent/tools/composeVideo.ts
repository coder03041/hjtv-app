import { z } from "zod";
import type { ToolDefinition } from "@earendil-works/pi-coding-agent";
import { composeVideo, composeVideoSchema } from "@/utils/media/compose";

export function createComposeVideoTool(cwd: string): ToolDefinition {
  return {
    name: "composeVideo", label: "合成成片",
    description: "把当前工作区内已生成或已有的视频、图片片段按顺序统一画幅并合成为最终成片 mp4，支持多段音频混合与字幕烧录，返回真实成片相对路径、分辨率、时长、音频与体积信息。片段均为工作区相对路径，图片片段必须提供 duration，视频片段可裁剪起点/终点和时长；最终成片写入工作区 成片/ 目录且不覆盖已有文件。",
    promptSnippet: "将所有视频/图片片段、音频轨与字幕合成为最终成片 mp4。",
    promptGuidelines: [
      "一键成片的所有片段完成后必须调用 composeVideo 产出最终成片 mp4，并检查返回 ok:true 与真实 path；不要把片段、图片或生成任务状态当成成片。",
      "path 只填写当前工作区相对路径；失败时按错误原因修正参数或素材后重试。",
    ],
    parameters: z.toJSONSchema(composeVideoSchema, { io: "input", target: "draft-07" }),
    executionMode: "sequential",
    async execute(_toolCallId, params, signal) {
      signal?.throwIfAborted();
      const input = composeVideoSchema.parse(params);
      const result = await composeVideo(cwd, input, signal);
      return { content: [{ type: "text", text: JSON.stringify(result) }], details: result };
    },
  };
}
