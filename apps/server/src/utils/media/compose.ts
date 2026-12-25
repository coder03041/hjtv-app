import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { extname, join, relative } from "node:path";
import { constants, copyFile, link, lstat, mkdir, mkdtemp, open, readFile, realpath, rm, writeAtomic } from "@toonflow/file";
import { tenantMediaHeaderBlocked } from "@toonflow/ffmpeg/remote";
import { z } from "zod";
import { prepareWorkspaceFfmpeg } from "@/utils/ffmpeg";
import { isWithin, resolveWorkspacePath } from "@/utils/workspace/files";

const maxInputBytes = 500 * 1024 * 1024;
const maxTotalDuration = 600;
const maxConcurrentCompose = 2;
const composeTimeoutMs = 10 * 60 * 1000;
const mediaHeaderBytes = 64 * 1024;
const manifestExtensions = new Set([".m3u8", ".m3u", ".mpd", ".ffconcat", ".concat", ".sdp", ".pls", ".xspf", ".txt"]);

const resolutionTable = {
  "1080p": {
    "9:16": [1080, 1920], "16:9": [1920, 1080], "1:1": [1080, 1080], "4:5": [1080, 1350],
    "3:4": [1080, 1440], "4:3": [1440, 1080], "2.39:1": [1920, 804],
  },
  "720p": {
    "9:16": [720, 1280], "16:9": [1280, 720], "1:1": [720, 720], "4:5": [720, 900],
    "3:4": [720, 960], "4:3": [960, 720], "2.39:1": [1280, 536],
  },
  "480p": {
    "9:16": [480, 854], "16:9": [854, 480], "1:1": [480, 480], "4:5": [480, 600],
    "3:4": [480, 640], "4:3": [640, 480], "2.39:1": [854, 358],
  },
} as const;

const aspectRatioSchema = z.enum(["9:16", "16:9", "1:1", "4:5", "3:4", "4:3", "2.39:1"]);
const resolutionSchema = z.enum(["480p", "720p", "1080p"]);
const workspacePathSchema = z.string().min(1).max(4096).describe("工作区相对路径，不能是绝对路径或包含 ..");

export const composeVideoSchema = z.strictObject({
  segments: z.array(z.strictObject({
    type: z.enum(["video", "image"]),
    path: workspacePathSchema,
    duration: z.number().finite().min(0.1).max(120).optional().describe("图片必填；视频可选截取时长（秒）"),
    start: z.number().finite().min(0).max(600).optional().describe("视频裁剪起点（秒）"),
    end: z.number().finite().min(0).max(600).optional().describe("视频裁剪终点（秒）"),
    muted: z.boolean().optional().describe("静音该视频片段原声"),
  })).min(1).max(100),
  audioTracks: z.array(z.strictObject({
    path: workspacePathSchema,
    start: z.number().finite().min(0).max(600).optional().describe("音频裁剪起点（秒）"),
    end: z.number().finite().min(0).max(600).optional().describe("音频裁剪终点（秒）"),
    gain: z.number().finite().min(0.1).max(3).optional().describe("音量倍率，默认 1"),
    loop: z.boolean().optional().describe("是否循环铺满成片时长"),
  })).max(10).optional(),
  subtitles: z.array(z.strictObject({
    start: z.number().finite().min(0).max(600),
    end: z.number().finite().min(0).max(600),
    text: z.string().trim().min(1).max(2000),
  })).max(300).optional(),
  title: z.string().trim().min(1).max(80).optional().describe("仅用于成片文件名"),
  aspectRatio: aspectRatioSchema.optional().describe("默认 9:16"),
  resolution: resolutionSchema.optional().describe("默认 1080p"),
  fps: z.int().min(15).max(60).optional().describe("默认 30"),
});

export type ComposeVideoInput = z.infer<typeof composeVideoSchema>;

export const inspectMediaSchema = z.strictObject({
  path: workspacePathSchema,
  frames: z.int().min(0).max(6).optional().describe("视频抽帧数量，默认 3；0 表示只读取元数据"),
  timestamps: z.array(z.number().finite().min(0).max(600)).max(6).optional().describe("按指定秒数抽帧，最多 6 个"),
});

export type InspectMediaInput = z.infer<typeof inspectMediaSchema>;

