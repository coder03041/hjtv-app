<template>
  <article class="redemptionPage">
    <header class="pageHeading">
      <div>
        <h1>{{ translate("兑换码管理") }}</h1>
        <p>{{ translate("批量生成、发放与作废企业兑换码，支持导出 CSV 交给采购或代理商。兑换码可充入个人积分钱包，也可由企业管理员在企业管理端充入共享积分池。") }}</p>
      </div>
      <el-button type="primary" :icon="IconPlus" :disabled="loading || mutationBusy" @click="openGenerate">{{ translate("批量生成兑换码") }}</el-button>
    </header>

    <div class="filterBar">
      <el-form class="filterForm" labelPosition="top" :disabled="mutationBusy" @submit.prevent="submitSearch">
        <el-form-item class="statusField" :label="translate('状态')" for="redemptionStatus">
          <el-select id="redemptionStatus" v-model="statusFilter" @change="submitSearch">
            <el-option value="all" :label="translate('全部')" />
            <el-option value="active" :label="translate('可用')" />
            <el-option value="redeemed" :label="translate('已兑换')" />
            <el-option value="revoked" :label="translate('已作废')" />
          </el-select>
        </el-form-item>
        <el-form-item class="searchField" :label="translate('搜索')" for="redemptionSearch">
          <el-input id="redemptionSearch" v-model="search" :prefixIcon="IconSearch" :maxlength="64" autocomplete="off" clearable :placeholder="translate('兑换码、批次或账号')" @clear="submitSearch" />
        </el-form-item>
        <div class="filterActions">
          <el-button nativeType="submit" :disabled="loading">{{ translate("查询") }}</el-button>
          <el-button :icon="IconRefresh" :loading="loading" :disabled="mutationBusy" @click="refresh">{{ translate("刷新") }}</el-button>
        </div>
      </el-form>
    </div>

    <el-alert v-if="listError" :title="listError" type="error" :closable="false" showIcon />
    <div v-loading="loading" class="codeList" :aria-busy="loading">
      <el-table :data="items" :emptyText="listError ? translate('读取兑换码列表失败') : translate('暂无兑换码')">
        <el-table-column :label="translate('兑换码')" minWidth="170">
          <template #default="{ row }"><code class="codeText" dir="ltr">{{ row.codeMasked }}</code></template>
        </el-table-column>
        <el-table-column :label="translate('批次名称')" minWidth="150">
          <template #default="{ row }"><span class="batchName">{{ row.batchName }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('面值积分')" minWidth="130" align="right">
          <template #default="{ row }"><span class="pointsText">{{ pointsText(row.points) }} {{ unitName }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('状态')" width="110">
          <template #default="{ row }"><el-tag :type="statusTagType(row as RedemptionCodeItem)" size="small">{{ statusLabel(row as RedemptionCodeItem) }}</el-tag></template>
        </el-table-column>
        <el-table-column :label="translate('兑换人')" minWidth="120">
          <template #default="{ row }"><span class="mutedText">{{ redeemerText(row as RedemptionCodeItem) }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('有效期')" minWidth="160">
          <template #default="{ row }"><span class="timeText">{{ expiryText(row as RedemptionCodeItem) }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('创建时间')" minWidth="160">
          <template #default="{ row }"><span class="timeText">{{ formatTime(row.createdAt) }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('操作')" minWidth="170" align="right">
          <template #default="{ row }">
            <div class="rowActions">
              <el-button v-if="row.status === 'active'" link type="danger" size="small" :disabled="mutationBusy || loading" @click="revokeCode(row as RedemptionCodeItem)">{{ translate("作废") }}</el-button>
              <el-button v-if="row.status === 'active'" link type="danger" size="small" :disabled="mutationBusy || loading" @click="revokeBatch(row as RedemptionCodeItem)">{{ translate("作废本批") }}</el-button>
              <span v-if="row.status !== 'active'" class="mutedText">—</span>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <el-pagination v-if="!listError" class="codePagination" :currentPage="page" :pageSize="pageSize" :pageSizes="[10, 20, 50]" :total="total" :disabled="loading || mutationBusy" :pagerCount="5" layout="total, sizes, prev, pager, next" @update:currentPage="changePage" @update:pageSize="changePageSize" />

    <el-dialog v-model="generateVisible" :title="generated ? translate('兑换码已生成') : translate('批量生成兑换码')" width="min(620px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!generating" :closeOnPressEscape="!generating" :showClose="!generating" @closed="resetGenerate">
      <div v-if="generated" class="generatedContent">
        <el-alert type="warning" :closable="false" showIcon :title="translate('明文兑换码仅展示本次，关闭后系统仅保存脱敏码与哈希，请立即复制或导出 CSV。')" />
        <dl class="generatedMeta">
          <div><dt>{{ translate("批次名称") }}</dt><dd>{{ generated.batchName }}</dd></div>
          <div><dt>{{ translate("面值积分") }}</dt><dd>{{ pointsText(generated.points) }} {{ unitName }}</dd></div>
          <div><dt>{{ translate("生成数量") }}</dt><dd>{{ generated.codes.length }}</dd></div>
          <div><dt>{{ translate("有效期") }}</dt><dd>{{ generated.expiresAt ? formatTime(generated.expiresAt) : translate("永久有效") }}</dd></div>
        </dl>
        <el-input v-model="codeText" class="codeOutput" type="textarea" readonly :rows="9" dir="ltr" :aria-label="translate('明文兑换码列表')" />
        <div class="generatedActions">
          <el-button :icon="IconCopy" @click="copyCodes">{{ translate("一键复制全部") }}</el-button>
          <el-button :icon="IconDownload" @click="downloadCodes">{{ translate("导出本批 CSV") }}</el-button>
        </div>
      </div>
      <div v-else class="generateForm">
        <el-alert v-if="packagesError" :title="packagesError" type="warning" :closable="false" showIcon />
        <el-alert v-if="generateError" :title="generateError" type="error" :closable="false" showIcon />
        <el-form labelPosition="top" :disabled="generating" @submit.prevent="submitGenerate">
          <el-form-item :label="translate('批次名称')" for="redemptionBatchName" required>
            <el-input id="redemptionBatchName" v-model="batchName" :maxlength="64" autocomplete="off" :placeholder="translate('例如：华东区代理商 12 月')" />
          </el-form-item>
          <div class="formGrid">
            <el-form-item :label="translate('套用充值档位')" for="redemptionPackage">
              <el-select id="redemptionPackage" v-model="selectedPackageId" :loading="packagesLoading">
                <el-option value="" :label="translate('自定义积分')" />
                <el-option v-for="item in enabledPackages" :key="item.id" :value="item.id" :label="`${item.name} · ${pointsText(packagePoints(item))} ${unitName}`" />
              </el-select>
            </el-form-item>
            <el-form-item :label="translate('单码积分')" for="redemptionPoints" required>
              <el-input id="redemptionPoints" v-model="customPoints" inputmode="decimal" :maxlength="18" autocomplete="off" :disabled="!!selectedPackageId" />
            </el-form-item>
          </div>
          <div class="formGrid">
            <el-form-item :label="translate('生成数量')" for="redemptionCount" required>
              <el-input-number id="redemptionCount" v-model="count" :min="1" :max="200" :step="1" stepStrictly controlsPosition="right" />
            </el-form-item>
            <el-form-item :label="translate('有效期')" for="redemptionExpiry">
              <el-select id="redemptionExpiry" v-model="expiryMode">
                <el-option value="never" :label="translate('永不过期')" />
                <el-option value="7" :label="t`7 天`" />
                <el-option value="30" :label="t`30 天`" />
                <el-option value="90" :label="t`90 天`" />
                <el-option value="custom" :label="translate('自定义')" />
              </el-select>
            </el-form-item>
          </div>
          <el-form-item v-if="expiryMode === 'custom'" :label="translate('有效天数')" for="redemptionCustomDays" required>
            <el-input-number id="redemptionCustomDays" v-model="customDays" :min="1" :max="3650" :step="1" stepStrictly controlsPosition="right" />
          </el-form-item>
          <el-form-item :label="translate('备注')" for="redemptionNote">
            <el-input id="redemptionNote" v-model="note" :maxlength="256" autocomplete="off" :placeholder="translate('采购合同号或发放渠道（可选）')" />
          </el-form-item>
        </el-form>
        <p class="generateHint">{{ translate("生成后明文兑换码仅展示一次，请及时复制或导出。") }}</p>
      </div>
      <template #footer>
        <div class="dialogActions">
          <template v-if="generated">
            <el-button type="primary" @click="generateVisible = false">{{ translate("完成") }}</el-button>
          </template>
          <template v-else>
            <el-button :disabled="generating" @click="generateVisible = false">{{ translate("取消") }}</el-button>
            <el-button type="primary" :loading="generating" :disabled="generating" @click="submitGenerate">{{ translate("生成兑换码") }}</el-button>
          </template>
        </div>
      </template>
    </el-dialog>
  </article>
