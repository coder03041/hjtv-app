<template>
  <article class="skillsPage">
    <header class="pageHeading">
      <div>
        <h1>{{ translate("技能管理") }}</h1>
        <p>{{ translate("统一管理服务端技能文件与启停状态，编辑 SKILL.md 及参考文档，并一键发布到企业私有插件广场。") }}</p>
      </div>
    </header>

    <div class="toolbar">
      <el-input v-model="search" class="searchInput" :prefixIcon="IconSearch" clearable :maxlength="64" :aria-label="translate('搜索技能')" :placeholder="translate('按名称、显示名或简介搜索')" />
      <div class="toolbarActions">
        <el-button type="primary" :icon="IconPlus" :disabled="busy" @click="openCreate">{{ translate("新建技能") }}</el-button>
        <el-button :icon="IconUpload" :disabled="busy" @click="importInput?.click()">{{ translate("导入技能包") }}</el-button>
        <input ref="importInput" class="fileInput" type="file" accept=".zip,.md" @change="importSkill" />
        <el-button :icon="IconRefresh" :loading="loading" :disabled="busy" @click="load">{{ translate("刷新") }}</el-button>
      </div>
    </div>

    <el-alert v-if="requestError" class="requestError" :title="requestError" type="error" :closable="false" showIcon />

    <el-skeleton v-if="loading && !loaded" class="loadingPanel" :rows="5" animated aria-busy="true" />

    <template v-else>
      <div v-if="!filteredSkills.length" class="emptyState">
        <icon-book-2 :size="30" aria-hidden="true" />
        <p>{{ search.trim() ? translate("没有匹配的技能，请调整搜索关键词。") : translate("当前没有技能，可新建技能或导入技能包。") }}</p>
      </div>
      <div v-else class="skillList">
        <article v-for="item in filteredSkills" :key="item.name" class="skillItem">
          <div class="itemInfo">
            <div class="itemTitle">
              <strong>{{ item.displayName || item.name }}</strong>
              <el-tag v-if="item.builtin" type="info" size="small" effect="plain">{{ translate("内置") }}</el-tag>
              <el-tag v-if="!item.enabled" type="warning" size="small">{{ translate("已停用") }}</el-tag>
            </div>
            <p class="itemName" dir="ltr">{{ item.name }} · v{{ item.version || translate("未标注") }}</p>
            <p v-if="item.description" class="itemDescription">{{ item.description }}</p>
            <div class="itemMeta">
              <span>{{ item.author || translate("未知作者") }}</span>
              <span>{{ translate("文件数") }} {{ item.fileCount }}</span>
              <span v-if="item.isDirectorySkill">{{ translate("目录型技能") }}</span>
            </div>
            <div v-if="item.boundExperts.length" class="boundExperts">
              <span class="metaLabel">{{ translate("已关联技能专家") }}</span>
              <el-tag v-for="expert in item.boundExperts" :key="expert.id" size="small" type="primary" effect="plain">{{ expert.name }}</el-tag>
            </div>
          </div>
          <div class="itemActions">
            <label class="enabledField">
              <span>{{ item.enabled ? translate("已启用") : translate("已停用") }}</span>
              <el-switch :modelValue="item.enabled" :disabled="busy" :aria-label="translate('启用技能')" @change="toggleEnabled(item, $event === true)" />
            </label>
            <el-button :icon="IconCode" size="small" :disabled="busy" @click="openEditor(item)">{{ translate("编辑文件") }}</el-button>
            <el-button :icon="IconEye" size="small" :disabled="busy" @click="openEditor(item, { preview: true })">{{ translate("预览") }}</el-button>
            <el-button type="primary" plain size="small" :icon="IconCloudUpload" :disabled="busy" @click="openPublish(item)">{{ translate("发布到私有广场") }}</el-button>
            <el-button type="danger" plain size="small" :icon="IconTrash" :loading="pendingNames.has(item.name)" :disabled="busy || item.builtin" :title="item.builtin ? translate('内置技能不可删除，可停用或覆盖更新') : translate('删除技能')" @click="removeSkill(item)">{{ translate("删除") }}</el-button>
          </div>
        </article>
      </div>
    </template>

    <el-dialog v-model="editorVisible" class="editorDialog" :title="editorTitle" width="min(1120px, calc(100vw - 24px))" alignCenter appendToBody destroyOnClose :beforeClose="closeEditor" :closeOnClickModal="false" :closeOnPressEscape="!editorSaving" :showClose="!editorSaving" @closed="resetEditor">
      <div class="editorBody">
        <aside class="filePanel" :aria-label="translate('技能文件列表')">
          <p class="panelLabel">{{ translate("技能文件") }}</p>
          <el-skeleton v-if="editorLoading" :rows="4" animated aria-busy="true" />
          <ul v-else class="fileList">
            <li v-for="file in orderedFiles" :key="file">
              <button class="fileItem" :class="{ active: file === activePath }" type="button" :aria-pressed="file === activePath" :disabled="editorLocked" @click="selectFile(file)">
                <icon-file-text :size="16" aria-hidden="true" />
                <span class="fileName" dir="ltr">{{ file }}</span>
                <el-tag v-if="file === mainPath" size="small" type="success" effect="plain">{{ translate("主文件") }}</el-tag>
              </button>
            </li>
          </ul>
          <div class="newFileBlock">
            <p class="panelLabel">{{ translate("新建参考文档") }}</p>
            <el-input v-model="newFilePath" size="small" dir="ltr" :maxlength="200" :disabled="fileCreating || editorLocked" :placeholder="translate('例如：references/guide.md')" @keydown.enter.prevent="createReference" />
            <el-button size="small" :icon="IconPlus" :loading="fileCreating" :disabled="fileCreating || editorLocked" @click="createReference">{{ translate("新建文件") }}</el-button>
          </div>
        </aside>
        <section class="sourcePanel" :aria-label="translate('技能源码')">
          <div class="sourceHeader">
            <div class="sourcePath">
              <strong dir="ltr">{{ activePath || translate("未选择文件") }}</strong>
              <el-tag v-if="activeIsMain" type="success" size="small" effect="plain">{{ translate("SKILL.md 主文件") }}</el-tag>
              <el-tag v-if="dirty" type="warning" size="small">{{ translate("未保存") }}</el-tag>
              <el-tag v-if="previewMode && previewAvailable" type="info" size="small" effect="plain">{{ translate("预览模式") }}</el-tag>
            </div>
            <div class="sourceActions">
              <el-button v-if="previewAvailable" size="small" :icon="previewMode ? IconCode : IconEye" :type="previewMode ? 'default' : 'primary'" plain :disabled="editorLoading || editorSaving || editorLocked" @click="previewMode = !previewMode">{{ previewMode ? translate("继续编辑") : translate("预览") }}</el-button>
              <el-button type="primary" :icon="IconDeviceFloppy" :loading="editorSaving" :disabled="editorSaving || editorLoading || editorLocked || !activePath || !dirty || !!editorReadOnly" @click="saveActiveFile">{{ translate("保存文件") }}</el-button>
            </div>
          </div>
          <p v-if="activeIsMain" class="fieldHint">{{ translate("SKILL.md 中的 name 用于标识技能，不能在编辑器中修改。") }}</p>
          <el-alert v-if="editorReadOnly" class="editorError" :title="editorReadOnly" type="warning" :closable="false" showIcon />
          <el-alert v-if="editorError" class="editorError" :title="editorError" type="error" :closable="false" showIcon />
          <div v-if="previewMode && previewAvailable" class="markdownPreview" :aria-label="translate('技能文档预览')" v-html="previewHtml"></div>
          <el-input v-else v-model="editorContent" class="sourceEditor" type="textarea" :rows="22" dir="ltr" resize="vertical" :disabled="!activePath || editorSaving || editorLoading || editorLocked || !!editorReadOnly" :aria-label="translate('技能源码')" />
        </section>
      </div>
    </el-dialog>

    <el-dialog v-model="createVisible" :title="translate('新建技能')" width="min(560px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!createSaving" :closeOnPressEscape="!createSaving" :showClose="!createSaving" @closed="resetCreate">
      <el-alert v-if="createError" class="dialogError" :title="createError" type="error" :closable="false" showIcon />
      <el-form class="dialogForm" labelPosition="top" :disabled="createSaving" @submit.prevent="submitCreate">
        <el-form-item :label="translate('技能标识（小驼峰）')" required>
          <el-input v-model="createForm.name" dir="ltr" :maxlength="64" :placeholder="translate('例如：ecommerceScript')" />
          <p class="fieldHint">{{ translate("仅允许字母与数字，首字符为小写字母。") }}</p>
        </el-form-item>
        <el-form-item :label="translate('显示名称')">
          <el-input v-model="createForm.displayName" :maxlength="60" :placeholder="translate('例如：电商带货脚本')" />
        </el-form-item>
        <el-form-item :label="translate('简介')" required>
          <el-input v-model="createForm.description" type="textarea" :autosize="{ minRows: 2, maxRows: 4 }" :maxlength="300" showWordLimit :placeholder="translate('简要说明该技能的用途与适用场景')" />
        </el-form-item>
        <el-form-item :label="translate('骨架模板')">
          <el-select v-model="createForm.template">
            <el-option value="blank" :label="translate('空白')" />
            <el-option value="ecommerceLive" :label="translate('参考：电商带货')" />
            <el-option value="vlogOral" :label="translate('参考：Vlog 口播')" />
            <el-option value="tvcCommercial" :label="translate('参考：TVC 广告')" />
            <el-option value="aiComicDrama" :label="translate('参考：AI 漫剧')" />
            <el-option value="aiPetDrama" :label="translate('参考：萌宠短剧')" />
            <el-option value="healingPictureBook" :label="translate('参考：治愈绘本')" />
            <el-option value="knowledgeExplainer" :label="translate('参考：趣味科普')" />
            <el-option value="seedanceDirector" :label="translate('参考：电影分镜导演')" />
            <el-option value="viralRemake" :label="translate('参考：爆款复刻与纯代码视频导演')" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialogActions">
          <el-button :disabled="createSaving" @click="createVisible = false">{{ translate("取消") }}</el-button>
          <el-button type="primary" :loading="createSaving" :disabled="createSaving" @click="submitCreate">{{ translate("创建") }}</el-button>
        </div>
      </template>
    </el-dialog>

    <el-dialog v-model="publishVisible" :title="translate('发布到私有插件广场')" width="min(600px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!publishSaving" :closeOnPressEscape="!publishSaving" :showClose="!publishSaving" @closed="resetPublish">
      <el-alert v-if="publishCos && !publishCos.configured" class="dialogAlert" type="warning" :closable="false" showIcon :title="translate('腾讯云 COS 尚未配置，暂时无法发布到私有广场。')">
        <p class="alertHint">{{ translate("请先在服务端 .env 中配置 COS 相关环境变量并重启服务。") }}</p>
      </el-alert>
      <el-alert v-else-if="publishCosError" class="dialogAlert" type="warning" :closable="false" showIcon :title="publishCosError" />
      <el-alert v-if="publishError" class="dialogAlert" :title="publishError" type="error" :closable="false" showIcon />
      <el-form class="dialogForm" labelPosition="top" :disabled="publishSaving" @submit.prevent="submitPublish">
        <div class="formGrid">
          <el-form-item :label="translate('技能标识')">
            <el-input v-model="publishForm.name" dir="ltr" readonly />
          </el-form-item>
          <el-form-item :label="translate('版本号（SemVer）')" required>
            <el-input v-model="publishForm.version" dir="ltr" :maxlength="40" placeholder="1.0.0" />
          </el-form-item>
        </div>
        <el-form-item :label="translate('显示名称')">
          <el-input v-model="publishForm.displayName" :maxlength="60" />
        </el-form-item>
        <el-form-item :label="translate('简介')">
          <el-input v-model="publishForm.description" type="textarea" :autosize="{ minRows: 2, maxRows: 4 }" :maxlength="300" showWordLimit />
        </el-form-item>
        <el-form-item :label="translate('标签（逗号分隔）')">
          <el-input v-model="publishForm.tags" :maxlength="200" :placeholder="translate('例如：脚本, 带货, 短视频')" />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialogActions">
          <el-button :disabled="publishSaving" @click="publishVisible = false">{{ translate("取消") }}</el-button>
          <el-button type="primary" :loading="publishSaving" :disabled="publishSaving || (!!publishCos && !publishCos.configured)" @click="submitPublish">{{ translate("发布") }}</el-button>
        </div>
      </template>
    </el-dialog>
  </article>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { translate } from "@toonflow/i18n/vue";
