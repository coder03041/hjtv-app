<template>
  <div class="providerList">
    <div class="itemList">
      <toonflowProviderCard v-if="toonflowAccountToken" scope="media" :provider="providers.find(item => item.id === 'toonflow')">
        <template #actions><providerCostSettings providerId="toonflow" providerLabel="hjtv" /></template>
      </toonflowProviderCard>
      <el-card v-for="item in visibleProviders" :key="item.fileName" class="providerItem" shadow="never">
        <div class="providerHeader">
          <div v-if="item.icon" class="providerMark" aria-hidden="true">
            <img class="providerLogo" :src="item.icon" alt="" />
          </div>
          <div class="providerInfo">
            <div class="providerHeading">
              <el-text class="providerName" tag="strong">{{ item.label }}</el-text>
            </div>
            <el-text class="providerId" size="small" type="info" :title="item.fileName">{{ item.fileName }}</el-text>
          </div>
        </div>
        <el-alert v-if="item.loadError" class="providerAlert" :title="item.loadError" type="error" :closable="false" showIcon />
        <el-alert v-else-if="unimplementedNotice(item)" class="providerAlert" :title="unimplementedNotice(item)" type="warning" :closable="false" showIcon />
        <el-alert v-if="testResults[item.fileName]" class="providerAlert" :title="testResults[item.fileName]!.message" :type="testResults[item.fileName]!.ok ? 'success' : 'error'" :closable="true" showIcon @close="delete testResults[item.fileName]" />
        <div class="providerFooter">
          <div class="providerMeta">
            <el-tag v-if="item.kind === 'protocol'" size="small" type="primary" effect="plain">协议网关</el-tag>
            <el-tag v-if="item.version" size="small" type="info" effect="plain">v{{ item.version }}</el-tag>
            <el-tag v-if="upgradeVersion(item)" size="small" type="warning" effect="plain">可升级至 v{{ upgradeVersion(item) }}</el-tag>
            <el-tag v-if="item.capabilities?.image" size="small" type="success" effect="plain">图像</el-tag>
            <el-tag v-if="item.capabilities?.video" size="small" type="success" effect="plain">视频</el-tag>
            <el-tag v-if="item.capabilities?.audio" size="small" type="success" effect="plain">音频</el-tag>
            <el-text size="small" type="info">{{ item.models.length }} 个模型</el-text>
          </div>
          <el-space class="itemActions" wrap>
            <providerCostSettings v-if="!item.loadError" :key="item.id" :providerId="item.id" :providerLabel="item.label" />
            <el-popconfirm v-if="upgradeVersion(item)" title="升级会用新版代码覆盖此供应商，自行修改的代码和模型不会保留，连接配置保留。确定升级？" width="280" confirmButtonText="升级" cancelButtonText="取消" @confirm="upgradeProvider(item)">
              <template #reference><el-button text type="warning" :icon="IconArrowUp" :loading="upgradingFile === item.fileName" :disabled="busy || !item.revision">升级</el-button></template>
            </el-popconfirm>
            <el-button text :icon="IconPlugConnected" :loading="testingFile === item.fileName" :disabled="busy || !!item.loadError || !item.revision" @click="testConnection(item)">测试连接</el-button>
            <el-button text :icon="IconDownload" :disabled="busy || !!item.loadError || !item.revision" @click="editProvider(item, true)">获取模型</el-button>
            <el-button text :icon="IconEdit" :disabled="busy || !!item.loadError" @click="editProvider(item, false)">编辑模型</el-button>
            <el-button text :icon="IconCode" :disabled="busy || !item.revision" @click="editProviderCode(item)">{{ item.kind === 'protocol' ? '网关配置' : '编辑代码' }}</el-button>
            <el-popconfirm title="确定删除此供应商及其模型？" confirmButtonText="删除" cancelButtonText="取消" @confirm="deleteProvider(item)">
              <template #reference><el-button text type="danger" :icon="IconTrash" :loading="deletingFile === item.fileName" :disabled="busy || !item.revision">删除</el-button></template>
            </el-popconfirm>
          </el-space>
        </div>
      </el-card>
    </div>
    <div class="providerActions">
      <el-button class="addButton" :icon="IconPlus" @click="openAdd">添加供应商</el-button>
    </div>
    <component :is="mediaProviderDialog" v-model="providerDialogVisible" :provider="editingSourceProvider" @added="saveProviderItem" @saved="saveProviderItem" />
    <component :is="editProviderDialog" v-model="editorVisible" :provider="editingProvider" :autoDiscover="autoDiscoverModels" @saved="saveProviderItem" />
  </div>
