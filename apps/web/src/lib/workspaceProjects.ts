import { ElMessageBox } from "element-plus";
import http from "@/lib/http";
import type useWorkspaceFiles from "@/lib/workspaceFiles";

export type WorkspaceProject = {
  name: string;
  directory: string;
  root?: boolean;
};

type WorkspaceEntry = { name: string; path: string; type: "file" | "directory" };
type WorkspaceFileReader = Pick<ReturnType<typeof useWorkspaceFiles>, "readJson">;
const reservedProjectNames = new Set(["assets", "remake", "成片"]);

export function validateProjectName(value?: string): string | true {
  const name = value?.trim() ?? "";
  if (!name) return "请输入项目名称";
  if (name === "." || name === "..") return "项目名称不能为 . 或 ..";
  if (name.length > 80) return "项目名称不能超过 80 个字符";
  if (/[\x00-\x1f\x7f-\x9f\\/<>:"|?*]/.test(name)) return "项目名称不能包含控制字符或 \\ / < > : \" | ? *";
  if (name.startsWith(".")) return "项目名称不能以 . 开头";
  if (reservedProjectNames.has(name.toLowerCase())) return "“assets”、“remake”和“成片”是系统保留目录名称，请使用其他项目名称";
  if (/[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) return "项目名称不是有效的文件夹名称";
  return true;
}

async function isBlankCanvasFile(files: WorkspaceFileReader, path: string, signal?: AbortSignal) {
  try {
    const data = await files.readJson<{ toonflowCanvas?: boolean; nodes?: unknown; edges?: unknown }>(path, signal);
    signal?.throwIfAborted();
    return data?.toonflowCanvas === true && Array.isArray(data.nodes) && data.nodes.length === 0
      && Array.isArray(data.edges) && data.edges.length === 0;
  } catch {
    signal?.throwIfAborted();
    return false;
  }
}

// 爆款复刻只允许空项目、remake 目录或仅含空画布的项目，避免把参考视频写入已有内容项目。
export async function isRemakeProjectSpace(files: WorkspaceFileReader, entries: WorkspaceEntry[], signal?: AbortSignal) {
  for (const entry of entries) {
    signal?.throwIfAborted();
    if (entry.type === "directory") {
      if (entry.name !== "remake") return false;
      continue;
    }
    if (!/\.json$/i.test(entry.name) || !await isBlankCanvasFile(files, entry.path, signal)) return false;
  }
  return true;
}

export async function listWorkspaceProjects(signal?: AbortSignal) {
  return http<{ directory: string; projects: WorkspaceProject[] }>({ method: "GET", url: "/api/workspaces/projects/list", signal });
}

export async function createWorkspaceProject(name: string) {
  const trimmed = name.trim();
  const validation = validateProjectName(trimmed);
  if (validation !== true) throw new Error(validation);
  return http<WorkspaceProject>({ method: "POST", url: "/api/workspaces/projects/create", data: { name: trimmed } });
}

export async function promptCreateProjectName(message = "请输入项目名称，项目文件夹将创建在当前工作空间根目录。") {
  try {
    const { value } = await ElMessageBox.prompt(message, "新建项目", {
      inputValue: "新项目",
      inputValidator: value => validateProjectName(value),
      confirmButtonText: "创建",
      cancelButtonText: "取消",
    });
    return value.trim();
  } catch (error) {
    if (error === "cancel" || error === "close") return "";
    throw error;
  }
}
