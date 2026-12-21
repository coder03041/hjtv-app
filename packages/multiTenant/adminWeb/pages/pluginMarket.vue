<template>
  <article class="pluginMarketPage">
    <header class="pageHeading">
      <div>
        <h1>{{ translate("私有插件广场") }}</h1>
        <p>{{ translate("托管企业私有插件到腾讯云 COS，统一管理上架状态、版本与元数据，供客户端企业私有广场安装。") }}</p>
      </div>
      <el-button type="primary" :icon="IconCloudUpload" :disabled="busy || !cosConfigured" :title="cosConfigured ? translate('上传并发布插件') : translate('请先配置腾讯云 COS 环境变量')" @click="openPublish">{{ translate("上传并发布插件") }}</el-button>
    </header>

    <section class="cosCard" aria-labelledby="cosStatusTitle">
      <header class="cardHeader">
        <div class="cardTitle">
          <h2 id="cosStatusTitle">{{ translate("腾讯云 COS 托管状态") }}</h2>
          <el-tag v-if="cosStatus" :type="cosStatus.configured ? 'success' : 'info'" size="small">{{ cosStatus.configured ? translate("已配置") : translate("未配置") }}</el-tag>
        </div>
        <el-button :icon="IconActivity" :loading="probing" :disabled="probing || !cosStatus?.configured" @click="probeCos">{{ translate("检测连通性") }}</el-button>
      </header>

      <el-skeleton v-if="cosLoading" :rows="3" animated aria-busy="true" />
      <template v-else-if="cosStatus">
        <dl class="statusGrid">
          <div><dt>{{ translate("存储桶 Bucket") }}</dt><dd dir="ltr">{{ cosStatus.bucket || translate("未配置") }}</dd></div>
          <div><dt>{{ translate("地域 Region") }}</dt><dd dir="ltr">{{ cosStatus.region || translate("未配置") }}</dd></div>
          <div><dt>{{ translate("对象前缀 Prefix") }}</dt><dd dir="ltr">{{ cosStatus.prefix || "/" }}</dd></div>
          <div><dt>{{ translate("自定义域名") }}</dt><dd dir="ltr">{{ cosStatus.customDomain || translate("未配置") }}</dd></div>
          <div><dt>{{ translate("预签名有效期") }}</dt><dd>{{ cosStatus.signedUrlTtlSeconds ? `${cosStatus.signedUrlTtlSeconds} ${translate("秒")}` : translate("未配置") }}</dd></div>
        </dl>

        <el-alert v-if="!cosStatus.configured" class="cosAlert" type="warning" :closable="false" showIcon :title="translate('腾讯云 COS 尚未配置，无法上传和发布插件。')">
          <div class="cosGuide">
            <p>{{ translate("请在服务端 .env 中补齐以下环境变量，然后重启服务：") }}</p>
            <ul v-if="cosStatus.missingEnvVars?.length" class="envList">
              <li v-for="name in (cosStatus.missingEnvVars ?? [])" :key="name"><code>{{ name }}</code></li>
            </ul>
            <p v-else>{{ translate("请检查服务端 COS 相关环境变量是否完整。") }}</p>
            <pre class="envSample" dir="ltr">{{ envSample }}</pre>
            <p class="safetyNote">{{ translate("安全说明：下架插件仅修改数据库中的状态，不会删除线上 COS 文件；本页面也不会展示任何真实密钥。") }}</p>
          </div>
        </el-alert>

        <el-alert
          v-else-if="cosError"
          class="cosAlert"
          type="error"
          :closable="false"
          showIcon
          :title="cosError" />

        <el-alert
          v-else-if="probeResult"
          class="cosAlert"
          :type="probeResult.ok ? 'success' : 'error'"
          :closable="false"
          showIcon
          :title="probeResult.message || (probeResult.ok ? translate('COS 连通性正常') : translate('COS 连通性异常'))">
          <p class="probeMeta">
            <span>{{ translate("HTTP 状态码") }}：{{ probeResult.statusCode ?? "—" }}</span>
            <span>{{ translate("耗时") }}：{{ probeResult.latencyMs }} ms</span>
          </p>
        </el-alert>
      </template>
      <el-alert v-else class="cosAlert" :title="cosError || translate('读取 COS 配置状态失败')" type="error" :closable="false" showIcon />
    </section>

    <div class="filterBar">
      <el-form class="filterForm" labelPosition="top" :disabled="busy" @submit.prevent="applyFilters">
        <el-form-item class="typeField" :label="translate('类型')" for="marketTypeFilter">
          <el-select id="marketTypeFilter" v-model="typeFilter" @change="applyFilters">
            <el-option value="all" :label="translate('全部')" />
            <el-option value="skill" :label="translate('技能')" />
            <el-option value="node" :label="translate('节点')" />
            <el-option value="tool" :label="translate('工具')" />
            <el-option value="ext" :label="translate('扩展')" />
          </el-select>
        </el-form-item>
        <el-form-item class="stateField" :label="translate('状态')" for="marketStateFilter">
          <el-select id="marketStateFilter" v-model="stateFilter" @change="applyFilters">
            <el-option value="all" :label="translate('全部')" />
            <el-option value="published" :label="translate('已上架')" />
            <el-option value="offline" :label="translate('已下架')" />
          </el-select>
        </el-form-item>
        <el-form-item class="searchField" :label="translate('搜索')" for="marketKeyword">
          <el-input id="marketKeyword" v-model="searchInput" :prefixIcon="IconSearch" :maxlength="80" clearable autocomplete="off" :placeholder="translate('名称、标识或发布方')" @clear="applyFilters" />
        </el-form-item>
        <div class="filterActions">
          <el-button nativeType="submit" :disabled="listLoading">{{ translate("查询") }}</el-button>
          <el-button :icon="IconRefresh" :loading="listLoading" :disabled="busy" @click="loadList(page)">{{ translate("刷新") }}</el-button>
        </div>
      </el-form>
    </div>

    <el-alert v-if="listError" class="listError" :title="listError" type="error" :closable="false" showIcon />

    <div class="tableScroll" :aria-busy="listLoading">
      <el-table v-loading="listLoading" :data="items" :emptyText="listError ? translate('读取私有插件列表失败') : translate('暂无私有插件')">
        <el-table-column :label="translate('插件')" minWidth="240">
          <template #default="{ row }">
            <div class="pluginIdentity">
              <span class="pluginCover">
                <img v-if="(row as PrivateMarketPluginItem).coverUrl" :src="(row as PrivateMarketPluginItem).coverUrl" alt="" loading="lazy" referrerpolicy="no-referrer" />
                <icon-packages v-else :size="20" aria-hidden="true" />
              </span>
              <div class="pluginText">
                <div class="pluginNameLine">
                  <strong>{{ (row as PrivateMarketPluginItem).name }}</strong>
                  <el-tag :type="typeTagType((row as PrivateMarketPluginItem).type)" size="small" effect="plain">{{ typeLabel((row as PrivateMarketPluginItem).type) }}</el-tag>
                </div>
                <span class="pluginIdentifier" dir="ltr">{{ (row as PrivateMarketPluginItem).identifier }}</span>
                <span v-if="(row as PrivateMarketPluginItem).supplier" class="pluginSupplier">{{ (row as PrivateMarketPluginItem).supplier }}</span>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column :label="translate('版本')" width="110">
          <template #default="{ row }"><span dir="ltr">v{{ (row as PrivateMarketPluginItem).version }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('文件')" minWidth="180">
          <template #default="{ row }">
            <div class="fileCell">
              <span class="fileName" dir="ltr">{{ (row as PrivateMarketPluginItem).fileName }}</span>
              <span class="fileSize">{{ sizeText((row as PrivateMarketPluginItem).sizeBytes) }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column :label="translate('SHA-256')" width="150">
          <template #default="{ row }">
            <el-button link type="primary" size="small" class="hashButton" dir="ltr" :title="translate('点击复制完整 SHA-256')" @click="copyHash((row as PrivateMarketPluginItem).sha256)">{{ hashShort((row as PrivateMarketPluginItem).sha256) }}</el-button>
          </template>
        </el-table-column>
        <el-table-column :label="translate('下载次数')" width="110" align="right">
          <template #default="{ row }"><span class="downloadCount">{{ (row as PrivateMarketPluginItem).downloadCount }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('状态')" width="130">
          <template #default="{ row }">
            <label class="stateFieldLabel">
              <el-switch :modelValue="(row as PrivateMarketPluginItem).state === 'published'" :loading="stateChanging.has((row as PrivateMarketPluginItem).id)" :aria-label="translate('上架状态')" @change="toggleState(row as PrivateMarketPluginItem, $event === true)" />
              <span>{{ (row as PrivateMarketPluginItem).state === "published" ? translate("已上架") : translate("已下架") }}</span>
            </label>
          </template>
        </el-table-column>
        <el-table-column :label="translate('操作')" minWidth="100" align="right">
          <template #default="{ row }">
            <div class="rowActions">
              <el-button link type="primary" size="small" :disabled="busy" @click="openEdit(row as PrivateMarketPluginItem)">{{ translate("编辑") }}</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <el-pagination
      v-if="!listError"
      class="marketPagination"
      :currentPage="page"
      :pageSize="pageSize"
      :pageSizes="[10, 20, 50]"
      :total="total"
      :disabled="listLoading || busy"
      :pagerCount="5"
      layout="total, sizes, prev, pager, next"
      @update:currentPage="changePage"
      @update:pageSize="changePageSize" />

    <el-dialog v-model="publishVisible" :title="translate('上传并发布插件')" width="min(720px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!publishSaving" :closeOnPressEscape="!publishSaving" :showClose="!publishSaving" @closed="resetPublish">
      <el-alert v-if="publishError" class="dialogError" :title="publishError" type="error" :closable="false" showIcon />
      <el-form class="dialogForm" labelPosition="top" :disabled="publishSaving" @submit.prevent="submitPublish">
        <div class="formGrid">
          <el-form-item :label="translate('插件类型')" required>
            <el-select v-model="publishForm.type">
              <el-option value="skill" :label="translate('技能')" />
              <el-option value="node" :label="translate('节点')" />
              <el-option value="tool" :label="translate('工具')" />
              <el-option value="ext" :label="translate('扩展')" />
            </el-select>
          </el-form-item>
          <el-form-item :label="translate('唯一标识（小驼峰）')" required>
            <el-input v-model="publishForm.identifier" dir="ltr" :maxlength="64" :placeholder="translate('例如：ecommerceScript')" />
          </el-form-item>
          <el-form-item :label="translate('名称')" required>
            <el-input v-model="publishForm.name" :maxlength="60" :placeholder="translate('展示给用户的插件名称')" />
          </el-form-item>
          <el-form-item :label="translate('版本号（SemVer）')" required>
            <el-input v-model="publishForm.version" dir="ltr" :maxlength="40" placeholder="1.0.0" />
          </el-form-item>
          <el-form-item :label="translate('发布方')">
            <el-input v-model="publishForm.supplier" :maxlength="80" :placeholder="translate('企业或团队名称')" />
          </el-form-item>
          <el-form-item :label="translate('标签（逗号分隔）')">
            <el-input v-model="publishForm.tags" :maxlength="200" :placeholder="translate('例如：脚本, 带货, 短视频')" />
          </el-form-item>
        </div>
        <el-form-item :label="translate('简介')">
          <el-input v-model="publishForm.description" type="textarea" :autosize="{ minRows: 2, maxRows: 4 }" :maxlength="300" showWordLimit />
        </el-form-item>
        <el-form-item :label="translate('主包文件')" required>
          <div class="uploadField">
            <el-button :icon="IconUpload" :disabled="publishSaving" @click="mainFileInput?.click()">{{ translate("选择文件") }}</el-button>
            <input ref="mainFileInput" class="fileInput" type="file" :accept="mainFileAccept" @change="selectMainFile" />
            <span v-if="mainFile" class="uploadName" dir="ltr">{{ mainFile.name }} · {{ sizeText(mainFile.size) }}</span>
            <span v-else class="fieldHint">{{ publishFileHint }}</span>
          </div>
        </el-form-item>
        <el-form-item :label="translate('封面图（可选，不超过 5 MB）')">
          <div class="uploadField">
            <el-button :icon="IconUpload" :disabled="publishSaving" @click="coverFileInput?.click()">{{ translate("选择图片") }}</el-button>
            <input ref="coverFileInput" class="fileInput" type="file" accept=".png,.jpg,.jpeg,.webp" @change="selectCoverFile" />
            <span v-if="coverFile" class="uploadName" dir="ltr">{{ coverFile.name }} · {{ sizeText(coverFile.size) }}</span>
            <el-button v-if="coverFile" link type="danger" :disabled="publishSaving" @click="coverFile = undefined">{{ translate("移除") }}</el-button>
          </div>
        </el-form-item>
        <el-form-item :label="translate('演示视频（可选，.mp4 / .webm，不超过 20 MB）')">
          <div class="uploadField">
            <el-button :icon="IconUpload" :disabled="publishSaving" @click="demoVideoInput?.click()">{{ translate("选择视频") }}</el-button>
            <input ref="demoVideoInput" class="fileInput" type="file" accept=".mp4,.webm" @change="selectDemoVideo" />
            <span v-if="demoVideoFile" class="uploadName" dir="ltr">{{ demoVideoFile.name }} · {{ sizeText(demoVideoFile.size) }}</span>
            <el-button v-if="demoVideoFile" link type="danger" :disabled="publishSaving" @click="demoVideoFile = undefined">{{ translate("移除") }}</el-button>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialogActions">
          <el-button :disabled="publishSaving" @click="publishVisible = false">{{ translate("取消") }}</el-button>
          <el-button type="primary" :loading="publishSaving" :disabled="publishSaving" @click="submitPublish">{{ translate("上传并发布") }}</el-button>
        </div>
      </template>
    </el-dialog>

    <el-dialog v-model="editVisible" :title="translate('编辑插件元数据')" width="min(560px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!editSaving" :closeOnPressEscape="!editSaving" :showClose="!editSaving" @closed="resetEdit">
      <el-alert v-if="editError" class="dialogError" :title="editError" type="error" :closable="false" showIcon />
      <el-form class="dialogForm" labelPosition="top" :disabled="editSaving" @submit.prevent="submitEdit">
        <el-form-item :label="translate('名称')" required>
          <el-input v-model="editForm.name" :maxlength="60" />
        </el-form-item>
        <el-form-item :label="translate('发布方')">
          <el-input v-model="editForm.supplier" :maxlength="80" />
        </el-form-item>
        <el-form-item :label="translate('简介')">
          <el-input v-model="editForm.description" type="textarea" :autosize="{ minRows: 3, maxRows: 6 }" :maxlength="300" showWordLimit />
        </el-form-item>
        <el-form-item :label="translate('标签（逗号分隔）')">
          <el-input v-model="editForm.tags" :maxlength="200" />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialogActions">
          <el-button :disabled="editSaving" @click="editVisible = false">{{ translate("取消") }}</el-button>
          <el-button type="primary" :loading="editSaving" :disabled="editSaving" @click="submitEdit">{{ translate("保存") }}</el-button>
        </div>
      </template>
    </el-dialog>
  </article>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { translate } from "@toonflow/i18n/vue";
import { IconActivity, IconCloudUpload, IconPackages, IconRefresh, IconSearch, IconUpload } from "@tabler/icons-vue";
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElOption, ElPagination, ElSelect, ElSkeleton, ElSwitch, ElTable, ElTableColumn, ElTag, vLoading } from "element-plus";
import type { AdminRequest, CosProbeResult, CosStatus, CosStatusResponse, PrivateMarketListResponse, PrivateMarketPluginItem, PrivateMarketPluginState, PrivateMarketPluginType } from "../types";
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
import "element-plus/es/components/pagination/style/css";
import "element-plus/es/components/select/style/css";
import "element-plus/es/components/skeleton/style/css";
import "element-plus/es/components/switch/style/css";
import "element-plus/es/components/table/style/css";
import "element-plus/es/components/table-column/style/css";
import "element-plus/es/components/tag/style/css";