export type ComposeVideoResult = {
  ok: true;
  path: string;
  width: number;
  height: number;
  duration: number;
  fps: number;
  hasAudio: boolean;
  size: number;
  segmentCount: number;
  audioTrackCount: number;
  subtitleCount: number;
  message: string;
};

export type InspectMediaFrame = { path: string; time: number };

export type InspectMediaResult = {
  ok: true;
  path: string;
  type: "image" | "video" | "audio";
  width: number | null;
  height: number | null;
  duration: number | null;
  fps: number | null;
  hasAudio: boolean;
  frames: InspectMediaFrame[];
};

type FfmpegTools = Awaited<ReturnType<typeof prepareWorkspaceFfmpeg>>;

type ProbeInfo = {
  hasVideo: boolean;
  hasAudio: boolean;
  isImage: boolean;
  width: number | null;
  height: number | null;
  duration: number | null;
  videoDuration: number | null;
  fps: number | null;
  sampleRate: number | null;
  videoCodec: string | null;
};

type SegmentPlan = {
  type: "video" | "image";
  path: string;
  duration: number;
  trimStart: number;
  muted: boolean;
  hasAudio: boolean;
};

type AudioTrackPlan = {
  path: string;
  start: number;
  end: number;
  gain: number;
  loop: boolean;
  sampleRate: number;
};

let activeComposeCount = 0;

function failure(message: string, status = 400, code?: string) {
  return Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
}

function invalid(message: string, status = 400, code?: string): never {
  throw failure(message, status, code);
}

function sanitizeDiagnostic(value: string) {
  return value
    .replace(/(?:[A-Za-z]:[\\/]|\\\\[^\s"'<>|]+)[^\r\n"'<>|]*?(?=:\s|[\r\n"'<>|]|$)/g, "[本地路径]")
    .replace(/(^|[\s"'(\[=:,;])\/(?!\/)[^\r\n"'<>|]*?(?=:\s|[\r\n"'<>|]|$)/g, "$1[本地路径]")
    .replace(/\s+/g, " ")
    .trim();
}

function mediaHeaderBlocked(header: string) {
  const normalized = header.replace(/^\uFEFF+/, "").replace(/\u0000/g, "");
  if (tenantMediaHeaderBlocked(header) || tenantMediaHeaderBlocked(normalized)) return true;
  const compact = normalized.replace(/\s+/g, "").toLowerCase();
  const trimmed = normalized.trimStart();
  return compact.includes("#extm3u")
    || compact.startsWith("ffconcat")
    || compact.includes("<mpd")
    || compact.includes("<?xml")
    || trimmed.startsWith("<")
    || /(?:^|\r?\n)\s*v\s*=\s*0\s*(?:\r?\n|\r)/i.test(normalized);
}

async function assertSafeMediaInput(path: string, inputPath: string) {
  if (manifestExtensions.has(extname(inputPath).toLowerCase())) {
    invalid(`不支持播放列表、DASH、SDP 或拼接清单等媒体路径：${inputPath}`, 403, "MEDIA_MANIFEST_BLOCKED");
  }
  const handle = await open(path, "r");
  try {
    const header = Buffer.alloc(mediaHeaderBytes);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (mediaHeaderBlocked(header.subarray(0, bytesRead).toString("utf8"))) {
      invalid(`不支持播放列表、DASH、SDP 或拼接清单等媒体文件：${inputPath}`, 403, "MEDIA_MANIFEST_BLOCKED");
    }
  } finally {
    await handle.close();
  }
}

function displayPath(path: string) {
  return path.replaceAll("\\", "/");
}

function workspaceRelative(root: string, path: string) {
  const value = displayPath(relative(root, path));
  if (!value || value === ".." || value.startsWith("../")) invalid("文件路径超出当前工作区", 403);
  return value;
}

function round3(value: number) {
  return Math.round(value * 1000) / 1000;
}

function durationArg(value: number) {
  return value.toFixed(3);
}

