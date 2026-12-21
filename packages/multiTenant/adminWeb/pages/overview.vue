<template>
  <article class="overviewPage">
    <header class="pageHeading">
      <div>
        <h1>{{ translate("总览") }}</h1>
        <p>{{ translate("掌握平台经营、积分流转与管理员操作动态。") }}</p>
      </div>
      <div class="headingActions">
        <div class="rangeSwitch" role="group" :aria-label="translate('统计周期')">
          <button v-for="option in rangeOptions" :key="option.value" type="button" class="rangeButton" :class="{ active: days === option.value }" :aria-pressed="days === option.value" :disabled="loading" @click="changeDays(option.value)">{{ option.label }}</button>
        </div>
        <el-button :icon="IconRefresh" :loading="loading" :disabled="loading" @click="load">{{ translate("刷新") }}</el-button>
      </div>
    </header>

    <section v-if="!enabled" class="setupBanner" aria-labelledby="overviewSetupTitle">
      <div class="setupText">
        <h2 id="overviewSetupTitle">{{ translate("多租户服务尚未开启") }}</h2>
        <p>{{ translate("按顺序完成系统配置、供应商与积分规则，再开启服务向用户开放创作入口。") }}</p>
      </div>
      <div class="setupActions">
        <router-link class="setupAction" :to="{ name: 'multiTenantConfiguration' }">{{ translate("系统配置") }}</router-link>
        <router-link class="setupAction" :to="{ name: 'multiTenantProviders' }">{{ translate("供应商管理") }}</router-link>
        <router-link class="setupAction" :to="{ name: 'multiTenantPointsConfig' }">{{ translate("积分规则") }}</router-link>
      </div>
    </section>

    <el-alert v-if="requestError" :title="requestError" type="error" :closable="false" showIcon />
    <el-skeleton v-if="loading && !snapshot" class="overviewSkeleton" :rows="8" animated />

    <template v-else-if="snapshot">
      <section class="kpiGrid" :aria-label="translate('核心经营指标')">
        <article class="kpiCard">
          <header class="kpiHeader">
            <span class="kpiIcon cashIcon"><icon-cash :size="18" aria-hidden="true" /></span>
            <span class="kpiLabel">{{ translate("现金入账") }}</span>
          </header>
          <div class="kpiDual">
            <p class="kpiValue">{{ fiatText("CNY", summary.cashRevenueCny) }}</p>
            <p class="kpiValue secondary">{{ fiatText("USD", summary.cashRevenueUsd) }}</p>
          </div>
          <p class="kpiHint">{{ cashHint }}</p>
        </article>

        <article class="kpiCard">
          <header class="kpiHeader">
            <span class="kpiIcon pointsIcon"><icon-coins :size="18" aria-hidden="true" /></span>
            <span class="kpiLabel">{{ translate("积分消耗与发放") }}</span>
          </header>
          <div class="kpiRows">
            <div class="kpiRow">
              <span class="kpiRowLabel">{{ translate("消耗") }}</span>
              <strong class="kpiSecondary">{{ pointsText(summary.pointsConsumed) }}<small>{{ unitName }}</small></strong>
            </div>
            <div class="kpiRow">
              <span class="kpiRowLabel">{{ translate("发放") }}</span>
              <strong class="kpiSecondary">{{ pointsText(issuedPoints) }}<small>{{ unitName }}</small></strong>
            </div>
          </div>
          <p class="kpiHint">{{ pointsHint }}</p>
        </article>

        <article class="kpiCard">
          <header class="kpiHeader">
            <span class="kpiIcon stockIcon"><icon-wallet :size="18" aria-hidden="true" /></span>
            <span class="kpiLabel">{{ translate("全平台存量积分") }}</span>
          </header>
          <div class="kpiRows">
            <div class="kpiRow">
              <span class="kpiRowLabel">{{ translate("可用") }}</span>
              <strong class="kpiSecondary">{{ pointsText(summary.totalAvailablePoints) }}<small>{{ unitName }}</small></strong>
            </div>
            <div class="kpiRow">
              <span class="kpiRowLabel">{{ translate("预占中") }}</span>
              <strong class="kpiSecondary">{{ pointsText(summary.totalReservedPoints) }}<small>{{ unitName }}</small></strong>
            </div>
          </div>
          <p class="kpiHint">{{ translate("全平台积分账户实时存量") }}</p>
        </article>

        <article class="kpiCard">
          <header class="kpiHeader">
            <span class="kpiIcon usersIcon"><icon-users-group :size="18" aria-hidden="true" /></span>
            <span class="kpiLabel">{{ translate("用户活跃度") }}</span>
          </header>
          <div class="kpiRows">
            <div class="kpiRow">
              <span class="kpiRowLabel">{{ translate("总账号") }}</span>
              <strong class="kpiSecondary">{{ numberText(summary.totalUsers) }}</strong>
            </div>
            <div class="kpiRow">
              <span class="kpiRowLabel">{{ translate("活跃") }}</span>
              <strong class="kpiSecondary">{{ numberText(summary.activeUsers) }}</strong>
            </div>
            <div class="kpiRow">
              <span class="kpiRowLabel">{{ translate("禁用") }}</span>
              <strong class="kpiSecondary">{{ numberText(summary.disabledUsers) }}</strong>
            </div>
          </div>
          <p class="kpiHint">{{ usersHint }}</p>
        </article>

        <article class="kpiCard costCard">
          <header class="kpiHeader">
            <span class="kpiIcon profitIcon"><icon-report-money :size="18" aria-hidden="true" /></span>
            <span class="kpiLabel">{{ translate("估算成本与参考毛利") }}</span>
          </header>
          <div v-if="costConfigured" class="costRows">
            <div class="costRow">
              <span>{{ translate("估算成本") }}</span>
              <strong>{{ fiatText("CNY", summary.estimatedCostCny) }} / {{ fiatText("USD", summary.estimatedCostUsd) }}</strong>
            </div>
            <div class="costRow">
              <span>{{ translate("参考毛利") }}</span>
              <strong :class="['profitValue', { negative: isNegative(summary.estimatedGrossProfitCny) }]">{{ fiatText("CNY", summary.estimatedGrossProfitCny) }}</strong>
            </div>
          </div>
          <p class="kpiHint">{{ costHint }}</p>
        </article>
      </section>

      <section class="panel trendPanel" aria-labelledby="overviewTrendTitle">
        <header class="panelHeader">
          <div>
            <h2 id="overviewTrendTitle">{{ translate("积分趋势") }}</h2>
            <p>{{ chartHint }}</p>
          </div>
          <div class="legend" aria-hidden="true">
            <span class="legendItem"><span class="legendDot consumedDot" />{{ translate("消耗") }}</span>
            <span class="legendItem"><span class="legendDot purchasedDot" />{{ translate("入账") }}</span>
          </div>
        </header>
        <div v-if="trendPoints.length" class="trendChart" :class="{ dense: days === 90 }">
          <div class="trendGrid">
            <div v-for="point in trendPoints" :key="point.date" class="trendDay" tabindex="0" :aria-label="point.aria">
              <div class="dayTooltip" role="tooltip">
                <span class="tooltipDate">{{ point.date }}</span>
                <span class="tooltipRow"><span class="legendDot consumedDot" />{{ translate("消耗") }} {{ point.consumedLabel }}</span>
                <span class="tooltipRow"><span class="legendDot purchasedDot" />{{ translate("入账") }} {{ point.purchasedLabel }}</span>
                <span class="tooltipRow muted">{{ translate("请求") }} {{ numberText(point.requests) }}</span>
              </div>
              <div class="bars">
                <span class="bar consumedBar" :style="{ height: point.consumedHeight }" />
                <span class="bar purchasedBar" :style="{ height: point.purchasedHeight }" />
              </div>
              <span class="dayLabel">{{ point.label }}</span>
            </div>
          </div>
        </div>
        <p v-else class="emptyText">{{ translate("暂无趋势数据") }}</p>
        <p class="generatedAt">{{ translate("数据更新时间") }}：{{ formatTime(snapshot.generatedAt) }}</p>
      </section>

      <div class="rankingGrid">
        <section class="panel rankingPanel" aria-labelledby="overviewModelsTitle">
          <header class="panelHeader">
            <div>
              <h2 id="overviewModelsTitle">{{ translate("模型消耗排行") }}</h2>
              <p>{{ periodRankHint }}</p>
            </div>
          </header>
          <table v-if="snapshot.topModels.length" class="rankingTable">
            <thead>
              <tr><th scope="col">{{ translate("模型") }}</th><th scope="col">{{ translate("请求") }}</th><th scope="col" class="alignEnd">{{ translate("消耗") }}</th></tr>
            </thead>
            <tbody>
              <tr v-for="(model, index) in snapshot.topModels" :key="`${model.label}-${index}`">
                <td class="rankName">
                  <span class="rankIndex">{{ index + 1 }}</span>
                  <span class="rankLabel">
                    <strong>{{ model.label }}</strong>
                    <span v-if="model.type" class="rankType">{{ model.type }}</span>
                  </span>
                </td>
                <td class="rankNumber">{{ numberText(model.requests) }}</td>
                <td class="rankNumber alignEnd">{{ modelAmount(model) }}</td>
              </tr>
            </tbody>
          </table>
          <p v-else class="emptyText">{{ translate("暂无模型消耗数据") }}</p>
        </section>

        <section class="panel rankingPanel" aria-labelledby="overviewUsersTitle">
          <header class="panelHeader">
            <div>
              <h2 id="overviewUsersTitle">{{ translate("用户消耗排行") }}</h2>
              <p>{{ periodRankHint }}</p>
            </div>
          </header>
          <table v-if="snapshot.topUsers.length" class="rankingTable">
            <thead>
              <tr><th scope="col">{{ translate("账号") }}</th><th scope="col">{{ translate("请求") }}</th><th scope="col" class="alignEnd">{{ translate("消耗") }}</th></tr>
            </thead>
            <tbody>
              <tr v-for="(user, index) in snapshot.topUsers" :key="user.userId">
                <td class="rankName">
                  <span class="rankIndex">{{ index + 1 }}</span>
                  <strong class="rankLabel">{{ user.userName || `${user.userId.slice(0, 8)}…` }}</strong>
                </td>
                <td class="rankNumber">{{ numberText(user.requests) }}</td>
                <td class="rankNumber alignEnd">{{ pointsText(user.pointsConsumed) }} {{ unitName }}</td>
              </tr>
            </tbody>
          </table>
          <p v-else class="emptyText">{{ translate("暂无用户消耗数据") }}</p>
        </section>
      </div>

      <section class="panel projectPanel" aria-labelledby="overviewProjectsTitle">
        <header class="panelHeader">
          <div>
            <h2 id="overviewProjectsTitle">{{ translate("Top 项目消耗排行") }}</h2>
            <p>{{ periodRankHint }}</p>
          </div>
        </header>
        <div v-if="topProjects.length" class="tableScroll">
          <table class="rankingTable">
            <thead>
              <tr><th scope="col">{{ translate("项目") }}</th><th scope="col">{{ translate("请求") }}</th><th scope="col" class="alignEnd">{{ translate("消耗") }}</th></tr>
            </thead>
            <tbody>
              <tr v-for="(project, index) in topProjects" :key="`${project.projectName}-${index}`">
                <td class="rankName">
                  <span class="rankIndex">{{ index + 1 }}</span>
                  <strong class="rankLabel">{{ project.projectName || translate("未命名项目") }}</strong>
                </td>
                <td class="rankNumber">{{ numberText(project.requests) }}</td>
                <td class="rankNumber alignEnd">{{ pointsText(project.pointsConsumed) }} {{ unitName }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="emptyText">{{ translate("暂无项目消耗数据") }}</p>
      </section>

      <section class="panel auditPanel" aria-labelledby="overviewAuditTitle">
        <header class="panelHeader">
          <div>
            <h2 id="overviewAuditTitle">{{ translate("最近管理员操作") }}</h2>
            <p>{{ translate("关键配置、充值与兑换码变更记录") }}</p>
          </div>
          <div class="panelLinks">
            <router-link class="panelLink" :to="{ name: 'multiTenantFinance' }">{{ translate("财务对账") }}</router-link>
            <router-link class="panelLink" :to="{ name: 'multiTenantRedemptionCodes' }">{{ translate("兑换码管理") }}</router-link>
          </div>
        </header>
        <ul v-if="snapshot.recentAudits.length" class="auditList">
          <li v-for="audit in snapshot.recentAudits" :key="audit.id" class="auditItem">
            <span class="auditAction">{{ auditActionLabel(audit.action) }}</span>
            <span class="auditSummary">{{ audit.summary }}</span>
            <span class="auditMeta">{{ actorText(audit) }} · {{ formatTime(audit.createdAt) }}</span>
          </li>
        </ul>
        <p v-else class="emptyText">{{ translate("暂无审计记录") }}</p>
      </section>
    </template>

    <section class="serviceSection" aria-labelledby="overviewServiceTitle">
      <div class="sectionHeading">
        <h2 id="overviewServiceTitle">{{ translate("多租户服务") }}</h2>
        <el-tag :type="enabled ? 'primary' : 'info'" effect="light" role="status">{{ enabled ? translate("已开启") : translate("未开启") }}</el-tag>
      </div>
      <p class="sectionDescription">{{ translate("开启后，用户登录后即可访问创作 Web。") }}</p>
      <router-link class="configurationLink" :to="{ name: 'multiTenantConfiguration' }">{{ translate("前往配置") }}</router-link>
    </section>

    <section class="accessSection" aria-labelledby="overviewAccessTitle">
      <h2 id="overviewAccessTitle">{{ translate("创作入口") }}</h2>
      <p class="sectionDescription">{{ translate("通过此地址登录或注册 hjtv。") }}</p>
      <code v-if="creationUrl" class="creationUrl" dir="ltr">{{ creationUrl }}</code>
    </section>

    <section class="dataSourceSection" aria-labelledby="overviewDataSourceTitle">
      <h2 id="overviewDataSourceTitle">{{ translate("持久化数据源") }}</h2>
      <p class="sectionDescription">{{ translate("账号、技能专家与模型路由配置实际保存的位置。") }}</p>
      <dl v-if="dataSource" class="scopeList">
        <div class="scopeRow">
          <dt>{{ translate("数据库") }}</dt>
          <dd class="dataSourceBadges">
            <el-tag :type="providerTagType" effect="light">{{ providerLabel }}</el-tag>
            <el-tag :type="dataSource.connected ? 'success' : 'info'" effect="light">{{ dataSource.connected ? translate("已连接") : translate("未连接") }}</el-tag>
          </dd>
        </div>
        <div v-if="dataSource.target" class="scopeRow">
          <dt>{{ translate("连接目标") }}</dt>
          <dd><code dir="ltr">{{ dataSource.target }}</code></dd>
        </div>
      </dl>
      <p v-else class="sectionDescription">{{ translate("暂未获取到数据源状态。") }}</p>
      <el-alert v-if="secretMissing" class="secretNotice" type="warning" showIcon :closable="false" :title="translate('MySQL 部署启用模型路由与供应商凭据加密前，请配置环境变量 TOONFLOW_MULTI_TENANT_SECRET（32 字节 Base64）')" />
    </section>

    <section class="accountSection" aria-labelledby="overviewAccountTitle">
      <h2 id="overviewAccountTitle">{{ translate("账号与数据") }}</h2>
      <dl class="scopeList">
        <div class="scopeRow">
          <dt>{{ translate("登录与注册") }}</dt>
          <dd>{{ translate("用户可注册独立账号，登录后进入创作 Web。") }}</dd>
        </div>
        <div class="scopeRow">
          <dt>{{ translate("项目与设置") }}</dt>
          <dd>{{ translate("普通账号的项目与设置彼此独立，超级管理员可访问原有项目。") }}</dd>
        </div>
      </dl>
    </section>
  </article>
</template>

<script setup lang="ts">
import { locale, t, translate } from "@toonflow/i18n/vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { IconCash, IconCoins, IconRefresh, IconReportMoney, IconUsersGroup, IconWallet } from "@tabler/icons-vue";
import { ElAlert, ElButton, ElSkeleton, ElTag } from "element-plus";
import type { AdminDataSourceState, AdminRequest, AuditLogSummary, CommercialDailyTrendPoint, CommercialOverviewSnapshot, CommercialOverviewSummary, CommercialTopModel } from "../types";
import { addDecimalAmounts, decimalMicros, formatAmount, formatPointsDisplay } from "../points";
import "element-plus/es/components/alert/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/skeleton/style/css";
import "element-plus/es/components/tag/style/css";

type RangeDays = 7 | 30 | 90;
const props = defineProps<{ enabled: boolean; saving: boolean; creationUrl: string; dataSource?: AdminDataSourceState; request: AdminRequest }>();
const emit = defineEmits<{ changeEnabled: [enabled: boolean]; openCreation: []; sessionExpired: [] }>();
const days = ref<RangeDays>(7);
const snapshot = ref<CommercialOverviewSnapshot | null>(null);
const loading = ref(true);
const requestError = ref("");
const timeFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}));
const rangeOptions: { value: RangeDays; label: string }[] = [
  { value: 7, label: translate("近 7 天") },
  { value: 30, label: translate("近 30 天") },
  { value: 90, label: translate("近 90 天") },
];
let controller: AbortController | undefined;

