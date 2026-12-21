<template>
  <div class="workspaceMenu">
    <el-card shadow="never" :bodyStyle="{ padding: '2px 4px' }">
      <div class="menuContent">
        <el-button class="toolButton" text aria-label="退出项目" title="退出项目" @click="exitVisible = true">
          <icon-logout :size="18" aria-hidden="true" />
        </el-button>
        <el-button class="toolButton" text :aria-label="hasDesktopUpdate ? '设置，有新版本可用' : '设置'" title="设置" @click="emit('openSettings')">
          <el-badge isDot :hidden="!hasDesktopUpdate">
            <icon-settings :size="18" aria-hidden="true" />
          </el-badge>
        </el-button>
        <span v-if="projectCostText" class="projectCost" :title="projectCostTitle" aria-live="polite">{{ projectCostText }}</span>
        <el-button class="toolButton" text :icon="IconPackageExport" :loading="exporting" :disabled="exporting" :aria-label="translate('一键导出成品')" :title="translate('一键导出成品')" @click="exportAssets" />
        <pointsBalancePill compact @openAccount="emit('openAccount')" />
      </div>
    </el-card>
    <el-dialog v-model="exitVisible" title="退出项目" width="360px" alignCenter appendToBody>
      <span>是否退出当前项目并返回首页？</span>
      <template #footer>
        <el-button @click="exitVisible = false">取消</el-button>
        <el-button type="primary" :loading="leaving" @click="exitProject">退出项目</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { t, translate } from "@toonflow/i18n/vue";
import { IconLogout, IconPackageExport, IconSettings } from "@tabler/icons-vue";
import { ElMessage } from "element-plus";
import { decimalToMicros, formatPointsDisplay } from "@toonflow/multi-tenant-user-web/points";
import { hasDesktopUpdate } from "@/stores/desktopUpdate";
import { currentUser, publicWeb } from "@/stores/multiTenant";
import { useWorkspaceStore } from "@/stores/workspace";
import http from "@/lib/http";
import pointsBalancePill from "@/components/pointsBalancePill.vue";
import "element-plus/es/components/message/style/css";

type ProjectCost = {
  enabled: boolean;
  projectName: string;
  requests: number;
  pointsConsumed: string;
  reservedPoints: string;
  unitName: string;
  displayDecimals: number;
};

const emit = defineEmits<{ openSettings: []; openAccount: [] }>();
const router = useRouter();
const workspaceStore = useWorkspaceStore();
const directory = computed(() => workspaceStore.project?.directory ?? "");
const projectCost = ref<ProjectCost | null>(null);
const exporting = ref(false);
const exitVisible = ref(false);
const leaving = ref(false);
let costController: AbortController | undefined;
let exportController: AbortController | undefined;

const projectCostText = computed(() => {
  const cost = projectCost.value;
  if (!cost || !cost.enabled || !hasPositivePoints(cost.pointsConsumed)) return "";
  return t`本项目已耗 ${formatPoints(cost.pointsConsumed, cost.displayDecimals)} ${cost.unitName.trim() || translate("积分")}`;
});
const projectCostTitle = computed(() => {
  const cost = projectCost.value;
  if (!cost) return "";
  const parts = [t`项目：${cost.projectName || translate("未命名项目")}`, t`调用 ${cost.requests} 次`];
  if (hasPositivePoints(cost.reservedPoints)) parts.push(t`预占 ${formatPoints(cost.reservedPoints, cost.displayDecimals)} ${cost.unitName.trim() || translate("积分")}`);
  return parts.join(" · ");
});

function formatPoints(value: string, decimals: number) {
  try { return formatPointsDisplay(value || "0", decimals); }
  catch { return value || "0"; }
}

function hasPositivePoints(value: string) {
  try { return decimalToMicros(value || "0") > 0n; }
  catch { return false; }
}

