import { z } from "zod";
import type { ToolDefinition } from "@earendil-works/pi-coding-agent";
import { composeVideo, composeVideoSchema } from "@/utils/media/compose";

export function createComposeVideoTool(cwd: string): ToolDefinition {
  return {
    name: "composeVideo", label: "合成成片",
    description: "把当前工作区内已生成或已有的视频、图片片段按顺序统一画幅并合成为最终成片 mp4，支持多段音频混合与字幕烧录，返回真实成片相对路径、分辨率、时长、音频与体积信息。片段均为工作区相对路径，图片片段必须提供 duration，视频片段可裁剪起点/终点和时长；最终成片写入工作区 成片/ 目录且不覆盖已有文件。",
    promptSnippet: "将所有视频/图片片段、音频轨与字幕合成为最终成片 mp4。",
    promptGuidelines: [
      "一键成片素材齐备后立即调用 composeVideo，核对 ok:true、真实 path、画幅和时长。只用工作区相对路径；片段和任务状态不能当成成片。",
      "需声音时检查 hasAudio:true，音轨存在不能证明讲话清楚。按用户静音或无讲话声要求处理。优先保留同期声或原生人声，缺失、不可用或指定独立配音时才用 TTS，同一句不能混入重复人声。",
      "audioTracks 的 start 和 end 裁剪音源，不控制入场时间。分时配音先对齐成整轨或逐段合成，避免多条人声同时从零秒播放。",
      "subtitles 用成片时间，台词字幕与讲话同步。文本只用文字、数字和必要空格或换行，数字符号先按原意转写，例如 9.9 元写成九点九元，避免去标点后变成 99 元。",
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