const providerLabel = computed(() => props.dataSource?.provider === "mysql" ? "MySQL" : props.dataSource?.provider === "sqlite" ? "SQLite" : translate("未配置"));
const providerTagType = computed<"success" | "primary" | "info">(() => props.dataSource?.provider === "mysql" ? "success" : props.dataSource?.provider === "sqlite" ? "primary" : "info");
const secretMissing = computed(() => !!props.dataSource?.secretRequired && !props.dataSource.secretConfigured);
const emptySummary: CommercialOverviewSummary = {
  totalUsers: 0, activeUsers: 0, disabledUsers: 0, totalAvailablePoints: "0", totalReservedPoints: "0",
  cashRevenueCny: "0", cashRevenueUsd: "0", pointsSold: "0", pointsBonus: "0", pointsRedeemed: "0", pointsConsumed: "0",
  estimatedCostCny: "0", estimatedCostUsd: "0", estimatedGrossProfitCny: "0",
};
const summary = computed(() => snapshot.value?.summary ?? emptySummary);
const topProjects = computed(() => snapshot.value?.topProjects ?? []);
const unitName = computed(() => snapshot.value?.pointsConfig.unitName.trim() || translate("积分"));
const pointsDecimals = computed(() => snapshot.value?.pointsConfig.displayDecimals ?? 2);
const issuedPoints = computed(() => {
  const first = addDecimalAmounts(summary.value.pointsSold || "0", summary.value.pointsBonus || "0");
  return first ? addDecimalAmounts(first, summary.value.pointsRedeemed || "0") || first : "0";
});
const cashHint = computed(() => t`近 ${days.value} 天充值账本累计`);
const pointsHint = computed(() => t`近 ${days.value} 天模型消耗与售出、赠分、兑换码入账`);
const chartHint = computed(() => t`近 ${days.value} 天每日积分消耗与入账`);
const periodRankHint = computed(() => t`近 ${days.value} 天累计`);
const usersHint = computed(() => props.enabled ? translate("普通账号活跃与禁用状态") : translate("服务未开启，仅展示历史数据"));
const costConfigured = computed(() => snapshot.value?.estimatedCostConfigured === true);
const costHint = computed(() => costConfigured.value
  ? translate("按模型成本价与当前汇率估算，仅供参考")
  : translate("当前时间窗内暂无上游成本快照，估算成本与毛利暂不可用"));