import { IconBook2, IconCloudUpload, IconCode, IconDeviceFloppy, IconEye, IconFileText, IconPlus, IconRefresh, IconSearch, IconTrash, IconUpload } from "@tabler/icons-vue";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElOption, ElSelect, ElSkeleton, ElSwitch, ElTag } from "element-plus";
import type { AdminRequest, AdminSkillFileContent, AdminSkillFilesResponse, AdminSkillItem, AdminSkillListResponse, AdminSkillTemplate, CosStatus, CosStatusResponse } from "../types";
import "element-plus/es/components/alert/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/dialog/style/css";
import "element-plus/es/components/form/style/css";
import "element-plus/es/components/form-item/style/css";
import "element-plus/es/components/input/style/css";
import "element-plus/es/components/message/style/css";
import "element-plus/es/components/message-box/style/css";
import "element-plus/es/components/option/style/css";
import "element-plus/es/components/select/style/css";
import "element-plus/es/components/skeleton/style/css";
import "element-plus/es/components/switch/style/css";
import "element-plus/es/components/tag/style/css";

const props = defineProps<{ request: AdminRequest; onSessionExpired?: () => void; enabled?: boolean; saving?: boolean; creationUrl?: string }>();

const skills = ref<AdminSkillItem[]>([]);
const search = ref("");
const loaded = ref(false);
const loading = ref(false);
const requestError = ref("");
const pendingNames = ref(new Set<string>());
const importInput = ref<HTMLInputElement>();
const importing = ref(false);
const lifetime = new AbortController();

