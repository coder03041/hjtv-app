import { dirname, join } from "node:path";
import { constants, open } from "@toonflow/file";
import { z } from "zod";
import conf from "@/utils/conf";
import { isProductionEnv } from "@/lib/runtimeEnv";
import { isEnabled } from "@/utils/multiTenant/mode";
import type { ExplorePage, ExploreParams, ExploreProcess } from "./types";

export function isExploreUrl(value: unknown, allowEmpty = false): value is string {
  if (allowEmpty && value === "") return true;
  if (typeof value !== "string" || !URL.canParse(value)) return false;
  const url = new URL(value);
  return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
}

// 开发/测试环境默认统一本机调试；正式环境开启多租户且未配置 HJTV_API_BASE_URL 时同样使用本地公开目录。
export function useLocalExplore() {
  return !process.env.HJTV_API_BASE_URL?.trim() && (!isProductionEnv() || isEnabled());
}

const id = z.string().trim().min(1).max(200);
const mediaUrl = z.string().refine(value => isExploreUrl(value, true));
const project = z.object({
  id, title: z.string().trim().min(1), coverUrl: mediaUrl,
  author: z.strictObject({ id, name: z.string().trim().min(1), avatarUrl: mediaUrl.optional() }),
  likeCount: z.number().int().nonnegative(), collectionCount: z.number().int().nonnegative(),
});
const detail = project.extend({
  description: z.string(), videoUrl: mediaUrl, shareUrl: z.string().refine(value => isExploreUrl(value)),
});
const catalog = z.strictObject({
  categories: z.array(z.strictObject({ id, name: z.string().trim().min(1) })),
  list: z.array(z.strictObject({
    ...detail.shape, categoryId: id.optional(),
    // 画布内的节点、分组和连线由 getExploreProcess 统一校验。
    process: z.custom<ExploreProcess>(value => !!value && typeof value === "object"
      && "canvases" in value && Array.isArray(value.canvases) && value.canvases.length > 0).optional(),
    downloadUrl: z.string().refine(value => isExploreUrl(value) && new URL(value).protocol === "https:").optional(),
  })),
}).refine(({ categories, list }) => {
  const ids = new Set(categories.map(item => item.id));
  return ids.size === categories.length && new Set(list.map(item => item.id)).size === list.length
    && list.every(item => !item.categoryId || ids.has(item.categoryId));
});

async function readCatalog(signal?: AbortSignal) {
  signal?.throwIfAborted();
  // ACT: 单机小目录按文件顺序读取，上限 8 MiB。仅此文件对所有创作账号公开，不扫描工作区。
  const path = join(dirname(conf.path), "exploreProjects.json");
  try {
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > 8 * 1024 * 1024) throw new Error("探索项目响应格式不正确");
      return catalog.parse(JSON.parse(await file.readFile({ encoding: "utf8", signal })));
    } finally {
      await file.close();
    }
  } catch (error) {
    signal?.throwIfAborted();
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw Object.assign(new Error("加载作品失败，请重试"), { status: 503 });
  }
}

export async function listLocalProjects(params: ExploreParams, signal?: AbortSignal): Promise<ExplorePage> {
  const data = await readCatalog(signal);
  if (!data) return { categories: [], list: [], nextCursor: null, source: "unconfigured" };
  const keyword = params.searchKeyword?.trim().toLowerCase();
  const matches = data.list.filter(item => (!params.categoryId || params.categoryId === item.categoryId)
    && (!keyword || [item.title, item.author.name, item.description].some(text => text.toLowerCase().includes(keyword))));
  const start = params.cursor === undefined ? 0 : matches.findIndex(item => item.id === params.cursor) + 1;
  if (params.cursor !== undefined && !start) {
    throw Object.assign(new Error("分页游标无效。首次查询请省略 cursor；续页时请原样传入上次返回的 nextCursor。"), { status: 400 });
  }
  const list = matches.slice(start, start + params.limit).map(item => project.parse(item));
  const nextCursor = start + params.limit < matches.length ? list.at(-1)!.id : null;
  return { categories: data.categories, list, nextCursor, source: "local" };
}

export async function getLocalProject(projectId: string, signal?: AbortSignal) {
  const data = await readCatalog(signal);
  const item = data?.list.find(item => item.id === projectId);
  if (!item) throw Object.assign(new Error("加载作品详情失败"), { status: 404 });
  return {
    detail: { ...detail.parse(item), hasProcess: !!item.process, hasDownload: !!item.downloadUrl },
    process: item.process, downloadUrl: item.downloadUrl,
  };
}