</template>

<script setup lang="ts">
import { locale, t, translate } from "@toonflow/i18n/vue";
import { computed, h, onBeforeUnmount, onMounted, ref } from "vue";
import { IconCopy, IconDownload, IconPlus, IconRefresh, IconSearch } from "@tabler/icons-vue";
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElInputNumber, ElMessage, ElMessageBox, ElOption, ElPagination, ElSelect, ElTable, ElTableColumn, ElTag, vLoading } from "element-plus";
import type { AdminRequest, RedemptionCodeBatch, RedemptionCodeItem, RedemptionCodePage, RedemptionCodeStatus } from "../types";
import { addDecimalAmounts, decimalMicros, decimalPattern, formatPointsDisplay, type PointsConfigSnapshot, type RechargePackage } from "../points";
import "element-plus/es/components/alert/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/dialog/style/css";
import "element-plus/es/components/form/style/css";
import "element-plus/es/components/form-item/style/css";
import "element-plus/es/components/input/style/css";
import "element-plus/es/components/input-number/style/css";
import "element-plus/es/components/loading/style/css";
import "element-plus/es/components/message/style/css";
import "element-plus/es/components/message-box/style/css";
import "element-plus/es/components/option/style/css";
import "element-plus/es/components/pagination/style/css";
import "element-plus/es/components/select/style/css";
import "element-plus/es/components/table/style/css";
import "element-plus/es/components/table-column/style/css";
import "element-plus/es/components/tag/style/css";