const editorVisible = ref(false);
const editorLoading = ref(false);
const editorSaving = ref(false);
const editorError = ref("");
const editorReadOnly = ref("");
const editorSkill = ref<AdminSkillItem>();
const files = ref<string[]>([]);
const mainPath = ref("");
const activePath = ref("");
const activeIsMain = ref(false);
const editorContent = ref("");
const savedContent = ref("");
const previewMode = ref(false);
const newFilePath = ref("");
const fileCreating = ref(false);
// ACT: 编辑器使用操作级 AbortController，关闭或切换技能后迟到的回包不会再写入新技能。
let editorController: AbortController | undefined;
let editorRequestPath = "";
const binarySuffix = /\.(?:png|jpe?g|webp|gif|bmp|ico|avif|mp4|webm|mov|mkv|avi|mp3|wav|flac|ogg|m4a|aac|zip|gz|tar|rar|7z|pdf|woff2?|ttf|otf)$/i;
const overwritePattern = /版本|覆盖|降级|强制安装/;

const createVisible = ref(false);
const createSaving = ref(false);
const createError = ref("");
const createForm = ref({ name: "", displayName: "", description: "", template: "blank" as AdminSkillTemplate });

const publishVisible = ref(false);
const publishSaving = ref(false);
const publishError = ref("");
const publishSkill = ref<AdminSkillItem>();
const publishCos = ref<CosStatus>();
const publishCosError = ref("");
const publishForm = ref({ name: "", version: "", displayName: "", description: "", tags: "" });

