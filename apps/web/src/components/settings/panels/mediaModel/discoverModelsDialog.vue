<template>
  <el-dialog
    v-model="visible"
    title="获取媒体模型列表"
    width="min(820px, calc(100vw - 32px))"
    alignCenter
    appendToBody
    destroyOnClose
    :closeOnClickModal="false">
    <div class="pickerBody">
      <div class="pickerToolbar">
        <el-input v-model="search" :prefixIcon="IconSearch" clearable placeholder="搜索模型 ID 或名称" class="searchInput" />
        <el-select v-model="typeFilter" class="typeFilter" aria-label="按类型筛选">
          <el-option label="仅看识别出的媒体模型" value="media" />
          <el-option label="全部远端模型" value="all" />
          <el-option label="图像" value="image" />
          <el-option label="视频" value="video" />
          <el-option label="音频" value="audio" />
        </el-select>
        <el-button :icon="IconRefresh" :loading="loading" @click="fetchRemote">重新获取</el-button>
      </div>
      <div class="pickerMeta">
        <el-text size="small" type="info">
          共发现 {{ remoteCount }} 个远端模型，当前显示 {{ filteredRows.length }} 个，已勾选 {{ selectedIds.size }} 个
        </el-text>
        <el-space>
          <el-button link size="small" :disabled="loading || !filteredRows.length" @click="selectFiltered">全选当前筛选</el-button>
          <el-button link size="small" :disabled="loading || !selectedIds.size" @click="clearSelection">清空选择</el-button>
        </el-space>
      </div>
      <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false" showIcon class="pickerAlert" />
      <el-table
        v-loading="loading"
        :data="filteredRows"
        rowKey="id"
        height="min(420px, 52dvh)"
        emptyText="没有匹配的远端模型；可切换为“全部远端模型”后手动指定媒体类型">
        <el-table-column width="48" align="center">
          <template #default="{ row }">
            <el-checkbox
              :modelValue="selectedIds.has(row.id)"
              @update:modelValue="toggleRow(row.id, Boolean($event))" />
          </template>
        </el-table-column>
        <el-table-column prop="id" label="模型 ID" minWidth="240" showOverflowTooltip>
          <template #default="{ row }">
            <div class="modelIdCell">
              <span>{{ row.id }}</span>
              <el-tag v-if="row.existing" size="small" type="info" effect="plain">已添加</el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="显示名称" minWidth="160">
          <template #default="{ row }">
            <el-input v-model="row.model.label" size="small" placeholder="显示名称" />
          </template>
        </el-table-column>
        <el-table-column label="媒体类型" width="128">
          <template #default="{ row }">
            <el-select
              :modelValue="row.model.type"
              size="small"
              @update:modelValue="changeRowType(row as DiscoveredRow, $event)">
              <el-option label="图像" value="image" />
              <el-option label="视频" value="video" />
              <el-option label="音频" value="audio" />
              <el-option label="文本(忽略)" value="text" />
            </el-select>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :disabled="!selectedMediaCount" @click="confirmSelection">
        导入所选模型（{{ selectedMediaCount }}）
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import axios from "axios";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { IconRefresh, IconSearch } from "@tabler/icons-vue";
import type { MediaProviderModel } from "@toonflow/provider-web/types";

type DiscoveredRow = {
  id: string;
  label: string;
  type: "image" | "video" | "audio" | "text";
  existing: boolean;
  likelyMedia: boolean;
  model: MediaProviderModel;
};

const props = defineProps<{
  fileName?: string;
  apiUrl?: string;
  apiKey?: string;
  modelsUrl?: string;
  fallbackUrls?: string[];
  headers?: Record<string, string>;
  connectionId?: string;
  existingModels?: MediaProviderModel[];
}>();

const visible = defineModel<boolean>({ default: false });
const emit = defineEmits<{ confirm: [models: MediaProviderModel[]] }>();

const loading = ref(false);
const errorMessage = ref("");
const remoteCount = ref(0);
const rows = ref<DiscoveredRow[]>([]);
const selectedIds = ref(new Set<string>());
const search = ref("");
const typeFilter = ref<"media" | "all" | "image" | "video" | "audio">("media");
let controller: AbortController | undefined;

const filteredRows = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  return rows.value.filter(row => {
    if (typeFilter.value === "media" && row.model.type === "text") return false;
    if (typeFilter.value !== "media" && typeFilter.value !== "all" && row.model.type !== typeFilter.value) return false;
    if (!keyword) return true;
    return row.id.toLowerCase().includes(keyword) || String(row.model.label ?? "").toLowerCase().includes(keyword);
  });
});

const selectedMediaCount = computed(() => {
  return rows.value.filter(row => selectedIds.value.has(row.id) && row.model.type !== "text").length;
});

watch(visible, open => {
  controller?.abort();
  controller = undefined;
  if (!open) return;
  search.value = "";
  typeFilter.value = "media";
  void fetchRemote();
});

