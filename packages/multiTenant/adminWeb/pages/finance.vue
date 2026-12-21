<template>
  <article class="financePage">
    <header class="pageHeading">
      <div>
        <h1>{{ translate("财务对账") }}</h1>
        <p>{{ translate("核对平台现金入账、积分消耗与管理员操作审计。") }}</p>
      </div>
    </header>

    <div class="tabBar" role="tablist" :aria-label="translate('财务对账视图')">
      <button type="button" role="tab" class="tabButton" :class="{ active: activeTab === 'ledger' }" :aria-selected="activeTab === 'ledger'" @click="switchTab('ledger')">{{ translate("财务流水对账") }}</button>
      <button type="button" role="tab" class="tabButton" :class="{ active: activeTab === 'audit' }" :aria-selected="activeTab === 'audit'" @click="switchTab('audit')">{{ translate("操作审计日志") }}</button>
    </div>

    <template v-if="activeTab === 'ledger'">
      <div class="filterBar">
        <el-form class="filterForm" labelPosition="top" :disabled="ledgerLoading || exporting" @submit.prevent="submitLedger">
          <el-form-item class="selectField" :label="translate('类型')" for="financeKind">
            <el-select id="financeKind" v-model="kind">
              <el-option value="all" :label="translate('全部')" />
              <el-option value="credit" :label="translate('充值入账')" />
              <el-option value="model" :label="translate('模型消耗')" />
            </el-select>
          </el-form-item>
          <el-form-item class="selectField" :label="translate('状态')" for="financeStatus">
            <el-select id="financeStatus" v-model="ledgerStatus">
              <el-option value="all" :label="translate('全部')" />
              <el-option value="settled" :label="translate('已结算')" />
              <el-option value="reserved" :label="translate('已预占')" />
              <el-option value="released" :label="translate('已释放')" />
            </el-select>
          </el-form-item>
          <el-form-item class="selectField" :label="translate('币种')" for="financeCurrency">
            <el-select id="financeCurrency" v-model="currency">
              <el-option value="all" :label="translate('全部')" />
              <el-option value="POINTS" label="POINTS" />
              <el-option value="CNY" label="CNY" />
              <el-option value="USD" label="USD" />
            </el-select>
          </el-form-item>
          <el-form-item class="dateField" :label="translate('起止日期')" for="financeDateRange">
            <el-date-picker id="financeDateRange" v-model="dateRange" type="daterange" valueFormat="x" :rangeSeparator="translate('至')" :startPlaceholder="translate('开始日期')" :endPlaceholder="translate('结束日期')" unlinkPanels />
          </el-form-item>
          <div class="filterActions">
            <el-button nativeType="submit" :disabled="ledgerLoading || exporting">{{ translate("查询") }}</el-button>
            <el-button :icon="IconDownload" :loading="exporting" :disabled="ledgerLoading || exporting" @click="exportLedger">{{ translate("导出 CSV 对账单") }}</el-button>
          </div>
        </el-form>
      </div>

      <el-alert v-if="ledgerError" :title="ledgerError" type="error" :closable="false" showIcon />
      <div v-loading="ledgerLoading" class="ledgerList" :aria-busy="ledgerLoading">
        <el-table :data="ledgerItems" :emptyText="ledgerError ? translate('读取财务流水失败') : translate('暂无财务流水')">
          <el-table-column :label="translate('时间')" minWidth="160">
            <template #default="{ row }"><span class="timeText">{{ formatTime(row.createdAt) }}</span></template>
          </el-table-column>
          <el-table-column :label="translate('账号名')" minWidth="130">
            <template #default="{ row }"><strong class="accountName">{{ row.userName }}</strong></template>
          </el-table-column>
          <el-table-column :label="translate('所属项目')" minWidth="140">
            <template #default="{ row }"><span class="projectText">{{ row.projectName || translate("—") }}</span></template>
          </el-table-column>
          <el-table-column :label="translate('类型')" width="110">
            <template #default="{ row }"><el-tag :type="row.kind === 'credit' ? 'success' : 'info'" size="small">{{ kindLabel(row.kind) }}</el-tag></template>
          </el-table-column>
          <el-table-column :label="translate('金额或积分变动')" minWidth="170" align="right">
            <template #default="{ row }"><span class="amountText" :class="row.kind === 'credit' ? 'amountCredit' : 'amountDebit'">{{ ledgerAmount(row as AdminBillingLedgerItem) }}</span></template>
          </el-table-column>
          <el-table-column :label="translate('状态')" width="100">
            <template #default="{ row }">{{ statusLabel(row.status) }}</template>
          </el-table-column>
          <el-table-column :label="translate('对账说明')" minWidth="260">
            <template #default="{ row }"><span class="descriptionText">{{ ledgerDescription(row as AdminBillingLedgerItem) }}</span></template>
          </el-table-column>
        </el-table>
      </div>
      <el-pagination v-if="!ledgerError" class="listPagination" :currentPage="ledgerPage" :pageSize="ledgerPageSize" :pageSizes="[10, 20, 50, 100]" :total="ledgerTotal" :disabled="ledgerLoading || exporting" :pagerCount="5" layout="total, sizes, prev, pager, next" @update:currentPage="changeLedgerPage" @update:pageSize="changeLedgerPageSize" />
    </template>

    <template v-else>
      <div class="filterBar">
        <el-form class="filterForm" labelPosition="top" :disabled="auditLoading" @submit.prevent="submitAudit">
          <el-form-item class="selectField" :label="translate('操作类型')" for="financeAuditAction">
            <el-select id="financeAuditAction" v-model="auditAction">
              <el-option value="" :label="translate('全部')" />
              <el-option v-for="item in auditActions" :key="item.value" :value="item.value" :label="item.label" />
            </el-select>
          </el-form-item>
          <el-form-item class="searchField" :label="translate('操作人 ID')" for="financeAuditActor">
            <el-input id="financeAuditActor" v-model="auditActor" :prefixIcon="IconSearch" :maxlength="64" autocomplete="off" clearable :placeholder="translate('输入管理员账号 ID 精确查询')" @clear="submitAudit" />
          </el-form-item>
          <div class="filterActions">
            <el-button nativeType="submit" :disabled="auditLoading">{{ translate("查询") }}</el-button>
            <el-button :icon="IconRefresh" :loading="auditLoading" @click="refreshAudit">{{ translate("刷新") }}</el-button>
          </div>
        </el-form>
      </div>

      <el-alert v-if="auditError" :title="auditError" type="error" :closable="false" showIcon />
      <div v-loading="auditLoading" class="ledgerList" :aria-busy="auditLoading">
        <el-table :data="auditItems" :emptyText="auditError ? translate('读取审计日志失败') : translate('暂无审计日志')">
          <el-table-column :label="translate('时间')" minWidth="160">
            <template #default="{ row }"><span class="timeText">{{ formatTime(row.createdAt) }}</span></template>
          </el-table-column>
          <el-table-column :label="translate('操作人')" minWidth="130">
            <template #default="{ row }"><strong class="accountName" :title="row.actorId">{{ actorText(row as AuditLogItem) }}</strong></template>
          </el-table-column>
          <el-table-column :label="translate('操作类型')" minWidth="140">
            <template #default="{ row }"><el-tag size="small" effect="light">{{ auditActionLabel(row.action) }}</el-tag></template>
          </el-table-column>
          <el-table-column :label="translate('目标对象')" minWidth="160">
            <template #default="{ row }"><span class="mutedText">{{ auditTarget(row as AuditLogItem) }}</span></template>
          </el-table-column>
          <el-table-column :label="translate('摘要说明')" minWidth="280">
            <template #default="{ row }"><span class="descriptionText">{{ row.summary }}</span></template>
          </el-table-column>
        </el-table>
      </div>
      <el-pagination v-if="!auditError" class="listPagination" :currentPage="auditPage" :pageSize="auditPageSize" :pageSizes="[10, 20, 50, 100]" :total="auditTotal" :disabled="auditLoading" :pagerCount="5" layout="total, sizes, prev, pager, next" @update:currentPage="changeAuditPage" @update:pageSize="changeAuditPageSize" />
    </template>
  </article>
