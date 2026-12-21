<template>
  <article class="pointsPage">
    <header class="pageHeading">
      <div>
        <h1>{{ translate("积分规则") }}</h1>
        <p>{{ translate("设置积分显示方式、兑换比例与企业充值档位，供账户余额与企业充值统一使用。") }}</p>
      </div>
      <div class="headingActions">
        <span v-if="dirty" class="dirtyBadge" role="status">{{ translate("有未保存的修改") }}</span>
        <el-button :icon="IconRefresh" :disabled="busy" :loading="loading" @click="reload">{{ translate("重新加载") }}</el-button>
        <el-button type="primary" :icon="IconDeviceFloppy" :loading="saving" :disabled="busy || !loaded" @click="saveConfig">{{ translate("保存配置") }}</el-button>
      </div>
    </header>
    <el-alert v-if="requestError" class="requestError" :title="requestError" type="error" :closable="false" showIcon />
    <div v-loading="loading" class="pointsBody" :aria-busy="loading">
      <section class="ruleCard" aria-labelledby="pointsRuleTitle">
        <header class="cardHeader">
          <h2 id="pointsRuleTitle">{{ translate("基础规则") }}</h2>
          <p>{{ translate("积分用于模型调用的统一计价与结算。") }}</p>
        </header>
        <div class="ruleGrid">
          <el-form-item class="fieldItem" :label="translate('积分显示名称')" for="pointsUnitName" required>
            <el-input id="pointsUnitName" v-model="config.unitName" :maxlength="16" autocomplete="off" />
            <p class="fieldHint">{{ translate("用于账户页、价格页和账目中的积分单位，例如“积分”“算力点”。") }}</p>
          </el-form-item>
          <el-form-item class="fieldItem" :label="translate('展示小数位')" for="pointsDisplayDecimals" required>
            <el-select id="pointsDisplayDecimals" v-model="config.displayDecimals">
              <el-option v-for="value in decimalOptions" :key="value" :value="value" :label="String(value)" />
            </el-select>
            <p class="fieldHint">{{ translate("底层仍以高精度微单位结算，此处仅控制界面展示精度。") }}</p>
          </el-form-item>
          <el-form-item class="fieldItem welcomeField" :label="translate('新用户注册赠送体验积分')" :for="welcomeEnabled ? 'pointsWelcomePoints' : undefined">
            <div class="welcomeSwitch">
              <span>{{ translate("启用新用户赠送") }}</span>
              <el-switch :modelValue="welcomeEnabled" :aria-label="translate('启用新用户赠送')" :disabled="busy" @update:modelValue="setWelcomeEnabled" />
            </div>
            <el-input v-if="welcomeEnabled" id="pointsWelcomePoints" v-model="welcomePointsInput" inputmode="numeric" :maxlength="10" autocomplete="off" />
            <p class="fieldHint">{{ welcomePointsHint }}</p>
          </el-form-item>
          <el-form-item class="fieldItem" :label="translate('1 CNY 兑换积分')" for="pointsRateCny" required>
            <el-input id="pointsRateCny" v-model="config.rates.CNY" inputmode="decimal" :maxlength="18" autocomplete="off" />
            <p class="fieldHint">{{ rateReference("CNY") }}</p>
          </el-form-item>
          <el-form-item class="fieldItem" :label="translate('1 USD 兑换积分')" for="pointsRateUsd" required>
            <el-input id="pointsRateUsd" v-model="config.rates.USD" inputmode="decimal" :maxlength="18" autocomplete="off" />
            <p class="fieldHint">{{ rateReference("USD") }}</p>
          </el-form-item>
        </div>
      </section>

      <section class="packageCard" aria-labelledby="pointsPackageTitle">
        <header class="cardHeader">
          <div>
            <h2 id="pointsPackageTitle">{{ translate("企业充值档位") }}</h2>
            <p>{{ translate("按实付金额与当前汇率换算基础积分，可附加赠送积分。") }}</p>
          </div>
          <el-button :icon="IconPlus" :disabled="busy || config.packages.length >= 20" @click="openPackage()">{{ translate("新增档位") }}</el-button>
        </header>
        <p v-if="!config.packages.length" class="emptyText">{{ translate("暂无充值档位") }}</p>
        <ul v-else class="packageList">
          <li v-for="(item, index) in config.packages" :key="item.id" class="packageRow">
            <div class="orderActions">
              <button type="button" class="orderButton" :disabled="index === 0 || busy" :aria-label="translate('上移')" :title="translate('上移')" @click="movePackage(index, -1)">
                <icon-arrow-up :size="16" aria-hidden="true" />
              </button>
              <button type="button" class="orderButton" :disabled="index === config.packages.length - 1 || busy" :aria-label="translate('下移')" :title="translate('下移')" @click="movePackage(index, 1)">
                <icon-arrow-down :size="16" aria-hidden="true" />
              </button>
            </div>
            <div class="packageIdentity">
              <strong>{{ item.name }}</strong>
              <span class="packageId">{{ item.id }}</span>
            </div>
            <div class="packageCell">
              <span>{{ translate("实付") }}</span>
              <strong>{{ paymentLabel(item.currency, item.amount) }}</strong>
            </div>
            <div class="packageCell">
              <span>{{ translate("基础积分") }}</span>
              <strong>{{ pointsLabel(item.basePoints) }}</strong>
            </div>
            <div class="packageCell">
              <span>{{ translate("赠送积分") }}</span>
              <strong>{{ pointsLabel(item.bonusPoints) }}</strong>
            </div>
            <div class="packageCell totalCell">
              <span>{{ translate("总到账") }}</span>
              <strong>{{ pointsLabel(addDecimalAmounts(item.basePoints, item.bonusPoints)) }}</strong>
              <span v-if="bonusRate(item.basePoints, item.bonusPoints)" class="bonusBadge">+{{ bonusRate(item.basePoints, item.bonusPoints) }}</span>
            </div>
            <div class="packageControls">
              <el-switch :modelValue="item.enabled" :aria-label="`${item.name} ${translate('启用')}`" :disabled="busy" @update:modelValue="setPackageEnabled(item, $event)" />
              <el-button link type="primary" size="small" :disabled="busy" @click="openPackage(item)">{{ translate("编辑") }}</el-button>
              <el-button link type="danger" size="small" :disabled="busy" @click="removePackage(item)">{{ translate("删除") }}</el-button>
            </div>
          </li>
        </ul>
      </section>
    </div>

    <el-dialog v-model="packageDialogVisible" :title="packageIndex >= 0 ? translate('编辑充值档位') : translate('新增充值档位')" width="min(560px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose>
      <div class="packageDialogBody">
        <el-alert v-if="packageError" :title="packageError" type="error" :closable="false" showIcon />
        <el-form class="packageForm" labelPosition="top" @submit.prevent="savePackage">
          <el-form-item :label="translate('档位名称')" for="pointsPackageName" required>
            <el-input id="pointsPackageName" v-model="packageDraft.name" :maxlength="40" autocomplete="off" />
          </el-form-item>
          <el-form-item :label="translate('档位 ID')" for="pointsPackageId" required>
            <el-input id="pointsPackageId" v-model="packageDraft.id" :maxlength="64" autocomplete="off" dir="ltr" />
          </el-form-item>
          <div class="formGrid">
            <el-form-item :label="translate('支付币种')" for="pointsPackageCurrency" required>
              <el-select id="pointsPackageCurrency" v-model="packageDraft.currency">
                <el-option value="CNY" label="CNY" />
                <el-option value="USD" label="USD" />
              </el-select>
            </el-form-item>
            <el-form-item :label="translate('实付金额')" for="pointsPackageAmount" required>
              <el-input id="pointsPackageAmount" v-model="packageDraft.amount" inputmode="decimal" :maxlength="18" autocomplete="off" />
            </el-form-item>
          </div>
          <el-form-item :label="translate('基础积分')" for="pointsPackageBase" required>
            <div class="inlineField">
              <el-input id="pointsPackageBase" v-model="packageDraft.basePoints" inputmode="decimal" :maxlength="18" autocomplete="off" @update:modelValue="basePointsAuto = false" />
              <el-button :disabled="!canFillBasePoints" @click="fillBasePoints">{{ translate("按当前汇率计算") }}</el-button>
            </div>
          </el-form-item>
          <div class="formGrid">
            <el-form-item :label="translate('赠送积分')" for="pointsPackageBonus">
              <el-input id="pointsPackageBonus" v-model="packageDraft.bonusPoints" inputmode="decimal" :maxlength="18" autocomplete="off" />
            </el-form-item>
            <div class="packageState">
              <span>{{ translate("启用档位") }}</span>
              <el-switch v-model="packageDraft.enabled" :aria-label="translate('启用档位')" />
            </div>
          </div>
        </el-form>
        <div class="packagePreview" aria-live="polite">
          <span class="previewLabel">{{ translate("充值页预览") }}</span>
          <div class="previewCard">
            <span class="previewName">{{ packageDraft.name }}</span>
            <strong class="previewPayment">{{ paymentLabel(packageDraft.currency, packageDraft.amount) }}</strong>
            <span class="previewTotal">{{ pointsLabel(draftTotal) }}</span>
            <span v-if="draftBonusRate" class="previewBonus">+{{ draftBonusRate }}</span>
          </div>
        </div>
      </div>
      <template #footer>
        <div class="dialogActions">
          <el-button @click="packageDialogVisible = false">{{ translate("取消") }}</el-button>
          <el-button type="primary" @click="savePackage">{{ translate("确定") }}</el-button>
        </div>
      </template>
    </el-dialog>
  </article>
