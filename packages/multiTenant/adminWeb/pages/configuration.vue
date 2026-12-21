<template>
  <article class="configurationPage">
    <header class="pageHeading">
      <h1>{{ translate("系统配置") }}</h1>
      <p>{{ translate("管理当前服务的访问方式与创作入口。") }}</p>
    </header>

    <section class="serviceSection" aria-labelledby="configurationServiceTitle">
      <h2 id="configurationServiceTitle">{{ translate("多租户服务") }}</h2>
      <div class="settingRow" :aria-busy="saving">
        <div class="settingText">
          <label for="configurationMultiTenantEnabled">{{ translate("开启多租户") }}</label>
          <p id="configurationEnabledDescription">{{ translate("开启后，用户登录后即可访问创作 Web。") }}</p>
        </div>
        <el-switch id="configurationMultiTenantEnabled" :modelValue="enabled" :loading="saving" :disabled="saving || registrationSaving" :aria-label="translate('开启多租户')" aria-describedby="configurationEnabledDescription" @change="changeEnabled" />
      </div>
      <p class="preservationNote">{{ translate("关闭服务不会删除账号、项目或设置。") }}</p>
      <div class="settingRow" :aria-busy="registrationSaving">
        <div class="settingText">
          <label for="configurationRegistrationEnabled">{{ translate("允许注册") }}</label>
          <p id="configurationRegistrationDescription">{{ translate("关闭后，新用户需由管理员创建账号，已有账号仍可登录。") }}</p>
        </div>
        <el-switch id="configurationRegistrationEnabled" :modelValue="registrationEnabled" :loading="registrationSaving" :disabled="saving || registrationSaving" :aria-label="translate('允许注册')" aria-describedby="configurationRegistrationDescription" @change="changeRegistration" />
      </div>
    </section>

    <section class="accessSection" aria-labelledby="configurationAccessTitle">
      <h2 id="configurationAccessTitle">{{ translate("创作入口") }}</h2>
      <dl class="accessList">
        <div class="accessRow">
          <dt>{{ translate("访问端口") }}</dt>
          <dd><code>{{ accessPort }}</code></dd>
        </div>
        <div v-if="creationUrl" class="accessRow">
          <dt>{{ translate("连接地址") }}</dt>
          <dd><code dir="ltr">{{ creationUrl }}</code></dd>
        </div>
      </dl>
    </section>

    <section v-if="dataSource" class="dataSourceSection" aria-labelledby="configurationDataSourceTitle">
      <h2 id="configurationDataSourceTitle">{{ translate("数据源状态") }}</h2>
      <dl class="accessList">
        <div class="accessRow">
          <dt>{{ translate("数据库") }}</dt>
          <dd class="dataSourceValue">
            <el-tag :type="providerTagType" effect="light">{{ providerLabel }}</el-tag>
            <el-tag :type="dataSource.connected ? 'success' : 'info'" effect="light">{{ dataSource.connected ? translate("已连接") : translate("未连接") }}</el-tag>
          </dd>
        </div>
        <div class="accessRow">
          <dt>{{ translate("连接目标") }}</dt>
          <dd><code dir="ltr">{{ dataSource.target || translate("未配置") }}</code></dd>
        </div>
        <div v-if="dataSource.secretRequired" class="accessRow">
          <dt>{{ translate("加密密钥") }}</dt>
          <dd class="dataSourceValue">
            <el-tag :type="dataSource.secretConfigured ? 'success' : 'warning'" effect="light">{{ dataSource.secretConfigured ? translate("已配置") : translate("未配置") }}</el-tag>
          </dd>
        </div>
      </dl>
      <el-alert v-if="secretMissing" class="secretNotice" type="warning" showIcon :closable="false" :title="translate('MySQL 部署启用模型路由与供应商凭据加密前，请配置环境变量 TOONFLOW_MULTI_TENANT_SECRET（32 字节 Base64）')" />
    </section>

    <section class="healthSection" aria-labelledby="configurationHealthTitle" :aria-busy="healthLoading">
      <header class="healthHeader">
        <div class="healthHeading">
          <h2 id="configurationHealthTitle">{{ translate("生产运维自检") }}</h2>
          <p>{{ translate("部署到 Docker、Nginx 或 K8s 后，可在此确认服务进程、数据库与密钥的就绪状态。") }}</p>
        </div>
        <el-button :icon="IconRefresh" :loading="healthLoading" :disabled="healthLoading" @click="loadHealth">{{ translate("重新检测") }}</el-button>
      </header>

      <el-alert v-if="healthError" class="healthNotice" type="error" showIcon :closable="false" :title="healthError" />

      <ul class="healthList">
        <li class="healthItem">
          <div class="healthText">
            <span class="healthLabel">{{ translate("服务进程与运行时长") }}</span>
            <p class="healthHint">{{ uptimeHint }}</p>
          </div>
          <el-tag class="healthBadge" :type="serviceBadge.type" effect="light" role="status">{{ serviceBadge.label }}</el-tag>
        </li>

        <li v-if="health?.appEnv" class="healthItem">
          <div class="healthText">
            <span class="healthLabel">{{ translate("运行环境与渠道模式") }}</span>
            <p class="healthHint">{{ runtimeEnvHint }}</p>
          </div>
          <el-tag class="healthBadge" :type="runtimeEnvBadge.type" effect="light" role="status">{{ runtimeEnvBadge.label }}</el-tag>
        </li>

        <li class="healthItem">
          <div class="healthText">
            <span class="healthLabel">{{ translate("数据库健康探活") }}</span>
            <p class="healthHint">{{ databaseHint }}</p>
          </div>
          <el-tag class="healthBadge" :type="databaseBadge.type" effect="light" role="status">{{ databaseBadge.label }}</el-tag>
        </li>

        <li class="healthItem">
          <div class="healthText">
            <span class="healthLabel">{{ translate("加密密钥就绪状态") }}</span>
            <p class="healthHint">{{ secretHint }}</p>
            <div v-if="health && !health.secretReady" class="healthCommand">
              <span class="commandLabel">{{ translate("生成 32 字节 Base64 密钥") }}</span>
              <div class="commandRow">
                <code dir="ltr">{{ secretCommand }}</code>
                <el-button text :icon="IconCopy" :aria-label="translate('复制密钥生成命令')" :title="translate('复制密钥生成命令')" @click="copySecretCommand">{{ translate("复制") }}</el-button>
              </div>
            </div>
          </div>
          <el-tag class="healthBadge" :type="secretBadge.type" effect="light" role="status">{{ secretBadge.label }}</el-tag>
        </li>

        <li class="healthItem">
          <div class="healthText">
            <span class="healthLabel">{{ translate("健康探针端点") }}</span>
            <p class="healthHint">{{ translate("供 Docker、Nginx 或 K8s 定期探测服务可用性。") }}</p>
            <div class="commandRow">
              <code dir="ltr">{{ healthEndpoint }}</code>
              <el-button text :icon="IconCopy" :aria-label="translate('复制健康探针地址')" :title="translate('复制健康探针地址')" @click="copyHealthEndpoint">{{ translate("复制") }}</el-button>
            </div>
          </div>
          <el-tag class="healthBadge" :type="probeBadge.type" effect="light" role="status">{{ probeBadge.label }}</el-tag>
        </li>
      </ul>
    </section>
  </article>
