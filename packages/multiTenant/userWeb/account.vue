<template>
  <div class="account">
    <div class="identityRow">
      <span class="accountAvatar" aria-hidden="true">{{ Array.from(userName.trim())[0]?.toUpperCase() }}</span>
      <p class="userName">{{ userName }}</p>
      <slot name="actions" />
    </div>
    <section v-if="role === 'user'" class="billingSection" aria-labelledby="accountBalanceTitle" :aria-busy="balanceLoading">
      <header class="sectionHeader">
        <h3 id="accountBalanceTitle">{{ pointsWallet ? unitName : translate("余额") }}</h3>
        <el-button :loading="balanceLoading" :disabled="busy || balanceLoading" @click="refreshAll">{{ translate("刷新") }}</el-button>
      </header>
      <el-alert v-if="balanceError" :title="balanceError" type="error" :closable="false" showIcon />
      <el-skeleton v-if="balanceLoading && !balance" :rows="4" animated />
      <template v-if="balance">
        <section v-if="organization" class="organizationCard" :class="{ disabled: organization.disabled }" aria-labelledby="accountOrganizationTitle">
          <header class="organizationHeader">
            <div class="organizationIdentity">
              <h3 id="accountOrganizationTitle">{{ translate("企业共享积分池") }}</h3>
              <p class="organizationName">{{ organization.name }}<span class="organizationCode">{{ organization.code }}</span></p>
            </div>
            <div class="organizationActions">
              <div class="organizationBadges">
                <el-tag :type="organization.disabled ? 'info' : 'success'" size="small">{{ organization.disabled ? translate("已停用") : translate("已启用") }}</el-tag>
                <el-tag type="warning" size="small" effect="plain">{{ organizationRoleLabel }}</el-tag>
              </div>
              <el-button v-if="canEnterOrgAdmin && orgAdminAvailable === true" class="orgAdminButton" type="primary" plain size="small" @click="emit('openOrgAdmin')">{{ translate("进入企业管理端") }}</el-button>
            </div>
          </header>
          <el-alert v-if="organization.disabled" :title="translate('当前企业已停用，消费将使用个人积分。')" type="warning" :closable="false" showIcon />
          <template v-else>
            <div class="organizationPrimary">
              <span class="organizationLabel">{{ translate("企业池可用积分") }}</span>
              <strong class="organizationValue">{{ pointsText(organization.poolWallet.available) }}<small>{{ unitName }}</small></strong>
            </div>
            <dl class="organizationStats">
              <div>
                <dt>{{ translate("企业池总积分") }}</dt>
                <dd>{{ pointsText(organization.poolWallet.balance) }}<small>{{ unitName }}</small></dd>
              </div>
              <div>
                <dt>{{ translate("企业池已预占") }}</dt>
                <dd>{{ pointsText(organization.poolWallet.reserved) }}<small>{{ unitName }}</small></dd>
              </div>
            </dl>
            <div v-if="organizationQuotaLimited" class="quotaBlock">
              <div class="quotaHeader">
                <span>{{ translate("我的企业配额") }}</span>
                <strong>{{ t`剩余 ${pointsText(organization.remainingQuota!)} / ${pointsText(organization.quota!)} ${unitName}` }}</strong>
              </div>
              <div class="quotaTrack" role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="quotaPercent" :aria-valuetext="quotaAriaText">
                <span class="quotaFill" :style="{ width: `${quotaPercent}%` }" />
              </div>
              <dl class="quotaDetail">
                <div><dt>{{ translate("已消耗") }}</dt><dd>{{ pointsText(organization.used) }}<small>{{ unitName }}</small></dd></div>
                <div><dt>{{ translate("预占中") }}</dt><dd>{{ pointsText(organization.reserved) }}<small>{{ unitName }}</small></dd></div>
              </dl>
            </div>
            <p v-else class="unlimitedBadge">{{ translate("企业池共享 · 不限个人额度") }}</p>
          </template>
          <div v-if="organization.role !== 'owner'" class="organizationDanger">
            <p>{{ translate("退出企业后将无法继续使用企业共享池，消费会切换回个人积分钱包。") }}</p>
            <el-button class="leaveOrgButton" type="danger" text size="small" :loading="leaving" :disabled="leaving" @click="leaveOrganization">{{ translate("退出企业") }}</el-button>
          </div>
        </section>
        <section v-if="pointsWallet" class="pointsCard" aria-labelledby="accountPointsTitle">
          <p v-if="organization" class="pointsScope">{{ translate("个人积分钱包") }}</p>
          <div class="pointsPrimary">
            <span class="pointsLabel">{{ translate("可用积分") }}</span>
            <strong class="pointsValue">{{ pointsText(pointsWallet.available) }}<small>{{ unitName }}</small></strong>
            <span v-if="rateHint" class="pointsRate">{{ rateHint }}</span>
          </div>
          <dl class="pointsSecondary">
            <div>
              <dt>{{ translate("总积分") }}</dt>
              <dd>{{ pointsText(pointsWallet.balance) }}<small>{{ unitName }}</small></dd>
            </div>
            <div>
              <dt>{{ translate("已预占") }}</dt>
              <dd>{{ pointsText(pointsWallet.reserved) }}<small>{{ unitName }}</small></dd>
            </div>
          </dl>
        </section>
        <section class="redeemSection" aria-labelledby="accountRedeemTitle">
          <header class="redeemHeader">
            <h3 id="accountRedeemTitle">{{ translate("兑换码充值") }}</h3>
            <p v-if="organization">{{ translate("兑换码充入个人积分，企业共享池由企业管理员统一充值。") }}</p>
            <p v-else>{{ translate("输入企业或代理商发放的兑换码，积分将实时到账。") }}</p>
          </header>
          <div class="redeemRow">
            <el-input id="accountRedeemCode" v-model="redeemCode" class="redeemInput" :maxlength="64" autocomplete="off" clearable dir="ltr" :placeholder="translate('HJTV-XXXX-XXXX-XXXX')" :disabled="redeemBusy" @keyup.enter="redeem" />
            <el-button type="primary" class="redeemButton" :loading="redeemBusy" :disabled="redeemBusy || !redeemCode.trim()" @click="redeem">{{ translate("立即兑换") }}</el-button>
          </div>
          <el-alert v-if="redeemError" :title="redeemError" type="error" :closable="false" showIcon />
          <el-alert v-if="redeemSuccess" :title="redeemSuccess" type="success" :closable="false" showIcon />
          <div v-if="packages.length" class="packageSection">
            <p class="packageTitle">{{ translate("官方参考积分档位") }}</p>
            <ul class="packageList">
              <li v-for="item in packages" :key="item.id" class="packageItem">
                <span class="packageName">{{ item.name }}</span>
                <strong class="packageTotal">{{ pointsText(item.totalPoints) }} {{ unitName }}</strong>
                <span class="packagePrice">{{ item.fiatCurrency === "CNY" ? "¥" : "$" }}{{ formatFiat(item.fiatAmount) }}</span>
                <span v-if="item.tag" class="packageTag">{{ item.tag }}</span>
              </li>
            </ul>
          </div>
        </section>
        <section v-if="hasLegacyWallets || !pointsWallet" class="walletList" :aria-label="pointsWallet ? translate('历史余额') : translate('余额')">
          <h4>{{ pointsWallet ? translate("历史余额") : translate("钱包") }}</h4>
          <div v-for="wallet in visibleLegacyWallets" :key="wallet.currency" class="walletRow" :aria-label="wallet.currency">
            <h5>{{ wallet.currency }}</h5>
            <dl>
              <div><dt>{{ translate("余额") }}</dt><dd>{{ wallet.balance }}</dd></div>
              <div><dt>{{ translate("已预占") }}</dt><dd>{{ wallet.reserved }}</dd></div>
              <div><dt>{{ translate("可用余额") }}</dt><dd>{{ wallet.available }}</dd></div>
            </dl>
          </div>
        </section>
        <section class="transactions" aria-labelledby="accountTransactionsTitle">
          <header class="transactionHeader">
            <h3 id="accountTransactionsTitle">{{ translate("账单明细") }}</h3>
            <div class="ledgerFilters" role="group" :aria-label="translate('账单类型')">
              <button v-for="option in ledgerKindOptions" :key="option.value" type="button" class="ledgerFilter" :class="{ active: ledgerKind === option.value }" :aria-pressed="ledgerKind === option.value" :disabled="ledgerLoading" @click="changeLedgerKind(option.value)">{{ option.label }}</button>
            </div>
          </header>
          <el-alert v-if="ledgerError" :title="ledgerError" type="error" :closable="false" showIcon />
          <el-skeleton v-if="ledgerLoading && !ledgerRows.length" :rows="3" animated />
          <p v-else-if="!ledgerRows.length" class="emptyText">{{ translate("暂无账目") }}</p>
          <div v-else class="tableScroll" :aria-busy="ledgerLoading">
            <table>
              <thead><tr><th scope="col">{{ translate("时间") }}</th><th scope="col">{{ translate("类型") }}</th><th scope="col">{{ translate("金额") }}</th><th scope="col">{{ translate("状态") }}</th><th scope="col">{{ translate("说明") }}</th></tr></thead>
              <tbody>
                <tr v-for="transaction in ledgerRows" :key="transaction.id">
                  <td class="timeCell">{{ formatTime(transaction.createdAt) }}</td>
                  <td>{{ transactionKind(transaction) }}</td>
                  <td class="amountCell">{{ formatAmount(transaction) }}</td>
                  <td class="statusCell">{{ statusLabel(transaction) }}</td>
                  <td class="descriptionCell">
                    <template v-if="transaction.purchase">
                      <p class="purchaseText">{{ purchaseDescription(transaction) }}</p>
                      <span v-if="transaction.note" class="noteText">{{ transaction.note }}</span>
                    </template>
                    <template v-else>{{ transaction.label || transaction.note }}</template>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <el-pagination v-if="ledgerReady && !ledgerError && ledgerTotal > ledgerPageSize" class="ledgerPagination" :currentPage="ledgerPage" :pageSize="ledgerPageSize" :total="ledgerTotal" :disabled="ledgerLoading" :pagerCount="5" layout="prev, pager, next" @update:currentPage="changeLedgerPage" />
        </section>
      </template>
    </section>
    <div class="accountActions">
      <div class="actionButtons">
        <el-button :disabled="busy" @click="openPasswordDialog">{{ translate("修改密码") }}</el-button>
        <el-button class="logoutButton" :loading="busy" :disabled="busy" @click="logout">{{ translate("退出登录") }}</el-button>
      </div>
      <el-alert v-if="passwordNotice" class="passwordNotice" :title="passwordNotice" type="success" :closable="false" showIcon />
      <el-alert v-if="requestError" class="requestError" :title="requestError" type="error" :closable="false" showIcon />
    </div>

    <el-dialog v-model="passwordVisible" :title="translate('修改密码')" width="min(420px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!passwordBusy" :closeOnPressEscape="!passwordBusy" :showClose="!passwordBusy" @closed="resetPasswordForm">
      <el-form class="passwordForm" labelPosition="top" :disabled="passwordBusy" @submit.prevent="submitPassword">
        <el-form-item :label="translate('当前密码')" for="accountCurrentPassword" :error="currentPasswordError" required>
          <el-input id="accountCurrentPassword" v-model="currentPassword" type="password" showPassword autocomplete="current-password" :maxlength="128" />
        </el-form-item>
        <el-form-item :label="translate('新密码')" for="accountNewPassword" :error="newPasswordError" required>
          <el-input id="accountNewPassword" v-model="newPassword" type="password" showPassword autocomplete="new-password" :minlength="8" :maxlength="128" />
        </el-form-item>
        <el-form-item :label="translate('确认新密码')" for="accountNewPasswordConfirm" :error="confirmPasswordError" required>
          <el-input id="accountNewPasswordConfirm" v-model="confirmPassword" type="password" showPassword autocomplete="new-password" :minlength="8" :maxlength="128" />
        </el-form-item>
        <el-alert v-if="passwordError" :title="passwordError" type="error" :closable="false" showIcon />
        <el-button class="passwordSubmit" type="primary" nativeType="submit" :loading="passwordBusy" :disabled="passwordBusy">{{ translate("确认修改") }}</el-button>
      </el-form>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { locale, t, translate } from "@toonflow/i18n/vue";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { convertPointsToFiat, decimalToMicros, formatPointsDisplay } from "@toonflow/multi-tenant-billing/config";
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElPagination, ElSkeleton, ElTag } from "element-plus";
import type { PointsLedgerKind, PointsLedgerPage, PointsSnapshot, PointsTransaction, RedeemCodeResult, UserRequest } from "./types";
import "element-plus/es/components/alert/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/dialog/style/css";
import "element-plus/es/components/form/style/css";
import "element-plus/es/components/form-item/style/css";
import "element-plus/es/components/input/style/css";
import "element-plus/es/components/message/style/css";
import "element-plus/es/components/message-box/style/css";
import "element-plus/es/components/pagination/style/css";
import "element-plus/es/components/skeleton/style/css";
import "element-plus/es/components/tag/style/css";