</template>

<script setup lang="ts">
import { locale, t, translate } from "@toonflow/i18n/vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { IconDownload, IconRefresh, IconSearch } from "@tabler/icons-vue";
import { ElAlert, ElButton, ElDatePicker, ElForm, ElFormItem, ElInput, ElMessage, ElOption, ElPagination, ElSelect, ElTable, ElTableColumn, ElTag, vLoading } from "element-plus";
import type { AdminBillingLedgerItem, AdminBillingLedgerPage, AdminRequest, AuditLogItem, AuditLogPage } from "../types";
import { decimalMicros, formatAmount, formatPointsDisplay, paymentSymbol, type PointsConfigSnapshot } from "../points";
import "element-plus/es/components/alert/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/date-picker/style/css";
import "element-plus/es/components/form/style/css";
import "element-plus/es/components/form-item/style/css";
import "element-plus/es/components/input/style/css";
import "element-plus/es/components/loading/style/css";
import "element-plus/es/components/message/style/css";
import "element-plus/es/components/option/style/css";
import "element-plus/es/components/pagination/style/css";
import "element-plus/es/components/select/style/css";
import "element-plus/es/components/table/style/css";
import "element-plus/es/components/table-column/style/css";
import "element-plus/es/components/tag/style/css";

type LedgerKind = "all" | "credit" | "model";
type LedgerStatus = "all" | "reserved" | "settled" | "released";
type LedgerCurrency = "all" | "POINTS" | "CNY" | "USD";
type TabName = "ledger" | "audit";
const props = defineProps<{ request: AdminRequest; enabled?: boolean; saving?: boolean; creationUrl?: string }>();
const emit = defineEmits<{ sessionExpired: [] }>();
const activeTab = ref<TabName>("ledger");
const timeFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}));
const pointsConfig = ref<PointsConfigSnapshot | null>(null);
const unitName = computed(() => pointsConfig.value?.config.unitName.trim() || translate("积分"));
const pointsDecimals = computed(() => pointsConfig.value?.config.displayDecimals ?? 2);