type StatusFilter = "all" | RedemptionCodeStatus;
type ExpiryMode = "never" | "7" | "30" | "90" | "custom";
const props = defineProps<{ request: AdminRequest; enabled?: boolean; saving?: boolean; creationUrl?: string }>();
const emit = defineEmits<{ sessionExpired: [] }>();
const items = ref<RedemptionCodeItem[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(10);
const statusFilter = ref<StatusFilter>("all");
const search = ref("");
const appliedSearch = ref("");
const loading = ref(false);
const listError = ref("");
const mutationBusy = ref(false);
const pointsConfig = ref<PointsConfigSnapshot | null>(null);
const packagesLoading = ref(false);
const packagesError = ref("");
const timeFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}));
const unitName = computed(() => pointsConfig.value?.config.unitName.trim() || translate("积分"));
const pointsDecimals = computed(() => pointsConfig.value?.config.displayDecimals ?? 2);
const enabledPackages = computed<RechargePackage[]>(() => pointsConfig.value?.config.packages.filter(item => item.enabled) ?? []);

const generateVisible = ref(false);
const batchName = ref("");
const selectedPackageId = ref("");
const customPoints = ref("");
const count = ref(10);
const expiryMode = ref<ExpiryMode>("never");
const customDays = ref(30);
const note = ref("");
const generating = ref(false);
const generateError = ref("");
const generated = ref<RedemptionCodeBatch | null>(null);
const codeText = ref("");
const lifetime = new AbortController();
let listController: AbortController | undefined;
let closeMessageBox: (() => void) | undefined;

const selectedPackage = computed(() => enabledPackages.value.find(item => item.id === selectedPackageId.value));
const pointsValue = computed(() => selectedPackage.value
  ? addDecimalAmounts(selectedPackage.value.basePoints, selectedPackage.value.bonusPoints)
  : customPoints.value.trim());

