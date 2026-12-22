<template>
  <section class="composeVideoResult" :data-status="tool.status" :aria-label="title">
    <header class="resultHeader">
      <span class="resultIcon" :class="{ running: isRunning, failed: isFailed }" aria-hidden="true">
        <icon-movie :size="16" />
      </span>
      <div class="resultHeading">
        <strong>{{ title }}</strong>
        <span v-if="isRunning" class="resultState" role="status">合成中</span>
        <span v-else-if="isSucceeded" class="resultState success">已完成</span>
        <span v-else-if="isFailed" class="resultState failed">失败</span>
        <span v-else-if="isInterrupted" class="resultState">已中断</span>
      </div>
    </header>

    <template v-if="isSucceeded && resultPath">
      <div class="resultPathRow">
        <span class="pathLabel">成片路径</span>
        <code class="resultPath" :title="resultPath">{{ resultPath }}</code>
      </div>
      <dl v-if="details.length" class="resultDetails">
        <div v-for="item in details" :key="item.label" class="detailItem">
          <dt>{{ item.label }}</dt>
          <dd>{{ item.value }}</dd>
        </div>
      </dl>
      <p v-if="resultMessage" class="resultMessage">{{ resultMessage }}</p>
      <p v-if="!directory" class="resultHint" role="status">当前未选择工作目录，无法播放或下载成片，可在文件树中查看该路径。</p>
      <div class="resultActions">
        <el-button type="primary" :icon="IconPlayerPlay" :disabled="!directory || urlLoading" :loading="urlLoading" @click="play">
          {{ previewVisible ? "重新加载成片" : "播放成片" }}
        </el-button>
        <el-button v-if="previewVisible" :disabled="urlLoading" @click="closePlayer">收起播放器</el-button>
        <el-button :icon="IconDownload" :loading="downloading" :disabled="!directory || downloading" @click="download">下载成片</el-button>
      </div>
      <p v-if="urlError" class="resultHint error" role="alert">{{ urlError }}</p>
      <p v-if="downloadError" class="resultHint error" role="alert">{{ downloadError }}</p>
      <div v-if="previewVisible && !urlError" class="playerWrap">
        <videoPlayer v-if="videoSrc" :src="videoSrc" :label="fileName" :active="active && previewVisible" @error="handleVideoError" />
        <p v-else class="playerStatus" role="status">正在读取成片…</p>
      </div>
    </template>
    <template v-else-if="isRunning">
      <p class="resultHint" role="status">正在合成视频、音频与字幕，请稍候…</p>
    </template>
    <template v-else>
      <p v-if="failureReason" class="resultHint error" role="alert">{{ failureReason }}</p>
      <p v-else-if="isInterrupted" class="resultHint" role="status">成片合成已中断，可重新发起生成。</p>
      <p v-else-if="tool.status === 'success'" class="resultHint" role="status">工具未返回可用的成片路径，请展开下方工具结果查看详情。</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { IconDownload, IconMovie, IconPlayerPlay } from "@tabler/icons-vue";
import type { AgentToolCall } from "@toonflow/server/agent/types";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import saveFile from "@/lib/saveFile";
import videoPlayer from "@/components/videoPlayer.vue";

type ComposeVideoInfo = {
  ok?: boolean;
  path?: string;
  width?: number;
  height?: number;
  duration?: number;
  fps?: number;
  hasAudio?: boolean;
  size?: number;
  segmentCount?: number;
  audioTrackCount?: number;
  subtitleCount?: number;
  message?: string;
};

const props = withDefaults(defineProps<{ tool: AgentToolCall; directory?: string; toolSessionId?: string; active?: boolean }>(), {
  directory: undefined,
  toolSessionId: undefined,
  active: true,
});

function finiteNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function normalizeInfo(record: Record<string, unknown>): ComposeVideoInfo {
  const info: ComposeVideoInfo = {};
  if (typeof record.ok === "boolean") info.ok = record.ok;
  if (typeof record.path === "string") info.path = record.path.trim();
  const width = finiteNumber(record.width);
  if (width !== undefined) info.width = width;
  const height = finiteNumber(record.height);
  if (height !== undefined) info.height = height;
  const duration = finiteNumber(record.duration);
  if (duration !== undefined) info.duration = duration;
  const fps = finiteNumber(record.fps);
  if (fps !== undefined) info.fps = fps;
  if (typeof record.hasAudio === "boolean") info.hasAudio = record.hasAudio;
  const size = finiteNumber(record.size);
  if (size !== undefined) info.size = size;
  const segmentCount = finiteNumber(record.segmentCount);
  if (segmentCount !== undefined) info.segmentCount = segmentCount;
  const audioTrackCount = finiteNumber(record.audioTrackCount);
  if (audioTrackCount !== undefined) info.audioTrackCount = audioTrackCount;
  const subtitleCount = finiteNumber(record.subtitleCount);
  if (subtitleCount !== undefined) info.subtitleCount = subtitleCount;
  if (typeof record.message === "string") info.message = record.message.trim();
  return info;
}