</template>

<script setup lang="ts">
import { t, translate } from "@toonflow/i18n/vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { IconCopy, IconRefresh } from "@tabler/icons-vue";
import { ElAlert, ElButton, ElMessage, ElSwitch, ElTag } from "element-plus";
import type { AdminDataSourceState, AdminRequest, ServiceHealthSnapshot } from "../types";
import "element-plus/es/components/alert/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/message/style/css";
import "element-plus/es/components/switch/style/css";
import "element-plus/es/components/tag/style/css";

type HealthBadgeState = { label: string; type: "success" | "warning" | "danger" | "info" };

const props = defineProps<{ enabled: boolean; saving: boolean; registrationEnabled: boolean; registrationSaving: boolean; creationUrl: string; request: AdminRequest; dataSource?: AdminDataSourceState }>();
const emit = defineEmits<{ changeEnabled: [enabled: boolean]; changeRegistration: [enabled: boolean]; openCreation: [] }>();
const accessPort = computed(() => {
  try {
    const url = new URL(props.creationUrl);
    return url.port || (url.protocol === "https:" ? "443" : "80");
  } catch { return "10888"; }
});
const providerLabel = computed(() => props.dataSource?.provider === "mysql" ? "MySQL" : props.dataSource?.provider === "sqlite" ? "SQLite" : translate("未配置"));
const providerTagType = computed<"success" | "primary" | "info">(() => props.dataSource?.provider === "mysql" ? "success" : props.dataSource?.provider === "sqlite" ? "primary" : "info");
const secretMissing = computed(() => !!props.dataSource?.secretRequired && !props.dataSource.secretConfigured);
const healthEndpoint = "/api/health";
const secretCommand = "openssl rand -base64 32";
const health = ref<ServiceHealthSnapshot | null>(null);
const healthLoading = ref(true);
const healthError = ref("");
let healthController: AbortController | undefined;