function packagePoints(item: RechargePackage) {
  return addDecimalAmounts(item.basePoints, item.bonusPoints);
}
function pointsText(value: string) {
  try { return formatPointsDisplay(value || "0", pointsDecimals.value); }
  catch { return value || "0"; }
}
function formatTime(value: number) {
  const date = new Date(value);
  return value > 0 && Number.isFinite(date.getTime()) ? timeFormat.value.format(date) : translate("未记录");
}
function isExpired(row: RedemptionCodeItem) {
  return row.status === "active" && row.expiresAt > 0 && row.expiresAt <= Date.now();
}
function statusLabel(row: RedemptionCodeItem) {
  if (row.status === "redeemed") return translate("已兑换");
  if (row.status === "revoked") return translate("已作废");
  if (isExpired(row)) return translate("已过期");
  return translate("可用");
}
function statusTagType(row: RedemptionCodeItem): "success" | "info" | "danger" | "warning" {
  if (row.status === "redeemed") return "info";
  if (row.status === "revoked") return "danger";
  if (isExpired(row)) return "warning";
  return "success";
}
function redeemerText(row: RedemptionCodeItem) {
  if (row.redeemedByName) return row.redeemedByName;
  if (row.redeemedBy) return row.redeemedBy.length > 12 ? `${row.redeemedBy.slice(0, 8)}…` : row.redeemedBy;
  return translate("—");
}
function expiryText(row: RedemptionCodeItem) {
  return row.expiresAt > 0 ? formatTime(row.expiresAt) : translate("永久有效");
}
function showRequestError(cause: unknown, fallback: string) {
  if (lifetime.signal.aborted) return;
  if ((cause as { status?: number } | null)?.status === 401) emit("sessionExpired");
  else listError.value = cause instanceof Error ? cause.message : fallback;
}

async function loadList() {
  listController?.abort();
  const request = new AbortController();
  listController = request;
  loading.value = true;
  listError.value = "";
  const params: Record<string, string | number | boolean> = { page: page.value, pageSize: pageSize.value };
  if (statusFilter.value !== "all") params.status = statusFilter.value;
  if (appliedSearch.value) params.search = appliedSearch.value;
  try {
    const result = await props.request<RedemptionCodePage>({ method: "GET", url: "/api/multiTenant/redemptionCodes/list", params, signal: request.signal });
    if (!request.signal.aborted && listController === request) { items.value = result.items; total.value = result.total; }
  } catch (cause) {
    if (!request.signal.aborted && listController === request) showRequestError(cause, translate("读取兑换码列表失败"));
  } finally {
    if (listController === request) { loading.value = false; listController = undefined; }
  }
}
function submitSearch() {
  // 筛选条件以最新一次为准：即使旧列表请求仍在进行，也中止并立即查询新条件。
  appliedSearch.value = search.value.trim();
  page.value = 1;
  void loadList();
}
function refresh() {
  if (loading.value || mutationBusy.value) return;
  void loadList();
}
function changePage(value: number) {
  if (loading.value) return;
  page.value = value;
  void loadList();
}
function changePageSize(value: number) {
  if (loading.value) return;
  pageSize.value = value;
  page.value = 1;
  void loadList();
}
async function loadPointsConfig() {
  packagesLoading.value = true;
  packagesError.value = "";
  try {
    const result = await props.request<PointsConfigSnapshot>({ method: "GET", url: "/api/multiTenant/billing/pointsConfig/get", signal: lifetime.signal });
    if (!lifetime.signal.aborted) pointsConfig.value = result;
  } catch (cause) {
    if (!lifetime.signal.aborted && (cause as { status?: number } | null)?.status !== 401) packagesError.value = translate("读取充值档位失败，可直接填写自定义积分");
  } finally { packagesLoading.value = false; }
}