const busy = computed(() => loading.value || importing.value || pendingNames.value.size > 0);
const editorLocked = computed(() => !!editorSkill.value && pendingNames.value.has(editorSkill.value.name));
const filteredSkills = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return skills.value;
  return skills.value.filter(item => [item.name, item.displayName, item.description].some(value => value?.toLowerCase().includes(keyword)));
});
const orderedFiles = computed(() => [...files.value].sort((left, right) => {
  if (left === mainPath.value) return -1;
  if (right === mainPath.value) return 1;
  return left.localeCompare(right);
}));
const editorTitle = computed(() => editorSkill.value ? `${translate("编辑技能文件")} · ${editorSkill.value.displayName || editorSkill.value.name}` : translate("编辑技能文件"));
const dirty = computed(() => editorContent.value !== savedContent.value);
const previewAvailable = computed(() => /\.md$/i.test(activePath.value) && !binarySuffix.test(activePath.value) && !editorReadOnly.value);
const previewHtml = computed(() => {
  if (!previewAvailable.value) return "";
  const html = marked.parse(editorContent.value, { async: false, gfm: true, breaks: true }) as string;
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ["a", "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "pre", "code", "strong", "em", "del", "table", "thead", "tbody", "tr", "th", "td", "input", "span", "div"],
    ALLOWED_ATTR: ["href", "title", "target", "rel", "class", "type", "checked", "disabled", "align"],
    ALLOW_DATA_ATTR: false,
  });
});
watch(activePath, path => {
  if (path && !/\.md$/i.test(path)) previewMode.value = false;
});

