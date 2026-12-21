<template>
  <el-dialog v-model="visible" class="insufficientPointsDialog" :title="t`${unitName}不足`" width="min(460px, calc(100vw - 32px))" alignCenter appendToBody :closeOnClickModal="false" @closed="onClosed">
    <div class="dialogBody">
      <el-alert class="reasonAlert" :title="reasonText" type="warning" :closable="false" showIcon />
      <div class="balanceCard" aria-live="polite" :aria-busy="balanceLoading">
        <div class="balanceRow">
          <span>{{ t`个人可用${unitName}` }}</span>
          <strong>{{ personalText }}</strong>
        </div>
        <div v-if="organization" class="balanceRow">
          <span>{{ translate("企业共享池") }}</span>
          <strong>{{ organizationText }}</strong>
        </div>
        <div v-if="organizationQuotaText" class="balanceRow">
          <span>{{ translate("个人剩余配额") }}</span>
          <strong>{{ organizationQuotaText }}</strong>
        </div>
        <p v-if="balanceError" class="balanceError" role="alert">{{ balanceError }}</p>
      </div>
      <section v-if="orgPoolReason || orgQuotaReason" class="orgGuidance" aria-live="polite">
        <p class="orgGuidanceText">{{ organizationGuidance }}</p>
        <el-button v-if="orgPoolReason && canManageOrg" type="primary" :disabled="balanceLoading" @click="openOrgAdmin">{{ translate("前往企业管理充值") }}</el-button>
      </section>
      <div v-else class="redeemForm">
        <label class="redeemLabel" for="insufficientPointsCode">{{ translate("兑换码快捷充值") }}</label>
        <div class="redeemRow">
          <el-input id="insufficientPointsCode" v-model="code" :maxlength="64" autocomplete="off" clearable dir="ltr" :placeholder="translate('HJTV-XXXX-XXXX-XXXX')" :disabled="redeemBusy" @keyup.enter="redeem" />
          <el-button type="primary" :loading="redeemBusy" :disabled="redeemBusy || !code.trim()" @click="redeem">{{ translate("立即兑换") }}</el-button>
        </div>
        <p v-if="redeemError" class="redeemError" role="alert">{{ redeemError }}</p>
        <p v-else-if="redeemSuccess" class="redeemSuccess" role="status">{{ redeemSuccess }}</p>
        <p v-else class="redeemHint">{{ translate("兑换成功后积分实时到账，可直接继续创作，不会离开当前项目。") }}</p>
        <div v-if="packages.length" class="packageSection">
          <p class="packageTitle">{{ translate("官方参考积分档位") }}</p>
          <div class="packageChips" role="list">
            <div v-for="item in packages" :key="item.id" class="packageChip" role="listitem">
              <span class="packageName">{{ item.name }}</span>
              <strong class="packageTotal">{{ formatPoints(item.totalPoints) }} {{ unitName }}</strong>
              <span class="packagePrice">{{ item.fiatCurrency === "CNY" ? "¥" : "$" }}{{ item.fiatAmount }}</span>
              <span v-if="item.tag" class="packageTag">{{ item.tag }}</span>
            </div>
          </div>
        </div>
        <p class="serviceHint">{{ translate("无兑换码？请联系平台客服或代理商获取充值兑换码") }}</p>
      </div>
    </div>
    <template #footer>
      <div class="dialogActions">
        <el-button text type="primary" :disabled="redeemBusy" @click="openAccount">{{ translate("打开账号与积分详情") }}</el-button>
        <el-button :disabled="redeemBusy" @click="visible = false">{{ translate("稍后再说") }}</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { t, translate } from "@toonflow/i18n/vue";
import { formatPointsDisplay } from "@toonflow/multi-tenant-user-web/points";
import type { PointsSnapshot, RedeemCodeResult } from "@toonflow/multi-tenant-user-web/types";
import { ElAlert, ElButton, ElDialog, ElInput, ElMessage } from "element-plus";
import http from "@/lib/http";
import { currentUser, publicWeb } from "@/stores/multiTenant";
import "element-plus/es/components/alert/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/dialog/style/css";
import "element-plus/es/components/input/style/css";
import "element-plus/es/components/message/style/css";

type InsufficientReason = "INSUFFICIENT_PERSONAL_POINTS" | "INSUFFICIENT_ORG_POOL" | "ORG_QUOTA_EXCEEDED";

const emit = defineEmits<{ openAccount: []; openOrgAdmin: [] }>();
const visible = ref(false);
const reason = ref("");
const reasonCode = ref<InsufficientReason>("INSUFFICIENT_PERSONAL_POINTS");
const snapshot = ref<PointsSnapshot | null>(null);
const balanceLoading = ref(false);
const balanceError = ref("");
const code = ref("");
const redeemBusy = ref(false);
const redeemError = ref("");
const redeemSuccess = ref("");
let balanceController: AbortController | undefined;
let redeemController: AbortController | undefined;
let closeTimer: number | undefined;