function runProcess(executable: string, args: string[], options: {
  signal?: AbortSignal;
  timeoutMs: number;
  label: string;
  cwd?: string;
  maxBuffer?: number;
}) {
  const { signal, timeoutMs, label, cwd, maxBuffer = 16 * 1024 * 1024 } = options;
  return new Promise<string>((resolveResult, reject) => {
    if (signal?.aborted) { reject(signal.reason ?? new DOMException("已取消", "AbortError")); return; }
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(Object.assign(new Error(`${label}超时`), { status: 504, code: "ETIMEDOUT" }));
    }, timeoutMs);
    const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    execFile(executable, args, {
      encoding: "utf8",
      signal: combined,
      maxBuffer,
      windowsHide: true,
      ...(cwd ? { cwd } : {}),
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "FFREPORT")),
    }, (error, stdout, stderr) => {
      clearTimeout(timer);
      if (!error) { resolveResult(String(stdout)); return; }
      if (signal?.aborted) { reject(signal.reason ?? new DOMException("已取消", "AbortError")); return; }
      if (timedOut) { reject(controller.signal.reason); return; }
      const processError = error as NodeJS.ErrnoException & { killed?: boolean };
      if (processError.code === "ENOENT") { reject(failure("FFmpeg 不可用，请安装或配置后重试", 424, "FFMPEG_REQUIRED")); return; }
      if (processError.code === "ETIMEDOUT" || processError.killed) { reject(failure(`${label}超时`, 504, "ETIMEDOUT")); return; }
      const detail = sanitizeDiagnostic(String(stderr ?? "").split(/\r?\n/).filter(Boolean).slice(-2).join(" ").slice(0, 400));
      reject(failure(`${label}失败${detail ? `：${detail}` : ""}`, 422));
    });
  });
}

async function resolveRoot(cwd: string) {
  let root: string;
  try { root = await realpath(cwd); }
  catch { invalid("当前工作区目录不存在", 400); }
  const info = await lstat(root).catch(() => null);
  if (!info?.isDirectory() || info.isSymbolicLink()) invalid("当前工作区目录无效", 400);
  return root;
}

async function resolveExistingFile(root: string, path: string) {
  const resolved = await resolveWorkspacePath(root, path);
  const info = await lstat(resolved.path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!info?.isFile() || info.isSymbolicLink()) invalid(`文件不存在或不是普通文件：${path}`, 400);
  if (!info.size) invalid(`文件为空：${path}`, 400);
  if (info.size > maxInputBytes) invalid(`文件过大（单个文件最多 500 MB）：${path}`, 400);
  await assertSafeMediaInput(resolved.path, path);
  return resolved.path;
}

function parseRate(value: unknown) {
  if (typeof value !== "string") return null;
  const [top, bottom] = value.split("/").map(Number);
  if (!Number.isFinite(top) || !Number.isFinite(bottom) || top <= 0 || bottom <= 0) return null;
  return top / bottom;
}

function finiteNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

async function probeMedia(path: string, tools: FfmpegTools, signal?: AbortSignal): Promise<ProbeInfo> {
  const stdout = await runProcess(tools.ffprobe, [
    "-v", "error", "-protocol_whitelist", "file", "-show_format", "-show_streams", "-of", "json", path,
  ], { signal, timeoutMs: 30_000, label: "读取媒体信息", maxBuffer: 4 * 1024 * 1024 });
  let parsed: { streams?: unknown; format?: unknown };
  try { parsed = JSON.parse(stdout); }
  catch { invalid("媒体探测结果无效", 422); }
  const streams = Array.isArray(parsed.streams)
    ? parsed.streams.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    : [];
  const format = parsed.format && typeof parsed.format === "object" ? parsed.format as Record<string, unknown> : {};
  const video = streams.find(stream => stream.codec_type === "video");
  const audio = streams.find(stream => stream.codec_type === "audio");
  const formatName = typeof format.format_name === "string" ? format.format_name : "";
  const videoCodec = video && typeof video.codec_name === "string" ? video.codec_name : null;
  const imageFormat = /(?:^|,)(?:image2|image2pipe|[^,]*_pipe|gif|apng|avif|mjpeg|webp|png|jpeg|bmp|tiff)(?:,|$)/i.test(formatName);
  const imageCodec = Boolean(videoCodec) && ["png", "mjpeg", "webp", "bmp", "tiff", "gif", "avif"].includes(videoCodec!)
    && !/(?:^|,)(?:mov|mp4|matroska|webm|avi|mpegts|flv|ogg)(?:,|$)/i.test(formatName);
  const isImage = Boolean(video) && !audio && (imageFormat || imageCodec);
  const width = video ? finiteNumber(video.width) : null;
  const height = video ? finiteNumber(video.height) : null;
  const videoDuration = video ? finiteNumber(video.duration) : null;
  const duration = finiteNumber(format.duration) ?? videoDuration ?? finiteNumber(audio?.duration);
  const fps = video ? parseRate(video.avg_frame_rate) ?? parseRate(video.r_frame_rate) : null;
  const sampleRate = audio ? finiteNumber(audio.sample_rate) : null;
  return {
    hasVideo: Boolean(video), hasAudio: Boolean(audio), isImage,
    width: width && width > 0 ? Math.round(width) : null,
    height: height && height > 0 ? Math.round(height) : null,
    duration: duration !== null && duration > 0 ? duration : null,
    videoDuration: videoDuration !== null && videoDuration > 0 ? videoDuration : null,
    fps: fps && fps > 0 ? fps : null,
    sampleRate: sampleRate && sampleRate > 0 ? Math.round(sampleRate) : null,
    videoCodec,
  };
}