const serviceBadge = computed<HealthBadgeState>(() => {
  if (!health.value) return healthLoading.value ? { label: translate("检测中"), type: "info" } : { label: translate("不可用"), type: "danger" };
  return health.value.status === "ok" ? { label: translate("在线"), type: "success" } : { label: translate("降级"), type: "warning" };
});
const runtimeEnvBadge = computed<HealthBadgeState>(() => {
  const env = health.value?.appEnv;
  if (env === "production") return { label: translate("正式环境"), type: "success" };
  if (env === "test") return { label: translate("测试环境"), type: "warning" };
  return { label: translate("开发环境"), type: "info" };
});
const runtimeEnvHint = computed(() => {
  const mode = health.value?.channelMode === "remote"
    ? translate("渠道服务：远端地址（HJTV_API_BASE_URL 或正式默认）")
    : translate("渠道服务：本机调试模式（不请求未上线公网接口）");
  return `${health.value?.appEnv ?? "development"} · ${mode}`;
});
const databaseBadge = computed<HealthBadgeState>(() => {
  if (!health.value) return healthLoading.value ? { label: translate("检测中"), type: "info" } : { label: translate("探测失败"), type: "danger" };
  if (health.value.database === "ok") return { label: translate("正常"), type: "success" };
  if (health.value.database === "unconfigured") return { label: translate("未配置"), type: "warning" };
  return { label: translate("连接异常"), type: "danger" };
});
const secretBadge = computed<HealthBadgeState>(() => {
  if (!health.value) return healthLoading.value ? { label: translate("检测中"), type: "info" } : { label: translate("探测失败"), type: "danger" };
  return health.value.secretReady ? { label: translate("已就绪"), type: "success" } : { label: translate("待配置"), type: "warning" };
});
const probeBadge = computed<HealthBadgeState>(() => {
  if (health.value) return { label: translate("可访问"), type: "success" };
  if (healthLoading.value) return { label: translate("检测中"), type: "info" };
  return healthError.value ? { label: translate("不可访问"), type: "danger" } : { label: translate("待确认"), type: "warning" };
});
const uptimeHint = computed(() => {
  if (!health.value) return healthLoading.value ? translate("正在读取服务状态") : translate("暂时无法读取服务状态");
  return t`已持续运行 ${formatUptime(health.value.uptimeSec)}`;
});
const databaseHint = computed(() => {
  if (!health.value) return healthLoading.value ? translate("正在探测数据库连接") : translate("暂时无法读取数据库状态");
  if (health.value.database === "ok") return translate("账号、配置与账本数据可正常读写。");
  if (health.value.database === "unconfigured") return translate("尚未配置数据库连接，启用多租户前需完成初始化。");
  return translate("数据库连接失败，请检查连接目标、凭据与网络。");
});
const secretHint = computed(() => {
  if (!health.value) return healthLoading.value ? translate("正在读取密钥状态") : translate("暂时无法读取密钥状态");
  if (health.value.secretReady) return translate("密钥已就绪，供应商凭据可安全加密存储。");
  return translate("需在部署环境配置 TOONFLOW_MULTI_TENANT_SECRET，值为 32 字节 Base64 密钥。");
});

