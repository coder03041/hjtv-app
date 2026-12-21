<template>
  <el-dialog
    v-model="visible"
    class="modelDiscoverDialog"
    :title="translate('获取模型列表')"
    width="min(760px, calc(100vw - 32px))"
    alignCenter
    appendToBody
    destroyOnClose
    :closeOnClickModal="false">
    <div class="discoverBody">
      <div class="discoverFilters">
        <el-input v-model="search" clearable :prefixIcon="IconSearch" :placeholder="translate('搜索模型')" :aria-label="translate('搜索模型')" class="searchInput" />
        <div class="filterField">
          <span class="filterLabel">{{ translate("类型") }}</span>
          <el-select v-model="typeFilter" class="typeSelect" :aria-label="translate('类型')">
            <el-option value="all" :label="translate('全部')" />
            <el-option value="text" :label="translate('文本')" />
            <el-option value="image" :label="translate('图片')" />
            <el-option value="video" :label="translate('视频')" />
            <el-option value="audio" :label="translate('音频')" />
          </el-select>
        </div>
        <el-checkbox v-model="hideExisting">{{ translate("仅未添加") }}</el-checkbox>
      </div>
      <div class="discoverMeta">
        <el-text type="info" size="small">{{ translate("模型列表") }}：{{ filteredModels.length }} / {{ models.length }}</el-text>
        <div class="discoverActions">
          <el-button link size="small" :disabled="!selectableModels.length" @click="selectFiltered">{{ translate("全选当前筛选") }}</el-button>
          <el-button link size="small" :disabled="!selectedIds.size" @click="clearSelection">{{ translate("清空选择") }}</el-button>
        </div>
      </div>
      <el-table :data="filteredModels" rowKey="id" maxHeight="420" :emptyText="translate('暂无模型')">
        <el-table-column width="48" align="center">
          <template #default="{ row }">
            <el-checkbox
              :modelValue="selectedIds.has(row.id)"
              :disabled="existingIdSet.has(row.id)"
              :aria-label="row.id"
              @update:modelValue="toggleModel(row.id, Boolean($event))" />
          </template>
        </el-table-column>
        <el-table-column prop="id" :label="translate('模型 ID')" minWidth="220" showOverflowTooltip />
        <el-table-column prop="label" :label="translate('显示名称')" minWidth="180" showOverflowTooltip />
        <el-table-column :label="translate('类型')" width="96">
          <template #default="{ row }">{{ typeLabel(row as ProviderDiscoveredModel) }}</template>
        </el-table-column>
      </el-table>
    </div>
    <template #footer>
      <el-button @click="visible = false">{{ translate("取消") }}</el-button>
      <el-button type="primary" :disabled="!selectedIds.size" @click="confirmSelection">
        {{ translate("添加模型") }}（{{ selectedIds.size }}）
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { translate } from "@toonflow/i18n/vue";
import { ElButton, ElCheckbox, ElDialog, ElInput, ElOption, ElSelect, ElTable, ElTableColumn, ElText } from "element-plus";
import { IconSearch } from "@tabler/icons-vue";
import type { ProviderDiscoveredModel, ProviderKind } from "./providerTypes";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/checkbox/style/css";
import "element-plus/es/components/dialog/style/css";
import "element-plus/es/components/input/style/css";
import "element-plus/es/components/option/style/css";
import "element-plus/es/components/select/style/css";
import "element-plus/es/components/table/style/css";
import "element-plus/es/components/table-column/style/css";

const props = defineProps<{ models: ProviderDiscoveredModel[]; existingIds: string[]; kind: ProviderKind }>();
const visible = defineModel<boolean>({ default: false });
const emit = defineEmits<{ confirm: [models: ProviderDiscoveredModel[]] }>();

const search = ref("");
const typeFilter = ref<"all" | ProviderDiscoveredModel["type"]>("all");
const hideExisting = ref(false);
const selectedIds = ref(new Set<string>());
const existingIdSet = computed(() => new Set(props.existingIds));
const filteredModels = computed(() => {
  const query = search.value.trim().toLowerCase();
  return props.models.filter(item => {
    if (typeFilter.value !== "all" && item.type !== typeFilter.value) return false;
    if (hideExisting.value && existingIdSet.value.has(item.id)) return false;
    return !query || `${item.id} ${item.label}`.toLowerCase().includes(query);
  });
});
const selectableModels = computed(() => filteredModels.value.filter(item => !existingIdSet.value.has(item.id)));
const typeLabels: Record<ProviderDiscoveredModel["type"], string> = { text: "文本", image: "图片", video: "视频", audio: "音频" };

function typeLabel(item: ProviderDiscoveredModel) {
  return translate(typeLabels[item.type]);
}

function toggleModel(id: string, checked: boolean) {
  const next = new Set(selectedIds.value);
  if (checked) next.add(id);
  else next.delete(id);
  selectedIds.value = next;
}

function selectFiltered() {
  const next = new Set(selectedIds.value);
  for (const item of selectableModels.value) next.add(item.id);
  selectedIds.value = next;
}

function clearSelection() {
  selectedIds.value = new Set();
}

function confirmSelection() {
  const picked = props.models.filter(item => selectedIds.value.has(item.id) && !existingIdSet.value.has(item.id));
  if (!picked.length) return;
  emit("confirm", picked);
  visible.value = false;
}

watch([visible, () => props.models, () => props.existingIds], ([isVisible]) => {
  if (!isVisible) return;
  search.value = "";
  typeFilter.value = "all";
  hideExisting.value = false;
  const existing = new Set(props.existingIds);
  const initial = new Set<string>();
  for (const item of props.models) {
    if (existing.has(item.id)) continue;
    const selectable = props.kind === "text" ? item.type === "text" : item.type !== "text";
    if (selectable) initial.add(item.id);
  }
  selectedIds.value = initial;
}, { immediate: true });
</script>

<style lang="scss">
.el-dialog.modelDiscoverDialog {
  .discoverBody {
    display: grid;
    gap: 12px;
    min-width: 0;

    .discoverFilters {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;

      .searchInput {
        flex: 1 1 220px;
        min-width: 0;
      }
      .filterField {
        display: flex;
        align-items: center;
        gap: 8px;
        .filterLabel { color: var(--el-text-color-regular); font-size: 13px; white-space: nowrap; }
        .typeSelect { width: 128px; }
      }
    }
    .discoverMeta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 16px;
      .discoverActions {
        display: flex;
        align-items: center;
        gap: 12px;
        .el-button + .el-button { margin-left: 0; }
      }
    }
  }
}
</style>
