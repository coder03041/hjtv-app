import { execFile } from "node:child_process";
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import { lstat, mkdir, open, readFile, realpath, rm, writeAtomic } from "@toonflow/file";
import conf from "@/utils/conf";
import { getStatus } from "@/utils/ffmpeg";
import { resolveWorkspacePath } from "@/utils/workspace/files";

const categoryIds = ["general", "promo", "explainer", "editing", "shorts", "avatar", "story", "motion", "craft", "music"] as const;
const securityGrades = ["safe", "caution"] as const;
const videoExtensions = new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v"]);
const maxVideoBytes = 100 * 1024 * 1024;
const minShotSeconds = 0.35;
const totalAnalysisTimeout = 90_000;
const videoHeaderError = "参考视频文件头校验未通过，请上传有效的 MP4/MOV/WebM/MKV 视频";
const analysisBusyError = "当前视频拉片任务较多，请稍后再试";
const noFfmpegFallbackReason = "当前服务尚未安装 FFmpeg，已为你保留参考视频，可直接进入工作区由多模态 AI 进行直连拉片分析。";
const isoBmffBoxTypes = new Set(["ftyp", "moov", "mdat", "wide", "free", "skip"]);
const activeAnalysisOperators = new Set<string>();
let activeAnalysisCount = 0;

export type VideoSkillCategoryId = typeof categoryIds[number];
export type VideoSkillSecurityGrade = typeof securityGrades[number];
export type VideoSkillsSort = "stars" | "tested";

export interface VideoSkillsQuery {
  category?: "all" | VideoSkillCategoryId;
  q?: string;
  securityGrade?: "all" | VideoSkillSecurityGrade;
  testedOnly?: boolean;
  sort?: VideoSkillsSort;
  page?: number;
  limit?: number;
}

interface RawBenchmark {
  rank?: unknown;
  name?: unknown;
  repo_full_name?: unknown;
  url?: unknown;
  stars_at_test?: unknown;
  checks_passed?: unknown;
  copy_readable?: unknown;
  has_audio?: unknown;
  visual_verdict?: unknown;
  duration?: unknown;
  evidence_url?: unknown;
}

interface RawVideoSkill {
  id?: unknown;
  repo_full_name?: unknown;
  path?: unknown;
  url?: unknown;
  stars?: unknown;
  kind?: unknown;
  description_zh?: unknown;
  description_en?: unknown;
  security_grade?: unknown;
  audit_url?: unknown;
  language?: unknown;
  license?: unknown;
  tested?: unknown;
  opus_showcase?: unknown;
  benchmark?: RawBenchmark | null;
}

interface RawCategory {
  id?: unknown;
  icon?: unknown;
  zh?: unknown;
  en?: unknown;
  summary?: unknown;
  count?: unknown;
}

interface RawCatalog {
  snapshot_date?: unknown;
  total_skills?: unknown;
  security_summary?: unknown;
  categories?: unknown;
  tested_benchmarks?: unknown;
  skills?: unknown;
}

export interface VideoSkillBenchmark {
  rank: number | null;
  name: string;
  repoFullName: string;
  url: string;
  starsAtTest: string;
  checksPassed: string;
  copyReadable: string;
  hasAudio: string;
  visualVerdict: string;
  duration: string;
  evidenceUrl: string;
}

export interface VideoSkillItem {
  id: string;
  repoFullName: string;
  path: string | null;
  url: string;
  stars: number;
  kind: VideoSkillCategoryId;
  descriptionZh: string;
  descriptionEn: string;
  securityGrade: VideoSkillSecurityGrade;
  auditUrl: string;
  language: string;
  license: string;
  tested: boolean;
  opusShowcase: boolean;
  benchmark: VideoSkillBenchmark | null;
}

export interface VideoSkillsCatalogResult {
  snapshotDate: string;
  totalSkills: number;
  securitySummary: Record<VideoSkillSecurityGrade, number>;
  categories: Array<{
    id: VideoSkillCategoryId;
    icon: string;
    nameZh: string;
    nameEn: string;
    summary: string;
    count: number;
  }>;
  total: number;
  page: number;
  limit: number;
  items: VideoSkillItem[];
}

interface ParsedCatalog {
  snapshotDate: string;
  totalSkills: number;
  securitySummary: Record<VideoSkillSecurityGrade, number>;
  categories: VideoSkillsCatalogResult["categories"];
  skills: VideoSkillItem[];
  testedSkills: VideoSkillItem[];
}

let catalogCache: { path: string; value: ParsedCatalog } | undefined;

function invalid(message: string, status = 400, code?: string) {
  return Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
}

function acquireAnalysisSlot(operatorKey: string) {
  const key = operatorKey.trim() || "unknown";
  if (activeAnalysisOperators.has(key) || activeAnalysisCount >= 3) throw invalid(analysisBusyError, 429, "VIDEO_ANALYSIS_BUSY");
  activeAnalysisOperators.add(key);
  activeAnalysisCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeAnalysisOperators.delete(key);
    activeAnalysisCount -= 1;
  };
}