function findObjectEnd(text: string, start: number) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === "\"") inString = false;
      continue;
    }
    if (char === "\"") inString = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return index;
  }
  return -1;
}

function parseText(text: string, depth: number): ComposeVideoInfo | undefined {
  const trimmed = text.trim();
  if (!trimmed) return;
  try {
    const info = parsePayload(JSON.parse(trimmed), depth + 1);
    if (info) return info;
  } catch {
    // 文本可能夹带说明，继续提取其中的 JSON 对象片段。
  }
  for (let start = trimmed.indexOf("{"); start !== -1; start = trimmed.indexOf("{", start + 1)) {
    const end = findObjectEnd(trimmed, start);
    if (end < 0) continue;
    try {
      const info = parsePayload(JSON.parse(trimmed.slice(start, end + 1)), depth + 1);
      if (info) return info;
    } catch {
      // 尝试下一个对象片段。
    }
  }
  return;
}

function parsePayload(value: unknown, depth = 0): ComposeVideoInfo | undefined {
  if (depth > 4 || value === undefined || value === null) return;
  if (typeof value === "string") return parseText(value, depth);
  if (Array.isArray(value)) {
    for (const item of value) {
      const info = parsePayload(item, depth + 1);
      if (info) return info;
    }
    return;
  }
  if (typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  if ("path" in record || "ok" in record) {
    const info = normalizeInfo(record);
    if (info.path || info.ok !== undefined || info.message) return info;
  }
  if (Array.isArray(record.content)) {
    for (const item of record.content) {
      const info = parsePayload(item, depth + 1);
      if (info) return info;
    }
  }
  if (typeof record.text === "string") return parsePayload(record.text, depth + 1);
  if (record.result !== undefined) return parsePayload(record.result, depth + 1);
  return;
}

function describeFailure(value: unknown): string {
  if (typeof value === "string") return value.trim().slice(0, 600);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.message === "string" && record.message.trim()) return record.message.trim().slice(0, 600);
    if (Array.isArray(record.content)) {
      const text = record.content
        .map(item => item && typeof item === "object" && typeof (item as Record<string, unknown>).text === "string"
          ? (item as Record<string, unknown>).text as string : "")
        .filter(Boolean).join(" ").trim();
      if (text) return text.slice(0, 600);
    }
    try {
      return JSON.stringify(value).slice(0, 600);
    } catch {
      return "";
    }
  }
  return "";
}