const props = withDefaults(defineProps<{ request: UserRequest; userName: string; role?: "admin" | "user"; orgAdminAvailable?: boolean }>(), { orgAdminAvailable: false });
const emit = defineEmits<{ loggedOut: []; openOrgAdmin: [] }>();
const decimalPattern = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,6})?$/;
const busy = ref(false);
const leaving = ref(false);
const requestError = ref("");
const balance = ref<PointsSnapshot | null>(null);
const balanceLoading = ref(false);
const balanceError = ref("");
const redeemCode = ref("");
const redeemBusy = ref(false);
const redeemError = ref("");
const redeemSuccess = ref("");
const ledgerKind = ref<PointsLedgerKind>("all");
const ledgerItems = ref<PointsTransaction[]>([]);
const ledgerTotal = ref(0);
const ledgerPage = ref(1);
const ledgerPageSize = 20;
const ledgerLoading = ref(false);
const ledgerError = ref("");
const ledgerReady = ref(false);
const passwordVisible = ref(false);
const passwordBusy = ref(false);
const currentPassword = ref("");
const newPassword = ref("");
const confirmPassword = ref("");
const currentPasswordError = ref("");
const newPasswordError = ref("");
const confirmPasswordError = ref("");
const passwordError = ref("");
const passwordNotice = ref("");
const timeFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}));
const controller = new AbortController();
let balanceRequest: AbortController | undefined;
let redeemRequest: AbortController | undefined;
let ledgerRequest: AbortController | undefined;
let passwordRequest: AbortController | undefined;
let leaveRequest: AbortController | undefined;
let disposed = false;