type TypeFilter = PrivateMarketPluginType | "all";
type StateFilter = PrivateMarketPluginState | "all";

const props = defineProps<{ request: AdminRequest; onSessionExpired?: () => void; enabled?: boolean; saving?: boolean; creationUrl?: string }>();

const cosStatus = ref<CosStatus>();
const probeResult = ref<CosProbeResult>();
const cosLoading = ref(false);
const cosError = ref("");
const probing = ref(false);

const items = ref<PrivateMarketPluginItem[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const typeFilter = ref<TypeFilter>("all");
const stateFilter = ref<StateFilter>("all");
const searchInput = ref("");
const appliedSearch = ref("");
const listLoading = ref(false);
const listError = ref("");
const marketCosConfigured = ref(false);
const stateChanging = ref(new Set<number>());
const lifetime = new AbortController();

const publishVisible = ref(false);
const publishSaving = ref(false);
const publishError = ref("");
const mainFileInput = ref<HTMLInputElement>();
const coverFileInput = ref<HTMLInputElement>();
const demoVideoInput = ref<HTMLInputElement>();
const mainFile = ref<File>();
const coverFile = ref<File>();
const demoVideoFile = ref<File>();
const publishForm = ref({
  type: "skill" as PrivateMarketPluginType,
  identifier: "",
  name: "",
  version: "1.0.0",
  supplier: "",
  description: "",
  tags: "",
});

const editVisible = ref(false);
const editSaving = ref(false);
const editError = ref("");
const editTarget = ref<PrivateMarketPluginItem>();
const editForm = ref({ name: "", supplier: "", description: "", tags: "" });

const cosConfigured = computed(() => cosStatus.value?.configured === true || marketCosConfigured.value);
const busy = computed(() => listLoading.value || publishSaving.value || editSaving.value);
const fileRules: Record<PrivateMarketPluginType, { accept: string; pattern: RegExp; maxBytes: number }> = {
  skill: { accept: ".zip", pattern: /\.zip$/i, maxBytes: 20 * 1024 * 1024 },
  node: { accept: ".umd.js", pattern: /\.umd\.js$/i, maxBytes: 10 * 1024 * 1024 },
  tool: { accept: ".tool.js", pattern: /\.tool\.js$/i, maxBytes: 10 * 1024 * 1024 },
  ext: { accept: ".ext.js", pattern: /\.ext\.js$/i, maxBytes: 10 * 1024 * 1024 },
};
const mainFileAccept = computed(() => fileRules[publishForm.value.type].accept);
const publishFileHint = computed(() => {
  if (publishForm.value.type === "skill") return translate("仅支持 .zip，且不超过 20 MB。");
  if (publishForm.value.type === "node") return translate("仅支持 .umd.js，且不超过 10 MB。");
  if (publishForm.value.type === "tool") return translate("仅支持 .tool.js，且不超过 10 MB。");
  return translate("仅支持 .ext.js，且不超过 10 MB。");
});
const envSample = computed(() => {
  const names = cosStatus.value?.missingEnvVars ?? [];
  const lines = names.length
    ? names.map(name => `${name}=${translate("在此填写")}`)
    : ["COS_SECRET_ID", "COS_SECRET_KEY", "COS_BUCKET", "COS_REGION"].map(name => `${name}=${translate("在此填写")}`);
  return [`# ${translate("写入服务端 .env（示例占位，请勿提交真实密钥）")}`, ...lines].join("\n");
});

watch(() => publishForm.value.type, () => {
  if (mainFile.value && !validMainFile(mainFile.value)) mainFile.value = undefined;
});

function isUnauthorized(cause: unknown) {
  return (cause as { status?: number } | null)?.status === 401;
}

function errorText(cause: unknown, fallback: string) {
  if (isUnauthorized(cause)) props.onSessionExpired?.();
  return cause instanceof Error ? cause.message : fallback;
}

function typeLabel(type: PrivateMarketPluginType) {
  if (type === "skill") return translate("技能");
  if (type === "node") return translate("节点");
  if (type === "tool") return translate("工具");
  return translate("扩展");
}

function typeTagType(type: PrivateMarketPluginType): "success" | "primary" | "warning" | "info" {
  if (type === "skill") return "success";
  if (type === "node") return "primary";
  if (type === "tool") return "warning";
  return "info";
}

function sizeText(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function hashShort(hash: string) {
  return hash ? `${hash.slice(0, 12)}…` : "—";
}

async function copyHash(hash: string) {
  if (!hash) return;
  try {
    await navigator.clipboard.writeText(hash);
    ElMessage.success(translate("SHA-256 已复制"));
  } catch {
    await ElMessageBox.alert(hash, translate("SHA-256"), { confirmButtonText: translate("关闭") }).catch(() => {});
  }
}

async function loadCosStatus(probe = false) {
  if (probe) probing.value = true;
  else cosLoading.value = true;
  cosError.value = "";
  try {
    const result = await props.request<CosStatusResponse>({
      method: "GET", url: "/api/multiTenant/pluginMarket/cosStatus",
      ...(probe ? { params: { probe: 1 } } : {}), signal: lifetime.signal,
    });
    if (lifetime.signal.aborted) return;
    cosStatus.value = result?.status;
    probeResult.value = probe ? result?.probe : undefined;
  } catch (cause) {
    if (!lifetime.signal.aborted) {
      // 探活失败时清空上一次结果，避免旧的成功状态掩盖当前错误。
      if (probe) probeResult.value = undefined;
      cosError.value = errorText(cause, translate(probe ? "COS 连通性检测失败" : "读取 COS 配置状态失败"));
    }
  } finally {
    cosLoading.value = false;
    probing.value = false;
  }
}

function probeCos() {
  if (probing.value) return;
  void loadCosStatus(true);
}

async function loadList(targetPage = page.value) {
  if (listLoading.value) return;
  page.value = targetPage;
  listLoading.value = true;
  listError.value = "";
  try {
    const result = await props.request<PrivateMarketListResponse>({
      method: "GET", url: "/api/multiTenant/pluginMarket/list",
      params: {
        page: page.value,
        limit: pageSize.value,
        type: typeFilter.value,
        state: stateFilter.value,
        ...(appliedSearch.value ? { searchKeyword: appliedSearch.value } : {}),
      },
      signal: lifetime.signal,
    });
    if (lifetime.signal.aborted) return;
    items.value = Array.isArray(result?.list) ? result.list : [];
    total.value = typeof result?.total === "number" ? result.total : 0;
    marketCosConfigured.value = result?.cosConfigured === true;
  } catch (cause) {
    if (!lifetime.signal.aborted) listError.value = errorText(cause, translate("读取私有插件列表失败"));
  } finally {
    listLoading.value = false;
  }
}

function applyFilters() {
  appliedSearch.value = searchInput.value.trim();
  void loadList(1);
}

function changePage(value: number) {
  void loadList(value);
}

function changePageSize(value: number) {
  pageSize.value = value;
  void loadList(1);
}

async function toggleState(item: PrivateMarketPluginItem, published: boolean) {
  if (stateChanging.value.has(item.id) || (item.state === "published") === published) return;
  try {
    await ElMessageBox.confirm(
      published
        ? translate("上架后企业内客户端将可以浏览并安装该插件，是否继续？")
        : translate("下架后客户端将无法再浏览该插件。此操作仅修改上架状态，不会删除线上 COS 文件，是否继续？"),
      published ? translate("上架插件") : translate("下架插件"),
      { confirmButtonText: published ? translate("上架") : translate("下架"), cancelButtonText: translate("取消"), type: "warning" },
    );
  } catch { return; }
  stateChanging.value.add(item.id);
  try {
    await props.request<unknown>({
      method: "PUT", url: "/api/multiTenant/pluginMarket/update",
      data: { id: item.id, state: published ? "published" : "offline" }, signal: lifetime.signal,
    });
    if (lifetime.signal.aborted) return;
    item.state = published ? "published" : "offline";
    ElMessage.success(published ? translate("插件已上架") : translate("插件已下架"));
  } catch (cause) {
    if (!lifetime.signal.aborted) ElMessage.error(errorText(cause, translate("更新插件状态失败")));
  } finally {
    stateChanging.value.delete(item.id);
  }
}

function openPublish() {
  if (busy.value || !cosConfigured.value) return;
  publishError.value = "";
  mainFile.value = undefined;
  coverFile.value = undefined;
  demoVideoFile.value = undefined;
  publishForm.value = { type: "skill", identifier: "", name: "", version: "1.0.0", supplier: "", description: "", tags: "" };
  publishVisible.value = true;
}

function resetPublish() {
  publishError.value = "";
  mainFile.value = undefined;
  coverFile.value = undefined;
  demoVideoFile.value = undefined;
  publishForm.value = { type: "skill", identifier: "", name: "", version: "1.0.0", supplier: "", description: "", tags: "" };
}

function validMainFile(file: File) {
  const rule = fileRules[publishForm.value.type];
  return rule.pattern.test(file.name) && file.size > 0 && file.size <= rule.maxBytes;
}

function mainFileError() {
  if (publishForm.value.type === "skill") return translate("技能主包需为 .zip 文件，且不超过 20 MB。");
  if (publishForm.value.type === "node") return translate("节点主包需为 .umd.js 文件，且不超过 10 MB。");
  if (publishForm.value.type === "tool") return translate("工具主包需为 .tool.js 文件，且不超过 10 MB。");
  return translate("扩展主包需为 .ext.js 文件，且不超过 10 MB。");
}

function selectMainFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  if (!validMainFile(file)) {
    publishError.value = mainFileError();
    return;
  }
  publishError.value = "";
  mainFile.value = file;
}

function selectCoverFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  if (!/\.(?:png|jpe?g|webp)$/i.test(file.name)) {
    publishError.value = translate("封面图需为 .png、.jpg、.jpeg 或 .webp 文件。");
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    publishError.value = translate("封面图不能超过 5 MB。");
    return;
  }
  publishError.value = "";
  coverFile.value = file;
}