const kind = ref<LedgerKind>("all");
const ledgerStatus = ref<LedgerStatus>("all");
const currency = ref<LedgerCurrency>("all");
const dateRange = ref<string[]>([]);
const appliedKind = ref<LedgerKind>("all");
const appliedStatus = ref<LedgerStatus>("all");
const appliedCurrency = ref<LedgerCurrency>("all");
const appliedRange = ref<string[]>([]);
const ledgerItems = ref<AdminBillingLedgerItem[]>([]);
const ledgerTotal = ref(0);
const ledgerPage = ref(1);
const ledgerPageSize = ref(20);
const ledgerLoading = ref(false);
const ledgerError = ref("");
const exporting = ref(false);

const auditAction = ref("");
const auditActor = ref("");
const appliedAuditAction = ref("");
const appliedAuditActor = ref("");
const auditActions: { value: string; label: string }[] = [
  { value: "user.create", label: translate("新增账号") },
  { value: "user.enabled", label: translate("启用账号") },
  { value: "user.disabled", label: translate("禁用账号") },
  { value: "user.resetPassword", label: translate("重置密码") },
  { value: "billing.credit", label: translate("法币加款") },
  { value: "billing.purchasePoints", label: translate("购买积分") },
  { value: "billing.release", label: translate("释放预占") },
  { value: "pointsConfig.save", label: translate("保存积分规则") },
  { value: "redemption.create", label: translate("生成兑换码") },
  { value: "redemption.revoke", label: translate("作废兑换码") },
  { value: "experts.save", label: translate("保存技能专家") },
  { value: "models.save", label: translate("保存模型配置") },
  { value: "service.enabled", label: translate("切换服务状态") },
  { value: "service.registration", label: translate("切换注册开关") },
];
const auditItems = ref<AuditLogItem[]>([]);
const auditTotal = ref(0);
const auditPage = ref(1);
const auditPageSize = ref(20);
const auditLoading = ref(false);
const auditError = ref("");
const auditLoaded = ref(false);
const lifetime = new AbortController();
let ledgerController: AbortController | undefined;
let auditController: AbortController | undefined;