const pointsWallet = computed(() => balance.value?.pointsWallet ?? null);
const organization = computed(() => balance.value?.organization ?? null);
const packages = computed(() => balance.value?.packages ?? []);
const organizationRoleLabel = computed(() => {
  const role = organization.value?.role;
  if (role === "owner") return translate("企业所有者");
  return role === "admin" ? translate("企业管理员") : translate("企业成员");
});
const canEnterOrgAdmin = computed(() => {
  if (props.role !== "user") return false;
  const role = organization.value?.role;
  return role === "owner" || role === "admin";
});
const ledgerRows = computed(() => ledgerReady.value ? ledgerItems.value : balance.value?.transactions ?? []);
const ledgerKindOptions = computed(() => [
  { value: "all" as const, label: translate("全部") },
  { value: "credit" as const, label: translate("充值") },
  { value: "model" as const, label: translate("消费") },
]);
const organizationQuotaLimited = computed(() => {
  const org = organization.value;
  return !!org && org.quota !== null && org.remainingQuota !== null;
});
const quotaPercent = computed(() => {
  const org = organization.value;
  if (!org || org.quota === null || org.remainingQuota === null) return 0;
  const total = decimalMicros(org.quota);
  const remaining = decimalMicros(org.remainingQuota);
  if (total === null || remaining === null || total <= 0n) return 0;
  const clamped = remaining < 0n ? 0n : remaining > total ? total : remaining;
  return Number((clamped * 1000n + total / 2n) / total) / 10;
});
const quotaAriaText = computed(() => {
  const org = organization.value;
  if (!org || org.quota === null || org.remainingQuota === null) return "";
  return t`剩余配额 ${pointsText(org.remainingQuota)}，总配额 ${pointsText(org.quota)} ${unitName.value}`;
});
const pointsMeta = computed(() => balance.value?.pointsConfig ?? null);
const unitName = computed(() => pointsMeta.value?.unitName.trim() || translate("积分"));
const pointsDecimals = computed(() => pointsMeta.value?.displayDecimals ?? 2);
const rateHint = computed(() => {
  const rate = pointsMeta.value?.rates.CNY;
  if (!rate) return "";
  try { return t`100 ${unitName.value} ≈ ¥${convertPointsToFiat("100", rate, 2)} CNY`; }
  catch { return ""; }
});
const hasLegacyWallets = computed(() => (balance.value?.wallets ?? [])
  .some(wallet => (wallet.currency === "CNY" || wallet.currency === "USD") && (isNonZero(wallet.balance) || isNonZero(wallet.reserved))));