const allowed = computed(() => publicWeb.value && currentUser.value?.role === "user");
const orgPoolReason = computed(() => reasonCode.value === "INSUFFICIENT_ORG_POOL");
const orgQuotaReason = computed(() => reasonCode.value === "ORG_QUOTA_EXCEEDED");
const reasonText = computed(() => {
  if (reason.value) return reason.value;
  if (orgPoolReason.value) return translate("企业共享池余额不足，请联系企业管理员充值后继续。");
  if (orgQuotaReason.value) return translate("你的企业积分配额已用完，请联系企业管理员调整配额。");
  return translate("当前积分余额不足，请充值后继续。");
});
const unitName = computed(() => snapshot.value?.pointsConfig.unitName.trim() || translate("积分"));
const packages = computed(() => snapshot.value?.packages ?? []);
const decimals = computed(() => snapshot.value?.pointsConfig.displayDecimals ?? 2);
const organization = computed(() => {
  const org = snapshot.value?.organization;
  return org && !org.disabled ? org : null;
});
const personalText = computed(() => snapshot.value ? `${formatPoints(snapshot.value.pointsWallet.available)} ${unitName.value}` : "—");
const organizationText = computed(() => organization.value ? `${formatPoints(organization.value.poolWallet.available)} ${unitName.value}` : "");
const organizationQuotaText = computed(() => {
  const org = organization.value;
  return org && org.remainingQuota !== null ? `${formatPoints(org.remainingQuota)} ${unitName.value}` : "";
});
// 企业共享池不足时只有负责人/管理员能进入企业管理端充值，普通成员提示联系管理员。
const canManageOrg = computed(() => {
  const role = currentUser.value?.organization?.role ?? organization.value?.role;
  return role === "owner" || role === "admin";
});
const organizationGuidance = computed(() => orgPoolReason.value
  ? (canManageOrg.value
    ? translate("企业共享池余额不足，充值后所有成员即可继续使用共享积分。")
    : translate("企业共享池余额不足，请联系企业管理员充值后继续使用。"))
  : translate("你的企业积分配额已用完，请联系企业管理员调整个人配额后继续。"));

function formatPoints(value: string, valueDecimals = decimals.value) {
  try { return formatPointsDisplay(value || "0", valueDecimals); }
  catch { return value || "0"; }
}

async function loadBalance() {
  if (!allowed.value || !visible.value) return;
  balanceController?.abort();
  const request = new AbortController();
  balanceController = request;
  balanceLoading.value = true;
  balanceError.value = "";
  try {
    const result = await http<PointsSnapshot>({ method: "GET", url: "/api/multiTenant/user/balance", signal: request.signal });
    if (!request.signal.aborted && balanceController === request) snapshot.value = result;
  } catch (cause) {
    if (!request.signal.aborted && balanceController === request) {
      balanceError.value = cause instanceof Error ? cause.message : translate("读取积分余额失败");
    }
  } finally {
    if (balanceController === request) {
      balanceController = undefined;
      balanceLoading.value = false;
    }
  }
}

function handleInsufficientPoints(event: Event) {
  if (!allowed.value) return;
  const detail = (event as CustomEvent<{ message?: string; reason?: unknown }>).detail;
  reason.value = typeof detail?.message === "string" ? detail.message : "";
  reasonCode.value = detail?.reason === "INSUFFICIENT_ORG_POOL" || detail?.reason === "ORG_QUOTA_EXCEEDED"
    ? detail.reason : "INSUFFICIENT_PERSONAL_POINTS";
  // 同一时间只保留一个弹窗，重复事件只更新原因，避免叠加遮罩。
  if (visible.value) return;
  code.value = "";
  redeemError.value = "";
  redeemSuccess.value = "";
  redeemBusy.value = false;
  visible.value = true;
  void loadBalance();
}