function pointsText(value: string) {
  try { return formatPointsDisplay(value || "0", pointsDecimals.value); }
  catch { return value || "0"; }
}
function formatTime(value: number) {
  const date = new Date(value);
  return value > 0 && Number.isFinite(date.getTime()) ? timeFormat.value.format(date) : translate("未记录");
}
function kindLabel(value: "credit" | "model") {
  return value === "credit" ? translate("充值入账") : translate("模型消耗");
}
function statusLabel(value: "reserved" | "settled" | "released") {
  if (value === "reserved") return translate("已预占");
  if (value === "released") return translate("已释放");
  return translate("已结算");
}
function ledgerAmount(row: AdminBillingLedgerItem) {
  if (row.status === "reserved") {
    const reserved = row.reservedAmount || row.amount;
    return row.currency === "POINTS" ? t`预占 ${pointsText(reserved)} ${unitName.value}` : t`预占 ${reserved} ${row.currency}`;
  }
  if (row.status === "released") return row.currency === "POINTS" ? `${pointsText("0")} ${unitName.value}` : `0 ${row.currency}`;
  const sign = row.kind === "credit" ? "+" : (decimalMicros(row.amount) ?? 0n) > 0n ? "-" : "";
  return row.currency === "POINTS" ? `${sign}${pointsText(row.amount)} ${unitName.value}` : `${sign}${row.amount} ${row.currency}`;
}
function ledgerDescription(row: AdminBillingLedgerItem) {
  const parts: string[] = [];
  if (row.summary) parts.push(row.summary);
  if (row.purchase) {
    const packageName = row.purchase.packageName || translate("自定义金额");
    parts.push(t`${packageName} · 实付 ${paymentSymbol(row.purchase.paymentCurrency)}${formatAmount(row.purchase.paymentAmount, locale.value, 2)} ${row.purchase.paymentCurrency}`);
    if ((decimalMicros(row.purchase.bonusPoints) ?? 0n) > 0n) parts.push(t`赠 ${pointsText(row.purchase.bonusPoints)} ${unitName.value}`);
  }
  if (row.note && !parts.includes(row.note)) parts.push(row.note);
  if (!parts.length && row.label) parts.push(row.label);
  return parts.join(" · ") || translate("—");
}
function actorText(audit: AuditLogItem) {
  if (audit.actorName) return audit.actorName;
  if (!audit.actorId) return translate("系统");
  return audit.actorId.length > 12 ? `${audit.actorId.slice(0, 8)}…` : audit.actorId;
}
function auditTarget(audit: AuditLogItem) {
  return [audit.targetType, audit.targetId].filter(Boolean).join(" · ") || translate("—");
}
function auditActionLabel(action: string) {
  const labels: Record<string, string> = {
    "user.create": translate("新增账号"),
    "user.enabled": translate("启用账号"),
    "user.disabled": translate("禁用账号"),
    "user.resetPassword": translate("重置密码"),
    "billing.credit": translate("法币加款"),
    "billing.purchasePoints": translate("购买积分"),
    "billing.release": translate("释放预占"),
    "pointsConfig.save": translate("保存积分规则"),
    "redemption.create": translate("生成兑换码"),
    "redemption.revoke": translate("作废兑换码"),
    "experts.save": translate("保存技能专家"),
    "models.save": translate("保存模型配置"),
    "service.enabled": translate("切换服务状态"),
    "service.registration": translate("切换注册开关"),
  };
  return labels[action] ?? (action || translate("未知操作"));
}

function rangeParams(range: string[]) {
  if (!Array.isArray(range) || range.length !== 2) return {};
  const start = Number(range[0]);
  const end = Number(range[1]);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start <= 0 || end <= 0) return {};
  // 结束日期补齐到本地当天 23:59:59.999，避免漏掉结束当天的流水。
  return { startAt: start, endAt: new Date(end).setHours(23, 59, 59, 999) };
}
function ledgerParams(withPaging: boolean) {
  const params: Record<string, string | number | boolean> = {};
  if (appliedKind.value !== "all") params.kind = appliedKind.value;
  if (appliedStatus.value !== "all") params.status = appliedStatus.value;
  if (appliedCurrency.value !== "all") params.currency = appliedCurrency.value;
  Object.assign(params, rangeParams(appliedRange.value));
  if (withPaging) { params.page = ledgerPage.value; params.pageSize = ledgerPageSize.value; }
  return params;
}
function showLedgerError(cause: unknown, fallback: string) {
  if (lifetime.signal.aborted) return;
  if ((cause as { status?: number } | null)?.status === 401) emit("sessionExpired");
  else ledgerError.value = cause instanceof Error ? cause.message : fallback;
}
async function loadLedger() {
  ledgerController?.abort();
  const request = new AbortController();
  ledgerController = request;
  ledgerLoading.value = true;
  ledgerError.value = "";
  try {
    const result = await props.request<AdminBillingLedgerPage>({ method: "GET", url: "/api/multiTenant/billing/ledger", params: ledgerParams(true), signal: request.signal });
    if (!request.signal.aborted && ledgerController === request) { ledgerItems.value = result.items; ledgerTotal.value = result.total; }
  } catch (cause) {
    if (!request.signal.aborted && ledgerController === request) showLedgerError(cause, translate("读取财务流水失败"));
  } finally {
    if (ledgerController === request) { ledgerLoading.value = false; ledgerController = undefined; }
  }
}
function submitLedger() {
  if (ledgerLoading.value || exporting.value) return;
  appliedKind.value = kind.value;
  appliedStatus.value = ledgerStatus.value;
  appliedCurrency.value = currency.value;
  appliedRange.value = Array.isArray(dateRange.value) ? [...dateRange.value] : [];
  ledgerPage.value = 1;
  void loadLedger();
}
function changeLedgerPage(value: number) {
  if (ledgerLoading.value) return;
  ledgerPage.value = value;
  void loadLedger();
}
function changeLedgerPageSize(value: number) {
  if (ledgerLoading.value) return;
  ledgerPageSize.value = value;
  ledgerPage.value = 1;
  void loadLedger();
}