const visibleLegacyWallets = computed(() => {
  const wallets = balance.value?.wallets ?? [];
  return pointsWallet.value
    ? wallets.filter(wallet => (wallet.currency === "CNY" || wallet.currency === "USD") && (isNonZero(wallet.balance) || isNonZero(wallet.reserved)))
    : wallets;
});

function formatTime(value: number) {
  const date = new Date(value);
  return value > 0 && Number.isFinite(date.getTime()) ? timeFormat.value.format(date) : translate("未记录");
}

function decimalMicros(value: string) {
  if (!decimalPattern.test(value)) return null;
  try { return decimalToMicros(value); }
  catch { return null; }
}

function isNonZero(value: string) { return (decimalMicros(value) ?? 0n) > 0n; }

function pointsText(value: string) {
  try { return formatPointsDisplay(value || "0", pointsDecimals.value); }
  catch { return value; }
}

function formatFiat(value: string) {
  const parsed = Number(value || "0");
  return Number.isFinite(parsed) ? new Intl.NumberFormat(locale.value, { maximumFractionDigits: 6 }).format(parsed) : value;
}

function paymentText(currency: "CNY" | "USD", amount: string) {
  return `${currency === "CNY" ? "¥" : "$"}${formatFiat(amount)} ${currency}`;
}

function transactionKind(transaction: PointsTransaction) {
  return transaction.kind === "credit" ? translate("充值") : translate("模型调用");
}

function formatAmount(transaction: PointsTransaction) {
  if (transaction.currency !== "POINTS") {
    if (transaction.status === "reserved") return t`预占 ${transaction.reservedAmount || transaction.amount} ${transaction.currency}`;
    const prefix = transaction.kind === "credit" ? "+"
      : transaction.status === "settled" && !/^0(?:\.0+)?$/.test(transaction.amount) ? "-" : "";
    return `${prefix}${transaction.amount} ${transaction.currency}`;
  }
  if (transaction.status === "reserved") return t`预占 ${pointsText(transaction.reservedAmount ?? transaction.amount)} ${unitName.value}`;
  if (transaction.status === "released") return `${pointsText("0")} ${unitName.value}`;
  const zero = !isNonZero(transaction.amount);
  return `${transaction.kind === "credit" ? "+" : zero ? "" : "-"}${pointsText(transaction.amount)} ${unitName.value}`;
}

function statusLabel(transaction: PointsTransaction) {
  if (transaction.status === "reserved") {
    return transaction.currency === "POINTS"
      ? t`待结算（预占 ${pointsText(transaction.reservedAmount ?? transaction.amount)} ${unitName.value}）`
      : t`待结算（预占 ${transaction.reservedAmount || transaction.amount} ${transaction.currency}）`;
  }
  return transaction.status === "released" ? translate("已释放") : translate("已结算");
}

function purchaseDescription(transaction: PointsTransaction) {
  const purchase = transaction.purchase!;
  const packageName = purchase.packageName || translate("自定义金额");
  const bonus = isNonZero(purchase.bonusPoints) ? t`（含赠 ${formatFiat(purchase.bonusPoints)} ${unitName.value}）` : "";
  return t`${packageName} · 实付 ${paymentText(purchase.paymentCurrency, purchase.paymentAmount)}${bonus}`;
}

async function loadBalance() {
  if (props.role !== "user" || !props.userName || busy.value || disposed) return;
  balanceRequest?.abort();
  const request = new AbortController();
  const userName = props.userName;
  balanceRequest = request;
  balanceLoading.value = true;
  balanceError.value = "";
  try {
    const result = await props.request<PointsSnapshot>({ method: "GET", url: "/api/multiTenant/user/balance", signal: request.signal });
    if (!disposed && !request.signal.aborted && balanceRequest === request && props.role === "user" && props.userName === userName) balance.value = result;
  } catch (cause) {
    if (!disposed && !request.signal.aborted && balanceRequest === request) {
      if ((cause as { status?: number } | null)?.status === 401) emit("loggedOut");
      else balanceError.value = cause instanceof Error ? cause.message : translate("读取余额失败，请重试");
    }
  } finally {
    if (balanceRequest === request) { balanceRequest = undefined; balanceLoading.value = false; }
  }
}

