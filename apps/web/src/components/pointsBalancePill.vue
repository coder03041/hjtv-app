<template>
  <button
    v-if="visible"
    class="pointsPill"
    :class="{ low: lowBalance, compact, collapsed }"
    type="button"
    :title="title"
    :aria-label="ariaLabel"
    :aria-busy="loading"
    @click="emit('openAccount')">
    <icon-coins class="pillIcon" :size="collapsed ? 15 : 14" aria-hidden="true" />
    <template v-if="!collapsed">
      <span class="pillValue">{{ compact ? miniValue : availableText }}</span>
      <template v-if="!compact">
        <span class="pillUnit">{{ unitName }}</span>
        <span v-if="lowBalance" class="lowLabel">{{ translate("余额偏低") }}</span>
      </template>
    </template>
    <span v-else class="pillMini">{{ miniValue }}</span>
    <span v-if="lowBalance" class="lowDot" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import { translate, t } from "@toonflow/i18n/vue";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { IconCoins } from "@tabler/icons-vue";
import { decimalToMicros, formatPointsDisplay } from "@toonflow/multi-tenant-user-web/points";
import type { PointsSnapshot } from "@toonflow/multi-tenant-user-web/types";
import http from "@/lib/http";
import { currentUser, publicWeb } from "@/stores/multiTenant";

const props = defineProps<{ collapsed?: boolean; compact?: boolean }>();
const emit = defineEmits<{ openAccount: [] }>();
const snapshot = ref<PointsSnapshot | null>(null);
const loading = ref(false);
const visible = computed(() => publicWeb.value && currentUser.value?.role === "user");
const unitName = computed(() => snapshot.value?.pointsConfig.unitName.trim() || translate("积分"));
const decimals = computed(() => snapshot.value?.pointsConfig.displayDecimals ?? 2);
const enterprise = computed(() => {
  const org = snapshot.value?.organization;
  return org && !org.disabled ? org : null;
});
const availableValue = computed(() => {
  const personal = snapshot.value?.pointsWallet.available ?? "0";
  const org = enterprise.value;
  if (!org) return personal;
  if (org.remainingQuota === null) return org.poolWallet.available;
  try {
    return decimalToMicros(org.remainingQuota) < decimalToMicros(org.poolWallet.available)
      ? org.remainingQuota
      : org.poolWallet.available;
  } catch {
    return org.poolWallet.available;
  }
});
function formatPoints(value: string) {
  try { return formatPointsDisplay(value || "0", decimals.value); }
  catch { return value || "0"; }
}
const availableText = computed(() => snapshot.value ? formatPoints(availableValue.value) : "—");
const lowBalance = computed(() => {
  if (!snapshot.value) return false;
  try { return decimalToMicros(availableValue.value || "0") < 100_000_000n; }
  catch { return false; }
});
const miniValue = computed(() => {
  if (!snapshot.value) return "—";
  const numeric = Number(availableText.value.replace(/,/g, ""));
  if (!Number.isFinite(numeric)) return availableText.value;
  if (numeric >= 1_000_000) return `${(numeric / 1_000_000).toFixed(1)}m`;
  if (numeric >= 1_000) return `${(numeric / 1_000).toFixed(1)}k`;
  return String(Math.round(numeric));
});
const organizationDisabled = computed(() => snapshot.value?.organization?.disabled === true);
const disabledNote = computed(() => translate("所属企业已停用，当前显示个人积分"));
function withDisabledNote(text: string) {
  return organizationDisabled.value ? `${text}，${disabledNote.value}` : text;
}
const title = computed(() => {
  const org = enterprise.value;
  if (org) {
    const pool = t`企业池可用 ${formatPoints(org.poolWallet.available)} ${unitName.value}`;
    const quota = org.remainingQuota === null ? "" : t` · 个人剩余配额 ${formatPoints(org.remainingQuota)}`;
    const base = t`企业：${org.name} · ${pool}${quota}`;
    return withDisabledNote(lowBalance.value ? t`${base}，余额偏低，点击查看或充值` : t`${base}，点击查看`);
  }
  return withDisabledNote(lowBalance.value
    ? t`${unitName.value}余额 ${availableText.value}，余额偏低，点击查看或充值`
    : t`${unitName.value}余额 ${availableText.value}，点击查看`);
});
const ariaLabel = computed(() => title.value);
const refreshInterval = 30_000;
let controller: AbortController | undefined;
let lastLoadedAt = 0;
let disposed = false;

async function load() {
  if (disposed || !visible.value) return;
  controller?.abort();
  const request = new AbortController();
  controller = request;
  loading.value = true;
  try {
    const result = await http<PointsSnapshot>({ method: "GET", url: "/api/multiTenant/user/balance", signal: request.signal });
    if (!disposed && !request.signal.aborted && controller === request) snapshot.value = result;
  } catch {
    // 积分胶囊是辅助信息，读取失败时保留上一次的结果，不打断主流程。
  } finally {
    if (controller === request) {
      loading.value = false;
      controller = undefined;
      lastLoadedAt = Date.now();
    }
  }
}
function refreshThrottled() {
  if (!visible.value || document.hidden) return;
  if (Date.now() - lastLoadedAt < refreshInterval) return;
  void load();
}
function refreshImmediately() {
  if (!visible.value) return;
  void load();
}
function handleVisibilityChange() {
  if (!document.hidden) refreshThrottled();
}

watch([visible, currentUser], () => {
  controller?.abort();
  controller = undefined;
  snapshot.value = null;
  lastLoadedAt = 0;
  void load();
}, { immediate: true });

onMounted(() => {
  window.addEventListener("focus", refreshThrottled);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("toonflow:balance-updated", refreshImmediately);
});
onBeforeUnmount(() => {
  disposed = true;
  controller?.abort();
  window.removeEventListener("focus", refreshThrottled);
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  window.removeEventListener("toonflow:balance-updated", refreshImmediately);
});
</script>

<style lang="scss" scoped>
.pointsPill {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  min-height: 34px;
  padding: 5px 12px;
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: var(--el-border-radius-round);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  max-width: 100%;
  white-space: nowrap;
  cursor: pointer;
  box-sizing: border-box;
  align-self: center;
  transition: background-color 140ms ease, border-color 140ms ease;

  &:hover { background: var(--el-color-primary-light-8); }
  &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { transition: none; }

  .pillIcon { flex-shrink: 0; }
  .pillValue {
    display: inline-block;
    min-width: 0;
    max-width: 14ch;
    overflow: hidden;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .pillUnit {
    display: inline-block;
    min-width: 0;
    max-width: 8ch;
    overflow: hidden;
    color: var(--el-color-primary);
    font-size: 11px;
    font-weight: 500;
    opacity: 0.85;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .lowLabel { padding-inline-start: 2px; color: var(--el-color-warning-dark-2); font-size: 11px; font-weight: 600; white-space: nowrap; }

  &.low {
    border-color: var(--el-color-warning-light-5);
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning-dark-2);

    .pillUnit { color: var(--el-color-warning-dark-2); }
    .pillIcon { color: var(--el-color-warning); }
  }
  .lowDot { flex-shrink: 0; width: 6px; height: 6px; border-radius: 50%; background: var(--el-color-warning); }

  &.compact { height: 28px; min-height: 28px; padding: 3px 10px; font-size: 12px; gap: 5px; }
  &.collapsed {
    flex-direction: column;
    gap: 1px;
    width: 42px;
    height: 42px;
    padding: 0;
    border-radius: var(--el-border-radius-base);

    .pillMini { font-size: 11px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums; }
    .lowDot { position: absolute; top: 5px; right: 5px; }
  }
}
</style>