function exportFilename(response: Response) {
  const disposition = response.headers.get("Content-Disposition") || "";
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (utf8?.[1]) { try { return decodeURIComponent(utf8[1]); } catch { return utf8[1]; } }
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return plain?.[1] || `billing-ledger-${Date.now()}.csv`;
}
async function exportLedger() {
  if (exporting.value || ledgerLoading.value) return;
  exporting.value = true;
  ledgerError.value = "";
  try {
    const params = new URLSearchParams();
    Object.entries(ledgerParams(false)).forEach(([key, value]) => params.set(key, String(value)));
    const query = params.toString();
    const response = await fetch(`/api/multiTenant/billing/export${query ? `?${query}` : ""}`, {
      credentials: "same-origin", headers: { "x-toonflow-workspace": "1" }, signal: lifetime.signal,
    });
    if (response.status === 401) { emit("sessionExpired"); return; }
    if (!response.ok) {
      let message = translate("导出对账单失败，请重试");
      try {
        const body = await response.json() as { message?: unknown };
        if (typeof body?.message === "string" && body.message) message = body.message;
      } catch { /* 非 JSON 错误响应，使用默认提示 */ }
      throw new Error(message);
    }
    const blob = await response.blob();
    if (lifetime.signal.aborted) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFilename(response);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    if (lifetime.signal.aborted) return;
    ElMessage.success(translate("对账单已导出"));
  } catch (cause) {
    if (lifetime.signal.aborted) return;
    ledgerError.value = cause instanceof Error ? cause.message : translate("导出对账单失败，请重试");
  } finally { exporting.value = false; }
}

function auditParams(withPaging: boolean) {
  const params: Record<string, string | number | boolean> = {};
  if (appliedAuditAction.value) params.action = appliedAuditAction.value;
  if (appliedAuditActor.value) params.actorId = appliedAuditActor.value;
  if (withPaging) { params.page = auditPage.value; params.pageSize = auditPageSize.value; }
  return params;
}
function showAuditError(cause: unknown, fallback: string) {
  if (lifetime.signal.aborted) return;
  if ((cause as { status?: number } | null)?.status === 401) emit("sessionExpired");
  else auditError.value = cause instanceof Error ? cause.message : fallback;
}
async function loadAudit() {
  auditController?.abort();
  const request = new AbortController();
  auditController = request;
  auditLoading.value = true;
  auditError.value = "";
  try {
    const result = await props.request<AuditLogPage>({ method: "GET", url: "/api/multiTenant/audit/list", params: auditParams(true), signal: request.signal });
    if (!request.signal.aborted && auditController === request) { auditItems.value = result.items; auditTotal.value = result.total; auditLoaded.value = true; }
  } catch (cause) {
    if (!request.signal.aborted && auditController === request) showAuditError(cause, translate("读取审计日志失败"));
  } finally {
    if (auditController === request) { auditLoading.value = false; auditController = undefined; }
  }
}
function submitAudit() {
  if (auditLoading.value) return;
  appliedAuditAction.value = auditAction.value.trim();
  appliedAuditActor.value = auditActor.value.trim();
  auditPage.value = 1;
  void loadAudit();
}
function refreshAudit() {
  if (auditLoading.value) return;
  void loadAudit();
}
function changeAuditPage(value: number) {
  if (auditLoading.value) return;
  auditPage.value = value;
  void loadAudit();
}
function changeAuditPageSize(value: number) {
  if (auditLoading.value) return;
  auditPageSize.value = value;
  auditPage.value = 1;
  void loadAudit();
}
function switchTab(tab: TabName) {
  if (activeTab.value === tab) return;
  activeTab.value = tab;
  if (tab === "audit" && !auditLoaded.value && !auditLoading.value) void loadAudit();
}