function refreshAll() {
  void loadBalance();
  void loadLedger();
}

async function loadLedger() {
  if (props.role !== "user" || !props.userName || disposed) return;
  ledgerRequest?.abort();
  const request = new AbortController();
  const userName = props.userName;
  ledgerRequest = request;
  ledgerLoading.value = true;
  ledgerError.value = "";
  try {
    const result = await props.request<PointsLedgerPage>({
      method: "GET",
      url: "/api/multiTenant/user/ledger",
      params: { page: ledgerPage.value, limit: ledgerPageSize, kind: ledgerKind.value },
      signal: request.signal,
    });
    if (disposed || request.signal.aborted || ledgerRequest !== request || props.userName !== userName) return;
    ledgerItems.value = result.list;
    ledgerTotal.value = result.total;
    ledgerReady.value = true;
  } catch (cause) {
    if (!disposed && !request.signal.aborted && ledgerRequest === request) {
      if ((cause as { status?: number } | null)?.status === 401) emit("loggedOut");
      else {
        ledgerError.value = cause instanceof Error ? cause.message : translate("读取账单失败，请重试");
        ledgerReady.value = false;
      }
    }
  } finally {
    if (ledgerRequest === request) {
      ledgerRequest = undefined;
      ledgerLoading.value = false;
    }
  }
}

function changeLedgerKind(kind: PointsLedgerKind) {
  if (ledgerLoading.value || ledgerKind.value === kind) return;
  ledgerKind.value = kind;
  ledgerPage.value = 1;
  void loadLedger();
}

function changeLedgerPage(value: number) {
  if (ledgerLoading.value) return;
  ledgerPage.value = value;
  void loadLedger();
}

function safePoints(value: string, decimals: number) {
  try { return formatPointsDisplay(value || "0", decimals); }
  catch { return value; }
}

async function redeem() {
  if (redeemBusy.value || props.role !== "user") return;
  const code = redeemCode.value.trim().toUpperCase();
  if (!code) {
    redeemError.value = translate("请输入兑换码");
    return;
  }
  redeemRequest?.abort();
  const request = new AbortController();
  redeemRequest = request;
  redeemBusy.value = true;
  redeemError.value = "";
  redeemSuccess.value = "";
  try {
    const result = await props.request<RedeemCodeResult>({
      method: "POST", url: "/api/multiTenant/user/redeemCode", data: { code }, signal: request.signal,
    });
    if (disposed || request.signal.aborted || redeemRequest !== request) return;
    balanceRequest?.abort();
    balanceRequest = undefined;
    balanceLoading.value = false;
    balance.value = result.snapshot;
    balanceError.value = "";
    const unit = result.snapshot.pointsConfig.unitName.trim() || translate("积分");
    redeemCode.value = "";
    redeemSuccess.value = t`兑换成功，已到账 +${safePoints(result.points, result.snapshot.pointsConfig.displayDecimals)} ${unit}`;
    ledgerPage.value = 1;
    void loadLedger();
    window.dispatchEvent(new CustomEvent("toonflow:balance-updated"));
  } catch (cause) {
    if (disposed || request.signal.aborted || redeemRequest !== request) return;
    const status = (cause as { status?: number } | null)?.status;
    if (status === 401) {
      emit("loggedOut");
      return;
    }
    if (status === 404) redeemError.value = cause instanceof Error ? cause.message : translate("兑换码不存在，请核对后重试");
    else if (status === 409) redeemError.value = cause instanceof Error ? cause.message : translate("该兑换码已被使用或已作废");
    else if (status === 400) redeemError.value = cause instanceof Error ? cause.message : translate("兑换码无效或已过期，请核对后重试");
    else redeemError.value = cause instanceof Error ? cause.message : translate("兑换失败，请稍后重试");
  } finally {
    if (redeemRequest === request) {
      redeemBusy.value = false;
      redeemRequest = undefined;
    }
  }
}

watch(redeemCode, () => { redeemError.value = ""; });

watch([currentPassword, newPassword, confirmPassword], () => {
  currentPasswordError.value = "";
  newPasswordError.value = "";
  confirmPasswordError.value = "";
  passwordError.value = "";
});

watch(() => [props.userName, props.role], () => {
  balanceRequest?.abort();
  balanceRequest = undefined;
  redeemRequest?.abort();
  redeemRequest = undefined;
  ledgerRequest?.abort();
  ledgerRequest = undefined;
  leaveRequest?.abort();
  leaveRequest = undefined;
  leaving.value = false;
  balanceLoading.value = false;
  balance.value = null;
  balanceError.value = "";
  redeemBusy.value = false;
  redeemCode.value = "";
  redeemError.value = "";
  redeemSuccess.value = "";
  ledgerKind.value = "all";
  ledgerItems.value = [];
  ledgerTotal.value = 0;
  ledgerPage.value = 1;
  ledgerLoading.value = false;
  ledgerError.value = "";
  ledgerReady.value = false;
  passwordVisible.value = false;
  passwordNotice.value = "";
  resetPasswordForm();
  void loadBalance();
  void loadLedger();
}, { immediate: true });

function resetPasswordForm() {
  passwordRequest?.abort();
  passwordRequest = undefined;
  passwordBusy.value = false;
  currentPassword.value = "";
  newPassword.value = "";
  confirmPassword.value = "";
  currentPasswordError.value = "";
  newPasswordError.value = "";
  confirmPasswordError.value = "";
  passwordError.value = "";
}

