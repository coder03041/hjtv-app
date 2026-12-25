import { z } from "zod";
import type { ToolDefinition } from "@earendil-works/pi-coding-agent";
import { setTimeout as delay } from "node:timers/promises";
import * as mediaTasks from "@/utils/media/tasks";
import { currentIdentity } from "@/utils/multiTenant/context";

const parameters = z.strictObject({
  taskIds: z.array(z.uuid()).min(1).max(20).describe("媒体任务 ID 列表"),
  timeoutSeconds: z.int().min(5).max(900).optional().describe("等待超时秒数，默认 420"),
});

const terminalStates = new Set(["succeeded", "failed", "cancelled", "interrupted"]);

type Snapshot = Awaited<ReturnType<typeof mediaTasks.status>>[number];

function taskError(snapshot: Snapshot, state: string) {
  const message = typeof snapshot.result?.message === "string" ? snapshot.result.message : undefined;
  if (message) return message;
  return state === "failed" ? "生成失败" : state === "cancelled" ? "生成已取消" : "生成已中断";
}

function summarize(snapshot: Snapshot) {
  const taskId = snapshot.taskId;
  const state = String(snapshot.state);
  if (state === "succeeded") {
    const files = (snapshot.result?.data ?? []).map(file => ({ path: file.path, mimeType: file.mimeType, mediaType: file.mediaType }));
    return { taskId, state, files };
  }
  if (terminalStates.has(state)) return { taskId, state, error: taskError(snapshot, state) };
  return { taskId, state };
}

export function createWaitMediaTaskTool(cwd: string): ToolDefinition {
  return {
    name: "waitMediaTask", label: "等待媒体任务",
    description: "只读轮询等待一批媒体生成任务进入终态（成功、失败、取消或中断），不会取消任务。当 generateImage、generateVideo、generateAudio 节点返回 generating 后，优先使用其返回的 taskIds；未返回时先用 nodeTools 的 getGenerationStatus 获取 taskId，需要结果时按每组最多 20 个任务等待终态。返回 JSON 中 succeeded 任务才带 files 真实输出路径。",
    promptSnippet: "等待媒体生成任务进入终态并返回真实输出路径。",
    promptGuidelines: [
      "节点返回 generating 只表示已提交：优先取节点返回的 taskIds；没有返回时用 nodeTools 的 getGenerationStatus 取得 taskId，需要继续制作或交付成片时用 waitMediaTask 等待终态。",
      "互不依赖的生成必须同一轮并行提交，每批去重后按每组最多 20 个 taskId 统一等待；禁止逐镜提交后逐个等待，禁止重复提交同一节点/任务。30–60 秒成片以 5 分钟内交付为目标，不要额外停等。",
      "只有 succeeded 返回的 files 路径才是真实生成结果，后续合成与质检必须使用这些路径；settled 为 false 仅表示等待超时，继续等待未完成项，不重新生成。",
    ],
    parameters: z.toJSONSchema(parameters, { io: "input", target: "draft-07" }),
    executionMode: "sequential",
    async execute(_toolCallId, params, signal) {
      signal?.throwIfAborted();
      const { taskIds, timeoutSeconds = 420 } = parameters.parse(params);
      const owner = currentIdentity() ?? null;
      const deadline = Date.now() + timeoutSeconds * 1000;
      let snapshots: Snapshot[];
      for (;;) {
        signal?.throwIfAborted();
        snapshots = await mediaTasks.status(cwd, taskIds, false, owner);
        signal?.throwIfAborted();
        const tasks = snapshots.map(summarize);
        const settled = tasks.every(task => terminalStates.has(task.state));
        if (settled || Date.now() >= deadline) {
          const result = { ok: true, settled, tasks };
          return { content: [{ type: "text", text: JSON.stringify(result) }], details: result };
        }
        const remaining = deadline - Date.now();
        if (remaining <= 0) continue;
        try {
          const waitMs = Math.min(500, remaining);
          if (signal) await delay(waitMs, undefined, { signal });
          else await delay(waitMs);
        } catch (error) {
          signal?.throwIfAborted();
          throw error;
        }
      }
    },
  };
}