function formatUptime(totalSec: number) {
  const seconds = Number.isFinite(totalSec) && totalSec > 0 ? Math.floor(totalSec) : 0;
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return t`${days} 天 ${hours} 小时`;
  if (hours > 0) return t`${hours} 小时 ${minutes} 分钟`;
  if (minutes > 0) return t`${minutes} 分钟`;
  return t`${seconds} 秒`;
}

function isHealthSnapshot(value: unknown): value is ServiceHealthSnapshot {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (record.status === "ok" || record.status === "degraded")
    && typeof record.uptimeSec === "number"
    && typeof record.multiTenantEnabled === "boolean"
    && (record.database === "ok" || record.database === "unconfigured" || record.database === "unavailable")
    && typeof record.secretReady === "boolean";
}

async function loadHealth() {
  const request = new AbortController();
  healthController?.abort();
  healthController = request;
  healthLoading.value = true;
  healthError.value = "";
  try {
    const response = await fetch(healthEndpoint, { method: "GET", credentials: "same-origin", signal: request.signal });
    const body = await response.json().catch(() => null) as { data?: unknown; message?: string } | null;
    if (request.signal.aborted || healthController !== request) return;
    if (body && isHealthSnapshot(body.data)) {
      health.value = body.data;
      if (!response.ok) healthError.value = body.message || translate("数据源不可用，服务当前处于降级状态");
      return;
    }
    throw new Error(body?.message || translate("健康探针响应无效"));
  } catch (cause) {
    if (request.signal.aborted || healthController !== request) return;
    health.value = null;
    healthError.value = cause instanceof Error ? cause.message : translate("健康探针暂不可用，系统配置仍可正常保存");
  } finally {
    if (healthController === request) { healthLoading.value = false; healthController = undefined; }
  }
}

async function copyText(text: string, successMessage: string) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(successMessage);
  } catch {
    ElMessage.error(translate("复制失败，请手动选择文本复制"));
  }
}

function copySecretCommand() {
  void copyText(secretCommand, translate("已复制密钥生成命令"));
}

function copyHealthEndpoint() {
  void copyText(healthEndpoint, translate("已复制健康探针地址"));
}

function changeEnabled(value: boolean | string | number) {
  if (!props.saving && !props.registrationSaving && typeof value === "boolean" && value !== props.enabled) emit("changeEnabled", value);
}

function changeRegistration(value: boolean | string | number) {
  if (!props.saving && !props.registrationSaving && typeof value === "boolean" && value !== props.registrationEnabled) emit("changeRegistration", value);
}

onMounted(loadHealth);
onBeforeUnmount(() => healthController?.abort());
</script>