onBeforeUnmount(() => controller?.abort());

function defaultModelTemplate(id: string, label: string, type: "image" | "video" | "audio" | "text"): MediaProviderModel {
  if (type === "video") {
    return {
      id,
      label,
      type: "video",
      mode: ["singleImage", "startEndRequired", "endFrameOptional", "startFrameOptional", "text"],
      durationResolutionMap: [{ duration: [5, 10, 15], resolution: ["480P", "720P", "1080P"] }],
      audio: "optional",
    };
  }
  if (type === "image") {
    return {
      id,
      label,
      type: "image",
      mode: ["text", "singleImage"],
      imageSizes: ["1024x1024", "1536x1024", "1024x1536"],
      imageRatios: ["1:1", "3:2", "2:3", "16:9", "9:16"],
    };
  }
  if (type === "audio") {
    return {
      id,
      label,
      type: "audio",
      voices: [
        { title: "Alloy", voice: "alloy" },
        { title: "Echo", voice: "echo" },
        { title: "Fable", voice: "fable" },
        { title: "Onyx", voice: "onyx" },
        { title: "Nova", voice: "nova" },
        { title: "Shimmer", voice: "shimmer" },
      ],
    };
  }
  return { id, label, type };
}

function changeRowType(row: DiscoveredRow, nextType: "image" | "video" | "audio" | "text") {
  const nextLabel = String(row.model.label || row.id);
  const existing = props.existingModels?.find(item => item.id === row.id && item.type === nextType);
  row.model = existing ? JSON.parse(JSON.stringify(existing)) : defaultModelTemplate(row.id, nextLabel, nextType);
  row.type = nextType;
  if (nextType !== "text") {
    const nextSet = new Set(selectedIds.value);
    nextSet.add(row.id);
    selectedIds.value = nextSet;
  }
}

function toggleRow(id: string, checked: boolean) {
  const next = new Set(selectedIds.value);
  if (checked) next.add(id);
  else next.delete(id);
  selectedIds.value = next;
}

function selectFiltered() {
  const next = new Set(selectedIds.value);
  for (const row of filteredRows.value) {
    if (row.model.type !== "text") next.add(row.id);
  }
  selectedIds.value = next;
}

function clearSelection() {
  selectedIds.value = new Set();
}

async function fetchRemote() {
  controller?.abort();
  const current = new AbortController();
  controller = current;
  loading.value = true;
  errorMessage.value = "";
  rows.value = [];
  selectedIds.value = new Set();
  remoteCount.value = 0;
  try {
    const { data } = await axios.post<{
      code: number;
      data?: { remoteCount: number; models: DiscoveredRow[] };
      message?: string;
    }>("/api/providers/media/discoverModels", {
      fileName: props.fileName || undefined,
      apiUrl: props.apiUrl?.trim() || undefined,
      apiKey: props.apiKey?.trim() || undefined,
      modelsUrl: props.modelsUrl?.trim() || undefined,
      fallbackUrls: props.fallbackUrls?.length ? props.fallbackUrls : undefined,
      headers: props.headers,
      connectionId: props.connectionId?.trim() || undefined,
    }, { timeout: 25000, signal: current.signal });
    if (current.signal.aborted) return;
    if (data.code !== 200 || !data.data) {
      throw new Error(data.message || "获取模型列表失败");
    }
    const existingIds = new Set((props.existingModels ?? []).map(item => item.id));
    remoteCount.value = data.data.remoteCount;
    rows.value = data.data.models.map(item => ({
      ...item,
      existing: existingIds.has(item.id) || item.existing,
    }));
    const initialSelected = new Set<string>();
    for (const row of rows.value) {
      if (row.model.type !== "text" && !row.existing) {
        initialSelected.add(row.id);
      }
    }
    selectedIds.value = initialSelected;
  } catch (error) {
    if (current.signal.aborted) return;
    errorMessage.value = axios.isAxiosError(error)
      ? error.response?.data?.message || error.message
      : error instanceof Error ? error.message : "获取模型列表失败";
  } finally {
    if (controller === current) {
      controller = undefined;
      loading.value = false;
    }
  }
}

function confirmSelection() {
  const picked = rows.value
    .filter(row => selectedIds.value.has(row.id) && row.model.type !== "text")
    .map(row => ({
      ...JSON.parse(JSON.stringify(row.model)),
      label: String(row.model.label || row.id).trim() || row.id,
    })) as MediaProviderModel[];
  if (!picked.length) return;
  emit("confirm", picked);
  visible.value = false;
}
</script>

<style lang="scss" scoped>
.pickerBody {
  display: flex;
  flex-direction: column;
  gap: 12px;

  .pickerToolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    .searchInput { flex: 1 1 220px; }
    .typeFilter { width: 190px; }
  }

  .pickerMeta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .pickerAlert {
    margin: 0;
  }

  .modelIdCell {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;

    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
}
</style>