function openGenerate() {
  if (loading.value || mutationBusy.value) return;
  generateError.value = "";
  generateVisible.value = true;
  if (!pointsConfig.value && !packagesLoading.value) void loadPointsConfig();
}
function resetGenerate() {
  generateVisible.value = false;
  generated.value = null;
  codeText.value = "";
  batchName.value = "";
  selectedPackageId.value = "";
  customPoints.value = "";
  count.value = 10;
  expiryMode.value = "never";
  customDays.value = 30;
  note.value = "";
  generateError.value = "";
  generating.value = false;
}
function validateGenerate() {
  const name = batchName.value.trim();
  if (!name || name.length > 64) return translate("批次名称长度应为 1 到 64 个字符");
  if (!Number.isInteger(count.value) || count.value < 1 || count.value > 200) return translate("生成数量应为 1 到 200 张");
  if (!decimalPattern.test(pointsValue.value) || (decimalMicros(pointsValue.value) ?? 0n) <= 0n) return translate("单码积分必须为大于 0 的金额");
  if (expiryMode.value === "custom" && (!Number.isInteger(customDays.value) || customDays.value < 1 || customDays.value > 3650)) return translate("有效天数应为 1 到 3650 天");
  return "";
}
function expiryMilliseconds() {
  if (expiryMode.value === "never") return undefined;
  const days = expiryMode.value === "custom" ? customDays.value : Number(expiryMode.value);
  return Date.now() + days * 86_400_000;
}
async function submitGenerate() {
  if (generating.value) return;
  const message = validateGenerate();
  if (message) { generateError.value = message; return; }
  generating.value = true;
  generateError.value = "";
  try {
    const payload: { batchName: string; count: number; points: string; expiresAt?: number; note?: string } = {
      batchName: batchName.value.trim(), count: count.value, points: pointsValue.value,
    };
    const expiresAt = expiryMilliseconds();
    if (expiresAt !== undefined) payload.expiresAt = expiresAt;
    if (note.value.trim()) payload.note = note.value.trim();
    const result = await props.request<RedemptionCodeBatch>({
      method: "POST", url: "/api/multiTenant/redemptionCodes/create", data: payload, signal: lifetime.signal,
    });
    if (lifetime.signal.aborted) return;
    generated.value = result;
    codeText.value = result.codes.join("\n");
    ElMessage.success(t`已生成 ${result.codes.length} 张兑换码`);
    page.value = 1;
    void loadList();
  } catch (cause) {
    if (lifetime.signal.aborted) return;
    if ((cause as { status?: number } | null)?.status === 401) emit("sessionExpired");
    else generateError.value = cause instanceof Error ? cause.message : translate("生成兑换码失败，请重试");
  } finally { generating.value = false; }
}
async function copyCodes() {
  if (!codeText.value) return;
  try {
    await navigator.clipboard.writeText(codeText.value);
    ElMessage.success(translate("已复制全部兑换码"));
  } catch {
    ElMessage.error(translate("复制失败，请手动选择文本复制"));
  }
}
function escapeCsv(value: string) {
  // 前置 ' 阻断 Excel/WPS 把单元格当公式执行。
  const text = /^[\s\u0000-\u001f]*[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
function downloadCodes() {
  if (!generated.value) return;
  const rows = [
    [translate("批次名称"), translate("面值积分"), translate("兑换码")],
    ...generated.value.codes.map(code => [generated.value!.batchName, generated.value!.points, code]),
  ];
  const csv = `﻿${rows.map(row => row.map(escapeCsv).join(",")).join("\r\n")}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `redemption-${generated.value.batchName.replace(/[\\/:*?"<>|]/g, "_")}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

async function confirmAction(message: string, title: string) {
  try {
    await ElMessageBox.confirm(({ close }) => {
      closeMessageBox = close;
      return h("span", message);
    }, title, { type: "warning", confirmButtonText: translate("确认作废"), cancelButtonText: translate("取消"), closeOnClickModal: false });
    return true;
  } catch { return false; }
  finally { closeMessageBox = undefined; }
}
async function revoke(payload: { codeHash?: string; batchId?: string }, message: string, title: string) {
  if (mutationBusy.value || loading.value) return;
  if (!await confirmAction(message, title)) return;
  mutationBusy.value = true;
  listError.value = "";
  try {
    const result = await props.request<{ count?: number; revoked?: number }>({
      method: "POST", url: "/api/multiTenant/redemptionCodes/revoke", data: payload, signal: lifetime.signal,
    });
    if (lifetime.signal.aborted) return;
    ElMessage.success(t`已作废 ${result.count ?? result.revoked ?? 0} 张兑换码`);
    await loadList();
  } catch (cause) {
    if (lifetime.signal.aborted) return;
    if ((cause as { status?: number } | null)?.status === 401) emit("sessionExpired");
    else listError.value = cause instanceof Error ? cause.message : translate("作废兑换码失败，请重试");
  } finally { mutationBusy.value = false; }
}
function revokeCode(row: RedemptionCodeItem) {
  void revoke({ codeHash: row.codeHash }, t`确定作废兑换码“${row.codeMasked}”？作废后不可恢复。`, translate("作废兑换码"));
}
function revokeBatch(row: RedemptionCodeItem) {
  void revoke({ batchId: row.batchId }, t`确定作废批次“${row.batchName}”下所有未兑换的兑换码？`, translate("作废整批兑换码"));
}

onMounted(() => {
  void loadList();
  void loadPointsConfig();
});
onBeforeUnmount(() => {
  lifetime.abort();
  listController?.abort();
  closeMessageBox?.();
});
</script>

<style lang="scss" scoped>
.redemptionPage {
  display: grid;
  gap: 24px;
  width: 100%;
  min-width: 0;
  color: var(--el-text-color-primary);

  :deep(.el-button + .el-button) { margin-left: 0; }

  .pageHeading {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px 24px;

    h1 { margin: 0; font-size: 26px; font-weight: 600; line-height: 1.4; letter-spacing: 0; }
    p { max-width: 72ch; margin: 6px 0 0; color: var(--el-text-color-regular); line-height: 1.7; }
    .el-button { min-height: 36px; margin: 0; flex-shrink: 0; }
  }

  .filterBar {
    padding: 18px 20px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;
  }
  .filterForm {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 12px 16px;

    .el-form-item { margin-bottom: 0; }
    :deep(.el-form-item__label) { height: auto; padding-bottom: 6px; line-height: 1.5; }
    :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 36px; }
    .statusField { width: 150px; }
    .searchField { flex: 1 1 220px; min-width: 0; }
    .filterActions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      .el-button { min-height: 36px; margin: 0; }
      .el-button + .el-button { margin-left: 0; }
    }
  }

  .codeList {
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    :deep(.el-table__cell) { padding: 13px 0; }
  }
  .codeText { font-family: var(--el-font-family-monospace, ui-monospace, monospace); font-size: 12px; letter-spacing: 0.02em; overflow-wrap: anywhere; user-select: all; }
  .batchName { font-weight: 500; overflow-wrap: anywhere; }
  .pointsText { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .timeText { color: var(--el-text-color-regular); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .mutedText { color: var(--el-text-color-secondary); }
  .rowActions {
    display: inline-flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    .el-button { min-height: 28px; margin: 0; padding: 4px 6px; font-size: 13px; }
    .el-button + .el-button { margin-left: 0; }
  }
  .codePagination { flex-wrap: wrap; row-gap: 8px; justify-content: flex-end; }

  @media (max-width: 600px) {
    .pageHeading h1 { font-size: 24px; }
    .pageHeading .el-button { width: 100%; }
    .filterForm .statusField, .filterForm .searchField { width: 100%; flex: 1 1 100%; }
    .filterForm .filterActions { width: 100%; .el-button { flex: 1 1 0; } }
    .codePagination { justify-content: center; }
  }
}

.generatedContent { display: grid; gap: 18px; }
.generatedMeta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 20px;
  margin: 0;

  > div { display: grid; gap: 3px; min-width: 0; }
  dt { color: var(--el-text-color-secondary); font-size: 12px; }
  dd { margin: 0; font-size: 14px; font-weight: 500; line-height: 1.6; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
}
.codeOutput :deep(.el-textarea__inner) {
  min-height: 160px !important;
  font-family: var(--el-font-family-monospace, ui-monospace, monospace);
  font-size: 12px;
  line-height: 1.7;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.generatedActions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  .el-button { min-height: 36px; margin: 0; }
  .el-button + .el-button { margin-left: 0; }
}

.generateForm {
  display: grid;
  gap: 18px;
  max-height: calc(100dvh - 260px);
  overflow-y: auto;
  padding-right: 2px;

  :deep(.el-form-item) { margin-bottom: 18px; }
  :deep(.el-form-item__label) { height: auto; padding-bottom: 6px; line-height: 1.5; }
  :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 40px; }
  .el-select, .el-input-number { width: 100%; }
  .formGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
  .generateHint { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
}

.dialogActions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;

  .el-button { min-height: 36px; margin: 0; }
  .el-button + .el-button { margin-left: 0; }
}

@media (max-width: 600px) {
  .generatedMeta { grid-template-columns: minmax(0, 1fr); }
  .generateForm .formGrid { grid-template-columns: minmax(0, 1fr); }
}
</style>
