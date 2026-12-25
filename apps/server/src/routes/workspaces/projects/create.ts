import { Router } from "express";
import { lstat, mkdir, readdir, rmdir, realpath } from "@toonflow/file";
import { join } from "node:path";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { error, success } from "@/lib/responseFormat";
import { isInternalProjectName } from "@/lib/projectNames";

const inputSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
});

const initialCanvas = `${JSON.stringify({
  toonflowCanvas: true,
  nodes: [],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
}, null, 2)}\n`;

function validateProjectName(name: string, rawName = name) {
  const isInternalName = isInternalProjectName(name);
  if (/[\x00-\x1f\x7f-\x9f]/.test(rawName)
    || name.startsWith(".") || isInternalName || /[\\/<>:\"|?*]/.test(name)
    || /[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
    throw Object.assign(new Error(isInternalName ? "项目名称无效：保留名称" : "项目名称无效"), { status: 400 });
  }
  return name;
}

async function cleanupCreatedDirectory(root: string, directory: string, createdInfo: Awaited<ReturnType<typeof lstat>>) {
  try {
    const current = await lstat(directory).catch((err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT" || err.code === "ENOTDIR") return null;
      throw err;
    });
    if (!current) return;
    const actual = await realpath(directory);
    if (actual !== directory || current.ino !== createdInfo.ino || current.dev !== createdInfo.dev
      || !current.isDirectory() || current.isSymbolicLink() || !u.workspaceFile.isWithin(root, actual)) return;
    if ((await readdir(directory)).length === 0) await rmdir(directory);
  } catch (cleanupError) {
    console.warn(`创建项目失败，清理空目录失败：${directory}`, cleanupError);
  }
}

export default Router().post("/", validateFields(inputSchema), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { name: rawName } = inputSchema.parse(req.body);
  const sourceName = typeof req.body?.name === "string" ? req.body.name : rawName;
  const name = validateProjectName(rawName.trim(), sourceName);
  const root = await u.workspace.getWorkspaceRoot(req);
  const directory = join(root, name);
  const release = u.workspaceFile.lockWorkspaceFiles([root]);
  let createdDirectory = false;
  let createdInfo: Awaited<ReturnType<typeof lstat>> | undefined;
  try {
    try {
      await mkdir(directory, { mode: 0o700 });
      createdDirectory = true;
      createdInfo = await lstat(directory);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") return res.status(409).json(error("项目名称已存在", null, 409));
      throw err;
    }
    const actualDirectory = await realpath(directory);
    if (!u.workspaceFile.isWithin(root, actualDirectory)) throw Object.assign(new Error("项目目录超出工作区范围"), { status: 403 });
    const info = await lstat(actualDirectory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw Object.assign(new Error("项目目录必须是普通目录"), { status: 403 });
    const canvasPath = join(actualDirectory, "画布1.json");
    await u.workspaceFile.writeWorkspaceFile(canvasPath, initialCanvas, true);
    res.json(success({ name, directory: actualDirectory }));
  } catch (err) {
    if (createdDirectory && createdInfo) {
      await cleanupCreatedDirectory(root, directory, createdInfo);
    }
    throw err;
  } finally {
    release();
  }
});