function videoInputFormatArgs(source: string) {
  const extension = extname(source).toLocaleLowerCase();
  if ([".mp4", ".mov", ".m4v"].includes(extension)) return ["-f", "mov", "-protocol_whitelist", "file"];
  if ([".webm", ".mkv"].includes(extension)) return ["-f", "matroska", "-protocol_whitelist", "file"];
  throw invalid("参考视频格式不受支持");
}

function hasTextHeader(header: Uint8Array) {
  const prefix = Buffer.from(header.subarray(0, 16)).toString("latin1");
  return prefix.startsWith("#EXTM3U") || prefix.length >= 8 && /^[\t\n\r\x20-\x7e]+$/.test(prefix);
}

async function assertVideoFileHeader(path: string) {
  const file = await open(path, "r");
  let header: Buffer;
  try {
    const buffer = Buffer.alloc(32);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    header = buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }

  const extension = extname(path).toLocaleLowerCase();
  if ([".mp4", ".mov", ".m4v"].includes(extension)) {
    const boxType = header.length >= 8 ? header.subarray(4, 8).toString("latin1") : "";
    if (hasTextHeader(header) || !isoBmffBoxTypes.has(boxType)) throw invalid(videoHeaderError, 422, "VIDEO_HEADER_INVALID");
    return;
  }
  if ([".webm", ".mkv"].includes(extension)
    && (header.length < 4 || header[0] !== 0x1a || header[1] !== 0x45 || header[2] !== 0xdf || header[3] !== 0xa3)) {
    throw invalid(videoHeaderError, 422, "VIDEO_HEADER_INVALID");
  }
}

function stringValue(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function integerValue(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : fallback;
}

function booleanValue(value: unknown) {
  return value === true;
}

function categoryValue(value: unknown): VideoSkillCategoryId {
  if (typeof value === "string" && (categoryIds as readonly string[]).includes(value)) return value as VideoSkillCategoryId;
  throw invalid("技能目录分类数据无效", 503);
}

function securityValue(value: unknown): VideoSkillSecurityGrade {
  if (typeof value === "string" && (securityGrades as readonly string[]).includes(value)) return value as VideoSkillSecurityGrade;
  throw invalid("技能目录安全评级数据无效", 503);
}

function benchmarkValue(value: RawBenchmark | null | undefined): VideoSkillBenchmark | null {
  if (!value || typeof value !== "object") return null;
  return {
    rank: typeof value.rank === "number" && Number.isSafeInteger(value.rank) ? value.rank : null,
    name: stringValue(value.name),
    repoFullName: stringValue(value.repo_full_name),
    url: stringValue(value.url),
    starsAtTest: stringValue(value.stars_at_test),
    checksPassed: stringValue(value.checks_passed),
    copyReadable: stringValue(value.copy_readable),
    hasAudio: stringValue(value.has_audio),
    visualVerdict: stringValue(value.visual_verdict),
    duration: stringValue(value.duration),
    evidenceUrl: stringValue(value.evidence_url),
  };
}

function benchmarkItem(benchmark: RawBenchmark): VideoSkillItem {
  const repoFullName = stringValue(benchmark.repo_full_name).trim();
  if (!repoFullName) throw invalid("技能目录实测条目缺少仓库名称", 503);
  const name = stringValue(benchmark.name).trim() || repoFullName;
  const stars = Number(stringValue(benchmark.stars_at_test).replaceAll(",", ""));
  return {
    id: repoFullName,
    repoFullName,
    path: null,
    url: stringValue(benchmark.url) || `https://github.com/${repoFullName}`,
    stars: Number.isFinite(stars) ? Math.max(0, Math.round(stars)) : 0,
    kind: "general",
    descriptionZh: `端到端实测技能：${name}（分类清单未收录，安全评级按保守值处理）`,
    descriptionEn: `End-to-end benchmarked video skill: ${name} (not listed in the category catalog; conservative security grade)`,
    securityGrade: "caution",
    auditUrl: `https://agentskillshub.top/skill/${repoFullName}/`,
    language: "-",
    license: "-",
    tested: true,
    opusShowcase: false,
    benchmark: benchmarkValue(benchmark),
  };
}

function repoLeaf(value: string) {
  return value.split("/").at(-1)?.toLocaleLowerCase() ?? value.toLocaleLowerCase();
}

function parseCatalog(value: unknown): ParsedCatalog {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid("技能目录格式无效", 503);
  const raw = value as RawCatalog;
  if (!Array.isArray(raw.skills) || !Array.isArray(raw.categories)) throw invalid("技能目录缺少技能或分类数据", 503);
  const skills = raw.skills.map(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw invalid("技能目录条目无效", 503);
    const skill = item as RawVideoSkill;
    const id = stringValue(skill.id).trim();
    const repoFullName = stringValue(skill.repo_full_name).trim();
    if (!id || !repoFullName) throw invalid("技能目录条目缺少标识", 503);
    return {
      id,
      repoFullName,
      path: typeof skill.path === "string" && skill.path.trim() ? skill.path.trim() : null,
      url: stringValue(skill.url),
      stars: Math.max(0, integerValue(skill.stars)),
      kind: categoryValue(skill.kind),
      descriptionZh: stringValue(skill.description_zh),
      descriptionEn: stringValue(skill.description_en),
      securityGrade: securityValue(skill.security_grade),
      auditUrl: stringValue(skill.audit_url),
      language: stringValue(skill.language, "-"),
      license: stringValue(skill.license, "-"),
      tested: booleanValue(skill.tested),
      opusShowcase: booleanValue(skill.opus_showcase),
      benchmark: benchmarkValue(skill.benchmark),
    } satisfies VideoSkillItem;
  });
  const categories = raw.categories.map(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw invalid("技能目录分类无效", 503);
    const category = item as RawCategory;
    return {
      id: categoryValue(category.id),
      icon: stringValue(category.icon),
      nameZh: stringValue(category.zh),
      nameEn: stringValue(category.en),
      summary: stringValue(category.summary),
      count: Math.max(0, integerValue(category.count)),
    };
  });
  const summary = raw.security_summary && typeof raw.security_summary === "object" && !Array.isArray(raw.security_summary)
    ? raw.security_summary as Record<string, unknown>
    : {};
  const securitySummary = {
    safe: Math.max(0, integerValue(summary.safe)),
    caution: Math.max(0, integerValue(summary.caution)),
  };
  const testedSkills = new Map<string, VideoSkillItem>();
  for (const skill of skills) {
    if (skill.tested) testedSkills.set(skill.repoFullName.toLocaleLowerCase(), skill);
  }
  if (Array.isArray(raw.tested_benchmarks)) {
    for (const value of raw.tested_benchmarks) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const benchmark = value as RawBenchmark;
      const benchmarkRepo = stringValue(benchmark.repo_full_name);
      const benchmarkName = stringValue(benchmark.name);
      const matched = benchmarkRepo
        ? skills.find(skill => skill.repoFullName.toLocaleLowerCase() === benchmarkRepo.toLocaleLowerCase()
          || repoLeaf(skill.repoFullName) === repoLeaf(benchmarkRepo)
          || repoLeaf(skill.id) === repoLeaf(benchmarkRepo))
        : undefined;
      const item = matched
        ? { ...matched, tested: true, benchmark: benchmarkValue(benchmark) }
        : benchmarkItem({ ...benchmark, name: benchmarkName || benchmarkRepo });
      testedSkills.set(item.repoFullName.toLocaleLowerCase(), item);
    }
  }
  return {
    snapshotDate: stringValue(raw.snapshot_date),
    totalSkills: integerValue(raw.total_skills) || skills.length,
    securitySummary,
    categories,
    skills,
    testedSkills: [...testedSkills.values()],
  };
}