async function loadPointsConfig() {
  try {
    const result = await props.request<PointsConfigSnapshot>({ method: "GET", url: "/api/multiTenant/billing/pointsConfig/get", signal: lifetime.signal });
    if (!lifetime.signal.aborted) pointsConfig.value = result;
  } catch { /* 积分单位读取失败时使用默认展示 */ }
}

onMounted(() => {
  void loadPointsConfig();
  void loadLedger();
});
onBeforeUnmount(() => {
  lifetime.abort();
  ledgerController?.abort();
  auditController?.abort();
});
</script>

<style lang="scss" scoped>
.financePage {
  display: grid;
  gap: 24px;
  width: 100%;
  min-width: 0;
  color: var(--el-text-color-primary);

  :deep(.el-button + .el-button) { margin-left: 0; }

  .pageHeading {
    h1 { margin: 0; font-size: 26px; font-weight: 600; line-height: 1.4; letter-spacing: 0; }
    p { max-width: 72ch; margin: 6px 0 0; color: var(--el-text-color-regular); line-height: 1.7; }
  }

  .tabBar {
    display: inline-flex;
    align-self: flex-start;
    gap: 4px;
    padding: 4px;
    border: 1px solid var(--el-border-color-light);
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-lighter);
  }
  .tabButton {
    min-height: 36px;
    padding: 6px 16px;
    border: 0;
    border-radius: calc(var(--el-border-radius-base) - 2px);
    background: transparent;
    color: var(--el-text-color-regular);
    font: inherit;
    font-size: 14px;
    cursor: pointer;

    &:hover { color: var(--el-text-color-primary); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
    &.active { background: var(--el-bg-color); color: var(--el-color-primary); font-weight: 600; box-shadow: var(--el-box-shadow-lighter); }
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
    :deep(.el-input__wrapper), :deep(.el-select__wrapper), :deep(.el-range-editor.el-input__wrapper) { min-height: 36px; }
    .selectField { width: 140px; }
    .searchField { flex: 1 1 200px; min-width: 0; }
    .dateField { flex: 0 1 320px; min-width: 0; :deep(.el-date-editor) { width: 100%; } }
    .filterActions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      .el-button { min-height: 36px; margin: 0; }
      .el-button + .el-button { margin-left: 0; }
    }
  }

  .ledgerList {
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    :deep(.el-table__cell) { padding: 13px 0; }
  }
  .timeText { color: var(--el-text-color-regular); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .accountName { font-weight: 500; overflow-wrap: anywhere; }
  .projectText { color: var(--el-text-color-regular); font-size: 12px; overflow-wrap: anywhere; }
  .amountText { font-variant-numeric: tabular-nums; white-space: nowrap; font-weight: 600;
    &.amountCredit { color: var(--el-color-success); }
    &.amountDebit { color: var(--el-text-color-regular); font-weight: 500; }
  }
  .descriptionText { color: var(--el-text-color-regular); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
  .mutedText { color: var(--el-text-color-secondary); font-size: 12px; overflow-wrap: anywhere; }
  .listPagination { flex-wrap: wrap; row-gap: 8px; justify-content: flex-end; }

  @media (max-width: 600px) {
    .pageHeading h1 { font-size: 24px; }
    .tabBar { width: 100%; }
    .tabButton { flex: 1 1 0; padding-inline: 8px; }
    .filterForm .selectField, .filterForm .searchField, .filterForm .dateField { width: 100%; flex: 1 1 100%; }
    .filterForm .filterActions { width: 100%; .el-button { flex: 1 1 0; } }
    .listPagination { justify-content: center; }
  }
}
</style>