function openPasswordDialog() {
  if (busy.value) return;
  resetPasswordForm();
  passwordNotice.value = "";
  passwordVisible.value = true;
}

async function submitPassword() {
  if (passwordBusy.value || disposed) return;
  currentPasswordError.value = "";
  newPasswordError.value = "";
  confirmPasswordError.value = "";
  passwordError.value = "";
  if (!currentPassword.value) {
    currentPasswordError.value = translate("请输入当前密码");
    return;
  }
  if (newPassword.value.length < 8 || newPassword.value.length > 128) {
    newPasswordError.value = translate("密码长度应为 8 到 128 个字符");
    return;
  }
  if (newPassword.value === currentPassword.value) {
    newPasswordError.value = translate("新密码不能与当前密码相同");
    return;
  }
  if (newPassword.value !== confirmPassword.value) {
    confirmPasswordError.value = translate("两次输入的密码不一致");
    return;
  }
  passwordRequest?.abort();
  const request = new AbortController();
  passwordRequest = request;
  passwordBusy.value = true;
  try {
    await props.request<{ updated: boolean }>({
      method: "POST",
      url: "/api/multiTenant/user/changePassword",
      data: { currentPassword: currentPassword.value, newPassword: newPassword.value },
      signal: request.signal,
    });
    if (disposed || request.signal.aborted || passwordRequest !== request) return;
    passwordRequest = undefined;
    passwordVisible.value = false;
    resetPasswordForm();
    passwordNotice.value = translate("密码已修改，其他设备登录已自动失效");
  } catch (cause) {
    if (disposed || request.signal.aborted || passwordRequest !== request) return;
    if ((cause as { status?: number } | null)?.status === 401) {
      emit("loggedOut");
      return;
    }
    passwordError.value = cause instanceof Error ? cause.message : translate("修改密码失败，请重试");
  } finally {
    if (passwordRequest === request) {
      passwordRequest = undefined;
      passwordBusy.value = false;
    }
  }
}

async function leaveOrganization() {
  const org = organization.value;
  if (leaving.value || !org || org.role === "owner") return;
  try {
    await ElMessageBox.confirm(translate("退出后消费将切换回个人积分钱包，且无法继续使用企业共享池。"), translate("退出企业"), {
      type: "warning",
      confirmButtonText: translate("确认退出"),
      cancelButtonText: translate("取消"),
    });
  } catch { return; }
  if (disposed) return;
  leaveRequest?.abort();
  const request = new AbortController();
  leaveRequest = request;
  leaving.value = true;
  try {
    await props.request({ method: "POST", url: "/api/multiTenant/user/leaveOrganization", signal: request.signal });
    if (disposed || request.signal.aborted || leaveRequest !== request) return;
    ElMessage.success(translate("已退出企业，消费将使用个人积分钱包"));
    window.dispatchEvent(new CustomEvent("toonflow:balance-updated"));
    window.dispatchEvent(new CustomEvent("toonflow:session-updated"));
    ledgerPage.value = 1;
    void loadBalance();
    void loadLedger();
  } catch (cause) {
    if (disposed || request.signal.aborted || leaveRequest !== request) return;
    if ((cause as { status?: number } | null)?.status === 401) {
      emit("loggedOut");
      return;
    }
    ElMessage.error(cause instanceof Error ? cause.message : translate("退出企业失败，请重试"));
  } finally {
    if (leaveRequest === request) {
      leaveRequest = undefined;
      leaving.value = false;
    }
  }
}

async function logout() {
  if (busy.value) return;
  balanceRequest?.abort();
  busy.value = true;
  requestError.value = "";
  try {
    await props.request({ method: "POST", url: "/api/multiTenant/user/logout", signal: controller.signal });
    emit("loggedOut");
  } catch (cause) {
    if (controller.signal.aborted) return;
    if ((cause as { status?: number } | null)?.status === 401) emit("loggedOut");
    else requestError.value = cause instanceof Error ? cause.message : translate("退出登录失败，请重试");
  } finally { busy.value = false; }
}

onBeforeUnmount(() => {
  disposed = true;
  controller.abort();
  balanceRequest?.abort();
  redeemRequest?.abort();
  ledgerRequest?.abort();
  passwordRequest?.abort();
  leaveRequest?.abort();
});
</script>