async function redeem() {
  if (redeemBusy.value || !allowed.value) return;
  const value = code.value.trim().toUpperCase();
  if (!value) {
    redeemError.value = translate("请输入兑换码");
    return;
  }
  redeemController?.abort();
  const request = new AbortController();
  redeemController = request;
  redeemBusy.value = true;
  redeemError.value = "";
  redeemSuccess.value = "";
  try {
    const result = await http<RedeemCodeResult>({ method: "POST", url: "/api/multiTenant/user/redeemCode", data: { code: value }, signal: request.signal });
    if (request.signal.aborted || redeemController !== request) return;
    snapshot.value = result.snapshot;
    balanceError.value = "";
    const unit = result.snapshot.pointsConfig.unitName.trim() || translate("积分");
    code.value = "";
    redeemSuccess.value = t`兑换成功，已到账 +${formatPoints(result.points, result.snapshot.pointsConfig.displayDecimals)} ${unit}`;
    window.dispatchEvent(new CustomEvent("toonflow:balance-updated"));
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => { if (visible.value) visible.value = false; }, 1400);
  } catch (cause) {
    if (request.signal.aborted || redeemController !== request) return;
    // 登录态失效与兑换失败分开处理：关闭弹窗并沿用页面重新登录的既有流程。
    if ((cause as { status?: number } | null)?.status === 401) {
      visible.value = false;
      ElMessage.warning(translate("登录状态已过期，请重新登录"));
      window.setTimeout(() => window.location.reload(), 800);
      return;
    }
    redeemError.value = cause instanceof Error ? cause.message : translate("兑换失败，请稍后重试");
  } finally {
    if (redeemController === request) {
      redeemController = undefined;
      redeemBusy.value = false;
    }
  }
}

function openAccount() {
  visible.value = false;
  emit("openAccount");
}

function openOrgAdmin() {
  visible.value = false;
  emit("openOrgAdmin");
}

function onClosed() {
  balanceController?.abort();
  redeemController?.abort();
  balanceController = undefined;
  redeemController = undefined;
  window.clearTimeout(closeTimer);
  closeTimer = undefined;
  reason.value = "";
  reasonCode.value = "INSUFFICIENT_PERSONAL_POINTS";
  balanceLoading.value = false;
  balanceError.value = "";
  redeemBusy.value = false;
  code.value = "";
  redeemError.value = "";
  redeemSuccess.value = "";
}

watch(code, () => { redeemError.value = ""; });
watch(allowed, value => { if (!value) visible.value = false; });

onMounted(() => window.addEventListener("toonflow:insufficient-points", handleInsufficientPoints));
onBeforeUnmount(() => {
  window.removeEventListener("toonflow:insufficient-points", handleInsufficientPoints);
  balanceController?.abort();
  redeemController?.abort();
  window.clearTimeout(closeTimer);
});
</script>

<style scoped lang="scss">
.insufficientPointsDialog {
  .dialogBody {
    display: grid;
    gap: 16px;
  }

  .reasonAlert {
    align-items: flex-start;

    :deep(.el-alert__title) { line-height: 1.7; overflow-wrap: anywhere; }
  }

  .balanceCard {
    display: grid;
    gap: 8px;
    padding: 14px 16px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-lighter);
  }

  .balanceRow {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 12px;
    min-width: 0;

    > span { color: var(--el-text-color-regular); font-size: 13px; }
    > strong { font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  }

  .balanceError { margin: 0; color: var(--el-color-warning-dark-2); font-size: 12px; line-height: 1.6; }

  .orgGuidance {
    display: grid;
    gap: 12px;
    justify-items: start;
    padding: 14px 16px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-lighter);

    .orgGuidanceText { margin: 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.7; overflow-wrap: anywhere; }
    .el-button { margin: 0; }
  }

  .packageSection { display: grid; gap: 8px; margin-top: 4px; }
  .packageTitle { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
  .packageChips { display: flex; flex-wrap: wrap; gap: 8px; }
  .packageChip {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
    min-width: 0;
    padding: 7px 11px;
    border: 1px solid var(--el-border-color-light);
    border-radius: var(--el-border-radius-base);
    background: var(--el-bg-color-overlay);

    .packageName { color: var(--el-text-color-regular); font-size: 12px; line-height: 1.5; }
    .packageTotal { color: var(--el-text-color-primary); font-size: 13px; font-weight: 600; line-height: 1.5; font-variant-numeric: tabular-nums; }
    .packagePrice { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; }
    .packageTag { padding: 0 6px; border-radius: var(--el-border-radius-round); background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 11px; line-height: 1.6; }
  }
  .serviceHint { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }

  .redeemForm {
    display: grid;
    gap: 8px;
  }

  .redeemLabel { color: var(--el-text-color-primary); font-size: 13px; font-weight: 600; line-height: 1.5; }

  .redeemRow {
    display: flex;
    align-items: center;
    gap: 8px;

    .el-input { flex: 1; min-width: 0; }
    .el-button { flex-shrink: 0; margin: 0; }
  }

  .redeemError { margin: 0; color: var(--el-color-danger); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
  .redeemSuccess { margin: 0; color: var(--el-color-success); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
  .redeemHint { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }

  .dialogActions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;

    .el-button { margin: 0; }
  }

  @media (max-width: 390px) {
    .redeemRow {
      flex-wrap: wrap;

      .el-input, .el-button { flex: 1 1 100%; }
    }
  }
}
</style>