function formatTime(value: number) {
  const date = new Date(value);
  return value > 0 && Number.isFinite(date.getTime()) ? timeFormat.value.format(date) : translate("未记录");
}
function numberText(value: number) {
  return Number.isFinite(value) ? new Intl.NumberFormat(locale.value).format(value) : "0";
}
function pointsText(value: string) {
  try { return formatPointsDisplay(value || "0", pointsDecimals.value); }
  catch { return value || "0"; }
}
function fiatText(currency: "CNY" | "USD", value: string) {
  const symbol = currency === "CNY" ? "¥" : "$";
  const negative = isNegative(value);
  const absolute = negative ? value.trim().slice(1) : value;
  return `${negative ? "-" : ""}${symbol}${formatAmount(absolute || "0", locale.value, 2)}`;
}
function isNegative(value: string) {
  return (value || "").trim().startsWith("-");
}
function modelAmount(model: CommercialTopModel) {
  if (model.currency && model.currency !== "POINTS") return `${model.pointsConsumed} ${model.currency}`;
  return `${pointsText(model.pointsConsumed)} ${unitName.value}`;
}
function actorText(audit: AuditLogSummary) {
  if (audit.actorName) return audit.actorName;
  if (!audit.actorId) return translate("系统");
  return audit.actorId.length > 12 ? `${audit.actorId.slice(0, 8)}…` : audit.actorId;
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
function trendHeight(value: bigint, max: bigint) {
  if (max <= 0n || value <= 0n) return "0%";
  return `${Math.max(2, Number(value * 1000n / max) / 10)}%`;
}
const trendPoints = computed(() => {
  const points: CommercialDailyTrendPoint[] = snapshot.value?.dailyTrend ?? [];
  let max = 0n;
  for (const point of points) {
    for (const value of [point.pointsConsumed, point.pointsPurchased]) {
      const micros = decimalMicros(value);
      if (micros !== null && micros > max) max = micros;
    }
  }
  return points.map(point => {
    const consumed = decimalMicros(point.pointsConsumed) ?? 0n;
    const purchased = decimalMicros(point.pointsPurchased) ?? 0n;
    const consumedLabel = `${pointsText(point.pointsConsumed)} ${unitName.value}`;
    const purchasedLabel = `${pointsText(point.pointsPurchased)} ${unitName.value}`;
    return {
      date: point.date,
      label: point.date.length >= 10 ? point.date.slice(5) : point.date,
      consumedLabel,
      purchasedLabel,
      requests: point.requests,
      consumedHeight: trendHeight(consumed, max),
      purchasedHeight: trendHeight(purchased, max),
      aria: t`${point.date}：消耗 ${consumedLabel}，入账 ${purchasedLabel}，请求 ${point.requests} 次`,
    };
  });
});

async function load() {
  const request = new AbortController();
  controller?.abort();
  controller = request;
  loading.value = true;
  requestError.value = "";
  try {
    const result = await props.request<CommercialOverviewSnapshot>({
      method: "GET", url: "/api/multiTenant/analytics/overview", params: { days: days.value }, signal: request.signal,
    });
    if (!request.signal.aborted && controller === request) snapshot.value = result;
  } catch (cause) {
    if (request.signal.aborted || controller !== request) return;
    if ((cause as { status?: number } | null)?.status === 401) emit("sessionExpired");
    else requestError.value = cause instanceof Error ? cause.message : translate("读取经营看板失败，请重试");
  } finally {
    if (controller === request) { loading.value = false; controller = undefined; }
  }
}
function changeDays(value: RangeDays) {
  if (loading.value || days.value === value) return;
  days.value = value;
  void load();
}

onMounted(load);
onBeforeUnmount(() => controller?.abort());
</script>

<style lang="scss" scoped>
.overviewPage {
  display: grid;
  gap: 24px;
  width: 100%;
  min-width: 0;
  color: var(--el-text-color-primary);

  h1, h2, p, dl, dt, dd { margin: 0; }
  table { border-collapse: collapse; }
  :deep(.el-button + .el-button) { margin-left: 0; }

  .pageHeading {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px 24px;

    h1 { font-size: 26px; font-weight: 600; line-height: 1.4; letter-spacing: 0; }
    p { max-width: 72ch; margin-top: 6px; color: var(--el-text-color-regular); font-size: 14px; line-height: 1.7; }
    .headingActions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; .el-button { min-height: 36px; margin: 0; } }
  }
  .rangeSwitch {
    display: inline-flex;
    padding: 3px;
    gap: 2px;
    border: 1px solid var(--el-border-color-light);
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-lighter);

    .rangeButton {
      min-height: 30px;
      padding: 4px 12px;
      border: 0;
      border-radius: calc(var(--el-border-radius-base) - 2px);
      background: transparent;
      color: var(--el-text-color-regular);
      font: inherit;
      font-size: 13px;
      cursor: pointer;

      &:hover:not(:disabled) { color: var(--el-text-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
      &.active { background: var(--el-bg-color); color: var(--el-color-primary); font-weight: 600; box-shadow: var(--el-box-shadow-lighter); }
      &:disabled { cursor: default; opacity: 0.6; }
    }
  }
  .overviewSkeleton { padding: 16px 0; }

  .setupBanner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 16px 24px;
    padding: 22px 24px;
    border: 1px solid var(--el-color-warning-light-5);
    border-radius: 16px;
    background: color-mix(in srgb, var(--el-color-warning-light-9) 70%, var(--el-bg-color));

    .setupText {
      min-width: 0;

      h2 { font-size: 15px; font-weight: 600; line-height: 1.5; }
      p { margin-top: 4px; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
    }
    .setupActions { display: flex; flex-wrap: wrap; gap: 8px; }
    .setupAction {
      display: inline-flex;
      align-items: center;
      min-height: 32px;
      padding: 4px 12px;
      border: 1px solid var(--el-border-color);
      border-radius: var(--el-border-radius-round);
      background: var(--el-bg-color);
      color: var(--el-text-color-primary);
      font-size: 12px;
      font-weight: 500;
      text-decoration: none;

      &:hover { border-color: var(--el-color-primary-light-5); color: var(--el-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    }
  }

  .kpiGrid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 16px;
    min-width: 0;
  }
  .kpiCard {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    padding: 22px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;

    .kpiHeader { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .kpiIcon {
      display: inline-grid;
      place-items: center;
      flex-shrink: 0;
      width: 30px;
      height: 30px;
      border-radius: 9px;

      &.cashIcon { background: var(--el-color-success-light-9); color: var(--el-color-success); }
      &.pointsIcon { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
      &.stockIcon { background: var(--el-color-warning-light-9); color: var(--el-color-warning); }
      &.usersIcon { background: var(--el-color-info-light-9); color: var(--el-color-info); }
      &.profitIcon { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
    }
    .kpiLabel { min-width: 0; color: var(--el-text-color-regular); font-size: 13px; font-weight: 500; line-height: 1.5; overflow-wrap: anywhere; }
    .kpiDual { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; min-width: 0; }
    .kpiValue { font-size: 24px; font-weight: 600; line-height: 1.3; letter-spacing: 0; font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
      &.secondary { color: var(--el-text-color-regular); font-size: 16px; font-weight: 500; }
    }
    .kpiRows { display: grid; gap: 6px; min-width: 0; }
    .kpiRow { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; min-width: 0; }
    .kpiRowLabel { flex-shrink: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
    .kpiSecondary { min-width: 0; font-size: 15px; font-weight: 600; line-height: 1.5; font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
      small { margin-inline-start: 4px; color: var(--el-text-color-secondary); font-size: 11px; font-weight: 500; }
    }
    .kpiHint { margin-top: auto; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
  }
  .costCard {
    grid-column: 1 / -1;
    background: color-mix(in srgb, var(--el-color-primary-light-9) 55%, var(--el-bg-color));

    .costRows { display: flex; flex-wrap: wrap; gap: 8px 32px; }
    .costRow {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 4px 12px;
      min-width: 0;

      > span { color: var(--el-text-color-regular); font-size: 12px; }
      > strong { font-size: 18px; font-weight: 600; line-height: 1.4; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
      .profitValue { color: var(--el-color-success); }
      .profitValue.negative { color: var(--el-color-danger); }
    }
  }

  .panel {
    min-width: 0;
    padding: 24px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;
  }
  .panelHeader {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px 20px;
    margin-bottom: 18px;

    h2 { font-size: 15px; font-weight: 600; line-height: 1.5; }
    p { margin-top: 6px; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
  }
  .legend { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 14px; }
  .legendItem { display: inline-flex; align-items: center; gap: 6px; color: var(--el-text-color-regular); font-size: 12px; }
  .legendDot { display: inline-block; flex-shrink: 0; width: 8px; height: 8px; border-radius: 2px; }
  .consumedDot { background: var(--el-color-primary); }
  .purchasedDot { background: var(--el-color-success); }

  .trendChart {
    min-width: 0;
    padding-top: 0;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-gutter: stable;

    .trendGrid {
      display: flex;
      align-items: stretch;
      gap: 4px;
      min-width: 100%;
      padding-inline: 70px;
      box-sizing: border-box;
      // 三条极淡参考网格线，便于快速判断积分量级。
      background-image:
        linear-gradient(to top, transparent calc(25% - 1px), var(--el-border-color-extra-light) calc(25% - 1px), var(--el-border-color-extra-light) 25%, transparent 25%),
        linear-gradient(to top, transparent calc(50% - 1px), var(--el-border-color-extra-light) calc(50% - 1px), var(--el-border-color-extra-light) 50%, transparent 50%),
        linear-gradient(to top, transparent calc(75% - 1px), var(--el-border-color-extra-light) calc(75% - 1px), var(--el-border-color-extra-light) 75%, transparent 75%);
    }
    .trendDay {
      position: relative;
      display: flex;
      flex: 1 0 30px;
      flex-direction: column;
      min-width: 0;
      height: 196px;
      border-radius: 6px;
      outline: none;
      transition: background-color 120ms ease;

      &:hover, &:focus-visible { background: var(--el-fill-color-lighter); }
      &:hover .dayTooltip, &:focus-visible .dayTooltip { visibility: visible; opacity: 1; }
      &:focus-visible .bars { outline: 2px solid var(--el-color-primary); outline-offset: 3px; border-radius: 4px; }
      @media (prefers-reduced-motion: reduce) { transition: none; }
    }
    .bars { display: flex; flex: 1; align-items: flex-end; justify-content: center; gap: 3px; min-height: 0; }
    .bar { display: block; width: min(40%, 12px); min-height: 0; border-radius: 3px 3px 0 0; transition: height 160ms ease;
      @media (prefers-reduced-motion: reduce) { transition: none; }
    }
    .consumedBar { background: color-mix(in srgb, var(--el-color-primary) 78%, transparent); }
    .purchasedBar { background: color-mix(in srgb, var(--el-color-success) 72%, transparent); }
    .dayLabel { flex-shrink: 0; height: 18px; margin-top: 6px; color: var(--el-text-color-secondary); font-size: 10px; line-height: 18px; text-align: center; white-space: nowrap; }
    .dayTooltip {
      position: absolute;
      top: 0;
      left: 50%;
      z-index: 2;
      display: grid;
      gap: 3px;
      width: max-content;
      max-width: 220px;
      padding: 10px 12px;
      border: 1px solid var(--el-border-color-light);
      border-radius: var(--el-border-radius-base);
      background: var(--el-bg-color-overlay);
      box-shadow: var(--el-box-shadow-light);
      color: var(--el-text-color-primary);
      font-size: 12px;
      line-height: 1.5;
      font-variant-numeric: tabular-nums;
      visibility: hidden;
      opacity: 0;
      transform: translate(-50%, 4px);
      pointer-events: none;
      transition: opacity 120ms ease;

      .tooltipDate { color: var(--el-text-color-regular); font-weight: 600; }
      .tooltipRow { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
      .tooltipRow.muted { color: var(--el-text-color-secondary); }
    }
    &.dense {
      .trendDay { flex-basis: 16px; }
      .dayLabel { height: 38px; line-height: 1.2; writing-mode: vertical-rl; margin-inline: auto; }
    }
  }
  .generatedAt { margin-top: 12px; color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.5; text-align: end; }

  .rankingGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; min-width: 0; }
  .tableScroll { overflow-x: auto; }
  .projectPanel .rankingTable { min-width: 380px; }
  .rankingTable {
    width: 100%;
    font-size: 13px;
    line-height: 1.6;

    th, td { padding: 12px 10px; border-bottom: 1px solid var(--el-border-color-lighter); text-align: start; vertical-align: middle; }
    th { color: var(--el-text-color-secondary); font-size: 12px; font-weight: 500; white-space: nowrap; }
    tr:last-child td { border-bottom: 0; }
    .alignEnd { text-align: end; }
    .rankName { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .rankIndex { display: inline-grid; place-items: center; flex-shrink: 0; width: 20px; height: 20px; border-radius: 6px; background: var(--el-fill-color); color: var(--el-text-color-regular); font-size: 11px; font-weight: 600; }
    .rankLabel { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; strong { font-weight: 500; } }
    .rankType { color: var(--el-text-color-secondary); font-size: 11px; }
    .rankNumber { color: var(--el-text-color-regular); white-space: nowrap; font-variant-numeric: tabular-nums; }
  }

  .panelLinks { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 14px; }
  .panelLink { color: var(--el-color-primary); font-size: 12px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px;
    &:hover { color: var(--el-color-primary-light-3); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 3px; border-radius: 2px; }
  }
  .auditList { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
  .auditItem {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 12px;
    padding: 12px 0;
    border-bottom: 1px solid var(--el-border-color-lighter);

    &:last-child { border-bottom: 0; }
    .auditAction { flex-shrink: 0; padding: 1px 8px; border-radius: var(--el-border-radius-round); background: var(--el-fill-color); color: var(--el-text-color-regular); font-size: 11px; font-weight: 500; line-height: 1.7; }
    .auditSummary { flex: 1 1 220px; min-width: 0; font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
    .auditMeta { flex-shrink: 0; margin-inline-start: auto; color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.6; font-variant-numeric: tabular-nums; }
  }
  .emptyText { padding: 12px 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.7; }

  .serviceSection,
  .accessSection,
  .dataSourceSection,
  .accountSection {
    padding: 24px 0;
    border-bottom: 1px solid var(--el-border-color-lighter);

    h2 { font-size: 16px; font-weight: 600; line-height: 1.6; }
    .sectionDescription { max-width: 72ch; margin-top: 8px; color: var(--el-text-color-regular); font-size: 14px; line-height: 1.7; }
  }

  .serviceSection {
    .sectionHeading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; }

    .configurationLink {
      display: inline-flex;
      align-items: center;
      min-height: 36px;
      margin-top: 8px;
      border-radius: var(--el-border-radius-base);
      color: var(--el-color-primary);
      font-size: 14px;
      font-weight: 500;
      text-decoration: underline;
      text-underline-offset: 4px;

      &:hover { color: var(--el-color-primary-light-3); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 4px; }
    }
  }

  .accessSection {
    .creationUrl {
      display: block;
      padding: 14px 16px;
      margin-top: 16px;
      border-radius: var(--el-border-radius-base);
      background: var(--el-fill-color-light);
      color: var(--el-text-color-primary);
      font-family: var(--el-font-family-monospace, ui-monospace, monospace);
      font-size: 13px;
      line-height: 1.7;
      overflow-wrap: anywhere;
      user-select: all;
    }
  }

  .scopeList {
    display: grid;
    gap: 20px;
    margin-top: 20px;

    .scopeRow {
      display: grid;
      grid-template-columns: 140px minmax(0, 1fr);
      gap: 24px;
      font-size: 14px;
      line-height: 1.7;

      dt { font-weight: 500; }
      dd { max-width: 72ch; color: var(--el-text-color-regular); overflow-wrap: anywhere; }
      code { font-family: var(--el-font-family-monospace, ui-monospace, monospace); font-size: 13px; overflow-wrap: anywhere; user-select: all; }
      .dataSourceBadges { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    }
  }

  .dataSourceSection {
    .secretNotice {
      align-items: flex-start;
      margin-top: 18px;

      :deep(.el-alert__title) { line-height: 1.7; overflow-wrap: anywhere; }
    }
  }

  .accountSection { border-bottom: 0; }

  @media (max-width: 1100px) {
    .kpiGrid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .costCard { grid-column: 1 / -1; }
  }
  @media (max-width: 900px) {
    .rankingGrid { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 600px) {
    .pageHeading h1 { font-size: 24px; }
    .pageHeading .headingActions { width: 100%; justify-content: space-between; }
    .kpiGrid { grid-template-columns: minmax(0, 1fr); }
    .kpiCard, .panel { padding: 20px; }
    .trendChart .trendGrid { padding-inline: 55px; }
    .scopeList .scopeRow { grid-template-columns: minmax(0, 1fr); gap: 6px; }
    .auditItem .auditMeta { margin-inline-start: 0; }
  }
}
</style>