function formatDuration(seconds: number) {
  const rounded = Math.round(seconds * 10) / 10;
  if (rounded < 60) return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} 秒`;
  const minutes = Math.floor(rounded / 60);
  const remainder = Math.round((rounded - minutes * 60) * 10) / 10;
  return `${minutes} 分 ${Number.isInteger(remainder) ? remainder : remainder.toFixed(1)} 秒`;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

const info = computed(() => parsePayload(props.tool.result));
const resultPath = computed(() => {
  const path = info.value?.path?.trim();
  return path ? path.replace(/^\.\//, "") : undefined;
});
const isRunning = computed(() => props.tool.status === "running");
const isInterrupted = computed(() => props.tool.status === "interrupted");
const isSucceeded = computed(() => props.tool.status === "success" && info.value?.ok !== false && !!resultPath.value);
const isFailed = computed(() => props.tool.status === "error" || (props.tool.status === "success" && info.value?.ok === false));
const title = computed(() => {
  if (props.tool.status === "running") return "正在合成成片";
  if (props.tool.status === "interrupted") return "成片合成已中断";
  if (props.tool.status === "error") return "成片合成失败";
  if (isSucceeded.value) return "成片已生成";
  if (info.value?.ok === false) return "成片合成失败";
  return "成片结果不可用";
});
const resultMessage = computed(() => info.value?.message || "");
const failureReason = computed(() => {
  if (isSucceeded.value) return "";
  if (info.value?.message) return info.value.message;
  return describeFailure(props.tool.result);
});
const details = computed(() => {
  const data = info.value;
  if (!data) return [];
  const items: { label: string; value: string }[] = [];
  if (data.width !== undefined && data.height !== undefined) items.push({ label: "分辨率", value: `${data.width} × ${data.height}` });
  if (data.duration !== undefined) items.push({ label: "时长", value: formatDuration(data.duration) });
  if (data.fps !== undefined) items.push({ label: "帧率", value: `${Math.round(data.fps * 100) / 100} fps` });
  if (data.size !== undefined) items.push({ label: "大小", value: formatSize(data.size) });
  if (data.hasAudio !== undefined) items.push({ label: "音频", value: data.hasAudio ? "含音频" : "无音频" });
  if (data.segmentCount !== undefined) items.push({ label: "片段", value: `${data.segmentCount} 段` });
  if (data.audioTrackCount !== undefined) items.push({ label: "音轨", value: `${data.audioTrackCount} 条` });
  if (data.subtitleCount !== undefined) items.push({ label: "字幕", value: `${data.subtitleCount} 条` });
  return items;
});
const fileName = computed(() => resultPath.value?.split(/[\\/]/).pop() || "成片.mp4");

const previewVisible = ref(false);
const videoSrc = ref("");
const urlLoading = ref(false);
const urlError = ref("");
const downloading = ref(false);
const downloadError = ref("");
let urlRequestId = 0;
let urlRelease: (() => void) | undefined;

function releaseVideoUrl() {
  urlRelease?.();
  urlRelease = undefined;
  videoSrc.value = "";
  urlLoading.value = false;
}

function resetVideoPreview() {
  urlRequestId++;
  releaseVideoUrl();
  urlError.value = "";
  previewVisible.value = false;
}

async function play() {
  const path = resultPath.value;
  const directory = props.directory;
  if (!path || !directory) return;
  previewVisible.value = true;
  if (videoSrc.value) return;
  const requestId = ++urlRequestId;
  urlLoading.value = true;
  urlError.value = "";
  let handle: { url: Promise<string>; release: () => void } | undefined;
  try {
    handle = useWorkspaceFiles(directory).acquireUrl(path, "video/mp4");
    const url = await handle.url;
    if (requestId !== urlRequestId) {
      handle.release();
      return;
    }
    urlRelease = handle.release;
    videoSrc.value = url;
  } catch (error) {
    handle?.release();
    if (requestId === urlRequestId) {
      urlError.value = error instanceof Error && error.message ? error.message : "无法读取成片文件，请确认文件仍位于工作区后重试。";
    }
  } finally {
    if (requestId === urlRequestId) urlLoading.value = false;
  }
}

function closePlayer() {
  resetVideoPreview();
}

function handleVideoError(error: unknown) {
  previewVisible.value = false;
  resetVideoPreview();
  urlError.value = error instanceof Error && error.message ? error.message : "视频播放失败，请确认成片格式或重新合成。";
}

async function download() {
  const path = resultPath.value;
  const directory = props.directory;
  if (!path || !directory || downloading.value) return;
  downloading.value = true;
  downloadError.value = "";
  try {
    const data = await useWorkspaceFiles(directory).read(path);
    const saved = await saveFile(new Blob([data], { type: "video/mp4" }), fileName.value);
    if (saved) ElMessage.success("成片已保存");
  } catch (error) {
    downloadError.value = error instanceof Error && error.message ? error.message : "下载成片失败，请重试。";
  } finally {
    downloading.value = false;
  }
}

watch([() => props.directory, resultPath], () => {
  resetVideoPreview();
  downloadError.value = "";
});

onBeforeUnmount(() => {
  urlRequestId++;
  releaseVideoUrl();
});
</script>

<style scoped lang="scss">
.composeVideoResult {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: calc(var(--ui-radius) * 1.5);
  background: var(--el-fill-color-extra-light);

  .resultHeader {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .resultIcon {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: calc(var(--ui-radius) * 1.5);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);

    &.running { opacity: 0.8; }
    &.failed { background: var(--el-color-danger-light-9); color: var(--el-color-danger); }
  }

  .resultHeading {
    display: flex;
    flex: 1;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;

    strong {
      color: var(--el-text-color-primary);
      font-size: 14px;
      font-weight: 600;
    }
  }

  .resultState {
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--el-fill-color);
    color: var(--el-text-color-secondary);
    font-size: 11px;
    line-height: 18px;

    &.success { background: var(--el-color-success-light-9); color: var(--el-color-success); }
    &.failed { background: var(--el-color-danger-light-9); color: var(--el-color-danger); }
  }

  .resultPathRow {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;

    .pathLabel {
      flex-shrink: 0;
      color: var(--el-text-color-secondary);
      font-size: 12px;
    }

    .resultPath {
      min-width: 0;
      padding: 1px 6px;
      border-radius: var(--ui-radius);
      background: var(--el-fill-color-light);
      color: var(--el-text-color-primary);
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 12px;
      overflow-wrap: anywhere;
    }
  }

  .resultDetails {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(116px, 1fr));
    gap: 8px;
    margin: 0;

    .detailItem {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      padding: 6px 8px;
      border-radius: var(--ui-radius);
      background: var(--el-bg-color);
    }

    dt {
      color: var(--el-text-color-secondary);
      font-size: 11px;
    }

    dd {
      margin: 0;
      color: var(--el-text-color-primary);
      font-size: 12px;
      font-weight: 500;
      overflow-wrap: anywhere;
    }
  }

  .resultMessage,
  .resultHint {
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: 12px;
    line-height: 1.6;
    overflow-wrap: anywhere;

    &.error { color: var(--el-color-danger); }
  }

  .resultActions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    .el-button { margin: 0; }
  }

  .playerWrap,
  .playerStatus {
    width: 100%;
  }

  .playerWrap {
    overflow: hidden;
    border-radius: var(--ui-radius);
    background: #000;
  }

  .playerStatus {
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }
}
</style>