async function probeCacheFactory(tools: FfmpegTools, signal?: AbortSignal) {
  const cache = new Map<string, { path: string; probe: ProbeInfo }>();
  return async (rootDir: string, path: string) => {
    const resolved = await resolveExistingFile(rootDir, path);
    const existing = cache.get(resolved);
    if (existing) return existing;
    const probe = await probeMedia(resolved, tools, signal);
    const entry = { path: resolved, probe };
    cache.set(resolved, entry);
    return entry;
  };
}

function localStamp(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function safeTitle(title?: string) {
  const value = (title ?? "成片")
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 40)
    .trim();
  return value || "成片";
}

function assTime(seconds: number) {
  const totalCentis = Math.max(0, Math.round(seconds * 100));
  const centis = totalCentis % 100;
  const totalSeconds = Math.floor(totalCentis / 100);
  const secs = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(centis).padStart(2, "0")}`;
}

// ACT: 字幕统一只保留文字、数字、组合符号和排版空白，去掉标点与特殊符号；各技能共用 composeVideo 时都走这一处。
export function sanitizeSubtitleText(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(line => line.replace(/[^\p{L}\p{N}\p{M}\s]/gu, "").replace(/[ \t\u3000]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function escapeAssText(text: string) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r\n|\r|\n/g, "\\N")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

function buildAss(subtitles: { start: number; end: number; text: string }[], width: number, height: number) {
  const font = process.platform === "darwin" ? "PingFang SC" : process.platform === "win32" ? "Microsoft YaHei" : "Noto Sans CJK SC";
  const fontSize = Math.max(20, Math.round(height * 0.045));
  const outline = Math.max(2, Math.round(height / 400));
  const marginV = Math.max(24, Math.round(height * 0.065));
  const marginH = Math.max(24, Math.round(width * 0.06));
  const lines = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,${font},${fontSize},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,${outline},0,2,${marginH},${marginH},${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  for (const item of subtitles) {
    lines.push(`Dialogue: 0,${assTime(item.start)},${assTime(item.end)},Default,,0,0,0,,${escapeAssText(sanitizeSubtitleText(item.text))}`);
  }
  return lines.join("\n");
}

async function ensureDirectory(root: string, relativePath: string) {
  const resolved = (await resolveWorkspacePath(root, relativePath, true)).path;
  await mkdir(resolved, { recursive: true });
  const info = await lstat(resolved);
  if (!info.isDirectory() || info.isSymbolicLink() || !isWithin(root, await realpath(resolved))) {
    invalid("目标目录无效", 403);
  }
  return resolved;
}

export async function composeVideo(cwd: string, input: ComposeVideoInput, signal?: AbortSignal): Promise<ComposeVideoResult> {
  signal?.throwIfAborted();
  const data = composeVideoSchema.parse(input);
  const root = await resolveRoot(cwd);
  const tools = await prepareWorkspaceFfmpeg(signal);
  if (activeComposeCount >= maxConcurrentCompose) invalid("当前成片合成任务较多，请稍后重试", 429, "COMPOSE_BUSY");
  activeComposeCount++;

  let tempDir: string | undefined;
  let timedOut = false;
  const jobController = new AbortController();
  const totalTimer = setTimeout(() => {
    timedOut = true;
    jobController.abort(failure("成片合成超时，请稍后重试", 504, "ETIMEDOUT"));
  }, composeTimeoutMs);
  const jobSignal = signal ? AbortSignal.any([signal, jobController.signal]) : jobController.signal;
  try {
    const resolveMedia = await probeCacheFactory(tools, jobSignal);
    const segmentPlans: SegmentPlan[] = [];
    let totalDuration = 0;

    for (const [index, segment] of data.segments.entries()) {
      const { path, probe } = await resolveMedia(root, segment.path);
      if (segment.type === "image") {
        if (segment.duration === undefined) invalid(`第 ${index + 1} 个图片片段必须填写 duration`, 400);
        if (segment.start !== undefined || segment.end !== undefined) invalid(`第 ${index + 1} 个图片片段不支持 start/end`, 400);
        if (!probe.hasVideo || !probe.isImage) invalid(`第 ${index + 1} 个片段不是有效图片：${segment.path}`, 400);
        const duration = segment.duration;
        totalDuration += duration;
        if (totalDuration > maxTotalDuration + 0.0001) invalid(`成片总时长不能超过 ${maxTotalDuration} 秒`, 400);
        segmentPlans.push({ type: "image", path, duration, trimStart: 0, muted: true, hasAudio: false });
        continue;
      }
      if (!probe.hasVideo || probe.isImage) invalid(`第 ${index + 1} 个片段不是有效视频：${segment.path}`, 400);
      const sourceDuration = probe.duration;
      if (!sourceDuration) invalid(`无法读取第 ${index + 1} 个视频时长：${segment.path}`, 400);
      const start = segment.start ?? 0;
      if (start >= sourceDuration - 0.01) invalid(`第 ${index + 1} 个视频起点超出时长：${segment.path}`, 400);
      if (segment.end !== undefined && segment.end <= start) invalid(`第 ${index + 1} 个视频 end 必须大于 start`, 400);
      const requestedEnd = segment.end ?? sourceDuration;
      if (requestedEnd > sourceDuration + 0.15) invalid(`第 ${index + 1} 个视频终点超出时长：${segment.path}`, 400);
      const clipLimit = Math.min(requestedEnd, sourceDuration) - start;
      const desired = segment.duration ?? clipLimit;
      if (desired <= 0) invalid(`第 ${index + 1} 个视频截取时长无效`, 400);
      if (desired > clipLimit + 0.15) invalid(`第 ${index + 1} 个视频截取时长超出可用范围：${segment.path}`, 400);
      const duration = Math.min(desired, clipLimit);
      totalDuration += duration;
      if (totalDuration > maxTotalDuration + 0.0001) invalid(`成片总时长不能超过 ${maxTotalDuration} 秒`, 400);
      const muted = segment.muted === true;
      segmentPlans.push({ type: "video", path, duration, trimStart: start, muted, hasAudio: probe.hasAudio && !muted });
    }
    if (totalDuration <= 0) invalid("成片时长无效", 400);

    const audioPlans: AudioTrackPlan[] = [];
    for (const [index, track] of (data.audioTracks ?? []).entries()) {
      const { path, probe } = await resolveMedia(root, track.path);
      if (!probe.hasAudio) invalid(`第 ${index + 1} 条音轨没有音频流：${track.path}`, 400);
      const sourceDuration = probe.duration;
      if (!sourceDuration) invalid(`无法读取第 ${index + 1} 条音轨时长：${track.path}`, 400);
      const start = track.start ?? 0;
      if (start >= sourceDuration - 0.001) invalid(`第 ${index + 1} 条音轨起点超出时长：${track.path}`, 400);
      if (track.end !== undefined && track.end <= start) invalid(`第 ${index + 1} 条音轨 end 必须大于 start`, 400);
      const requestedEnd = track.end ?? sourceDuration;
      if (requestedEnd > sourceDuration + 0.15) invalid(`第 ${index + 1} 条音轨终点超出时长：${track.path}`, 400);
      const end = Math.min(requestedEnd, sourceDuration);
      if (end <= start) invalid(`第 ${index + 1} 条音轨截取范围无效`, 400);
      audioPlans.push({
        path, start, end, gain: track.gain ?? 1, loop: track.loop === true,
        sampleRate: probe.sampleRate ?? 48000,
      });
    }

    const subtitles = (data.subtitles ?? []).flatMap((item, index) => {
      if (item.end <= item.start) invalid(`第 ${index + 1} 条字幕结束时间必须大于开始时间`, 400);
      if (item.start >= totalDuration) invalid(`第 ${index + 1} 条字幕开始时间超出成片时长`, 400);
      if (item.end > totalDuration + 0.05) invalid(`第 ${index + 1} 条字幕结束时间超出成片时长`, 400);
      const text = sanitizeSubtitleText(item.text);
      if (!text) invalid(`第 ${index + 1} 条字幕去除标点后为空`, 400);
      return [{ start: item.start, end: Math.min(item.end, totalDuration), text }];
    });

    const aspectRatio = data.aspectRatio ?? "9:16";
    const resolution = data.resolution ?? "1080p";
    const fps = data.fps ?? 30;
    const [width, height] = resolutionTable[resolution][aspectRatio];
    const expectedAudio = segmentPlans.some(plan => plan.hasAudio) || audioPlans.length > 0;

    const outputDir = await ensureDirectory(root, "成片");
    tempDir = await mkdtemp(join(outputDir, ".compose-"));
    const outputTempPath = join(tempDir, "output.mp4");
    if (subtitles.length) {
      await writeAtomic(join(tempDir, "subtitles.ass"), buildAss(subtitles, width, height));
    }

    const args: string[] = ["-nostdin", "-hide_banner", "-loglevel", "error"];
    for (const plan of segmentPlans) {
      args.push("-protocol_whitelist", "file");
      if (plan.type === "image") {
        args.push("-loop", "1", "-framerate", String(fps), "-t", durationArg(plan.duration));
      }
      args.push("-i", plan.path);
    }
    for (const track of audioPlans) {
      args.push("-protocol_whitelist", "file", "-i", track.path);
    }

    const filters: string[] = [];
    for (const [index, plan] of segmentPlans.entries()) {
      const duration = durationArg(plan.duration);
      const videoParts = plan.type === "video"
        ? [
          `[${index}:v]trim=start=${durationArg(plan.trimStart)}:duration=${duration},setpts=PTS-STARTPTS`,
          `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
          `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`,
          "setsar=1", `fps=${fps}`, `tpad=stop_mode=clone:stop_duration=1`, `trim=duration=${duration}`, "setpts=PTS-STARTPTS", "format=yuv420p",
        ]
        : [
          `[${index}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease`,
          `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`,
          "setsar=1", `fps=${fps}`, `trim=duration=${duration}`, "setpts=PTS-STARTPTS", "format=yuv420p",
        ];
      filters.push(`${videoParts.join(",")}[v${index}]`);
      if (!expectedAudio) continue;
      if (plan.type === "video" && plan.hasAudio) {
        filters.push(`[${index}:a]atrim=start=${durationArg(plan.trimStart)}:duration=${duration},asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${duration},atrim=duration=${duration},asetpts=PTS-STARTPTS[a${index}]`);
      } else {
        filters.push(`anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${duration},asetpts=PTS-STARTPTS[a${index}]`);
      }
    }
    const segmentCount = segmentPlans.length;
    const concatInputs = segmentPlans.map((_, index) => expectedAudio ? `[v${index}][a${index}]` : `[v${index}]`).join("");
    if (expectedAudio) {
      filters.push(`${concatInputs}concat=n=${segmentCount}:v=1:a=1[vc][ac]`);
    } else {
      filters.push(`${concatInputs}concat=n=${segmentCount}:v=1:a=0[vc]`);
    }

    let videoOutLabel = "[vc]";
    if (subtitles.length) {
      filters.push(`[vc]subtitles=subtitles.ass[vsub]`);
      videoOutLabel = "[vsub]";
    }

    let audioOutLabel: string | undefined;
    if (expectedAudio) {
      if (!audioPlans.length) {
        audioOutLabel = "[ac]";
      } else {
        const mixInputs = ["[ac]"];
        for (const [index, track] of audioPlans.entries()) {
          const inputIndex = segmentCount + index;
          const parts = [
            `[${inputIndex}:a]atrim=start=${durationArg(track.start)}:end=${durationArg(track.end)}`,
            "asetpts=PTS-STARTPTS", "aresample=48000", "aformat=sample_fmts=fltp:channel_layouts=stereo",
          ];
          if (track.loop) {
            const samples = Math.max(1, Math.round((track.end - track.start) * 48000));
            parts.push(`aloop=loop=-1:size=${samples}`);
          }
          parts.push(`volume=${track.gain}`, `atrim=duration=${durationArg(totalDuration)}`, "asetpts=PTS-STARTPTS");
          filters.push(`${parts.join(",")}[at${index}]`);
          mixInputs.push(`[at${index}]`);
        }
        const mixCount = audioPlans.length + 1;
        filters.push(`${mixInputs.join("")}amix=inputs=${mixCount}:duration=longest:dropout_transition=0:normalize=0,atrim=duration=${durationArg(totalDuration)},asetpts=PTS-STARTPTS[aout]`);
        audioOutLabel = "[aout]";
      }
    }

    args.push("-filter_complex", filters.join(";"), "-map", videoOutLabel);
    if (audioOutLabel) args.push("-map", audioOutLabel);
    args.push(
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", "-r", String(fps),
      ...(audioOutLabel ? ["-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2"] : ["-an"]),
      "-movflags", "+faststart", "-t", durationArg(totalDuration), "-n", outputTempPath,
    );
    await runProcess(tools.ffmpeg, args, {
      signal: jobSignal, timeoutMs: composeTimeoutMs, label: "成片合成", cwd: tempDir, maxBuffer: 8 * 1024 * 1024,
    });

    const outputInfo = await lstat(outputTempPath).catch(() => null);
    if (!outputInfo?.isFile() || outputInfo.isSymbolicLink() || !outputInfo.size) invalid("成片输出文件缺失或为空", 500);
    const outputProbe = await probeMedia(outputTempPath, tools, jobSignal);
    if (!outputProbe.hasVideo || outputProbe.isImage) invalid("成片缺少有效视频流", 500);
    if (outputProbe.width !== width || outputProbe.height !== height) invalid("成片分辨率校验失败", 500);
    if (!outputProbe.duration || Math.abs(outputProbe.duration - totalDuration) > Math.max(0.5, totalDuration * 0.03)) {
      invalid("成片时长校验失败", 500);
    }
    if (outputProbe.hasAudio !== expectedAudio) invalid("成片音频流校验失败", 500);

    const stamp = localStamp(new Date());
    const title = safeTitle(data.title);
    let finalRelative = "";
    let finalPath = "";
    let finalSize = 0;
    for (let attempt = 0; attempt < 1000; attempt++) {
      const candidate = `成片/${title}-${stamp}${attempt ? `-${attempt + 1}` : ""}.mp4`;
      const resolved = await resolveWorkspacePath(root, candidate, true);
      try {
        try {
          await link(outputTempPath, resolved.path);
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code === "EEXIST") continue;
          if (!["EPERM", "ENOSYS", "EXDEV", "EOPNOTSUPP", "ENOTSUP"].includes(code ?? "")) throw error;
          try { await copyFile(outputTempPath, resolved.path, constants.COPYFILE_EXCL); }
          catch (copyError) {
            if ((copyError as NodeJS.ErrnoException).code === "EEXIST") continue;
            throw copyError;
          }
        }
        const info = await lstat(resolved.path);
        if (!info.isFile() || info.isSymbolicLink() || !info.size) {
          throw Object.assign(new Error("成片写入校验失败"), { status: 500 });
        }
        finalPath = resolved.path;
        finalRelative = workspaceRelative(root, resolved.path);
        finalSize = info.size;
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
        throw error;
      }
    }
    if (!finalPath) invalid("无法生成不重复的成片文件名", 409);
    return {
      ok: true,
      path: finalRelative,
      width,
      height,
      duration: round3(outputProbe.duration ?? totalDuration),
      fps,
      hasAudio: outputProbe.hasAudio,
      size: finalSize,
      segmentCount,
      audioTrackCount: audioPlans.length,
      subtitleCount: subtitles.length,
      message: "成片已合成",
    };
  } catch (error) {
    if (signal?.aborted) throw signal.reason ?? error;
    if (timedOut) throw jobController.signal.reason ?? error;
    throw error;
  } finally {
    clearTimeout(totalTimer);
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true }).catch((error: unknown) => {
        console.warn("清理成片临时目录失败", error);
      });
    }
    activeComposeCount--;
  }
}