function isSafeSegment(part: string) {
  return !!part && part !== "." && part !== ".."
    && !/[\\/<>:"|?*\x00-\x1f]/.test(part) && !/[. ]$/.test(part)
    && !/^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(part.split(".")[0]!.trimEnd());
}

function isSafeRelativePath(path: string) {
  if (!path || path.startsWith("/") || path.includes("\\")) return false;
  return path.split("/").every(part => isSafeSegment(part));
}

function isCurrentEditor(controller: AbortController, skillName: string) {
  return editorController === controller && !controller.signal.aborted && editorVisible.value && editorSkill.value?.name === skillName;
}

function abortEditor() {
  editorController?.abort();
  editorController = undefined;
}

function sessionError(cause: unknown) {
  return (cause as { status?: number } | null)?.status === 401;
}

function errorMessage(cause: unknown, fallback: string, inForm = false) {
  if (lifetime.signal.aborted) return;
  if (sessionError(cause)) props.onSessionExpired?.();
  const message = cause instanceof Error ? cause.message : fallback;
  if (inForm) editorError.value = message;
  else requestError.value = message;
}

async function load() {
  if (loading.value) return;
  loading.value = true;
  requestError.value = "";
  try {
    const result = await props.request<AdminSkillListResponse>({ method: "GET", url: "/api/multiTenant/skills/list", signal: lifetime.signal });
    if (lifetime.signal.aborted) return;
    skills.value = Array.isArray(result?.items) ? result.items : [];
    loaded.value = true;
  } catch (cause) {
    errorMessage(cause, translate("读取技能列表失败"));
  } finally {
    loading.value = false;
  }
}

async function toggleEnabled(item: AdminSkillItem, enabled: boolean) {
  if (pendingNames.value.has(item.name) || item.enabled === enabled) return;
  if (!enabled && item.boundExperts.length) {
    const names = item.boundExperts.map(expert => expert.name).join("、");
    try {
      await ElMessageBox.confirm(
        translate("该技能已被以下技能专家引用：") + names + translate("。停用后这些专家将无法使用该技能，是否继续？"),
        translate("停用技能"),
        { confirmButtonText: translate("停用"), cancelButtonText: translate("取消"), type: "warning" },
      );
    } catch { return; }
  }
  pendingNames.value.add(item.name);
  try {
    await props.request<unknown>({ method: "PUT", url: "/api/multiTenant/skills/setEnabled", data: { name: item.name, enabled }, signal: lifetime.signal });
    if (lifetime.signal.aborted) return;
    item.enabled = enabled;
    ElMessage.success(enabled ? translate("技能已启用") : translate("技能已停用"));
  } catch (cause) {
    errorMessage(cause, translate("更新技能状态失败"));
  } finally {
    pendingNames.value.delete(item.name);
  }
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function removeSkill(item: AdminSkillItem) {
  if (busy.value || item.builtin || pendingNames.value.has(item.name)) return;
  if (editorSkill.value?.name === item.name && editorSaving.value) return;
  const notes = [translate("删除后将移除该技能目录及全部参考文件，且无法恢复。")];
  if (editorSkill.value?.name === item.name && dirty.value && !editorReadOnly.value) {
    notes.push(translate("当前编辑器有未保存的修改，删除后将一并丢失。"));
  }
  if (item.boundExperts.length) {
    notes.push(translate("该技能已被以下技能专家引用：") + item.boundExperts.map(expert => expert.name).join("、") + translate("，删除后这些专家将无法继续使用该技能。"));
  }
  try {
    await ElMessageBox.confirm(notes.join(" "), translate("删除技能"), {
      confirmButtonText: translate("确认删除"),
      cancelButtonText: translate("取消"),
      type: "warning",
      confirmButtonClass: "el-button--danger",
    });
  } catch { return; }
  pendingNames.value.add(item.name);
  try {
    await props.request<unknown>({ method: "DELETE", url: "/api/multiTenant/skills/remove", data: { name: item.name }, signal: lifetime.signal });
    if (lifetime.signal.aborted) return;
    if (editorSkill.value?.name === item.name) {
      abortEditor();
      editorVisible.value = false;
    }
    ElMessage.success(translate("技能已删除"));
    await load();
  } catch (cause) {
    errorMessage(cause, translate("删除技能失败"));
  } finally {
    pendingNames.value.delete(item.name);
  }
}

async function importSkill(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || importing.value) return;
  if (!/\.(zip|md)$/i.test(file.name)) {
    requestError.value = translate("仅支持 .zip 或 .md 格式的技能包。");
    return;
  }
  if (!file.size || file.size > 20 * 1024 * 1024) {
    requestError.value = translate("技能包需非空且不超过 20 MB。");
    return;
  }
  importing.value = true;
  requestError.value = "";
  try {
    const fileBase64 = await fileToBase64(file);
    try {
      await props.request<unknown>({ method: "POST", url: "/api/multiTenant/skills/install", data: { fileName: file.name, fileBase64 }, signal: lifetime.signal, timeout: 120_000 });
    } catch (cause) {
      const conflict = (cause as { status?: number } | null)?.status === 409;
      // 只有版本/覆盖语义的 409 才能用强制安装解决；目录冲突等其他 409 直接报错。
      if (!conflict || !overwritePattern.test(cause instanceof Error ? cause.message : "")) throw cause;
      try {
        await ElMessageBox.confirm(
          translate("同名技能已存在且版本冲突，是否强制覆盖安装？覆盖会替换现有技能文件。"),
          translate("版本冲突"),
          { confirmButtonText: translate("强制覆盖"), cancelButtonText: translate("取消"), type: "warning" },
        );
      } catch { return; }
      await props.request<unknown>({ method: "POST", url: "/api/multiTenant/skills/install", data: { fileName: file.name, fileBase64, force: true }, signal: lifetime.signal, timeout: 120_000 });
    }
    if (lifetime.signal.aborted) return;
    ElMessage.success(translate("技能包已导入"));
    await load();
  } catch (cause) {
    errorMessage(cause, translate("导入技能包失败"));
  } finally {
    importing.value = false;
  }
}

function resetEditor() {
  abortEditor();
  editorSkill.value = undefined;
  files.value = [];
  mainPath.value = "";
  activePath.value = "";
  activeIsMain.value = false;
  editorContent.value = "";
  savedContent.value = "";
  previewMode.value = false;
  newFilePath.value = "";
  editorError.value = "";
  editorReadOnly.value = "";
  editorLoading.value = false;
  editorSaving.value = false;
  fileCreating.value = false;
}

async function loadFiles(controller: AbortController, skillName: string) {
  const result = await props.request<AdminSkillFilesResponse>({
    method: "GET", url: "/api/multiTenant/skills/files", params: { name: skillName }, signal: controller.signal,
  });
  if (!isCurrentEditor(controller, skillName)) return false;
  files.value = Array.isArray(result?.files) ? result.files : [];
  mainPath.value = typeof result?.mainPath === "string" ? result.mainPath : "";
  return true;
}

async function readFile(path: string, controller: AbortController, skillName: string) {
  editorRequestPath = path;
  activePath.value = path;
  activeIsMain.value = path === mainPath.value;
  editorReadOnly.value = "";
  editorContent.value = "";
  savedContent.value = "";
  if (binarySuffix.test(path)) {
    editorReadOnly.value = translate("该文件是图片、音视频或压缩包等二进制文件，仅支持查看文件列表，不能在编辑器中修改。");
    return;
  }
  let result: AdminSkillFileContent;
  try {
    result = await props.request<AdminSkillFileContent>({
      method: "POST", url: "/api/multiTenant/skills/read",
      data: { name: skillName, ...(path === mainPath.value ? {} : { path }) }, signal: controller.signal,
    });
  } catch (cause) {
    if ((cause as { status?: number } | null)?.status !== 415) throw cause;
    if (!isCurrentEditor(controller, skillName) || editorRequestPath !== path) return;
    editorReadOnly.value = translate("该文件不是受支持的 UTF-8 文本，已切换为只读，保存已禁用。");
    return;
  }
  // 回包前确认仍是当前打开的技能与文件，避免迟到响应串写到新内容。
  if (!isCurrentEditor(controller, skillName) || editorRequestPath !== path) return;
  activePath.value = path;
  activeIsMain.value = result?.isMain === true || path === mainPath.value;
  editorContent.value = typeof result?.content === "string" ? result.content : "";
  savedContent.value = editorContent.value;
}

async function openEditor(item: AdminSkillItem, options?: { preview?: boolean }) {
  if (busy.value) return;
  abortEditor();
  const controller = new AbortController();
  editorController = controller;
  const skillName = item.name;
  editorSkill.value = item;
  editorError.value = "";
  editorReadOnly.value = "";
  previewMode.value = options?.preview === true;
  editorContent.value = "";
  savedContent.value = "";
  files.value = [];
  mainPath.value = "";
  activePath.value = "";
  activeIsMain.value = false;
  editorVisible.value = true;
  editorLoading.value = true;
  try {
    const ok = await loadFiles(controller, skillName);
    if (!ok || !isCurrentEditor(controller, skillName)) return;
    const first = mainPath.value || orderedFiles.value[0];
    if (first) await readFile(first, controller, skillName);
    else editorError.value = translate("该技能没有可编辑的文件。");
  } catch (cause) {
    if (controller.signal.aborted) return;
    errorMessage(cause, translate("读取技能文件失败"), true);
  } finally {
    if (editorController === controller) editorLoading.value = false;
  }
}

async function selectFile(path: string) {
  const controller = editorController;
  const skillName = editorSkill.value?.name;
  if (!controller || !skillName || editorLoading.value || editorLocked.value || path === activePath.value) return;
  if (dirty.value) {
    try {
      await ElMessageBox.confirm(translate("当前文件有未保存的修改，切换文件将丢失这些修改，是否继续？"), translate("切换文件"), {
        confirmButtonText: translate("放弃修改"), cancelButtonText: translate("取消"), type: "warning",
      });
    } catch { return; }
  }
  editorLoading.value = true;
  editorError.value = "";
  try {
    await readFile(path, controller, skillName);
  } catch (cause) {
    if (controller.signal.aborted) return;
    errorMessage(cause, translate("读取技能文件失败"), true);
  } finally {
    if (editorController === controller) editorLoading.value = false;
  }
}

async function saveActiveFile() {
  const controller = editorController;
  const skillName = editorSkill.value?.name;
  const requestPath = activePath.value;
  if (!controller || !skillName || !requestPath || editorSaving.value || editorLocked.value || !dirty.value || editorReadOnly.value) return;
  editorSaving.value = true;
  editorError.value = "";
  try {
    await props.request<unknown>({
      method: "PUT", url: "/api/multiTenant/skills/save",
      data: { name: skillName, content: editorContent.value, ...(requestPath === mainPath.value ? {} : { path: requestPath }) },
      signal: controller.signal,
    });
    if (!isCurrentEditor(controller, skillName) || activePath.value !== requestPath) return;
    savedContent.value = editorContent.value;
    ElMessage.success(translate("文件已保存"));
  } catch (cause) {
    if (controller.signal.aborted) return;
    errorMessage(cause, translate("保存技能文件失败"), true);
  } finally {
    if (editorController === controller) editorSaving.value = false;
  }
}

async function closeEditor(done: () => void) {
  if (editorSaving.value) return;
  if (dirty.value) {
    try {
      await ElMessageBox.confirm(translate("当前文件有未保存的修改，关闭后将丢失这些修改，是否继续？"), translate("关闭编辑器"), {
        confirmButtonText: translate("放弃修改"), cancelButtonText: translate("取消"), type: "warning",
      });
    } catch { return; }
  }
  abortEditor();
  done();
}

async function createReference() {
  const controller = editorController;
  const skillName = editorSkill.value?.name;
  if (!controller || !skillName || editorLoading.value || editorLocked.value || fileCreating.value) return;
  const path = newFilePath.value.trim();
  if (!path.endsWith(".md") || !isSafeRelativePath(path)) {
    editorError.value = translate("请输入合法的相对路径，例如 references/guide.md。");
    return;
  }
  if (files.value.includes(path)) {
    editorError.value = translate("该文件已存在。");
    return;
  }
  fileCreating.value = true;
  editorError.value = "";
  try {
    await props.request<unknown>({
      method: "POST", url: "/api/multiTenant/skills/createFile",
      data: { name: skillName, path, content: "" }, signal: controller.signal,
    });
    if (!isCurrentEditor(controller, skillName)) return;
    newFilePath.value = "";
    await loadFiles(controller, skillName);
    if (!files.value.includes(path)) return;
    if (dirty.value) {
      try {
        await ElMessageBox.confirm(translate("当前文件有未保存的修改，打开新文档将丢失这些修改，是否继续？"), translate("打开新文档"), {
          confirmButtonText: translate("放弃修改"), cancelButtonText: translate("取消"), type: "warning",
        });
      } catch {
        ElMessage.success(translate("参考文档已创建"));
        return;
      }
    }
    await readFile(path, controller, skillName);
    ElMessage.success(translate("参考文档已创建"));
  } catch (cause) {
    if (controller.signal.aborted) return;
    errorMessage(cause, translate("新建参考文档失败"), true);
  } finally {
    if (editorController === controller) fileCreating.value = false;
  }
}

function openCreate() {
  if (busy.value) return;
  createForm.value = { name: "", displayName: "", description: "", template: "blank" };
  createError.value = "";
  createVisible.value = true;
}

function resetCreate() {
  createError.value = "";
  createForm.value = { name: "", displayName: "", description: "", template: "blank" };
}

async function submitCreate() {
  if (createSaving.value) return;
  const name = createForm.value.name.trim();
  const description = createForm.value.description.trim();
  if (!/^[a-z][a-zA-Z0-9]*$/.test(name)) {
    createError.value = translate("技能标识需为小驼峰格式，仅包含字母与数字，首字符为小写字母。");
    return;
  }
  if (!description) {
    createError.value = translate("请填写技能简介。");
    return;
  }
  createSaving.value = true;
  createError.value = "";
  try {
    await props.request<unknown>({
      method: "POST", url: "/api/multiTenant/skills/create",
      data: {
        name,
        ...(createForm.value.displayName.trim() ? { displayName: createForm.value.displayName.trim() } : {}),
        description,
        template: createForm.value.template,
      },
      signal: lifetime.signal,
    });
    if (lifetime.signal.aborted) return;
    createVisible.value = false;
    ElMessage.success(translate("技能已创建"));
    await load();
  } catch (cause) {
    if (lifetime.signal.aborted) return;
    if (sessionError(cause)) props.onSessionExpired?.();
    createError.value = cause instanceof Error ? cause.message : translate("创建技能失败");
  } finally {
    createSaving.value = false;
  }
}

function nextVersion(value: string) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(value.trim());
  if (!match) return value.trim() || "1.0.0";
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
}