<style lang="scss" scoped>
.configurationPage {
  display: grid;
  gap: 24px;
  width: 100%;
  min-width: 0;
  color: var(--el-text-color-primary);

  h1, h2, p, dl, dd { margin: 0; }
  :deep(.el-button + .el-button) { margin-left: 0; }

  .pageHeading {
    h1 { font-size: 26px; font-weight: 600; line-height: 1.4; letter-spacing: 0; }
    p { margin-top: 6px; color: var(--el-text-color-regular); font-size: 14px; line-height: 1.7; }
  }

  .serviceSection,
  .accessSection,
  .dataSourceSection {
    padding: 24px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;

    h2 { font-size: 16px; font-weight: 600; line-height: 1.6; }
  }

  .serviceSection {
    .settingRow {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
      padding: 22px 0 10px;

      .settingText {
        min-width: 0;

        label { font-size: 14px; font-weight: 500; line-height: 1.6; overflow-wrap: anywhere; }
        p { max-width: 72ch; margin-top: 6px; color: var(--el-text-color-regular); font-size: 14px; line-height: 1.7; }
      }

      .el-switch { flex-shrink: 0; }
    }

    .preservationNote { max-width: 72ch; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.7; }
  }

  .accessSection,
  .dataSourceSection {
    .accessList {
      margin-top: 12px;

      .accessRow {
        display: grid;
        grid-template-columns: 140px minmax(0, 1fr);
        gap: 24px;
        padding: 16px 0;
        border-bottom: 1px solid var(--el-border-color-lighter);
        font-size: 14px;
        line-height: 1.7;

        &:last-child { border-bottom: 0; }
        dt { font-weight: 500; }
        dd { min-width: 0; }
        code { font-family: var(--el-font-family-monospace, ui-monospace, monospace); font-size: 13px; overflow-wrap: anywhere; user-select: all; }
        .dataSourceValue { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      }
    }
  }

  .dataSourceSection {
    .secretNotice {
      align-items: flex-start;
      margin-top: 16px;

      :deep(.el-alert__title) { line-height: 1.7; overflow-wrap: anywhere; }
    }
  }

  .healthSection {
    padding: 24px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;

    .healthHeader {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px 24px;

      .healthHeading { min-width: 0; }
      h2 { font-size: 16px; font-weight: 600; line-height: 1.6; }
      p { max-width: 72ch; margin-top: 6px; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.7; }
      .el-button { flex-shrink: 0; min-height: 36px; margin: 0; }
    }

    .healthNotice {
      align-items: flex-start;
      margin-top: 18px;

      :deep(.el-alert__title) { line-height: 1.7; overflow-wrap: anywhere; }
    }

    .healthList {
      margin: 12px 0 0;
      padding: 0;
      list-style: none;
    }

    .healthItem {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px 16px;
      padding: 18px 0;
      border-bottom: 1px solid var(--el-border-color-lighter);

      &:last-child { padding-bottom: 0; border-bottom: 0; }

      .healthText { display: grid; flex: 1 1 240px; gap: 4px; min-width: 0; }
      .healthLabel { font-size: 14px; font-weight: 500; line-height: 1.6; overflow-wrap: anywhere; }
      .healthHint { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
      .healthBadge { flex-shrink: 0; }
    }

    .healthCommand {
      display: grid;
      gap: 6px;
      margin-top: 4px;
      min-width: 0;

      .commandLabel { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
    }

    .commandRow {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      min-width: 0;

      code {
        padding: 2px 8px;
        border-radius: var(--el-border-radius-base);
        background: var(--el-fill-color-light);
        font-family: var(--el-font-family-monospace, ui-monospace, monospace);
        font-size: 12px;
        line-height: 1.8;
        overflow-wrap: anywhere;
        user-select: all;
      }

      .el-button { flex-shrink: 0; min-height: 28px; margin: 0; padding-inline: 8px; }
    }
  }

  @media (max-width: 600px) {
    .pageHeading h1 { font-size: 24px; }
    .serviceSection .settingRow { gap: 20px; }
    .accessSection .accessList .accessRow,
    .dataSourceSection .accessList .accessRow { grid-template-columns: minmax(0, 1fr); gap: 6px; }
    .serviceSection, .accessSection, .dataSourceSection, .healthSection { padding: 20px; }
  }
}
</style>