</template>

<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { locale, t, translate } from "@toonflow/i18n/vue";
import { IconArrowDown, IconArrowUp, IconDeviceFloppy, IconPlus, IconRefresh } from "@tabler/icons-vue";
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElOption, ElSelect, ElSwitch, vLoading } from "element-plus";
import type { AdminRequest } from "../types";
import { convertPointsToFiat } from "@toonflow/multi-tenant-billing/config";
import {
  addDecimalAmounts, bonusRate, convertPaymentToPointsSafe, decimalMicros, defaultPointsConfig,
  formatAmount, formatPointsDisplay, isValidRate, paymentSymbol, pointsConfigSchema, rechargePackageIdPattern, rechargePackageSchema,
  type PaymentCurrency, type PointsConfig, type PointsConfigSnapshot, type RechargePackage,
} from "../points";
import "element-plus/es/components/alert/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/dialog/style/css";
import "element-plus/es/components/form/style/css";
import "element-plus/es/components/form-item/style/css";
import "element-plus/es/components/input/style/css";
import "element-plus/es/components/loading/style/css";
import "element-plus/es/components/message/style/css";
import "element-plus/es/components/message-box/style/css";
import "element-plus/es/components/option/style/css";
import "element-plus/es/components/select/style/css";
import "element-plus/es/components/switch/style/css";