async function openPublish(item: AdminSkillItem) {
  if (busy.value) return;
  publishSkill.value = item;
  publishError.value = "";
  publishCos.value = undefined;
  publishCosError.value = "";
  publishForm.value = {
    name: item.name,
    version: nextVersion(item.version || "1.0.0"),
    displayName: item.displayName || "",
    description: item.description || "",
    tags: "",
  };
  publishVisible.value = true;
  try {
    const result = await props.request<CosStatusResponse>({ method: "GET", url: "/api/multiTenant/pluginMarket/cosStatus", signal: lifetime.signal });
    if (!lifetime.signal.aborted) publishCos.value = result?.status;
  } catch (cause) {
    if (lifetime.signal.aborted) return;
    if (sessionError(cause)) props.onSessionExpired?.();
    publishCosError.value = translate("无法确认 COS 配置状态，发布可能失败。");
  }
}

function resetPublish() {
  publishSkill.value = undefined;
  publishCos.value = undefined;
  publishCosError.value = "";
  publishError.value = "";
  publishForm.value = { name: "", version: "", displayName: "", description: "", tags: "" };
}

async function submitPublish() {
  if (!publishSkill.value || publishSaving.value) return;
  const version = publishForm.value.version.trim();
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
    publishError.value = translate("版本号需符合 SemVer 格式，例如 1.0.0。");
    return;
  }
  const tags = [...new Set(publishForm.value.tags.split(/[,，]/).map(tag => tag.trim()).filter(Boolean))].slice(0, 10);
  publishSaving.value = true;
  publishError.value = "";
  try {
    await props.request<unknown>({
      method: "POST", url: "/api/multiTenant/skills/publishToMarket",
      data: {
        name: publishSkill.value.name,
        version,
        ...(publishForm.value.displayName.trim() ? { displayName: publishForm.value.displayName.trim() } : {}),
        ...(publishForm.value.description.trim() ? { description: publishForm.value.description.trim() } : {}),
        ...(tags.length ? { tags } : {}),
      },
      signal: lifetime.signal,
      timeout: 120_000,
    });
    if (lifetime.signal.aborted) return;
    publishVisible.value = false;
    ElMessage.success(translate("技能已发布到私有插件广场"));
  } catch (cause) {
    if (lifetime.signal.aborted) return;
    if (sessionError(cause)) props.onSessionExpired?.();
    publishError.value = cause instanceof Error ? cause.message : translate("发布到私有广场失败");
  } finally {
    publishSaving.value = false;
  }
}