function catalogCandidates() {
  const moduleRoot = resolve(import.meta.dirname, "../../../../..");
  return [...new Set([
    resolve(dirname(conf.path), "skills/viralRemake/resources/skillsCatalog.json"),
    resolve(moduleRoot, "packages/skills/viralRemake/resources/skillsCatalog.json"),
    resolve(import.meta.dirname, "../skills/viralRemake/resources/skillsCatalog.json"),
    resolve(import.meta.dirname, "../../skills/viralRemake/resources/skillsCatalog.json"),
    resolve(process.cwd(), "packages/skills/viralRemake/resources/skillsCatalog.json"),
    resolve(process.cwd(), "build/skills/viralRemake/resources/skillsCatalog.json"),
  ])];
}

async function loadCatalog() {
  if (catalogCache) return catalogCache.value;
  for (const path of catalogCandidates()) {
    let content: string;
    try {
      content = await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw invalid("技能目录读取失败", 503);
    }
    let value: unknown;
    try {
      value = JSON.parse(content);
    } catch {
      throw invalid("技能目录 JSON 解析失败", 503);
    }
    const parsed = parseCatalog(value);
    catalogCache = { path, value: parsed };
    return parsed;
  }
  throw invalid("未找到内置爆款复刻技能目录", 503);
}

function searchTerms(value: string) {
  return value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
}

function matchesSearch(skill: VideoSkillItem, terms: string[]) {
  const fields = [skill.id, skill.repoFullName, skill.descriptionZh, skill.descriptionEn, skill.language].map(value => value.toLocaleLowerCase());
  return terms.every(term => fields.some(field => field.includes(term)));
}

function normalizeQuery(query: VideoSkillsQuery) {
  const category = query.category ?? "all";
  if (category !== "all" && !(categoryIds as readonly string[]).includes(category)) throw invalid("技能分类无效");
  const securityGrade = query.securityGrade ?? "all";
  if (securityGrade !== "all" && !(securityGrades as readonly string[]).includes(securityGrade)) throw invalid("安全评级无效");
  const q = query.q?.trim() ?? "";
  if (q.length > 100) throw invalid("搜索关键词不能超过 100 个字符");
  const sort = query.sort ?? "stars";
  if (sort !== "stars" && sort !== "tested") throw invalid("排序方式无效");
  const page = query.page ?? 1;
  const limit = query.limit ?? 24;
  if (!Number.isSafeInteger(page) || page < 1) throw invalid("页码必须大于等于 1");
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 48) throw invalid("每页数量必须为 1 至 48");
  return { category, q, securityGrade, testedOnly: query.testedOnly === true, sort, page, limit };
}