function selectDemoVideo(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  if (!/\.(?:mp4|webm)$/i.test(file.name)) {
    publishError.value = translate("演示视频需为 .mp4 或 .webm 文件。");
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    publishError.value = translate("演示视频不能超过 20 MB。");
    return;
  }
  publishError.value = "";
  demoVideoFile.value = file;
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function submitPublish() {
  if (publishSaving.value) return;
  const identifier = publishForm.value.identifier.trim();
  const name = publishForm.value.name.trim();
  const version = publishForm.value.version.trim();
  if (!/^[a-z][a-zA-Z0-9]*$/.test(identifier)) {
    publishError.value = translate("唯一标识需为小驼峰格式，仅包含字母与数字，首字符为小写字母。");
    return;
  }
  if (!name) {
    publishError.value = translate("请填写插件名称。");
    return;
  }
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
    publishError.value = translate("版本号需符合 SemVer 格式，例如 1.0.0。");
    return;
  }
  if (!mainFile.value) {
    publishError.value = translate("请选择主包文件。");
    return;
  }
  const tags = [...new Set(publishForm.value.tags.split(/[,，]/).map(tag => tag.trim()).filter(Boolean))];
  publishSaving.value = true;
  publishError.value = "";
  try {
    const fileBase64 = await fileToBase64(mainFile.value);
    const coverBase64 = coverFile.value ? await fileToBase64(coverFile.value) : undefined;
    const demoVideoBase64 = demoVideoFile.value ? await fileToBase64(demoVideoFile.value) : undefined;
    await props.request<unknown>({
      method: "POST", url: "/api/multiTenant/pluginMarket/publish",
      data: {
        type: publishForm.value.type,
        identifier,
        name,
        version,
        ...(publishForm.value.description.trim() ? { description: publishForm.value.description.trim() } : {}),
        ...(publishForm.value.supplier.trim() ? { supplier: publishForm.value.supplier.trim() } : {}),
        ...(tags.length ? { tags } : {}),
        fileName: mainFile.value.name,
        fileBase64,
        ...(coverFile.value && coverBase64 ? { coverFileName: coverFile.value.name, coverBase64 } : {}),
        ...(demoVideoFile.value && demoVideoBase64 ? { demoVideoFileName: demoVideoFile.value.name, demoVideoBase64 } : {}),
      },
      signal: lifetime.signal,
      timeout: 120_000,
    });
    if (lifetime.signal.aborted) return;
    publishVisible.value = false;
    ElMessage.success(translate("插件已上传并发布"));
    await loadList(1);
  } catch (cause) {
    if (lifetime.signal.aborted) return;
    publishError.value = errorText(cause, translate("上传并发布插件失败"));
  } finally {
    publishSaving.value = false;
  }
}