export async function inspectMedia(cwd: string, input: InspectMediaInput, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const data = inspectMediaSchema.parse(input);
  const root = await resolveRoot(cwd);
  const tools = await prepareWorkspaceFfmpeg(signal);
  const source = await resolveExistingFile(root, data.path);
  const probe = await probeMedia(source, tools, signal);
  const type: InspectMediaResult["type"] = probe.isImage ? "image" : probe.hasVideo ? "video" : probe.hasAudio ? "audio" : invalid("不支持的媒体文件类型", 400);
  const result: InspectMediaResult = {
    ok: true,
    path: workspaceRelative(root, source),
    type,
    width: type === "audio" ? null : probe.width,
    height: type === "audio" ? null : probe.height,
    duration: type === "image" ? null : probe.duration !== null ? round3(probe.duration) : null,
    fps: type === "video" && probe.fps ? round3(probe.fps) : null,
    hasAudio: probe.hasAudio,
    frames: [],
  };
  if (type !== "video" || data.frames === 0) return { result, images: [] as { type: "image"; data: string; mimeType: string }[] };
  if (result.duration === null) {
    if (!data.timestamps?.length) invalid("视频时长未知，无法均匀抽帧；请改用 timestamps 指定时间点", 400);
  }
  const duration = result.duration ?? probe.duration ?? 0;
  const videoDuration = Math.min(duration, probe.videoDuration ?? duration);
  const maxSafeTime = Math.max(0, videoDuration - Math.max(0.06, 1 / (probe.fps ?? 30)));
  let times: number[];
  if (data.timestamps?.length) {
    times = data.timestamps.slice(0, 6).map(time => round3(Math.min(Math.max(0, time), maxSafeTime)));
  } else {
    const count = data.frames ?? 3;
    times = Array.from({ length: count }, (_, index) => {
      const time = duration * (index + 1) / (count + 1);
      return round3(Math.min(Math.max(0, time), maxSafeTime));
    });
  }
  if (!times.length) return { result, images: [] as { type: "image"; data: string; mimeType: string }[] };

  await ensureDirectory(root, "assets/qc");
  let qcDir: string | undefined;
  for (let attempt = 0; attempt < 8; attempt++) {
    const relativeDir = `assets/qc/${Date.now()}-${randomBytes(4).toString("hex")}`;
    const candidate = (await resolveWorkspacePath(root, relativeDir, true)).path;
    try {
      await mkdir(candidate);
      qcDir = candidate;
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw error;
    }
  }
  if (!qcDir) invalid("无法创建抽帧目录", 500);
  const info = await lstat(qcDir);
  if (!info.isDirectory() || info.isSymbolicLink() || !isWithin(root, await realpath(qcDir))) invalid("抽帧目录无效", 403);
  try {
    const frames: { path: string; time: number }[] = [];
    const images: { type: "image"; data: string; mimeType: string }[] = [];
    for (const [index, time] of times.entries()) {
      signal?.throwIfAborted();
      const framePath = join(qcDir, `frame-${String(index + 1).padStart(2, "0")}.jpg`);
      await runProcess(tools.ffmpeg, [
        "-nostdin", "-hide_banner", "-loglevel", "error",
        "-ss", time.toFixed(3), "-protocol_whitelist", "file", "-i", source,
        "-frames:v", "1", "-vf", "scale='min(640,iw)':-2", "-q:v", "3", "-n", framePath,
      ], { signal, timeoutMs: 60_000, label: "提取画面帧", cwd: qcDir, maxBuffer: 2 * 1024 * 1024 });
      const frameInfo = await lstat(framePath).catch(() => null);
      if (!frameInfo?.isFile() || frameInfo.isSymbolicLink() || !frameInfo.size) invalid("抽帧结果为空", 500);
      const bytes = await readFile(framePath, { signal });
      frames.push({ path: workspaceRelative(root, framePath), time });
      images.push({ type: "image", data: bytes.toString("base64"), mimeType: "image/jpeg" });
    }
    result.frames = frames;
    return { result, images };
  } catch (error) {
    await rm(qcDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}
