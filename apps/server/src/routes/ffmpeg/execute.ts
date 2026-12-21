import { Router } from "express";
import { z } from "zod";
import { lstat, open, realpath } from "@toonflow/file";
import { tenantMediaHeaderBlocked } from "@toonflow/ffmpeg/remote";
import type { BrowserFfmpegRequest, FfmpegRemoteEvent } from "@toonflow/ffmpeg";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import u from "@/utils";
import { translateError, validationOptions } from "@/lib/i18n";
import { isWithin } from "@/utils/workspace/files";

const callSchema = z.object({
  method: z.string().min(1).max(64), args: z.array(z.json()).max(128),
  undefinedArgs: z.array(z.number().int().min(0).max(127)).max(128).optional(),
}).strict();
const inputSchema = z.object({
  requestId: z.uuid(),
  directory: z.string().min(1).max(4096),
  options: z.object({
    source: z.string().min(1).max(4096).optional(),
    cwd: z.string().min(1).max(4096).optional(),
    niceness: z.number().int().min(-20).max(20).optional(),
    priority: z.number().int().min(-20).max(20).optional(),
    stdoutLines: z.number().int().nonnegative().optional(),
    timeout: z.number().nonnegative().optional(),
  }).strict(),
  calls: z.array(callSchema).max(2048),
  operation: callSchema,
});
// ACT: Bun 的静默 SSE 不保证触发断开事件；显式取消复用本接口和单进程会话状态。
const requests = new Map<string, { controller: AbortController; finished: Promise<void> }>();
const userRequests = new Map<string, Set<string>>();
const inputMethods = new Set(["input", "addInput"]);
const outputMethods = new Set(["output", "addOutput"]);
const formatMethods = new Set(["format", "outputFormat"]);
const codecMethods = new Set(["videoCodec", "audioCodec"]);
const zeroArgMethods = new Set(["noAudio", "noVideo"]);
const timeMethods = new Set(["seekInput", "seek", "duration", "setStartTime", "setDuration", "loop"]);
const numberMethods = new Set(["audioBitrate", "audioFrequency", "audioChannels", "videoBitrate", "fps", "outputFPS", "frames"]);
const optionMethods = new Set(["inputOptions", "outputOptions"]);
const filterMethods = new Set(["videoFilters", "audioFilters"]);
const allowedChainMethods = new Set([
  ...inputMethods, ...outputMethods, ...formatMethods, ...codecMethods, ...zeroArgMethods,
  ...timeMethods, ...numberMethods, ...optionMethods, ...filterMethods, "complexFilter",
  "size", "aspect",
]);
const allowedOperationMethods = new Set(["run", "ffprobe", "prepare", "cancel"]);
const safeFormats = new Set([
  "mp4", "mp3", "wav", "webm", "mov", "mkv", "matroska", "ogg", "flac", "aac", "m4a",
  "gif", "png", "mjpeg", "null", "s16le", "f32le", "pcm_s16le", "pcm_f32le",
]);
const safeInputFormats = new Set([
  "s16le", "f32le", "mp4", "mp3", "wav", "webm", "mov", "matroska", "ogg", "flac", "aac", "m4a", "gif", "png", "mjpeg",
]);
const blockedOptionFlags = new Set([
  "-protocol_whitelist", "-filter_complex_script", "-filter_script", "-passlogfile", "-progress", "-report",
  "-i", "-filter_complex", "-vf", "-af", "-filter:v", "-filter:a", "-lavfi", "-init_hw_device", "-hwaccel_device",
  "-attach", "-dump_attachment", "-sdp_file", "-vstats_file",
]);
const blockedFilterNamePattern = /\b(?:movie|amovie|subtitles|ass|drawtext|sendcmd|asendcmd|lut3d|haldclut|removelogo|frei0r|ladspa|lv2|zmq|azmq|signature)\b/i;
const metadataFilterPattern = /\b(?:metadata|ametadata)\b/i;
const metricFilterPattern = /\b(?:psnr|ssim)\b/i;
const fileParameterPattern = /\b(?:file|filename|stats_file|fontfile|textfile|psfile)\s*=/i;
const protocolPattern = /(?:^|[=,:;|@\[\]()\s'"])(?:file|https?|ftps?|rtsps?|rtmps?|tcp|udp|pipe|fd|concat|subfile|crypto):/i;
const absolutePathPattern = /(?:^|[=,:;|@)\](\s'"])\/(?![/*]|\d)/;
const windowsPathPattern = /(?:^|[=,:;|@)\](\s'"])[a-z]:[\\/]/i;
const homePathPattern = /(?:^|[=,:;|@)\](\s'"])~(?:[\\/]|$)/;
const manifestExtensions = new Set([".m3u8", ".m3u", ".mpd", ".ffconcat", ".sdp", ".txt", ".pls", ".xspf"]);

function invalid(message: string): never {
  throw Object.assign(new Error(message), { status: 400 });
}

function forbidden(message: string): never {
  throw Object.assign(new Error(message), { status: 403 });
}

function resolvedArgs(call: { args: unknown[]; undefinedArgs?: number[] }) {
  const values = call.args.map((value, index) => call.undefinedArgs?.includes(index) ? undefined : value);
  while (values.length && values.at(-1) === undefined) values.pop();
  return values;
}

function assertNoControlCharacters(value: string) {
  if (/[\x00-\x1f]/.test(value)) invalid("FFmpeg 参数包含无效控制字符");
}

function stringArguments(value: unknown, label: string) {
  if (typeof value === "string") return [value];
  if (Array.isArray(value) && value.every(item => typeof item === "string")) return value;
  forbidden(`${label} 只接受字符串或纯字符串数组`);
}

function flattenStringArguments(args: unknown[], label: string) {
  const values: string[] = [];
  for (const arg of args) values.push(...stringArguments(arg, label));
  return values;
}

function valueLooksExternal(value: string) {
  const text = value.trim();
  if (!text) return false;
  return /^(?:\/|~|[a-z]:[\\/]|\\\\)/i.test(text)
    || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(text)
    || text.includes("\\")
    || /^(?:file|https?|ftps?|rtsps?|rtmps?|tcp|udp|pipe|fd|concat|subfile|crypto):/i.test(text);
}

function assertTenantFilterString(value: string) {
  assertNoControlCharacters(value);
  if (blockedFilterNamePattern.test(value)) forbidden("FFmpeg 滤镜包含禁止的外部 I/O 或网络滤镜");
  if (fileParameterPattern.test(value)) forbidden("FFmpeg 滤镜不能引用外部文件");
  if (metadataFilterPattern.test(value) && /\bfile\s*=/i.test(value)) forbidden("FFmpeg 滤镜不能写入外部文件");
  if (metricFilterPattern.test(value) && /\bstats_file\s*=/i.test(value)) forbidden("FFmpeg 滤镜不能写入外部统计文件");
  if (protocolPattern.test(value)) forbidden("FFmpeg 滤镜包含禁止的协议");
  if (absolutePathPattern.test(value) || windowsPathPattern.test(value) || homePathPattern.test(value)) {
    forbidden("FFmpeg 滤镜不能使用绝对路径");
  }
  if (value.includes("..") || value.includes("\\")) forbidden("FFmpeg 滤镜不能包含上级目录或反斜杠转义");
  for (const match of value.matchAll(/['"]([^'"]*)['"]/g)) {
    if (valueLooksExternal(match[1] ?? "")) forbidden("FFmpeg 滤镜不能引用外部路径");
  }
  for (const match of value.matchAll(/\bf\s*=\s*(?:"([^"]*)"|'([^']*)'|([^:,\[\];\s]+))/gi)) {
    const candidate = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!/^[+-]?(?:(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i.test(candidate)) forbidden("FFmpeg 滤镜不能引用外部文件");
  }
}

function assertTenantOptionStrings(values: string[], input: boolean) {
  const tokens = values.flatMap(value => {
    assertNoControlCharacters(value);
    return value.trim().split(/\s+/).filter(Boolean);
  });
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!;
    const lower = token.toLowerCase();
    const flag = lower.split("=")[0]!;
    if (blockedOptionFlags.has(flag)) forbidden(`FFmpeg 选项不能使用 ${token}`);
    if (valueLooksExternal(token)) forbidden("FFmpeg 选项不能引用外部路径或协议");
    if (/[|;'"\x00-\x1f]/.test(token)) forbidden("FFmpeg 选项包含禁止字符");

    let format: string | undefined;
    if (lower === "-f") {
      format = tokens[++index];
      if (!format) forbidden("FFmpeg 格式选项缺少值");
    } else if (lower.startsWith("-f=")) {
      format = token.slice(3);
    }
    if (format !== undefined && !(input ? safeInputFormats : safeFormats).has(format)) {
      forbidden(`FFmpeg 选项使用了禁止的格式：${format}`);
    }
  }
}

function isSafeStreamSpecifier(value: string) {
  return /^\[[a-z0-9_]{1,64}\]$/i.test(value)
    || /^[a-z0-9_]{1,64}$/i.test(value)
    || /^\d+(?::(?:[vV]|[aAsSdD]|\d+)){0,2}\??$/.test(value);
}

function assertTenantComplexFilter(args: unknown[]) {
  if (args.length < 1 || args.length > 2) invalid("FFmpeg complexFilter 参数数量无效");
  const filterValues = stringArguments(args[0], "FFmpeg complexFilter");
  if (!filterValues.length) invalid("FFmpeg complexFilter 不能为空");
  filterValues.forEach(assertTenantFilterString);
  if (args[1] === undefined) return;
  const maps = stringArguments(args[1], "FFmpeg complexFilter map");
  if (!maps.length || maps.some(value => !isSafeStreamSpecifier(value))) {
    forbidden("FFmpeg complexFilter map 只能是安全流标识");
  }
}

function assertTenantBasicString(method: string, value: unknown) {
  if (typeof value !== "string" || !value || /[\x00-\x1f;"'|\\]/.test(value)) {
    forbidden(`FFmpeg ${method} 参数无效`);
  }
  if (codecMethods.has(method)) {
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(value)) forbidden(`FFmpeg ${method} 参数无效`);
    return;
  }
  if (method === "size") {
    if (!/^(?:\d+(?:\.\d+)?%|\d+x(?:\d+|\?)|\?x\d+)$/i.test(value)) forbidden("FFmpeg size 参数无效");
    return;
  }
  if (method === "aspect") {
    if (!/^\d+(?:\.\d+)?(?::\d+(?:\.\d+)?)?$/.test(value)) forbidden("FFmpeg aspect 参数无效");
    return;
  }
  if (method === "audioBitrate" || method === "videoBitrate") {
    if (!/^\d+(?:\.\d+)?[kKmM]?$/.test(value)) forbidden(`FFmpeg ${method} 参数无效`);
    return;
  }
  if (method === "fps" || method === "outputFPS") {
    if (!/^\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?$/.test(value)) forbidden(`FFmpeg ${method} 参数无效`);
    return;
  }
  if (timeMethods.has(method)) {
    if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(value)) forbidden(`FFmpeg ${method} 参数无效`);
    return;
  }
  if (!/^\d+$/.test(value)) forbidden(`FFmpeg ${method} 参数无效`);
}

function assertTenantBasicNumber(method: string, value: unknown) {
  const numberValue = typeof value === "number"
    ? value
    : typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isFinite(numberValue) || numberValue < 0) forbidden(`FFmpeg ${method} 参数无效`);
  if (["audioChannels", "audioFrequency", "frames"].includes(method) && !Number.isInteger(numberValue)) {
    forbidden(`FFmpeg ${method} 参数必须是整数`);
  }
  if ((method === "audioChannels" || method === "audioFrequency") && numberValue < 1) forbidden(`FFmpeg ${method} 参数无效`);
  if ((method === "fps" || method === "outputFPS") && numberValue <= 0) forbidden(`FFmpeg ${method} 参数无效`);
}

async function validateTenantChainCall(cwd: string, call: BrowserFfmpegRequest["calls"][number], calls: BrowserFfmpegRequest["calls"]) {
  if (!allowedChainMethods.has(call.method)) forbidden(`FFmpeg 方法不可用：${call.method}`);
  const args = resolvedArgs(call);
  if (inputMethods.has(call.method)) {
    if (args.length !== 1) invalid("FFmpeg 输入方法只接受一个路径");
    await assertTenantPath(cwd, args[0], "input");
    calls.push(call, { method: "inputOptions", args: ["-protocol_whitelist", "file"] });
    return false;
  }
  if (outputMethods.has(call.method)) {
    if (args.length !== 1) invalid("FFmpeg 输出方法只接受一个路径");
    await assertTenantPath(cwd, args[0], "output");
    return true;
  }
  if (formatMethods.has(call.method)) {
    if (args.length !== 1 || typeof args[0] !== "string" || !safeFormats.has(args[0])) {
      forbidden(`FFmpeg 输出格式不可用：${String(args[0] ?? "")}`);
    }
    return true;
  }
  if (zeroArgMethods.has(call.method)) {
    if (args.length !== 0) invalid(`FFmpeg ${call.method} 不接受参数`);
    return true;
  }
  if (optionMethods.has(call.method)) {
    const values = flattenStringArguments(args, `FFmpeg ${call.method}`);
    if (!values.length) invalid(`FFmpeg ${call.method} 不能为空`);
    assertTenantOptionStrings(values, call.method === "inputOptions");
    return true;
  }
  if (filterMethods.has(call.method)) {
    const values = flattenStringArguments(args, `FFmpeg ${call.method}`);
    if (!values.length) invalid(`FFmpeg ${call.method} 不能为空`);
    values.forEach(assertTenantFilterString);
    return true;
  }
  if (call.method === "complexFilter") {
    assertTenantComplexFilter(args);
    return true;
  }
  if (codecMethods.has(call.method)) {
    if (args.length !== 1) invalid(`FFmpeg ${call.method} 只接受一个参数`);
    assertTenantBasicString(call.method, args[0]);
    return true;
  }
  if (call.method === "size" || call.method === "aspect") {
    if (args.length !== 1) invalid(`FFmpeg ${call.method} 只接受一个参数`);
    assertTenantBasicString(call.method, args[0]);
    return true;
  }
  if (timeMethods.has(call.method) || numberMethods.has(call.method)) {
    if (call.method === "loop" && args.length === 0) return true;
    if (args.length !== 1) invalid(`FFmpeg ${call.method} 只接受一个参数`);
    if (typeof args[0] === "number") assertTenantBasicNumber(call.method, args[0]);
    else assertTenantBasicString(call.method, args[0]);
    return true;
  }
  forbidden(`FFmpeg 方法不可用：${call.method}`);
}

function validateTenantFfprobeOperation(operation: BrowserFfmpegRequest["operation"]) {
  const args = resolvedArgs(operation);
  if (!args.length) return;
  if (typeof args[0] === "number") {
    if (!Number.isInteger(args[0]) || args[0] < 0) invalid("FFmpeg ffprobe 输入序号无效");
    if (args.length === 1) return;
    if (args.length > 2) invalid("FFmpeg ffprobe 参数数量无效");
  }
  const config = typeof args[0] === "number" ? args[1] : args[0];
  if (Array.isArray(config)) {
    const values = stringArguments(config, "FFmpeg ffprobe");
    assertTenantOptionStrings(values, true);
    return;
  }
  if (!config || typeof config !== "object") forbidden("FFmpeg ffprobe 参数不可用");
  const record = config as Record<string, unknown>;
  if (Object.keys(record).some(key => !["index", "options", "json"].includes(key))) forbidden("FFmpeg ffprobe 参数不可用");
  if (record.index !== undefined && (!Number.isInteger(record.index) || (record.index as number) < 0)) invalid("FFmpeg ffprobe 输入序号无效");
  if (record.json !== undefined && typeof record.json !== "boolean") invalid("FFmpeg ffprobe json 参数无效");
  if (record.options !== undefined) {
    const values = stringArguments(record.options, "FFmpeg ffprobe options");
    assertTenantOptionStrings(values, true);
  }
}

async function assertTenantPath(cwd: string, value: unknown, kind: "input" | "output" | "directory") {
  if (typeof value !== "string" || !value.trim()) invalid("FFmpeg 文件路径不能为空");
  if (/[|;%]/.test(value)) forbidden("FFmpeg 路径包含禁止的管道、分号或序列字符");
  if (/[\x00-\x1f]/.test(value) || isAbsolute(value) || /^[a-z]:[\\/]/i.test(value)
    || /^[~/\\]/.test(value) || /^[a-z][a-z\d+.-]*:/i.test(value)) {
    forbidden("FFmpeg 只能使用工作区内的相对路径");
  }
  if (value.replaceAll("\\", "/").split("/").includes("..")) forbidden("FFmpeg 路径不能越出工作区");
  const target = resolve(cwd, value);
  if (!isWithin(cwd, target)) forbidden("FFmpeg 路径不能越出工作区");
  if (kind !== "directory" && target === cwd) forbidden("FFmpeg 文件路径不能是工作区根目录");
  if (kind === "directory" && target === cwd) return;

  const parts = relative(cwd, target).split(sep).filter(Boolean);
  let current = cwd;
  let existing = true;
  let info = null as Awaited<ReturnType<typeof lstat>> | null;
  for (const [index, part] of parts.entries()) {
    current = resolve(current, part);
    info = await lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!info) {
      existing = false;
      break;
    }
    if (info.isSymbolicLink()) forbidden("FFmpeg 不能通过符号链接访问文件");
    if (index < parts.length - 1 && !info.isDirectory()) invalid("FFmpeg 路径中的父级不是目录");
  }

  if (existing) {
    const actual = await realpath(target);
    if (!isWithin(cwd, actual)) forbidden("FFmpeg 路径不能越出工作区");
    if (kind === "directory" && !info?.isDirectory()) invalid("FFmpeg 工作目录必须是文件夹");
    if (kind === "input" && !info?.isFile()) invalid("FFmpeg 输入必须是普通文件");
    if (kind === "output" && info?.isDirectory()) invalid("FFmpeg 输出不能是文件夹");
  }
  if (kind === "directory" && !existing) invalid("FFmpeg 工作目录不存在");
  if (kind !== "directory" && manifestExtensions.has(extname(value).toLowerCase())) {
    forbidden("FFmpeg 不允许把播放列表、DASH、SDP 或拼接清单作为路径");
  }
  if (kind === "input") {
    if (existing && info?.isFile()) {
      const handle = await open(target, "r");
      try {
        const header = Buffer.alloc(256);
        const { bytesRead } = await handle.read(header, 0, header.length, 0);
        if (tenantMediaHeaderBlocked(header.subarray(0, bytesRead).toString("utf8"))) {
          forbidden("FFmpeg 输入疑似播放列表、DASH、SDP 或拼接清单");
        }
      } finally {
        await handle.close();
      }
    }
  }
}

async function validateTenantFfmpegRequest(cwd: string, input: BrowserFfmpegRequest) {
  if (input.options.cwd !== undefined) await assertTenantPath(cwd, input.options.cwd, "directory");
  if (input.options.source !== undefined) await assertTenantPath(cwd, input.options.source, "input");
  input.options.timeout = !input.options.timeout || input.options.timeout <= 0 ? 180 : Math.min(input.options.timeout, 180);

  const calls: BrowserFfmpegRequest["calls"] = [];
  if (input.options.source !== undefined) calls.push({ method: "inputOptions", args: ["-protocol_whitelist", "file"] });
  for (const call of input.calls) {
    if (await validateTenantChainCall(cwd, call, calls)) calls.push(call);
  }
  input.calls = calls;

  const operation = input.operation;
  if (!allowedOperationMethods.has(operation.method)) forbidden(`FFmpeg 执行方法不可用：${operation.method}`);
  if (operation.method === "ffprobe") validateTenantFfprobeOperation(operation);
  else if (resolvedArgs(operation).length) invalid(`FFmpeg ${operation.method} 不接受参数`);
}

function acquireUserRequest(userId: string, requestKey: string) {
  const active = userRequests.get(userId) ?? new Set<string>();
  if (active.size >= 2) throw Object.assign(new Error("每个账号最多同时执行 2 个 FFmpeg 任务"), { status: 429 });
  active.add(requestKey);
  userRequests.set(userId, active);
}

function releaseUserRequest(userId: string, requestKey: string) {
  const active = userRequests.get(userId);
  if (!active) return;
  active.delete(requestKey);
  if (!active.size) userRequests.delete(userId);
}

export default Router().post("/", validateFields(inputSchema.shape), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  const input = inputSchema.parse(req.body, validationOptions()) as BrowserFfmpegRequest;
  const cwd = await u.workspace.resolveWorkspace(req, input.directory);
  const requestKey = `${cwd}\0${input.requestId}`;
  const multiTenantEnabled = u.multiTenant.isEnabled();
  let tenantUser = false;
  let tenantUserId: string | undefined;
  if (multiTenantEnabled) {
    const user = u.multiTenant.requestIdentity(req);
    if (!user) throw Object.assign(new Error("请先登录 hjtv"), { status: 401 });
    tenantUser = user.role !== "admin";
    if (tenantUser) tenantUserId = user.id;
  }
  if (input.operation.method === "cancel") {
    const active = requests.get(requestKey);
    active?.controller.abort();
    await active?.finished;
    res.json(success());
    return;
  }
  if (tenantUser) await validateTenantFfmpegRequest(cwd, input);
  const controller = new AbortController();
  const finished = Promise.withResolvers<void>();
  let acquiredUserRequest = false;
  if (input.operation.method !== "prepare") {
    if (requests.has(requestKey)) throw Object.assign(new Error("FFmpeg 请求已在执行"), { status: 409 });
    if (tenantUser) {
      acquireUserRequest(tenantUserId!, requestKey);
      acquiredUserRequest = true;
    }
    requests.set(requestKey, { controller, finished: finished.promise });
  }
  const close = () => controller.abort();
  res.once("close", close);
  req.once("aborted", close);
  req.socket.once("close", close);
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const send = (event: FfmpegRemoteEvent) => {
    const failure = event.event === "error" ? event.args[0] as { message?: unknown; i18nMessage?: unknown } | undefined : undefined;
    if (failure && typeof failure.message === "string") {
      const { i18nMessage, ...details } = failure;
      event = { ...event, args: [{ ...details, message: translateError(failure) }, ...event.args.slice(1)] };
    }
    if (!res.destroyed) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  try {
    const paths = await u.ffmpeg.prepareWorkspaceFfmpeg(controller.signal);
    if (input.operation.method === "prepare") {
      res.json(success());
      return;
    }
    res.set({ "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" });
    res.flushHeaders();
    heartbeat = setInterval(() => { if (!res.destroyed) res.write(": keepalive\n\n"); }, 1000);
    await u.ffmpeg.executeWorkspaceFfmpeg(cwd, input, send, controller.signal, paths, tenantUser);
    res.end();
  } catch (error) {
    if (!res.headersSent) throw error;
    send({ event: "error", args: [{
      name: error instanceof Error ? error.name : "Error",
      message: translateError(error),
      ...(error && typeof error === "object" && "code" in error ? { code: error.code } : {}),
    }] });
    res.end();
  } finally {
    if (requests.get(requestKey)?.controller === controller) requests.delete(requestKey);
    if (tenantUser && acquiredUserRequest) releaseUserRequest(tenantUserId!, requestKey);
    clearInterval(heartbeat);
    res.off("close", close);
    req.off("aborted", close);
    req.socket.off("close", close);
    finished.resolve();
  }
});