function openEdit(item: PrivateMarketPluginItem) {
  if (busy.value) return;
  editTarget.value = item;
  editError.value = "";
  editForm.value = {
    name: item.name,
    supplier: item.supplier || "",
    description: item.description || "",
    tags: Array.isArray(item.tags) ? item.tags.join(", ") : "",
  };
  editVisible.value = true;
}

function resetEdit() {
  editTarget.value = undefined;
  editError.value = "";
  editForm.value = { name: "", supplier: "", description: "", tags: "" };
}

async function submitEdit() {
  if (!editTarget.value || editSaving.value) return;
  const name = editForm.value.name.trim();
  if (!name) {
    editError.value = translate("请填写插件名称。");
    return;
  }
  const tags = [...new Set(editForm.value.tags.split(/[,，]/).map(tag => tag.trim()).filter(Boolean))];
  editSaving.value = true;
  editError.value = "";
  try {
    await props.request<unknown>({
      method: "PUT", url: "/api/multiTenant/pluginMarket/update",
      data: {
        id: editTarget.value.id,
        name,
        description: editForm.value.description.trim(),
        supplier: editForm.value.supplier.trim(),
        tags,
      },
      signal: lifetime.signal,
    });
    if (lifetime.signal.aborted) return;
    editVisible.value = false;
    ElMessage.success(translate("插件元数据已更新"));
    await loadList(page.value);
  } catch (cause) {
    if (lifetime.signal.aborted) return;
    editError.value = errorText(cause, translate("保存插件元数据失败"));
  } finally {
    editSaving.value = false;
  }
}