export async function queryVideoSkillsCatalog(query: VideoSkillsQuery = {}): Promise<VideoSkillsCatalogResult> {
  const options = normalizeQuery(query);
  const catalog = await loadCatalog();
  const terms = searchTerms(options.q);
  const source = options.testedOnly ? catalog.testedSkills : catalog.skills;
  const matched = source.filter(skill =>
    (options.category === "all" || skill.kind === options.category)
    && (options.securityGrade === "all" || skill.securityGrade === options.securityGrade)
    && (!terms.length || matchesSearch(skill, terms))
  );
  matched.sort((left, right) => {
    if (options.sort === "tested") {
      const tested = Number(right.tested) - Number(left.tested);
      if (tested) return tested;
      const rank = (left.benchmark?.rank ?? Number.MAX_SAFE_INTEGER) - (right.benchmark?.rank ?? Number.MAX_SAFE_INTEGER);
      if (rank) return rank;
    }
    return right.stars - left.stars || left.id.localeCompare(right.id);
  });
  const offset = (options.page - 1) * options.limit;
  return {
    snapshotDate: catalog.snapshotDate,
    totalSkills: catalog.totalSkills,
    securitySummary: catalog.securitySummary,
    categories: catalog.categories,
    total: matched.length,
    page: options.page,
    limit: options.limit,
    items: matched.slice(offset, offset + options.limit),
  };
}

interface ProcessResult {
  stdout: string;
  stderr: string;
}

function runCommand(executable: string, args: string[], signal: AbortSignal, label: string, timeoutMs?: number, maxBuffer = 16 * 1024 * 1024) {
  return new Promise<ProcessResult>((resolveResult, reject) => {
    execFile(executable, args, {
      encoding: "utf8",
      signal,
      timeout: timeoutMs,
      killSignal: "SIGKILL",
      maxBuffer,
      windowsHide: true,
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "FFREPORT")),
    }, (error, stdout, stderr) => {
      if (!error) {
        resolveResult({ stdout: String(stdout), stderr: String(stderr) });
        return;
      }
      if (signal.aborted) {
        const reason = signal.reason as { name?: unknown; code?: unknown } | undefined;
        if (reason?.name === "TimeoutError" || reason?.code === "ETIMEDOUT") reject(invalid(`${label}超时`, 504, "ETIMEDOUT"));
        else reject(invalid("视频分析已取消", 499, "ABORT_ERR"));
        return;
      }
      const failure = error as NodeJS.ErrnoException & { killed?: boolean };
      if (failure.code === "ETIMEDOUT" || failure.killed) {
        reject(invalid(`${label}超时`, 504, "ETIMEDOUT"));
        return;
      }
      reject(invalid(`${label}失败`, 422, "PROCESS_FAILED"));
    });
  });
}

async function commandAvailable(executable: string, signal: AbortSignal) {
  try {
    await runCommand(executable, ["-version"], signal, executable, 5_000, 512 * 1024);
    return true;
  } catch {
    return false;
  }
}

async function resolveFfmpegTools(signal: AbortSignal) {
  const status = await getStatus().catch(() => null);
  if (!status) return null;
  let ffmpeg = status?.tools.ffmpeg.path && !status.tools.ffmpeg.error ? status.tools.ffmpeg.path : null;
  let ffprobe = status?.tools.ffprobe.path && !status.tools.ffprobe.error ? status.tools.ffprobe.path : null;
  if (status.config.mode !== "download") {
    if (!ffmpeg && await commandAvailable("ffmpeg", signal)) ffmpeg = "ffmpeg";
    if (!ffprobe && await commandAvailable("ffprobe", signal)) ffprobe = "ffprobe";
  }
  signal.throwIfAborted();
  return ffmpeg && ffprobe ? { ffmpeg, ffprobe } : null;
}

async function assertNoSymlinkChain(root: string, relativePath: string) {
  let current = root;
  for (const part of relativePath.split(/[\\/]/).filter(Boolean)) {
    current = resolve(current, part);
    const info = await lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!info) break;
    if (info.isSymbolicLink()) throw invalid("不能通过符号链接分析视频", 403, "SYMLINK_REJECTED");
  }
}

function workspaceRelative(root: string, path: string) {
  const value = relative(root, path);
  if (!value || value === ".." || value.startsWith(`..${sep}`) || isAbsolute(value)) throw invalid("视频路径超出当前工作区", 403);
  return value.split(sep).join("/");
}

function parseFrameRate(value: unknown) {
  if (typeof value !== "string") return 0;
  const [top, bottom] = value.split("/").map(Number);
  if (!Number.isFinite(top) || !Number.isFinite(bottom) || top <= 0 || bottom <= 0) return 0;
  return top / bottom;
}

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  nb_frames?: string;
  duration?: string;
  sample_rate?: string;
  channels?: number;
  tags?: Record<string, unknown>;
}