</template>

<script setup lang="ts">
import { translate } from "@toonflow/i18n/vue";
import axios from "axios";
import { computed, defineAsyncComponent, onMounted, onBeforeUnmount, reactive, ref, shallowRef, type Component } from "vue";
import { ElMessage } from "element-plus";
import { IconPlus, IconEdit, IconTrash, IconDownload, IconCode, IconArrowUp, IconPlugConnected } from "@tabler/icons-vue";
import type { MediaProvider } from "@toonflow/provider-web/types";
import { saveSettings, toonflowAccountToken } from "@/stores/settings";
import { invalidateNodeModels } from "@toonflow/nodes-scaffold/nodeAi";
import { getBuiltinSource, useBuiltinUpgrades } from "@/lib/builtinProviders";
import { withTerminalConfirm } from "@/lib/pluginInstallConfirmation";
import toonflowProviderCard from "../../toonflowProviderCard.vue";
import providerCostSettings from "./providerCostSettings.vue";

defineProps<{ visible?: boolean }>();
const upgradeVersion = useBuiltinUpgrades("media");
const mediaProviderDialog = shallowRef<Component>();
const editProviderDialog = shallowRef<Component>();
const providers = ref<MediaProvider[]>([]);
const visibleProviders = computed(() => providers.value.filter(item => item.id !== "toonflow"));
const providerDialogVisible = ref(false);
const editorVisible = ref(false);
const autoDiscoverModels = ref(false);
const editingProvider = ref<MediaProvider>();
const editingSourceProvider = ref<MediaProvider>();
const deletingFile = ref("");
const upgradingFile = ref("");
const testingFile = ref("");
const testResults = reactive<Record<string, { ok: boolean; message: string }>>({});
const busy = computed(() => !!deletingFile.value || !!upgradingFile.value || !!testingFile.value);
const typeLabels = { image: "图片（generateImage）", video: "视频（generateVideo）", audio: "音频（generateAudio）" } as const;

function unimplementedNotice(provider: MediaProvider) {
  if (!provider.capabilities) return "";
  const missing = [...new Set(
    provider.models
      .map(model => model.type)
      .filter((type): type is keyof typeof typeLabels => type !== "text" && !provider.capabilities?.[type]),
  )].map(type => typeLabels[type]);
  return missing.length ? `已配置 ${missing.join("、")} 模型，但源码尚未实现对应生成方法，画布节点和 Agent 暂无法调用` : "";
}
let loadRequest = 0;

function refreshInstalled(event: WindowEventMap["toonflow:plugin-installed"]) {
  if (event.detail.type === "provider") void loadProviders();
}
onMounted(() => {
  void loadProviders();
  window.addEventListener("toonflow:plugin-installed", refreshInstalled);
});
onBeforeUnmount(() => {
  loadRequest++;
  window.removeEventListener("toonflow:plugin-installed", refreshInstalled);
});

async function loadProviders() {
  const request = ++loadRequest;
  try {
    const { data } = await axios.get<{ data: MediaProvider[] }>("/api/providers/media/list");
    if (request === loadRequest) providers.value = data.data;
  } catch (error) {
    if (request === loadRequest) ElMessage.error(axios.isAxiosError(error) ? error.response?.data?.message || error.message : "读取媒体供应商失败");
  }
}

function openAdd() {
  mediaProviderDialog.value ??= defineAsyncComponent(() => import("./addCustomProviderDialog.vue"));
  editingSourceProvider.value = undefined;
  providerDialogVisible.value = true;
}