onMounted(() => {
  void loadCosStatus();
  void loadList(1);
});
onBeforeUnmount(() => {
  lifetime.abort();
  ElMessageBox.close();
});
</script>

<style lang="scss" scoped>
.pluginMarketPage {
  display: grid;
  gap: 24px;
  width: 100%;
  min-width: 0;
  color: var(--el-text-color-primary);

  :deep(.el-button + .el-button) { margin-left: 0; }

  .pageHeading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 16px 24px;

    h1 { margin: 0; font-size: 26px; font-weight: 600; line-height: 1.4; letter-spacing: 0; }
    p { max-width: 74ch; margin: 6px 0 0; color: var(--el-text-color-regular); font-size: 14px; line-height: 1.7; overflow-wrap: anywhere; }
    .el-button { min-height: 36px; margin: 0; }
  }

  .cosCard {
    padding: 24px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;

    .cardHeader {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 18px;

      .cardTitle {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;

        h2 { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.5; }
      }

      .el-button { min-height: 36px; margin: 0; }
    }

    .statusGrid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 14px 20px;
      margin: 0;

      div { min-width: 0; }
      dt { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; }
      dd { margin: 2px 0 0; font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
    }

    .cosAlert { margin-top: 18px; }

    .cosGuide {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 6px;
      font-size: 13px;
      line-height: 1.7;

      p { margin: 0; overflow-wrap: anywhere; }
      .envList { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 0; padding-left: 18px; }
      .envList code { font-size: 12px; }
      .envSample {
        margin: 0;
        padding: 10px 12px;
        overflow-x: auto;
        border-radius: var(--el-border-radius-base);
        background: var(--el-fill-color);
        color: var(--el-text-color-regular);
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 12px;
        line-height: 1.7;
        white-space: pre;
      }
      .safetyNote { color: var(--el-text-color-regular); }
    }

    .probeMeta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 18px;
      margin: 6px 0 0;
      font-size: 12px;
      line-height: 1.6;
    }
  }

  .filterBar {
    padding: 18px 20px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;

    .filterForm {
      display: flex;
      align-items: flex-end;
      flex-wrap: wrap;
      gap: 12px;

      .typeField, .stateField { width: 150px; }
      .searchField { flex: 1 1 240px; min-width: 0; max-width: 380px; }
      .filterActions {
        display: flex;
        align-items: center;
        gap: 10px;
        .el-button { min-height: 36px; margin: 0; }
        .el-button + .el-button { margin-left: 0; }
      }
      :deep(.el-form-item) { margin-bottom: 0; }
      :deep(.el-form-item__label) { height: auto; padding-bottom: 6px; line-height: 1.5; }
      :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 36px; }
      .el-button { min-height: 36px; margin: 0; }
      .el-select { width: 100%; }
    }
  }

  .listError { align-items: flex-start; :deep(.el-alert__title) { line-height: 1.7; overflow-wrap: anywhere; } }

  .tableScroll {
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);

    :deep(.el-table) { min-width: 880px; }
    :deep(.el-table__cell) { padding: 13px 0; }
  }

  .pluginIdentity {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;

    .pluginCover {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 40px;
      height: 40px;
      overflow: hidden;
      border-radius: var(--el-border-radius-base);
      background: var(--el-fill-color-light);
      color: var(--el-text-color-secondary);

      img { width: 100%; height: 100%; object-fit: cover; }
    }

    .pluginText {
      display: flex;
      flex-direction: column;
      min-width: 0;

      .pluginNameLine {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;

        strong { font-size: 14px; font-weight: 600; line-height: 1.5; overflow-wrap: anywhere; }
      }

      .pluginIdentifier, .pluginSupplier {
        margin-top: 2px;
        color: var(--el-text-color-secondary);
        font-size: 12px;
        line-height: 1.5;
        overflow-wrap: anywhere;
      }
    }
  }

  .fileCell {
    display: flex;
    flex-direction: column;
    min-width: 0;

    .fileName { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
    .fileSize { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; }
  }

  .hashButton { min-height: 28px; margin: 0; padding: 4px 6px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
  .rowActions {
    display: inline-flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    .el-button { min-height: 28px; margin: 0; padding: 4px 6px; font-size: 13px; }
    .el-button + .el-button { margin-left: 0; }
  }

  .downloadCount { font-variant-numeric: tabular-nums; }

  .stateFieldLabel {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--el-text-color-regular);
    font-size: 12px;
    white-space: nowrap;
  }

  .marketPagination { justify-content: center; }

  @media (max-width: 760px) {
    .pageHeading {
      flex-direction: column;
      align-items: stretch;

      h1 { font-size: 23px; }
      .el-button { align-self: flex-start; }
    }

    .filterForm {
      .typeField, .stateField, .searchField { width: 100%; max-width: 100%; flex-basis: 100%; }
      .filterActions { width: 100%; .el-button { flex: 1 1 0; } }
    }
  }
}

.dialogError { margin-bottom: 18px; }

.dialogForm {
  :deep(.el-form-item) { margin-bottom: 18px; }
  :deep(.el-form-item:last-child) { margin-bottom: 0; }
  :deep(.el-form-item__label) { height: auto; padding-bottom: 6px; line-height: 1.5; }
  :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 40px; }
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

.formGrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;

  :deep(.el-select) { width: 100%; }
}

.uploadField {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;

  .el-button { min-height: 36px; margin: 0; }
  .el-button + .el-button { margin-left: 0; }
  .uploadName { max-width: 100%; overflow-wrap: anywhere; font-size: 12px; color: var(--el-text-color-regular); }
  .fieldHint { font-size: 12px; color: var(--el-text-color-secondary); }
}

.fileInput { display: none; }

@media (max-width: 760px) {
  .formGrid { grid-template-columns: minmax(0, 1fr); }
}
</style>