interface ProbeResult {
  streams?: ProbeStream[];
  format?: {
    duration?: string;
    size?: string;
    bit_rate?: string;
    tags?: Record<string, unknown>;
  };
}

function tagsHint(tags: Record<string, unknown> | undefined) {
  return tags ? JSON.stringify(tags) : "";
}

async function probeVideo(ffprobe: string, source: string, signal: AbortSignal) {
  const result = await runCommand(ffprobe, ["-v", "error", ...videoInputFormatArgs(source), "-show_format", "-show_streams", "-of", "json", source],
    signal, "视频探测", 20_000);
  let parsed: ProbeResult;
  try {
    parsed = JSON.parse(result.stdout) as ProbeResult;
  } catch {
    throw invalid("无法解析视频元数据", 422);
  }
  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const video = streams.find(stream => stream.codec_type === "video");
  if (!video) throw invalid("请选择包含视频画面的文件", 422);
  const audio = streams.find(stream => stream.codec_type === "audio");
  const duration = Number(parsed.format?.duration ?? video.duration ?? 0);
  const fps = parseFrameRate(video.avg_frame_rate) || parseFrameRate(video.r_frame_rate) || 30;
  const width = Number(video.width ?? 0);
  const height = Number(video.height ?? 0);
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw invalid("无法读取有效的视频时长或画面尺寸", 422);
  }
  const tagBlob = `${tagsHint(parsed.format?.tags)} ${tagsHint(video.tags)}`.toLocaleLowerCase();
  const transcodedHints = ["Tencent CAPD MTS", "Wxmm_", "vid:v", "TikTok", "Douyin"]
    .filter(marker => tagBlob.includes(marker.toLocaleLowerCase()));
  const allTags = { ...(parsed.format?.tags ?? {}), ...(video.tags ?? {}) };
  const aigcHints = Object.entries(allTags)
    .filter(([key, value]) => `${key} ${String(value)}`.toLocaleLowerCase().includes("aigc"))
    .map(([key]) => key);
  const frameCount = Number(video.nb_frames);
  return {
    duration: Math.round(duration * 1000) / 1000,
    width,
    height,
    fps: Math.round(fps * 1000) / 1000,
    totalFrames: Number.isSafeInteger(frameCount) && frameCount > 0 ? frameCount : Math.round(duration * fps),
    videoCodec: video.codec_name ?? "unknown",
    hasAudio: !!audio,
    audioCodec: audio?.codec_name ?? null,
    audioSampleRate: audio?.sample_rate ? Number(audio.sample_rate) : null,
    audioChannels: audio?.channels ?? null,
    bitrateKbps: Math.round(Number(parsed.format?.bit_rate ?? 0) / 100) / 10,
    transcodedHints,
    aigcHints,
  };
}

async function detectShots(ffmpeg: string, source: string, duration: number, sceneThreshold: number, maxShots: number, signal: AbortSignal) {
  const result = await runCommand(ffmpeg, [
    "-hide_banner", "-nostdin", ...videoInputFormatArgs(source), "-i", source,
    "-filter:v", `select='gt(scene,${sceneThreshold})',showinfo`, "-f", "null", "-",
  ], signal, "切镜分析", 45_000);
  const times = [...result.stderr.matchAll(/pts_time:([\d.]+)/g)]
    .map(match => Number(match[1]))
    .filter(time => Number.isFinite(time) && time >= minShotSeconds && time <= duration - minShotSeconds)
    .sort((left, right) => left - right);
  const cuts: number[] = [];
  for (const time of times) {
    if (!cuts.length || time - cuts.at(-1)! >= minShotSeconds) cuts.push(Math.round(time * 1000) / 1000);
  }
  let points: number[];
  if (!cuts.length && duration > 10) {
    const segments = Math.min(6, maxShots);
    points = Array.from({ length: segments + 1 }, (_, index) => Math.round(duration * index / segments * 1000) / 1000);
  } else {
    points = [0, ...cuts, Math.round(duration * 1000) / 1000];
  }
  const shots = points.slice(0, -1).flatMap((start, index) => {
    const end = points[index + 1]!;
    if (end - start < 0.08) return [];
    return [{ index: 0, start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000, duration: Math.round((end - start) * 1000) / 1000 }];
  }).slice(0, maxShots);
  if (!shots.length) shots.push({ index: 0, start: 0, end: Math.round(duration * 1000) / 1000, duration: Math.round(duration * 1000) / 1000 });
  return shots.map((shot, index) => ({ ...shot, index: index + 1 }));
}