const props = defineProps<{ request: AdminRequest; enabled: boolean; saving: boolean; creationUrl: string }>();
const emit = defineEmits<{ sessionExpired: [] }>();
const decimalOptions = [0, 1, 2, 3, 4];
const config = ref<PointsConfig>(defaultPointsConfig());
const revision = ref(0);
const baseline = ref(serializeConfig(defaultPointsConfig()));
const loaded = ref(false);
const loading = ref(true);
const saving = ref(false);
const confirmingReload = ref(false);
const requestError = ref("");
const packageDialogVisible = ref(false);
const packageIndex = ref(-1);
const packageDraft = ref<RechargePackage>(blankPackage());
const packageError = ref("");
const basePointsAuto = ref(true);
const controller = new AbortController();
const busy = computed(() => loading.value || saving.value || confirmingReload.value || props.saving);
const dirty = computed(() => serializeConfig(config.value) !== baseline.value);
const draftTotal = computed(() => addDecimalAmounts(packageDraft.value.basePoints || "0", packageDraft.value.bonusPoints || "0"));
const draftBonusRate = computed(() => bonusRate(packageDraft.value.basePoints, packageDraft.value.bonusPoints));
const welcomeEnabled = ref(false);
const welcomePointsInput = computed({
  get: () => config.value.welcomePoints,
  set: value => { config.value.welcomePoints = value.replace(/\D/g, "").slice(0, 10); },
});
const welcomePointsHint = computed(() => {
  const base = translate("新用户自助注册成功后自动入账体验积分，关闭开关表示不赠送。");
  const points = config.value.welcomePoints.trim();
  const rate = config.value.rates.CNY;
  const micros = decimalMicros(points);
  if (micros === null || micros <= 0n || !isValidRate(rate)) return base;
  try { return `${base} ${t`约合 ¥${convertPointsToFiat(points, rate, 2)} CNY`}`; }
  catch { return base; }
});
const canFillBasePoints = computed(() => decimalMicros(packageDraft.value.amount.trim()) !== null
  && decimalMicros(packageDraft.value.amount.trim())! > 0n && isValidRate(rateOf(packageDraft.value.currency)));