async function loadProjectCost() {
  if (!publicWeb.value || currentUser.value?.role !== "user" || !directory.value) {
    // 先中断旧请求，避免迟到响应在用户或目录失效后仍覆写项目成本徽标。
    costController?.abort();
    costController = undefined;
    projectCost.value = null;
    return;
  }
  costController?.abort();
  const request = new AbortController();
  costController = request;
  try {
    const result = await http<ProjectCost>({
      method: "GET", url: "/api/workspaces/projectCost", params: { directory: directory.value }, signal: request.signal,
    });
    if (!request.signal.aborted && costController === request) projectCost.value = result;
  } catch {
    if (!request.signal.aborted && costController === request) projectCost.value = null;
  } finally {
    if (costController === request) costController = undefined;
  }
}

function exportFilename(projectName: string) {
  const safe = projectName.replace(/[\\/:*?"<>|]+/g, "-").trim();
  return `${safe || "project"}-assets.zip`;
}

function responseFilename(response: Response, projectName: string) {
  const disposition = response.headers.get("Content-Disposition") || "";
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (utf8?.[1]) { try { return decodeURIComponent(utf8[1]); } catch { return utf8[1]; } }
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return plain?.[1] || exportFilename(projectName);
}

async function exportAssets() {
  if (exporting.value) return;
  const currentDirectory = directory.value;
  if (!currentDirectory) {
    ElMessage.warning(translate("请先打开项目"));
    return;
  }
  exportController?.abort();
  const request = new AbortController();
  exportController = request;
  exporting.value = true;
  try {
    const response = await fetch("/api/workspaces/exportAssets", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "x-toonflow-workspace": "1" },
      body: JSON.stringify({ directory: currentDirectory }),
      signal: request.signal,
    });
    if (request.signal.aborted) return;
    if (!response.ok) {
      if (response.status === 413) throw new Error(translate("成品数量或总大小超出导出上限（最多 200 个文件 / 500MB），请分批清理或手动导出"));
      let message = response.status === 404
        ? translate("当前项目暂无可导出的图片、视频或音频成品")
        : translate("导出成品素材失败，请重试");
      try {
        const body = await response.json() as { message?: unknown; data?: { message?: unknown } };
        const detail = typeof body?.message === "string" ? body.message
          : typeof body?.data?.message === "string" ? body.data.message : "";
        if (detail) message = detail;
      } catch { /* 非 JSON 错误响应，使用默认提示 */ }
      throw new Error(message);
    }
    const fileCount = Number(response.headers.get("X-Export-File-Count"));
    const blob = await response.blob();
    if (request.signal.aborted) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = responseFilename(response, projectCost.value?.projectName || currentDirectory.split(/[\\/]/).filter(Boolean).pop() || "");
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    ElMessage.success(Number.isFinite(fileCount) && fileCount > 0
      ? t`已打包导出 ${fileCount} 个成品素材`
      : translate("成品素材包已导出"));
  } catch (cause) {
    if (!request.signal.aborted) ElMessage.error(cause instanceof Error ? cause.message : translate("导出成品素材失败，请重试"));
  } finally {
    if (exportController === request) {
      exportController = undefined;
      exporting.value = false;
    }
  }
}

watch([directory, publicWeb, currentUser], () => {
  projectCost.value = null;
  void loadProjectCost();
}, { immediate: true });

onMounted(() => window.addEventListener("toonflow:balance-updated", loadProjectCost));
onBeforeUnmount(() => {
  window.removeEventListener("toonflow:balance-updated", loadProjectCost);
  costController?.abort();
  exportController?.abort();
});

async function exitProject() {
  if (leaving.value) return;
  leaving.value = true;
  try {
    await router.push("/home");
  } finally {
    leaving.value = false;
  }
}
</script>

<style scoped lang="scss">
.workspaceMenu {
  .menuContent {
    display: flex;
    align-items: center;
    gap: 4px;

    .toolButton {
      width: 28px;
      height: 28px;
      margin: 0;
      padding: 0;
      border-radius: var(--ui-radius);
    }

    .el-button + .el-button { margin-left: 0; }

    .projectCost {
      max-width: 170px;
      overflow: hidden;
      padding-inline: 6px;
      color: var(--el-text-color-secondary);
      font-size: 12px;
      line-height: 1.4;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
  }

  @media (max-width: 600px) {
    .menuContent .projectCost { max-width: 96px; }
  }
}
</style>