async function probeAudio(ffmpeg: string, source: string, signal: AbortSignal) {
  const result = await runCommand(ffmpeg, [
    "-hide_banner", "-nostdin", ...videoInputFormatArgs(source), "-i", source,
    "-af", "volumedetect,silencedetect=noise=-35dB:d=0.45", "-f", "null", "-",
  ], signal, "音轨分析", 30_000);
  const mean = result.stderr.match(/mean_volume:\s*([-\d.]+)\s*dB/);
  const max = result.stderr.match(/max_volume:\s*([-\d.]+)\s*dB/);
  const silenceCount = [...result.stderr.matchAll(/silence_start:\s*([\d.]+)/g)].length;
  return {
    meanVolumeDb: mean ? Number(mean[1]) : null,
    maxVolumeDb: max ? Number(max[1]) : null,
    silenceCount,
  };
}

async function extractShotStrip(ffmpeg: string, source: string, start: number, end: number, output: string, signal: AbortSignal) {
  const duration = Math.max(0.05, end - start);
  const keyframes = [
    start + Math.min(0.12, duration * 0.12),
    start + duration * 0.5,
    end - Math.min(0.12, duration * 0.12),
  ];
  const inputs = keyframes.flatMap(time => [...videoInputFormatArgs(source), "-ss", time.toFixed(3), "-i", source]);
  const filter = ["[0:v:0]scale=360:-2,setsar=1[v0]", "[1:v:0]scale=360:-2,setsar=1[v1]", "[2:v:0]scale=360:-2,setsar=1[v2]",
    "[v0][v1][v2]hstack=inputs=3[out]"].join(";");
  await runCommand(ffmpeg, [
    "-hide_banner", "-nostdin", ...inputs, "-filter_complex", filter, "-map", "[out]", "-frames:v", "1", "-an", "-sn", "-dn", "-q:v", "4", "-y", output,
  ], signal, "镜头关键帧提取", 25_000);
  return keyframes.map((time, index) => ({ position: ["first", "middle", "last"][index]!, time: Math.round(time * 1000) / 1000 }));
}

async function renderStoryboard(ffmpeg: string, source: string, duration: number, shotCount: number, output: string, signal: AbortSignal) {
  const frames = Math.min(16, Math.max(4, Math.ceil(Math.max(4, shotCount) / 4) * 4));
  const columns = Math.min(4, frames);
  const rows = Math.ceil(frames / columns);
  const sampleRate = frames / Math.max(0.5, duration);
  await runCommand(ffmpeg, [
    "-hide_banner", "-nostdin", ...videoInputFormatArgs(source), "-i", source,
    "-vf", `fps=${sampleRate.toFixed(4)},scale=320:-2,tile=${columns}x${rows}`,
    "-frames:v", "1", "-an", "-sn", "-dn", "-q:v", "4", "-y", output,
  ], signal, "全片故事板生成", 30_000);
}

function formatTimestamp(value: number) {
  const minutes = Math.floor(value / 60);
  return `${minutes}:${(value - minutes * 60).toFixed(2).padStart(5, "0")}`;
}