onMounted(load);
onBeforeUnmount(() => {
  abortEditor();
  lifetime.abort();
  ElMessageBox.close();
});
</script>

<style lang="scss" scoped>
.skillsPage {
  display: grid;
  gap: 24px;
  width: 100%;
  min-width: 0;
  color: var(--el-text-color-primary);

  :deep(.el-button + .el-button) { margin-left: 0; }

  .pageHeading {
    h1 { margin: 0; font-size: 26px; font-weight: 600; line-height: 1.4; letter-spacing: 0; }
    p { max-width: 72ch; margin: 6px 0 0; color: var(--el-text-color-regular); font-size: 14px; line-height: 1.7; overflow-wrap: anywhere; }
  }

  .toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px 16px;
    padding: 16px 18px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;

    .searchInput {
      flex: 1 1 260px;
      max-width: 420px;
      :deep(.el-input__wrapper) { min-height: 36px; }
    }
    .toolbarActions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      margin-left: auto;

      .el-button { min-height: 36px; margin: 0; }
      .el-button + .el-button { margin-left: 0; }
    }
    .fileInput { display: none; }
  }

  .requestError { align-items: flex-start; :deep(.el-alert__title) { line-height: 1.7; overflow-wrap: anywhere; } }
  .loadingPanel { padding: 24px 0; }

  .emptyState {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 56px 20px;
    border: 1px dashed var(--el-border-color);
    border-radius: 16px;
    background: var(--el-fill-color-lighter);
    color: var(--el-text-color-secondary);
    text-align: center;

    p { max-width: 52ch; margin: 0; font-size: 14px; line-height: 1.7; overflow-wrap: anywhere; }
  }

  .skillList {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .skillItem {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 18px;
    padding: 18px 20px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 16px;
    background: var(--el-bg-color-overlay);

    .itemInfo { min-width: 0; }

    .itemTitle {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;

      strong { font-size: 15px; font-weight: 600; line-height: 1.5; overflow-wrap: anywhere; }
    }

    .itemName {
      margin: 4px 0 0;
      color: var(--el-text-color-secondary);
      font-size: 12px;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }

    .itemDescription {
      margin: 6px 0 0;
      color: var(--el-text-color-regular);
      font-size: 13px;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }

    .itemMeta {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 16px;
      margin-top: 6px;
      color: var(--el-text-color-secondary);
      font-size: 12px;
      line-height: 1.6;
    }

    .boundExperts {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;

      .metaLabel { color: var(--el-text-color-secondary); font-size: 12px; }
    }

    .itemActions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 10px;

      .el-button { min-height: 32px; margin: 0; }
      .el-button + .el-button { margin-left: 0; }
      .enabledField {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        margin-inline-end: 4px;
        color: var(--el-text-color-regular);
        font-size: 13px;
        white-space: nowrap;
      }
    }
  }

  @media (max-width: 760px) {
    .pageHeading h1 { font-size: 23px; }
    .toolbar .searchInput { flex-basis: 100%; max-width: 100%; }
    .toolbar .toolbarActions { width: 100%; margin-left: 0; }
    .skillItem { grid-template-columns: minmax(0, 1fr); }
    .skillItem .itemActions { justify-content: flex-start; }
  }
}