<style lang="scss" scoped>
.account {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
  min-width: 0;

  .el-button + .el-button { margin-left: 0; }

  .identityRow {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
    padding: 4px 0;

    .accountAvatar {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      border-radius: var(--el-border-radius-base);
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
      font-size: 18px;
      font-weight: 600;
      line-height: 1;
    }

    .userName { min-width: 0; margin: 0; margin-inline-end: auto; color: var(--el-text-color-primary); font-size: 15px; font-weight: 600; line-height: 1.6; overflow-wrap: anywhere; }
  }

  .accountActions {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
    padding-top: 24px;
    border-top: 1px solid var(--el-border-color-light);

    .actionButtons { display: flex; flex-wrap: wrap; gap: 12px; }
    .actionButtons .el-button { height: 36px; min-height: 36px; margin: 0; }
    .logoutButton { height: 36px; min-height: 36px; margin-left: 0; }
    .passwordNotice, .requestError {
      align-items: flex-start;
      width: 100%;

      :deep(.el-alert__title) { line-height: 1.5; overflow-wrap: anywhere; }
    }
  }

  .billingSection {
    display: grid;
    gap: 24px;
    min-width: 0;
    padding-top: 24px;
    border-top: 1px solid var(--el-border-color-light);

    h3 { margin: 0; color: var(--el-text-color-primary); font-size: 15px; font-weight: 600; line-height: 1.6; }

    .sectionHeader {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;

      .el-button { height: 36px; min-height: 36px; margin: 0; }
    }

    .organizationCard {
      display: grid;
      gap: 20px;
      padding: 24px;
      border: 1px solid var(--el-color-success-light-7);
      border-radius: var(--ui-radius-large, 16px);
      background: color-mix(in srgb, var(--el-color-success-light-9) 70%, var(--el-bg-color));

      &.disabled { border-color: var(--el-border-color); background: var(--el-fill-color-light); }

      .organizationHeader {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px 16px;
      }
      .organizationIdentity {
        display: grid;
        gap: 4px;
        min-width: 0;

        h3 { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.6; }
        .organizationName { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin: 0; color: var(--el-text-color-primary); font-size: 14px; font-weight: 600; line-height: 1.6; overflow-wrap: anywhere; }
        .organizationCode { color: var(--el-text-color-secondary); font-size: 12px; font-weight: 500; }
      }
      .organizationBadges { display: flex; flex-wrap: wrap; gap: 6px; }
      .organizationActions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: 8px 12px;

        .orgAdminButton { height: 32px; min-height: 32px; margin: 0; }
      }
      .organizationDanger {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px 16px;
        padding-top: 16px;
        border-top: 1px solid var(--el-border-color-lighter);

        p { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
        .leaveOrgButton { height: 32px; min-height: 32px; margin: 0; }
      }
      .organizationPrimary {
        display: grid;
        gap: 6px;
        min-width: 0;

        .organizationLabel { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.5; }
        .organizationValue { color: var(--el-color-success-dark-2); font-size: 36px; font-weight: 600; line-height: 1.25; font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
          small { margin-inline-start: 8px; color: var(--el-text-color-regular); font-size: 14px; font-weight: 500; }
        }
      }
      .organizationStats {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 16px;
        margin: 0;

        > div { display: grid; gap: 6px; min-width: 0; }
        dt { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.5; }
        dd { margin: 0; font-size: 18px; font-weight: 600; line-height: 1.5; font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
          small { margin-inline-start: 6px; color: var(--el-text-color-regular); font-size: 12px; font-weight: 500; }
        }
      }
      .quotaBlock {
        display: grid;
        gap: 10px;
        padding-top: 14px;
        border-top: 1px solid var(--el-color-success-light-7);

        .quotaHeader {
          display: flex;
          flex-wrap: wrap;
          align-items: baseline;
          justify-content: space-between;
          gap: 6px 12px;
          font-size: 13px;

          span { color: var(--el-text-color-regular); }
          strong { font-size: 14px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
        }
        .quotaTrack { height: 8px; border-radius: var(--el-border-radius-round); background: var(--el-fill-color); overflow: hidden; }
        .quotaFill { display: block; height: 100%; border-radius: inherit; background: var(--el-color-success); transition: width 200ms ease; }
        .quotaDetail {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
          margin: 0;

          dt { color: var(--el-text-color-regular); font-size: 12px; line-height: 1.5; }
          dd { margin: 4px 0 0; font-size: 14px; line-height: 1.6; font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
            small { margin-inline-start: 4px; color: var(--el-text-color-regular); font-size: 12px; }
          }
        }
        @media (prefers-reduced-motion: reduce) { .quotaFill { transition: none; } }
      }
      .unlimitedBadge {
        justify-self: start;
        margin: 0;
        padding: 6px 12px;
        border-radius: var(--el-border-radius-round);
        background: var(--el-color-success-light-9);
        color: var(--el-color-success-dark-2);
        font-size: 12px;
        font-weight: 600;
        line-height: 1.5;
      }
    }

    .pointsScope { margin: 0; color: var(--el-text-color-regular); font-size: 13px; font-weight: 600; line-height: 1.6; }

    .pointsCard {
      display: grid;
      gap: 22px;
      padding: 24px;
      border: 1px solid var(--el-color-primary-light-7);
      border-radius: var(--ui-radius-large, 16px);
      background: var(--el-color-primary-light-9);

      .pointsPrimary {
        display: grid;
        gap: 6px;
        min-width: 0;

        .pointsLabel { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.5; }
        .pointsValue { color: var(--el-color-primary); font-size: 36px; font-weight: 600; line-height: 1.25; font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
          small { margin-inline-start: 8px; color: var(--el-text-color-regular); font-size: 14px; font-weight: 500; }
        }
        .pointsRate { color: var(--el-text-color-regular); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
      }
      .pointsSecondary {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 16px;
        margin: 0;

        > div { display: grid; gap: 6px; min-width: 0; }
        dt { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.5; }
        dd { margin: 0; font-size: 18px; font-weight: 600; line-height: 1.5; font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
          small { margin-inline-start: 6px; color: var(--el-text-color-regular); font-size: 12px; font-weight: 500; }
        }
      }
    }

    .redeemSection {
      display: grid;
      gap: 14px;
      min-width: 0;
      padding: 24px;
      border: 1px dashed var(--el-color-primary-light-5);
      border-radius: var(--ui-radius-large, 16px);
      background: color-mix(in srgb, var(--el-color-primary-light-9) 60%, var(--el-bg-color));

      .redeemHeader {
        display: grid;
        gap: 6px;

        p { margin: 0; color: var(--el-text-color-regular); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
      }
      .redeemRow { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
      .redeemInput {
        flex: 1 1 220px;
        min-width: 0;

        :deep(.el-input__inner) { font-family: var(--el-font-family-monospace, ui-monospace, monospace); letter-spacing: 0.06em; text-transform: uppercase; }
      }
      .redeemButton { flex-shrink: 0; height: 36px; min-height: 36px; margin: 0; }
      .el-alert { align-items: flex-start; :deep(.el-alert__title) { line-height: 1.5; overflow-wrap: anywhere; } }

      .packageSection { display: grid; gap: 10px; padding-top: 6px; }
      .packageTitle { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
      .packageList { display: flex; flex-wrap: wrap; gap: 10px; margin: 0; padding: 0; list-style: none; }
      .packageItem {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 2px 8px;
        min-width: 0;
        padding: 10px 12px;
        border: 1px solid var(--el-border-color-light);
        border-radius: var(--el-border-radius-base);
        background: var(--el-bg-color-overlay);

        .packageName { color: var(--el-text-color-regular); font-size: 12px; line-height: 1.5; }
        .packageTotal { color: var(--el-text-color-primary); font-size: 13px; font-weight: 600; line-height: 1.5; font-variant-numeric: tabular-nums; }
        .packagePrice { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; }
        .packageTag { padding: 0 6px; border-radius: var(--el-border-radius-round); background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 11px; line-height: 1.6; }
      }

      @media (max-width: 480px) { .redeemButton { width: 100%; } }
    }

    .walletList {
      min-width: 0;

      h4 { margin: 0 0 8px; color: var(--el-text-color-regular); font-size: 13px; font-weight: 600; line-height: 1.6; }
      .walletRow {
        padding: 18px 0;
        border-bottom: 1px solid var(--el-border-color-lighter);

        &:first-of-type { border-top: 1px solid var(--el-border-color-lighter); }
        h5 { margin: 0 0 12px; font-size: 14px; font-weight: 600; line-height: 1.6; }
        dl {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          margin: 0;

          dt { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; }
          dd { margin: 6px 0 0; font-size: 14px; line-height: 1.6; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
        }
      }
    }

    .transactions {
      min-width: 0;

      .transactionHeader {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px 16px;
      }
      .ledgerFilters { display: flex; flex-wrap: wrap; gap: 8px; }
      .ledgerFilter {
        min-height: 32px;
        padding: 4px 14px;
        border: 1px solid var(--el-border-color);
        border-radius: var(--el-border-radius-round);
        background: transparent;
        color: var(--el-text-color-regular);
        font: inherit;
        font-size: 12px;
        line-height: 1.5;
        cursor: pointer;

        &:hover:not(:disabled) { color: var(--el-color-primary); border-color: var(--el-color-primary-light-5); }
        &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
        &.active { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-weight: 500; }
        &:disabled { cursor: default; opacity: 0.6; }
      }
      .ledgerPagination { justify-content: flex-end; flex-wrap: wrap; row-gap: 8px; margin-top: 16px; }
      .emptyText { margin: 16px 0 0; color: var(--el-text-color-regular); font-size: 14px; line-height: 1.7; }
      .tableScroll {
        max-width: 100%;
        margin-top: 16px;
        overflow-x: auto;

        table {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;
          line-height: 1.6;

          th, td { padding: 13px 12px; border-bottom: 1px solid var(--el-border-color-lighter); text-align: start; }
          th { color: var(--el-text-color-regular); font-weight: 500; white-space: nowrap; }
          td { color: var(--el-text-color-primary); }
          .timeCell, .amountCell { white-space: nowrap; font-variant-numeric: tabular-nums; }
          .statusCell { min-width: 120px; }
          .descriptionCell { min-width: 140px; max-width: 280px; overflow-wrap: anywhere; }
          .purchaseText { margin: 0; line-height: 1.6; }
          .noteText { display: block; margin-top: 3px; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; }
        }
      }
    }

    @media (max-width: 480px) {
      .organizationCard {
        padding: 16px;

        .organizationPrimary .organizationValue { font-size: 30px; }
        .organizationStats { grid-template-columns: minmax(0, 1fr); gap: 12px; }
        .quotaBlock .quotaDetail { grid-template-columns: minmax(0, 1fr); gap: 10px; }
      }
      .pointsCard {
        padding: 16px;

        .pointsPrimary .pointsValue { font-size: 30px; }
        .pointsSecondary { grid-template-columns: minmax(0, 1fr); gap: 12px; }
      }
      .walletList .walletRow dl { grid-template-columns: minmax(0, 1fr); gap: 12px; }
      .transactions .ledgerPagination { justify-content: center; }
    }
  }
}

.passwordForm {
  display: grid;
  gap: 4px;

  :deep(.el-form-item) { margin-bottom: 18px; }
  :deep(.el-form-item__label) { height: auto; padding-bottom: 6px; line-height: 1.5; }
  :deep(.el-form-item__error) { position: static; padding-top: 4px; line-height: 1.5; overflow-wrap: anywhere; }
  .el-alert {
    align-items: flex-start;
    margin-bottom: 16px;

    :deep(.el-alert__title) { line-height: 1.5; overflow-wrap: anywhere; }
  }
  .passwordSubmit { width: 100%; height: 40px; min-height: 40px; margin: 0; }
}
</style>