function buildVideoMarkdown(input: {
  sourceFile: string;
  videoPath: string;
  metadata: Awaited<ReturnType<typeof probeVideo>>;
  audio: Awaited<ReturnType<typeof probeAudio>> | null;
  shots: Array<{
    index: number;
    start: number;
    end: number;
    duration: number;
    keyframes: Array<{ position: string; time: number }>;
    contactSheet: string;
  }>;
}) {
  const { metadata, shots } = input;
  const lines = [
    "---",
    `source_file: ${JSON.stringify(input.sourceFile)}`,
    `source_path: ${JSON.stringify(input.videoPath)}`,
    `duration_sec: ${metadata.duration}`,
    `resolution: ${metadata.width}x${metadata.height}`,
    `fps: ${metadata.fps}`,
    `shots_detected: ${shots.length}`,
    `has_audio: ${metadata.hasAudio}`,
    "review_status: pending_visual_review",
    "---",
    "",
    `# VIDEO.md - ${input.sourceFile} 逆向拆解与提示词反推包`,
    "",
    "> 本文件由 viralRemake 受控探针生成确定性测量骨架。必须逐张查看 `storyboard.jpg` 与 `shots/shot_XXX.jpg` 后再填写制作方式、叙事判断和提示词；未经看图不得下实拍或 AI 定论。",
    "",
    "## 技术参数与声音",
    "",
    `- 分辨率 / 帧率 / 时长：${metadata.width}x${metadata.height} @ ${metadata.fps}fps，${metadata.duration}s，约 ${metadata.totalFrames} 帧`,
    `- 视频编码 / 码率：${metadata.videoCodec}，${metadata.bitrateKbps} kbps`,
    `- 音频：${metadata.hasAudio ? `${metadata.audioCodec ?? "unknown"} / ${metadata.audioSampleRate ?? "-"}Hz / ${metadata.audioChannels ?? "-"}ch` : "无音轨"}`,
    `- 响度：${input.audio?.meanVolumeDb ?? "-"} dB 平均 / ${input.audio?.maxVolumeDb ?? "-"} dB 峰值；静音段 ${input.audio?.silenceCount ?? 0} 处`,
    `- 平台转码线索：${metadata.transcodedHints.length ? metadata.transcodedHints.join("、") : "未检测到"}`,
    `- AIGC 元数据线索：${metadata.aigcHints.length ? metadata.aigcHints.join("、") : "未检测到"}`,
    "",
    "## 文件地图",
    "",
    "| 路径 | 内容 |",
    "| --- | --- |",
    "| `storyboard.jpg` | 全片均匀关键帧网格 |",
    "| `shots/shot_XXX.jpg` | 每镜首、中、尾三联关键帧 |",
    "| `shots_manifest.json` | 切点、帧号、元数据与音轨统计 |",
    "",
    "## 全片资产锁定",
    "",
    "- 角色：`<待看图填写编号、外观、服装与辨识特征>`",
    "- 场景：`<待看图填写空间、时段、主色与光源>`",
    "- 产品/道具：`<待看图填写结构与材质>`",
    "- 真实素材：`<列出必须由用户提供的实拍、截图、录屏与原 Logo>`",
    "- AI 加工：`<逐镜检查 7 类 ai_edits>`",
    "",
    "## 逐镜时间线",
    "",
    "| # | 起止时间 | 帧号 | 时长 | 三联图 | 制作方式 | 叙事与画面 | 包装层 |",
    "| ---: | --- | --- | ---: | --- | --- | --- | --- |",
  ];
  for (const shot of shots) {
    const startFrame = Math.round(shot.start * metadata.fps);
    const endFrame = Math.round(shot.end * metadata.fps);
    lines.push(`| ${shot.index} | ${formatTimestamp(shot.start)}-${formatTimestamp(shot.end)} | @${startFrame}-@${endFrame} | ${shot.duration.toFixed(2)}s | \`${shot.contactSheet}\` | <待看图> | <待看图> | <待看图> |`);
  }
  lines.push("", "## 逐镜反推提示词", "");
  for (const shot of shots) {
    const startFrame = Math.round(shot.start * metadata.fps);
    const endFrame = Math.round(shot.end * metadata.fps);
    lines.push(
      `### Shot #${String(shot.index).padStart(2, "0")} (${formatTimestamp(shot.start)}-${formatTimestamp(shot.end)} / @${startFrame}-@${endFrame} / ${shot.duration.toFixed(2)}s)`,
      "",
      `- 参考三联图：\`${shot.contactSheet}\``,
      "- 制作方式：`<11 类画面之一 + ai_edits + 置信度 + 视觉证据>`",
      "- image_prompt：`<首帧景别、资产、姿态、环境、光线与画风>`",
      "- video_prompt：`<主体运动、运镜、微表情、物理反馈与声音>`",
      "- video_prompt_en：`<English motion and camera prompt>`",
      "- code_spec：`<仅代码渲染或 2D 动画镜头填写 @帧号、Hex、层级与缓动>`",
      "- 真实素材与后期包装：`<需用户提供的原文件、字幕、花字、贴纸与时间点>`",
      "",
    );
  }
  lines.push(
    "## 换主角或产品二创",
    "",
    "先写 `intent.yaml` 的 `swaps`，再逐镜维护 `adapt`。适配时核查新主体有没有对应部件、当前状态是否允许、材质与重量是否成立。动作不成立必须改写，不能机械照搬。",
    "",
    "## 验收",
    "",
    "- 所有结论有图像、帧号或音轨证据。",
    "- 字幕、花字和贴纸未写入生成提示词。",
    "- 真实素材与 AI 参考图分开。",
    "- `@帧号` 与 `shots_manifest.json` 一致。",
  );
  return lines.join("\n");
}

export interface ReferenceVideoAnalysis {
  ffmpegReady: boolean;
  fallbackReason?: string;
  outputDir: string;
  videoPath: string;
  videoDocumentPath?: string;
  manifestPath?: string;
  storyboardPath?: string;
  metadata?: Awaited<ReturnType<typeof probeVideo>>;
  audio?: Awaited<ReturnType<typeof probeAudio>> | null;
  shots: Array<{
    index: number;
    start: number;
    end: number;
    duration: number;
    keyframes: Array<{ position: string; time: number }>;
    contactSheet: string;
  }>;
}

export interface ReferenceVideoAnalysisInput {
  cwd: string;
  videoPath: string;
  operatorKey: string;
  sceneThreshold?: number;
  maxShots?: number;
  signal?: AbortSignal;
}

export async function analyzeReferenceVideo(input: ReferenceVideoAnalysisInput): Promise<ReferenceVideoAnalysis> {
  const release = acquireAnalysisSlot(input.operatorKey);
  try {
    return await analyzeReferenceVideoUnlocked(input);
  } finally {
    release();
  }
}