let closeMessageBox: (() => void) | undefined;

function serializeConfig(value: PointsConfig) { return JSON.stringify(value); }
const welcomePointsPattern = /^\d+$/;
function isPositiveInteger(value: string) {
  return welcomePointsPattern.test(value) && Number(value) > 0;
}
function unitName() { return config.value.unitName.trim() || translate("积分"); }
function rateOf(currency: PaymentCurrency) { return config.value.rates[currency]; }
function paymentLabel(currency: PaymentCurrency, amount: string) {
  return `${paymentSymbol(currency)}${formatAmount(amount.trim() || "0", locale.value)} ${currency}`;
}
function pointsLabel(value: string) {
  return `${formatPointsDisplay(value.trim() || "0", config.value.displayDecimals)} ${unitName()}`;
}
function rateReference(currency: PaymentCurrency) {
  const rate = config.value.rates[currency];
  if (!isValidRate(rate)) return "";
  try { return t`100 ${unitName()} ≈ ${paymentSymbol(currency)}${convertPointsToFiat("100", rate, 2)} ${currency}`; }
  catch { return ""; }
}
function nextPackageId() {
  const used = new Set(config.value.packages.map(item => item.id));
  let index = config.value.packages.length + 1;
  while (used.has(`pack${index}`)) index += 1;
  return `pack${index}`;
}
function blankPackage(): RechargePackage {
  return { id: nextPackageId(), name: "", currency: "CNY", amount: "", basePoints: "", bonusPoints: "0", enabled: true, sortOrder: 0 };
}
function normalizeConfig(raw: PointsConfig): PointsConfig {
  const fallback = defaultPointsConfig();
  const unit = typeof raw.unitName === "string" && raw.unitName.trim() ? raw.unitName.trim().slice(0, 16) : fallback.unitName;
  const decimals = Number.isInteger(raw.displayDecimals) && raw.displayDecimals >= 0 && raw.displayDecimals <= 4 ? raw.displayDecimals : fallback.displayDecimals;
  const packages = Array.isArray(raw.packages) ? raw.packages.map((item, index) => ({
    ...item,
    name: String(item.name ?? ""),
    currency: (item.currency === "USD" ? "USD" : "CNY") as PaymentCurrency,
    amount: String(item.amount ?? "0"),
    basePoints: String(item.basePoints ?? "0"),
    bonusPoints: String(item.bonusPoints ?? "0"),
    enabled: item.enabled !== false,
    sortOrder: Number.isInteger(item.sortOrder) ? item.sortOrder : index,
  })).sort((left, right) => left.sortOrder - right.sortOrder) : [];
  return {
    unitName: unit,
    displayDecimals: decimals,
    welcomePoints: typeof raw.welcomePoints === "string" && raw.welcomePoints.trim() ? raw.welcomePoints.trim() : fallback.welcomePoints,
    rates: {
      CNY: typeof raw.rates?.CNY === "string" && isValidRate(raw.rates.CNY) ? raw.rates.CNY : fallback.rates.CNY,
      USD: typeof raw.rates?.USD === "string" && isValidRate(raw.rates.USD) ? raw.rates.USD : fallback.rates.USD,
    },
    packages,
  };
}
function applySnapshot(snapshot: PointsConfigSnapshot) {
  const value = normalizeConfig(snapshot.config);
  config.value = value;
  revision.value = snapshot.revision;
  baseline.value = serializeConfig(value);
  welcomeEnabled.value = isPositiveInteger(value.welcomePoints);
  loaded.value = true;
}
function showError(cause: unknown, fallback: string) {
  if (controller.signal.aborted) return;
  const status = (cause as { status?: number } | null)?.status;
  if (status === 401) emit("sessionExpired");
  requestError.value = cause instanceof Error ? cause.message : fallback;
}
async function load() {
  loading.value = true;
  requestError.value = "";
  try {
    const result = await props.request<PointsConfigSnapshot>({ method: "GET", url: "/api/multiTenant/billing/pointsConfig/get", signal: controller.signal });
    if (!controller.signal.aborted) applySnapshot(result);
  } catch (cause) { showError(cause, translate("读取积分规则失败")); }
  finally { loading.value = false; }
}
async function confirmAction(message: string, title: string) {
  try {
    await ElMessageBox.confirm(({ close }) => {
      closeMessageBox = close;
      return h("span", message);
    }, title, { type: "warning", confirmButtonText: translate("确认"), cancelButtonText: translate("取消"), closeOnClickModal: false });
    return true;
  } catch { return false; }
  finally { closeMessageBox = undefined; }
}
async function reload() {
  if (busy.value) return;
  if (dirty.value) {
    confirmingReload.value = true;
    try {
      if (!await confirmAction(translate("重新加载会放弃未保存的修改，是否继续？"), translate("重新加载"))) return;
    } finally { confirmingReload.value = false; }
  }
  if (!controller.signal.aborted) await load();
}
function validateConfig(value: PointsConfig) {
  if (!welcomePointsPattern.test(value.welcomePoints) || Number(value.welcomePoints) > 1000000000) {
    return translate("新用户赠送积分须为 0 到 1000000000 之间的整数");
  }
  if (value.packages.length > 20) return translate("充值档位不能超过 20 个");
  const parsed = pointsConfigSchema.safeParse(value);
  return parsed.success ? "" : parsed.error.issues.map(issue => translate(issue.message)).join("；");
}
function normalizedConfig(): PointsConfig {
  return {
    unitName: config.value.unitName.trim(),
    displayDecimals: config.value.displayDecimals,
    welcomePoints: welcomeEnabled.value ? config.value.welcomePoints.trim() || "0" : "0",
    rates: { CNY: config.value.rates.CNY.trim(), USD: config.value.rates.USD.trim() },
    packages: config.value.packages.map((item, index) => ({
      ...item,
      id: item.id.trim(),
      name: item.name.trim(),
      amount: item.amount.trim(),
      basePoints: item.basePoints.trim() || "0",
      bonusPoints: item.bonusPoints.trim() || "0",
      sortOrder: index,
    })),
  };
}
async function saveConfig() {
  if (busy.value || !loaded.value) return;
  const value = normalizedConfig();
  const message = validateConfig(value);
  if (message) {
    requestError.value = message;
    return;
  }
  saving.value = true;
  requestError.value = "";
  try {
    const result = await props.request<PointsConfigSnapshot>({
      method: "PUT", url: "/api/multiTenant/billing/pointsConfig/save",
      data: { config: value, revision: revision.value }, signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    applySnapshot(result);
    ElMessage.success(translate("积分规则已保存"));
  } catch (cause) {
    if (controller.signal.aborted) return;
    const status = (cause as { status?: number } | null)?.status;
    if (status === 401) emit("sessionExpired");
    requestError.value = status === 409
      ? translate("配置已被其他管理员修改，请重新加载后再保存。当前草稿已保留。")
      : cause instanceof Error ? cause.message : translate("保存积分规则失败，请重试");
  } finally { saving.value = false; }
}
function movePackage(index: number, offset: number) {
  const target = index + offset;
  if (busy.value || target < 0 || target >= config.value.packages.length) return;
  const packages = [...config.value.packages];
  [packages[index], packages[target]] = [packages[target]!, packages[index]!];
  packages.forEach((item, position) => { item.sortOrder = position; });
  config.value.packages = packages;
}
function setWelcomeEnabled(value: boolean | string | number) {
  if (busy.value || typeof value !== "boolean") return;
  welcomeEnabled.value = value;
  if (!value) {
    config.value.welcomePoints = "0";
    return;
  }
  if (!isPositiveInteger(config.value.welcomePoints)) config.value.welcomePoints = "200";
}
function setPackageEnabled(item: RechargePackage, value: boolean | string | number) {
  if (busy.value || typeof value !== "boolean") return;
  item.enabled = value;
}
function openPackage(item?: RechargePackage) {
  if (busy.value) return;
  packageIndex.value = item ? config.value.packages.indexOf(item) : -1;
  packageDraft.value = item ? { ...item } : blankPackage();
  basePointsAuto.value = !item;
  packageError.value = "";
  packageDialogVisible.value = true;
}
function fillBasePoints() {
  basePointsAuto.value = true;
  packageDraft.value.basePoints = convertPaymentToPointsSafe(packageDraft.value.amount.trim(), rateOf(packageDraft.value.currency));
}
function validatePackage(item: RechargePackage) {
  if (!rechargePackageIdPattern.test(item.id)) return translate("档位 ID 须由字母或数字开头，仅包含字母、数字、下划线和短横线");
  const parsed = rechargePackageSchema.safeParse(item);
  if (!parsed.success) return parsed.error.issues.map(issue => translate(issue.message)).join("；");
  if (config.value.packages.some((existing, index) => index !== packageIndex.value && existing.id === item.id)) return translate("档位 ID 不能重复");
  return "";
}
function savePackage() {
  const draft: RechargePackage = {
    ...packageDraft.value,
    id: packageDraft.value.id.trim(),
    name: packageDraft.value.name.trim(),
    amount: packageDraft.value.amount.trim(),
    basePoints: packageDraft.value.basePoints.trim() || "0",
    bonusPoints: packageDraft.value.bonusPoints.trim() || "0",
  };
  const message = validatePackage(draft);
  if (message) {
    packageError.value = message;
    return;
  }
  const packages = [...config.value.packages];
  if (packageIndex.value >= 0) packages[packageIndex.value] = draft;
  else packages.push(draft);
  packages.forEach((item, index) => { item.sortOrder = index; });
  config.value.packages = packages;
  packageDialogVisible.value = false;
}
async function removePackage(item: RechargePackage) {
  if (busy.value) return;
  if (!await confirmAction(t`确定删除充值档位“${item.name}”？`, translate("删除档位"))) return;
  config.value.packages = config.value.packages.filter(existing => existing.id !== item.id)
    .map((existing, index) => ({ ...existing, sortOrder: index }));
}

watch([() => packageDraft.value.currency, () => packageDraft.value.amount], () => {
  if (!packageDialogVisible.value || !basePointsAuto.value) return;
  packageDraft.value.basePoints = convertPaymentToPointsSafe(packageDraft.value.amount.trim(), rateOf(packageDraft.value.currency));
});

onMounted(load);
onBeforeUnmount(() => {
  controller.abort();
  closeMessageBox?.();
});
</script>

<style lang="scss" scoped>
.pointsPage {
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
    .headingActions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      .el-button { min-height: 36px; margin: 0; }
      .el-button + .el-button { margin-left: 0; }
    }
    .dirtyBadge { display: inline-flex; align-items: center; min-height: 28px; padding: 3px 10px; border-radius: var(--el-border-radius-round); background: var(--el-color-warning-light-9); color: var(--el-color-warning); font-size: 12px; }
  }
  .requestError { align-items: flex-start; :deep(.el-alert__title) { line-height: 1.6; overflow-wrap: anywhere; } }
  .pointsBody {
    display: grid;
    gap: 24px;
    min-width: 0;
  }
  .ruleCard, .packageCard {
    min-width: 0;
    padding: 24px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;
  }
  .cardHeader {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px 20px;
    margin-bottom: 22px;

    h2 { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.5; }
    p { margin: 6px 0 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
    .el-button { min-height: 36px; margin: 0; }
  }
  .ruleGrid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 24px;

    .fieldItem {
      margin-bottom: 8px;

      :deep(.el-form-item__label) { height: auto; padding-bottom: 8px; line-height: 1.5; }
      :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 44px; }
      .el-select { width: 100%; }
    }
    .welcomeField { grid-column: 1 / -1; }
    .welcomeSwitch {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      gap: 12px;
      margin-bottom: 8px;

      span { color: var(--el-text-color-regular); font-size: 13px; }
      :deep(.el-switch) { min-height: 24px; }
    }
    .fieldHint { margin: 6px 0 16px; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
  }
  .emptyText { margin: 0; padding: 20px 0; color: var(--el-text-color-regular); font-size: 14px; }
  .packageList {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .packageRow {
    display: grid;
    grid-template-columns: 28px minmax(120px, 1.3fr) repeat(3, minmax(0, 1fr)) minmax(150px, 1fr) auto;
    align-items: center;
    gap: 14px;
    padding: 16px 14px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;

    .orderActions { display: grid; gap: 2px; }
    .orderButton {
      display: grid;
      place-items: center;
      width: 24px;
      height: 22px;
      padding: 0;
      border: 0;
      border-radius: 4px;
      background: transparent;
      color: var(--el-text-color-secondary);
      cursor: pointer;

      &:hover:not(:disabled) { background: var(--el-fill-color); color: var(--el-text-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
      &:disabled { opacity: 0.35; cursor: default; }
    }
    .packageIdentity {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;

      strong { font-size: 14px; line-height: 1.5; overflow-wrap: anywhere; }
      .packageId { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
    }
    .packageCell {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;

      > span { color: var(--el-text-color-regular); font-size: 12px; line-height: 1.5; }
      > strong { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.5; overflow-wrap: anywhere; }
    }
    .totalCell {
      position: relative;

      .bonusBadge { align-self: flex-start; padding: 1px 7px; border-radius: var(--el-border-radius-round); background: var(--el-color-success-light-9); color: var(--el-color-success); font-size: 11px; font-weight: 600; line-height: 1.6; }
    }
    .packageControls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 6px 8px;
      .el-button { min-height: 28px; margin: 0; padding: 4px 6px; font-size: 13px; }
      .el-button + .el-button { margin-left: 0; }
      :deep(.el-switch) { min-height: 32px; }
    }
  }

  @media (max-width: 900px) {
    .ruleGrid { grid-template-columns: minmax(0, 1fr); }
    .packageRow { grid-template-columns: 28px minmax(0, 1fr) minmax(0, 1fr); .packageIdentity { grid-column: 2 / -1; } .packageControls { grid-column: 2 / -1; justify-content: flex-start; } }
  }
  @media (max-width: 600px) {
    .ruleCard, .packageCard { padding: 20px; }
    .pageHeading h1 { font-size: 24px; }
    .packageRow { grid-template-columns: 28px minmax(0, 1fr); gap: 10px 12px; .orderActions { grid-row: 1 / 3; } .packageIdentity { grid-column: 2; } .packageCell, .totalCell { grid-column: 2; } .packageControls { grid-column: 2; } }
  }
}
.packageDialogBody {
  display: grid;
  gap: 18px;
  max-height: calc(100dvh - 240px);
  overflow-y: auto;
  padding-right: 2px;

  .packageForm {
    :deep(.el-form-item) { margin-bottom: 18px; }
    :deep(.el-form-item__label) { height: auto; padding-bottom: 8px; line-height: 1.5; }
    :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 44px; }
    .el-select { width: 100%; }
    .formGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
    .inlineField {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      width: 100%;
      .el-input { flex: 1 1 160px; min-width: 0; }
      .el-button { min-height: 36px; margin: 0; flex-shrink: 0; }
      :deep(.el-input__wrapper) { min-height: 36px; }
    }
    .packageState { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; margin-bottom: 18px; span { color: var(--el-text-color-regular); font-size: 13px; } }
  }
  .packagePreview {
    display: grid;
    gap: 10px;

    .previewLabel { color: var(--el-text-color-regular); font-size: 12px; }
    .previewCard {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
      padding: 16px;
      border: 1px solid var(--el-color-primary-light-7);
      border-radius: var(--el-border-radius-base);
      background: var(--el-color-primary-light-9);
      overflow-wrap: anywhere;

      .previewName { min-width: 0; flex: 1 1 120px; font-size: 14px; font-weight: 600; }
      .previewPayment { color: var(--el-text-color-regular); font-size: 13px; }
      .previewTotal { color: var(--el-color-primary); font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; }
      .previewBonus { padding: 1px 8px; border-radius: var(--el-border-radius-round); background: var(--el-color-success-light-9); color: var(--el-color-success); font-size: 11px; font-weight: 600; }
    }
  }
  @media (max-width: 480px) { .packageForm .formGrid { grid-template-columns: minmax(0, 1fr); } }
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
</style>