.editorBody {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 18px;
  min-height: 0;

  .filePanel {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 12px;
    padding: 16px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 16px;
    background: var(--el-fill-color-lighter);

    .panelLabel {
      margin: 0;
      color: var(--el-text-color-secondary);
      font-size: 12px;
      line-height: 1.5;
    }

    .fileList {
      display: flex;
      flex-direction: column;
      gap: 2px;
      max-height: 300px;
      margin: 0;
      padding: 0;
      overflow: auto;
      list-style: none;

      .fileItem {
        display: flex;
        align-items: center;
        width: 100%;
        gap: 8px;
        padding: 9px 10px;
        border: 0;
        border-radius: var(--el-border-radius-base);
        background: transparent;
        color: var(--el-text-color-regular);
        font: inherit;
        font-size: 13px;
        text-align: left;
        cursor: pointer;

        &:disabled { cursor: not-allowed; opacity: 0.6; }
        .fileName { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        svg { flex-shrink: 0; }
        &:hover:not(:disabled) { background: var(--el-fill-color); }
        &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }
        &.active { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
      }
    }

    .newFileBlock {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-top: 12px;
      border-top: 1px solid var(--el-border-color-lighter);

      .el-button { min-height: 32px; margin: 0; }
    }
  }

  .sourcePanel {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 12px;

    .sourceHeader {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;

      .sourcePath {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        min-width: 0;

        strong { min-width: 0; font-size: 13px; overflow-wrap: anywhere; }
      }

      .sourceActions {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
      }

      .el-button { min-height: 36px; margin: 0; }
      .el-button + .el-button { margin-left: 0; }
    }

    .fieldHint { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
    .editorError { margin: 0; }
    .sourceEditor {
      flex: 1;

      :deep(.el-textarea__inner) {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 13px;
        line-height: 1.7;
        tab-size: 2;
      }
    }

    .markdownPreview {
      flex: 1;
      min-height: 480px;
      max-height: 70vh;
      padding: 20px 22px;
      overflow: auto;
      border: 1px solid var(--el-border-color-light);
      border-radius: var(--el-border-radius-base);
      background: var(--el-bg-color);
      color: var(--el-text-color-primary);
      font-size: 14px;
      line-height: 1.75;
      overflow-wrap: anywhere;

      :deep(h1), :deep(h2), :deep(h3), :deep(h4), :deep(h5), :deep(h6) {
        margin: 1.25em 0 0.6em;
        font-weight: 600;
        line-height: 1.4;

        &:first-child { margin-top: 0; }
      }
      :deep(h1) { font-size: 22px; padding-bottom: 8px; border-bottom: 1px solid var(--el-border-color-lighter); }
      :deep(h2) { font-size: 18px; padding-bottom: 6px; border-bottom: 1px solid var(--el-border-color-lighter); }
      :deep(h3) { font-size: 16px; }
      :deep(p), :deep(ul), :deep(ol), :deep(blockquote), :deep(pre), :deep(table) { margin: 0 0 1em; }
      :deep(ul), :deep(ol) { padding-left: 1.5em; }
      :deep(li + li) { margin-top: 4px; }
      :deep(a) { color: var(--el-color-primary); text-decoration: none; }
      :deep(a:hover) { text-decoration: underline; }
      :deep(code) {
        padding: 2px 5px;
        border-radius: 4px;
        background: var(--el-fill-color-light);
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 0.92em;
      }
      :deep(pre) {
        padding: 12px 14px;
        overflow: auto;
        border-radius: 8px;
        background: var(--el-fill-color-light);

        code { padding: 0; background: transparent; }
      }
      :deep(blockquote) {
        padding: 6px 14px;
        border-left: 3px solid var(--el-border-color);
        color: var(--el-text-color-regular);
        background: var(--el-fill-color-lighter);
      }
      :deep(table) {
        width: 100%;
        border-collapse: collapse;
        font-size: 13px;
      }
      :deep(th), :deep(td) {
        padding: 8px 10px;
        border: 1px solid var(--el-border-color-light);
        text-align: left;
        vertical-align: top;
      }
      :deep(th) { background: var(--el-fill-color-light); font-weight: 600; }
      :deep(hr) { margin: 1.4em 0; border: 0; border-top: 1px solid var(--el-border-color-lighter); }
      :deep(input[type="checkbox"]) { margin-right: 6px; vertical-align: middle; }
    }
  }
}

.dialogError, .dialogAlert { margin-bottom: 16px; }
.alertHint { margin: 6px 0 0; font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }

.dialogForm {
  :deep(.el-form-item) { margin-bottom: 18px; }
  :deep(.el-form-item:last-child) { margin-bottom: 0; }
  :deep(.el-form-item__label) { height: auto; padding-bottom: 6px; line-height: 1.5; }
  :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 36px; }
  .el-select { width: 100%; }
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
}

.fieldHint { margin: 6px 0 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }

@media (max-width: 760px) {
  .editorBody { grid-template-columns: minmax(0, 1fr); }
  .formGrid { grid-template-columns: minmax(0, 1fr); }
}
</style>