async function analyzeReferenceVideoUnlocked(input: ReferenceVideoAnalysisInput): Promise<ReferenceVideoAnalysis> {
  const sceneThreshold = input.sceneThreshold ?? 0.3;
  const maxShots = input.maxShots ?? 16;
  if (!Number.isFinite(sceneThreshold) || sceneThreshold < 0.15 || sceneThreshold > 0.55) throw invalid("切镜阈值必须为 0.15 至 0.55");
  if (!Number.isSafeInteger(maxShots) || maxShots < 4 || maxShots > 24) throw invalid("最大镜头数必须为 4 至 24");
  if (!input.cwd || !isAbsolute(input.cwd)) throw invalid("工作目录必须是绝对路径");
  const cwdPath = resolve(input.cwd);
  const cwdInfo = await lstat(cwdPath).catch(() => null);
  if (!cwdInfo?.isDirectory() || cwdInfo.isSymbolicLink()) throw invalid("工作目录必须是普通目录", 403);
  if (isAbsolute(input.videoPath) || input.videoPath.split(/[\\/]/).some(part => part === "..")) {
    throw invalid("视频路径超出当前工作区", 403, "WORKSPACE_BOUNDARY");
  }
  await assertNoSymlinkChain(cwdPath, input.videoPath);
  const root = await realpath(cwdPath);
  const resolvedInput = await resolveWorkspacePath(root, input.videoPath);
  const inputInfo = await lstat(resolvedInput.path);
  if (inputInfo.isSymbolicLink() || !inputInfo.isFile()) throw invalid("参考视频必须是工作区内的普通文件", 403);
  if (!videoExtensions.has(extname(resolvedInput.path).toLocaleLowerCase())) throw invalid("仅支持 MP4、MOV、WebM、MKV 与 M4V 视频");
  if (inputInfo.size <= 0) throw invalid("参考视频不能为空");
  if (inputInfo.size > maxVideoBytes) throw invalid("参考视频不能超过 100 MB", 413);
  await assertVideoFileHeader(resolvedInput.path);
  const videoPath = workspaceRelative(root, resolvedInput.path);
  const timeoutSignal = AbortSignal.timeout(totalAnalysisTimeout);
  const signal = input.signal ? AbortSignal.any([input.signal, timeoutSignal]) : timeoutSignal;
  signal.throwIfAborted();
  const tools = await resolveFfmpegTools(signal);
  if (!tools) {
    return { ffmpegReady: false, fallbackReason: noFfmpegFallbackReason, outputDir: "", videoPath, shots: [] };
  }
  const metadata = await probeVideo(tools.ffprobe, resolvedInput.path, signal);
  const audio = metadata.hasAudio ? await probeAudio(tools.ffmpeg, resolvedInput.path, signal) : null;
  const detectedShots = await detectShots(tools.ffmpeg, resolvedInput.path, metadata.duration, sceneThreshold, maxShots, signal);
  const remake = await resolveWorkspacePath(root, "remake", true);
  await mkdir(remake.path, { recursive: true, mode: 0o700 });
  const timestamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  const shortId = crypto.randomUUID().replaceAll("-", "").slice(0, 8);
  const outputRelative = `remake/${timestamp}-${shortId}`;
  const output = await resolveWorkspacePath(root, outputRelative, true);
  const shotsDirectory = await resolveWorkspacePath(root, `${outputRelative}/shots`, true);
  await mkdir(output.path, { mode: 0o700 });
  try {
    await mkdir(shotsDirectory.path, { recursive: true, mode: 0o700 });
    const storyboardPath = `${outputRelative}/storyboard.jpg`;
    await renderStoryboard(tools.ffmpeg, resolvedInput.path, metadata.duration, detectedShots.length, resolve(root, storyboardPath), signal);
    const shots: ReferenceVideoAnalysis["shots"] = [];
    for (const shot of detectedShots) {
      signal.throwIfAborted();
      const contactSheet = `shots/shot_${String(shot.index).padStart(3, "0")}.jpg`;
      const keyframes = await extractShotStrip(tools.ffmpeg, resolvedInput.path, shot.start, shot.end, resolve(output.path, contactSheet), signal);
      shots.push({ ...shot, keyframes, contactSheet: `${outputRelative}/${contactSheet}` });
    }
    const manifest = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      sourceFile: basename(resolvedInput.path),
      sourcePath: videoPath,
      storyboardPath,
      videoDocumentPath: `${outputRelative}/VIDEO.md`,
      metadata,
      audio,
      shots,
    };
    await writeAtomic(resolve(root, `${outputRelative}/shots_manifest.json`), JSON.stringify(manifest, null, 2), { mode: 0o600 });
    const videoDocument = buildVideoMarkdown({
      sourceFile: basename(resolvedInput.path),
      videoPath,
      metadata,
      audio,
      shots,
    });
    await writeAtomic(resolve(root, `${outputRelative}/VIDEO.md`), videoDocument, { mode: 0o600 });
    return {
      ffmpegReady: true,
      outputDir: outputRelative,
      videoPath,
      videoDocumentPath: `${outputRelative}/VIDEO.md`,
      manifestPath: `${outputRelative}/shots_manifest.json`,
      storyboardPath,
      metadata,
      audio,
      shots,
    };
  } catch (error) {
    await rm(output.path, { recursive: true, force: true }).catch(cleanupError => {
      console.warn(`本次拉片临时输出清理失败：${output.path}`, cleanupError);
    });
    throw error;
  }
}