function editProviderCode(provider: MediaProvider) {
  if (provider.id === "toonflow" || busy.value || !provider.revision) return;
  openAdd();
  editingSourceProvider.value = provider;
}

function editProvider(provider: MediaProvider, discover = false) {
  if (provider.id === "toonflow" || busy.value || provider.loadError) return;
  editProviderDialog.value ??= defineAsyncComponent(() => import("./editProviderDialog.vue"));
  editingProvider.value = provider;
  autoDiscoverModels.value = discover;
  editorVisible.value = true;
}

async function upgradeProvider(provider: MediaProvider) {
  if (provider.id === "toonflow" || busy.value || !provider.revision || !upgradeVersion(provider)) return;
  upgradingFile.value = provider.fileName;
  try {
    const { source } = await getBuiltinSource<MediaProvider>("media", provider.id);
    // ACT: 沿用「编辑代码」的保存接口，按 revision 防止覆盖其他地方的修改；连接配置在 settings 中，不受影响。
    const response = await withTerminalConfirm(allowTerminal => axios.put<{ code: number; data: MediaProvider; message?: string }>("/api/providers/media/save", {
      fileName: provider.fileName, revision: provider.revision, source, allowTerminal,
    }, { headers: { "x-toonflow-workspace": "1" } }));
    if (!response) return;
    const { data } = response;
    if (data.code !== 200 || !data.data) throw new Error(data.message || "升级失败，请重试");
    saveProviderItem(data.data);
    invalidateNodeModels("media");
    ElMessage.success(`${data.data.label}已更新`);
  } catch (error) {
    ElMessage.error(axios.isAxiosError(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : "升级失败，请重试");
  } finally { upgradingFile.value = ""; }
}

async function testConnection(provider: MediaProvider) {
  if (provider.id === "toonflow" || busy.value || !provider.revision || provider.loadError) return;
  testingFile.value = provider.fileName;
  delete testResults[provider.fileName];
  try {
    const { data } = await axios.post<{ code: number; data: { ok: boolean; latencyMs: number; message: string }; message?: string }>(
      "/api/providers/media/testConnection",
      { fileName: provider.fileName },
      { timeout: 25000 },
    );
    if (data.code !== 200 || !data.data) throw new Error(data.message || "测试连接失败");
    const latency = data.data.latencyMs ? `（${data.data.latencyMs} ms）` : "";
    testResults[provider.fileName] = { ok: data.data.ok, message: `${data.data.message}${latency}` };
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : "测试连接失败";
    testResults[provider.fileName] = { ok: false, message };
  } finally {
    testingFile.value = "";
  }
}

async function deleteProvider(provider: MediaProvider) {
  if (provider.id === "toonflow" || busy.value || !provider.revision) return;
  deletingFile.value = provider.fileName;
  let deleted = false;
  try {
    await axios.delete("/api/providers/media/delete", { data: { fileName: provider.fileName, revision: provider.revision } });
    deleted = true;
    loadRequest++;
    invalidateNodeModels("media");
    providers.value = providers.value.filter(item => item.fileName !== provider.fileName);
    await saveSettings(settings => {
      const configs = settings.mediaProviderConfigs;
      if (!configs || typeof configs !== "object" || Array.isArray(configs) || !Object.hasOwn(configs, provider.id)) return;
      const current = { ...configs } as Record<string, unknown>;
      delete current[provider.id];
      return { mediaProviderConfigs: current };
    });
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : translate("删除失败，请重试");
    ElMessage.error(deleted ? `供应商已删除，但相关连接配置清理失败：${message}` : message);
  } finally { deletingFile.value = ""; }
}

function saveProviderItem(provider: MediaProvider) {
  loadRequest++;
  const index = providers.value.findIndex(item => item.fileName === provider.fileName);
  if (index < 0) providers.value.push(provider);
  else providers.value.splice(index, 1, provider);
}
</script>

<style lang="scss" scoped src="../../providerList.scss"></style>
