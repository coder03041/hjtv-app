import { Router } from "express";
import { lstat, readdir, realpath } from "@toonflow/file";
import { resolve } from "node:path";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { isInternalProjectName } from "@/lib/projectNames";

export default Router().get("/", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const directory = await u.workspace.getWorkspaceRoot(req);
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const projects: { name: string; directory: string; root?: boolean }[] = [];
    let hasLegacyCanvas = false;
    for (const entry of entries) {
      const name = entry.name;
      if (entry.isFile() && !entry.isSymbolicLink()) {
        const filePath = resolve(directory, name);
        const info = await lstat(filePath).catch((err: NodeJS.ErrnoException) => {
          if (err.code === "ENOENT" || err.code === "ENOTDIR") return null;
          throw err;
        });
        if (info?.isFile() && !info.isSymbolicLink()) {
          const actual = await realpath(filePath).catch((err: NodeJS.ErrnoException) => {
            if (err.code === "ENOENT" || err.code === "ENOTDIR") return null;
            throw err;
          });
          if (actual && u.workspaceFile.isWithin(directory, actual) && await u.workspaceFile.isCanvasFile(actual)) hasLegacyCanvas = true;
        }
        continue;
      }
      if (!entry.isDirectory() || entry.isSymbolicLink() || name.startsWith(".") || isInternalProjectName(name)) continue;
      const projectDirectory = resolve(directory, name);
      const info = await lstat(projectDirectory).catch((err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT" || err.code === "ENOTDIR") return null;
        throw err;
      });
      if (!info) continue;
      if (!info.isDirectory() || info.isSymbolicLink()) continue;
      const actual = await realpath(projectDirectory).catch((err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT" || err.code === "ENOTDIR") return null;
        throw err;
      });
      if (!actual) continue;
      if (!u.workspaceFile.isWithin(directory, actual)) continue;
      projects.push({ name, directory: actual });
    }
    projects.sort((left, right) => left.name.localeCompare(right.name, "zh-CN", { numeric: true }));
    if (hasLegacyCanvas) projects.unshift({ name: "当前工作空间", directory, root: true });
    res.json(success({ directory, projects }));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return res.status(404).json(error("目录不存在", null, 404));
    if (code === "EACCES" || code === "EPERM") return res.status(403).json(error("没有权限访问此目录", null, 403));
    throw err;
  }
});
