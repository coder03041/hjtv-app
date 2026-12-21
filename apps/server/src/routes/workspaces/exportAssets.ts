import { Router } from "express";
import { zip } from "fflate";
import { lstat, open, readdir, realpath } from "@toonflow/file";
import { basename, extname, join, relative, sep } from "node:path";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { error } from "@/lib/responseFormat";

const router = Router();
const mediaExtensions = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4", ".webm", ".mov", ".mp3", ".wav", ".m4a", ".ogg"]);
const maxFileCount = 200;
const maxBytes = 500 * 1024 * 1024;

function encodeHeaderValue(value: string) {
  return encodeURIComponent(value).replace(/['()*]/g, character =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

export default router.post("/", validateFields({ directory: z.string().min(1).max(4096) }), async (req, res) => {
  const cwd = await u.workspace.resolveWorkspace(req, req.body.directory);
  const files: Record<string, Uint8Array> = Object.create(null);
  let fileCount = 0;
  let totalBytes = 0;

  async function collectMedia(directory: string, prefix = "") {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (res.destroyed) throw new Error("项目成品导出已取消");
      if (entry.name.startsWith(".")) continue;
      const path = join(directory, entry.name);
      const archivePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (/[\\:]/.test(archivePath)) {
        throw Object.assign(new Error("导出文件包含无法安全写入 ZIP 的名称"), { status: 400 });
      }
      const info = await lstat(path);
      if (info.isSymbolicLink()) continue;
      const actual = await realpath(path);
      if (!u.workspaceFile.isWithin(cwd, actual)) {
        throw Object.assign(new Error("导出文件超出当前工作区范围"), { status: 403 });
      }
      if (info.isDirectory()) {
        await collectMedia(actual, archivePath);
        continue;
      }
      if (!info.isFile() || !mediaExtensions.has(extname(entry.name).toLowerCase())) continue;
      if (fileCount >= maxFileCount) {
        throw Object.assign(new Error("当前项目成品素材超过 200 个，请精简后再导出"), { status: 413 });
      }
      if (totalBytes + info.size > maxBytes) {
        throw Object.assign(new Error("当前项目成品素材累计超过 500 MB，请分批导出"), { status: 413 });
      }
      const file = await open(actual, "r");
      try {
        const current = await file.stat();
        if (!current.isFile() || current.dev !== info.dev || current.ino !== info.ino) {
          throw Object.assign(new Error("导出文件在读取期间发生变化，请重试"), { status: 409 });
        }
        if (totalBytes + current.size > maxBytes) {
          throw Object.assign(new Error("当前项目成品素材累计超过 500 MB，请分批导出"), { status: 413 });
        }
        const bytes = Buffer.allocUnsafe(current.size);
        let offset = 0;
        while (offset < bytes.length) {
          if (res.destroyed) throw new Error("项目成品导出已取消");
          const result = await file.read(bytes, offset, bytes.length - offset, offset);
          if (!result.bytesRead) {
            throw Object.assign(new Error("导出文件在读取期间发生变化，请重试"), { status: 409 });
          }
          offset += result.bytesRead;
        }
        if ((await file.stat()).size !== current.size) {
          throw Object.assign(new Error("导出文件在读取期间发生变化，请重试"), { status: 409 });
        }
        const entryPath = relative(cwd, actual).split(sep).join("/");
        if (/[\\:]/.test(entryPath)) {
          throw Object.assign(new Error("导出文件包含无法安全写入 ZIP 的名称"), { status: 400 });
        }
        files[entryPath] = bytes;
        fileCount++;
        totalBytes += bytes.byteLength;
      } finally {
        await file.close();
      }
    }
  }

  await collectMedia(cwd);
  if (res.destroyed) return;
  if (fileCount === 0) {
    return res.status(404).json(error("当前项目暂无可导出的图片、视频或音频成品", null, 404));
  }
  const projectName = basename(cwd).slice(0, 64) || "project";
  const archive = await new Promise<Uint8Array>((resolve, reject) => {
    let cancel: (() => void) | undefined;
    const handleClose = () => {
      cancel?.();
      reject(new Error("项目成品导出已取消"));
    };
    res.once("close", handleClose);
    cancel = zip(files, { level: 0 }, (zipError, data) => {
      res.off("close", handleClose);
      if (zipError) reject(zipError);
      else resolve(data);
    });
  });
  res.set({
    "Content-Type": "application/zip",
    "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="project-assets.zip"; filename*=UTF-8''${encodeHeaderValue(`${projectName}-assets.zip`)}`,
    "X-Export-File-Count": String(fileCount),
  });
  return res.end(archive);
});
