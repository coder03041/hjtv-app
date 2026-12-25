<template>
  <article class="expertsPage" :class="{ embedded }">
    <header class="pageHeading">
      <div class="headingText">
        <h1 v-if="!embedded">{{ translate("技能专家") }}</h1>
        <p>{{ translate("后台配置实时控制用户端首页展示，并在服务端向 Agent 注入对应系统提示词与技能。") }}</p>
        <div v-if="storage || dirty" class="headingMeta">
          <el-tag v-if="storage" class="storageTag" :type="storageTagType" size="small" effect="light" :title="storageLabel">{{ storageLabel }}</el-tag>
          <el-tag v-if="dirty" class="dirtyTag" type="warning" size="small">{{ translate("有未保存的修改") }}</el-tag>
        </div>
      </div>
      <div class="headingActions">
        <el-button :icon="IconRefresh" :loading="loading" :disabled="busy" @click="reload">{{ translate("重新加载") }}</el-button>
        <el-button :icon="IconPlus" :disabled="busy" @click="openCreate">{{ translate("新增专家") }}</el-button>
        <el-button type="primary" :icon="IconCheck" :class="{ dirtyHighlight: dirty }" :loading="saving" :disabled="busy || !dirty" @click="save">{{ translate("保存更改") }}</el-button>
      </div>
    </header>

    <el-alert v-if="requestError" class="requestError" :title="requestError" type="error" :closable="false" showIcon />

    <el-skeleton v-if="loading && !loaded" class="loadingPanel" :rows="5" animated aria-busy="true" />

    <template v-else>
      <div v-if="!items.length" class="emptyState">
        <icon-sparkles :size="30" aria-hidden="true" />
        <p>{{ translate("当前没有配置专家，用户端首页将自动隐藏专家切换区。") }}</p>
      </div>
      <div v-else class="expertList">
        <article v-for="(item, index) in items" :key="item.id" class="expertItem" :style="accentStyle(item.accentColor)">
          <span class="itemCover">
            <img v-if="showAvatar(item)" :src="item.avatarUrl" alt="" @error="markAvatarFailed(item)" />
            <component :is="expertIcon(item.icon)" v-else :size="24" aria-hidden="true" />
          </span>
          <div class="itemInfo">
            <div class="itemTitle">
              <strong>{{ item.name }}</strong>
              <el-tag v-if="item.isDefault" type="success" size="small">{{ translate("默认") }}</el-tag>
              <el-tag v-if="!item.visible" type="info" size="small">{{ translate("已隐藏") }}</el-tag>
            </div>
            <p v-if="item.subtitle" class="itemSubtitle">{{ item.subtitle }}</p>
            <div v-if="item.skillNames.length" class="itemSkills">
              <el-tag v-for="name in item.skillNames" :key="name" :type="skillState(name) === 'enabled' ? 'info' : 'warning'" :effect="skillState(name) === 'disabled' ? 'plain' : 'light'" size="small">
                {{ skillDisplayName(name) }}{{ skillStateLabel(name) }}
              </el-tag>
            </div>
          </div>
          <div class="itemActions">
            <label class="visibilityField">
              <span>{{ translate("用户端展示") }}</span>
              <el-switch :modelValue="item.visible" :disabled="busy" :aria-label="translate('用户端展示')" @change="toggleVisible(item, $event)" />
            </label>
            <span class="actionDivider" aria-hidden="true" />
            <el-button text circle :icon="IconArrowUp" :disabled="busy || index === 0" :aria-label="translate('上移')" :title="translate('上移')" @click="moveItem(index, -1)" />
            <el-button text circle :icon="IconArrowDown" :disabled="busy || index === items.length - 1" :aria-label="translate('下移')" :title="translate('下移')" @click="moveItem(index, 1)" />
            <el-button text :icon="IconStar" :type="item.isDefault ? 'success' : 'primary'" :disabled="busy || item.isDefault" @click="setDefault(item)">{{ translate("设为默认") }}</el-button>
            <el-button text :icon="IconPencil" :disabled="busy" @click="openEdit(item)">{{ translate("编辑") }}</el-button>
            <el-button text type="danger" :icon="IconTrash" :disabled="busy" @click="removeItem(item)">{{ translate("删除") }}</el-button>
          </div>
        </article>
      </div>
    </template>

    <el-dialog v-model="dialogVisible" class="expertDialog" :title="editingId ? translate('编辑技能专家') : translate('新增技能专家')" width="min(860px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!formSaving && !aiFilling" :closeOnPressEscape="!formSaving && !aiFilling" :showClose="!formSaving && !aiFilling" @opened="formRef?.clearValidate()" @closed="resetAiFill">
      <div class="dialogBody">
        <section class="expertPreview" :style="accentStyle(form.accentColor)" aria-label="用户端卡片预览">
          <p class="previewLabel">{{ translate("用户端卡片预览") }}</p>
          <div class="previewRow">
            <div class="previewColumn">
              <span class="previewStateLabel">{{ translate("选中态") }}</span>
              <div class="previewCard selected">
                <span class="previewCover">
                  <img v-if="showFormAvatar" :src="form.avatarUrl" alt="" @error="formAvatarFailed = true" />
                  <component :is="expertIcon(form.icon)" v-else :size="24" aria-hidden="true" />
                </span>
                <span class="previewName">{{ form.name || translate("专家名称") }}</span>
                <span class="previewStatus ready"><span class="previewDot" aria-hidden="true" />{{ translate("当前专家") }}</span>
              </div>
            </div>
            <div class="previewColumn">
              <span class="previewStateLabel">{{ translate("未选中态") }}</span>
              <div class="previewCard">
                <span class="previewCover">
                  <img v-if="showFormAvatar" :src="form.avatarUrl" alt="" @error="formAvatarFailed = true" />
                  <component :is="expertIcon(form.icon)" v-else :size="24" aria-hidden="true" />
                </span>
                <span class="previewName">{{ form.name || translate("专家名称") }}</span>
                <span class="previewStatus"><span class="previewDot" aria-hidden="true" />{{ translate("点击切换") }}</span>
              </div>
            </div>
          </div>
        </section>

        <section class="aiFillPanel" aria-label="大模型一键识别填充">
          <div class="aiFillHeading">
            <strong class="aiFillTitle"><icon-wand :size="16" aria-hidden="true" />{{ translate("大模型一键识别填充") }}</strong>
            <span class="fieldHint">{{ translate("输入专家方向描述，或先选择关联技能；一键识别并填充名称、简介、图标、绑定技能、开场灵感和系统提示词等表单。") }}</span>
          </div>
          <el-input v-model="aiBrief" type="textarea" :autosize="{ minRows: 2, maxRows: 4 }" :maxlength="2000" showWordLimit :disabled="formSaving || aiFilling" :placeholder="translate('例如：面向电玩城门店的同城获客短视频专家，主打抓娃娃挑战与到店引流；留空时按已选技能文档识别')" />
          <div class="aiFillActions">
            <span class="fieldHint">{{ translate("仅填充表单，不会自动保存；填充后可继续修改。") }}</span>
            <el-button type="primary" :icon="IconWand" :loading="aiFilling" :disabled="formSaving || aiFilling" @click="aiFill">{{ translate("一键识别填充") }}</el-button>
          </div>
          <el-alert v-if="aiError" class="formError" :title="aiError" type="error" :closable="false" showIcon />
        </section>

        <el-alert v-if="formError" class="formError" :title="formError" type="error" :closable="false" showIcon />

        <el-form ref="formRef" class="expertForm" :model="form" :rules="formRules" labelPosition="top" :disabled="formSaving || aiFilling" @submit.prevent="submitForm">
          <div class="formGrid">
            <el-form-item :label="translate('名称')" prop="name" required>
              <el-input v-model="form.name" :maxlength="40" showWordLimit :placeholder="translate('例如：电商带货')" />
            </el-form-item>
            <el-form-item :label="translate('唯一标识')" prop="id" required>
              <el-input v-model="form.id" :maxlength="64" dir="ltr" :disabled="!!editingId" :placeholder="translate('例如：ecommerceLive')" />
            </el-form-item>
            <el-form-item class="fullField" :label="translate('简短说明')" prop="subtitle">
              <el-input v-model="form.subtitle" :maxlength="80" showWordLimit :placeholder="translate('一句话说明这个专家擅长什么')" />
            </el-form-item>
            <el-form-item class="fullField" :label="translate('图标')" required>
              <div class="iconGrid" role="radiogroup" :aria-label="translate('图标')">
                <button v-for="icon in skillExpertIcons" :key="icon" class="iconChoice" :class="{ selected: form.icon === icon }" type="button" role="radio" :aria-checked="form.icon === icon" :title="icon" @click="form.icon = icon">
                  <component :is="iconComponents[icon]" :size="19" aria-hidden="true" />
                </button>
              </div>
            </el-form-item>
            <el-form-item class="fullField" :label="translate('主题色')" prop="accentColor" required>
              <div class="colorField">
                <button v-for="color in accentPresets" :key="color" class="colorSwatch" :class="{ selected: form.accentColor.toLowerCase() === color }" type="button" :style="{ backgroundColor: color }" :aria-label="color" :title="color" @click="form.accentColor = color" />
                <el-color-picker :modelValue="form.accentColor" size="small" :predefine="accentPresets" @change="changeAccent" />
                <el-input v-model="form.accentColor" class="colorInput" :maxlength="7" dir="ltr" />
              </div>
            </el-form-item>
            <el-form-item class="fullField" :label="translate('自定义封面图')" prop="avatarUrl">
              <div class="avatarField">
                <el-input v-model="form.avatarUrl" :maxlength="1024" dir="ltr" :placeholder="translate('可选，http(s) 链接或以 / 开头的站内路径')" />
                <el-button v-if="form.avatarUrl" :disabled="formSaving" @click="form.avatarUrl = ''">{{ translate("清空") }}</el-button>
              </div>
            </el-form-item>
            <el-form-item class="fullField" :label="translate('关联技能')" prop="skillNames">
              <el-select v-model="form.skillNames" multiple filterable :multipleLimit="5" :noDataText="translate('当前没有已安装的技能')" :placeholder="translate('最多选择 5 个技能')">
                <el-option v-for="skill in skills" :key="skill.name" :value="skill.name" :label="skillLabel(skill)" :disabled="skill.enabled === false && !form.skillNames.includes(skill.name)" />
                <el-option v-for="name in missingSkillNames" :key="name" :value="name" :label="`${name}${translate('（未安装）')}`" disabled />
              </el-select>
              <p class="fieldHint">{{ translate("关联技能会随专家在用户端卡片展示；已禁用的技能无法新增关联，但可取消已关联项。") }}</p>
            </el-form-item>
            <el-form-item class="fullField" :label="translate('专属系统提示词')" prop="systemPrompt">
              <el-input v-model="form.systemPrompt" type="textarea" :autosize="{ minRows: 4, maxRows: 10 }" :maxlength="8000" showWordLimit :placeholder="translate('描述该专家的创作风格、关注重点与输出要求')" />
              <p class="fieldHint">{{ translate("专属系统提示词仅在服务端注入 Agent，不会暴露给普通用户。") }}</p>
            </el-form-item>
            <el-form-item class="fullField" :label="translate('一键成片默认规格')" prop="autoDefaults">
              <el-input v-model="form.autoDefaults" type="textarea" :autosize="{ minRows: 3, maxRows: 8 }" :maxlength="2000" showWordLimit :placeholder="translate('描述一键成片默认的画面比例、时长、风格与节奏要求')" />
              <p class="fieldHint">{{ translate("留空时继承所绑定技能的默认规格，未绑定技能时使用通用规格。") }}</p>
            </el-form-item>
            <el-form-item class="fullField" :label="translate('首页输入框引导语')" prop="placeholder">
              <el-input v-model="form.placeholder" :maxlength="200" showWordLimit :placeholder="translate('选中该专家时，首页输入框展示的提示语')" />
            </el-form-item>
            <el-form-item class="fullField" :label="translate('一键灵感开场模板')">
              <div class="starterEditor">
                <div v-for="(_prompt, index) in form.starterPrompts" :key="index" class="starterRow">
                  <el-input v-model="form.starterPrompts[index]" :maxlength="120" showWordLimit :placeholder="translate('例如：30 秒防晒霜痛点反转带货脚本…')" />
                  <el-button text type="danger" :icon="IconTrash" :disabled="formSaving" :aria-label="translate('删除这条灵感')" :title="translate('删除')" @click="removeStarterPrompt(index)" />
                </div>
                <div class="starterActions">
                  <el-button :icon="IconPlus" :disabled="formSaving || form.starterPrompts.length >= 6" @click="addStarterPrompt">{{ translate("添加一条灵感") }}</el-button>
                  <span class="fieldHint">{{ translate("最多 6 条，每条 1–120 个字符；展示在用户端首页输入框下方，点击即可填入。") }}</span>
                </div>
              </div>
            </el-form-item>
            <el-form-item :label="translate('在用户端展示使用')">
              <el-switch v-model="form.visible" :aria-label="translate('在用户端展示使用')" />
            </el-form-item>
            <el-form-item :label="translate('设为默认选中专家')">
              <el-switch v-model="form.isDefault" :disabled="!form.visible" :aria-label="translate('设为默认选中专家')" />
            </el-form-item>
          </div>
        </el-form>
      </div>
      <template #footer>
        <div class="dialogActions">
          <el-button :disabled="formSaving || aiFilling" @click="dialogVisible = false">{{ translate("取消") }}</el-button>
          <el-button type="primary" :loading="formSaving" :disabled="formSaving || aiFilling" @click="submitForm">{{ translate("确定") }}</el-button>
        </div>
      </template>
    </el-dialog>
  </article>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type Component, type CSSProperties } from "vue";
import { translate } from "@toonflow/i18n/vue";
import { isSafeAvatarUrl, skillExpertColorPattern, skillExpertIcons, skillExpertIdPattern } from "@toonflow/multi-tenant-experts/config";
import type { SkillExpert, SkillExpertIcon, SkillExpertSkillOption, SkillExpertsSnapshot } from "@toonflow/multi-tenant-experts/config";
import { IconArrowDown, IconArrowUp, IconBolt, IconCamera, IconCheck, IconMicrophone, IconMovie, IconPalette, IconPencil, IconPlus, IconRefresh, IconShoppingCart, IconSpeakerphone, IconSparkles, IconStar, IconTrash, IconVideo, IconWand } from "@tabler/icons-vue";
import { ElAlert, ElButton, ElColorPicker, ElDialog, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElOption, ElSelect, ElSkeleton, ElSwitch, ElTag, type FormInstance, type FormRules } from "element-plus";
import type { AdminRequest } from "../types";
import "element-plus/es/components/alert/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/color-picker/style/css";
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

type ExpertStorage = { provider: "mysql" | "sqlite" | "file"; target: string };
type ExpertPayload = Omit<SkillExpert, "autoDefaults"> & { autoDefaults?: string };
type ExpertRecord = Omit<SkillExpert, "autoDefaults"> & { autoDefaults: string };
type ExpertsSnapshotPayload = Omit<SkillExpertsSnapshot, "items"> & { items: ExpertPayload[] };
type ExpertsSnapshot = ExpertsSnapshotPayload & { skills?: SkillExpertSkillOption[]; storage?: ExpertStorage };
type AiFillExpertResult = {
  id?: string;
  name: string;
  subtitle: string;
  icon: SkillExpertIcon;
  accentColor: string;
  skillNames: string[];
  starterPrompts: string[];
  systemPrompt: string;
  autoDefaults: string;
  placeholder: string;
};

const props = withDefaults(defineProps<{
  request: AdminRequest;
  onSessionExpired?: () => void;
  getUrl?: string;
  saveUrl?: string;
  aiFillUrl?: string;
  embedded?: boolean;
}>(), {
  getUrl: "/api/multiTenant/experts/get",
  saveUrl: "/api/multiTenant/experts/save",
  aiFillUrl: "/api/multiTenant/experts/aiFill",
  embedded: false,
});
const emit = defineEmits<{ saved: [items: SkillExpert[]] }>();

const iconComponents: Record<SkillExpertIcon, Component> = {
  shoppingCart: IconShoppingCart,
  video: IconVideo,
  movie: IconMovie,
  sparkles: IconSparkles,
  camera: IconCamera,
  megaphone: IconSpeakerphone,
  wand: IconWand,
  palette: IconPalette,
  microphone: IconMicrophone,
  bolt: IconBolt,
};
const accentPresets = ["#3b82f6", "#6366f1", "#8b5cf6", "#ec4899", "#f97316", "#f59e0b", "#10b981", "#06b6d4"];
const items = ref<ExpertRecord[]>([]);
const savedItems = ref<ExpertRecord[]>([]);
const revision = ref(0);
const skills = ref<SkillExpertSkillOption[]>([]);
const storage = ref<ExpertStorage>();
const loaded = ref(false);
const loading = ref(true);
const saving = ref(false);
const formSaving = ref(false);
const confirmingReload = ref(false);
const dialogVisible = ref(false);
const editingId = ref("");
const formRef = ref<FormInstance>();
const formError = ref("");
const requestError = ref("");
const failedAvatars = ref<Record<string, boolean>>({});
const formAvatarFailed = ref(false);
const form = ref<ExpertRecord>(blankForm());
const aiBrief = ref("");
const aiFilling = ref(false);
const aiError = ref("");
let aiFillController: AbortController | undefined;
const controller = new AbortController();
const busy = computed(() => loading.value || saving.value || confirmingReload.value);
const dirty = computed(() => JSON.stringify(items.value) !== JSON.stringify(savedItems.value));
const missingSkillNames = computed(() => form.value.skillNames.filter(name => !skills.value.some(skill => skill.name === name)));
const storageLabel = computed(() => {
  const value = storage.value;
  if (!value) return "";
  const provider = value.provider === "mysql" ? "MySQL" : value.provider === "sqlite" ? "SQLite" : translate("本地文件");
  return value.target ? `${provider} · ${value.target}` : provider;
});
const storageTagType = computed<"success" | "info">(() => storage.value?.provider === "mysql" ? "success" : "info");
const showFormAvatar = computed(() => !!form.value.avatarUrl && !formAvatarFailed.value);

const formRules: FormRules = {
  name: [
    { required: true, message: translate("请输入专家名称"), trigger: "blur" },
    { validator: (_rule, value, callback) => {
      if (typeof value !== "string" || !value.trim()) callback(new Error(translate("请输入专家名称")));
      else callback();
    }, trigger: "blur" },
    { min: 1, max: 40, message: translate("名称长度应为 1 到 40 个字符"), trigger: "blur" },
  ],
  id: [
    { required: true, message: translate("请输入唯一标识"), trigger: "blur" },
    { pattern: skillExpertIdPattern, message: translate("标识需以字母或数字开头，可包含字母、数字、下划线或短横线，最长 64 位"), trigger: "blur" },
    { validator: (_rule, value, callback) => {
      if (items.value.some(item => item.id === value && item.id !== editingId.value)) callback(new Error(translate("专家 ID 不能与现有项重复")));
      else callback();
    }, trigger: "blur" },
  ],
  subtitle: [{ max: 80, message: translate("简短说明不能超过 80 个字符"), trigger: "blur" }],
  accentColor: [{ pattern: skillExpertColorPattern, message: translate("主题色需为 #RRGGBB 格式"), trigger: "blur" }],
  avatarUrl: [{ validator: (_rule, value, callback) => {
    if (typeof value !== "string" || !isSafeAvatarUrl(value)) callback(new Error(translate("封面图地址无效，请使用 http(s) 链接或站内路径")));
    else callback();
  }, trigger: "blur" }],
  skillNames: [{ validator: (_rule, value, callback) => {
    if (!Array.isArray(value) || value.length > 5) callback(new Error(translate("最多关联 5 个技能")));
    else callback();
  }, trigger: "change" }],
  systemPrompt: [{ max: 8000, message: translate("系统提示词不能超过 8000 个字符"), trigger: "blur" }],
  autoDefaults: [{ max: 2000, message: translate("一键成片默认规格不能超过 2000 个字符"), trigger: "blur" }],
  placeholder: [{ max: 200, message: translate("引导语不能超过 200 个字符"), trigger: "blur" }],
};

watch(() => form.value.avatarUrl, () => { formAvatarFailed.value = false; });
watch(() => form.value.visible, visible => { if (!visible) form.value.isDefault = false; });

function blankForm(): ExpertRecord {
  return {
    id: "", name: "", subtitle: "", icon: "sparkles", avatarUrl: "", accentColor: "#3b82f6", skillNames: [],
    starterPrompts: [], systemPrompt: "", autoDefaults: "", placeholder: "", visible: true, isDefault: false, sortOrder: 0,
  };
}

function copyItem(item: ExpertPayload): ExpertRecord {
  return {
    ...item,
    skillNames: [...item.skillNames],
    starterPrompts: [...(item.starterPrompts ?? [])],
    autoDefaults: item.autoDefaults ?? "",
  };
}

function addStarterPrompt() {
  if (form.value.starterPrompts.length >= 6) return;
  form.value.starterPrompts.push("");
}

function removeStarterPrompt(index: number) {
  form.value.starterPrompts.splice(index, 1);
}

function expertIcon(icon: SkillExpertIcon) {
  return iconComponents[icon] ?? IconSparkles;
}

function accentStyle(color: string) {
  return { "--expertAccent": color } as CSSProperties;
}

function skillLabel(skill: SkillExpertSkillOption) {
  const label = skill.displayName || skill.name;
  return skill.enabled === false ? `${label}${translate("（已禁用）")}` : label;
}

// 列表标签优先展示已拉取技能的中文名，技能未安装或缺少名称时回退原始 ID。
function skillDisplayName(name: string) {
  return skills.value.find(item => item.name === name)?.displayName || name;
}

function skillState(name: string) {
  const skill = skills.value.find(item => item.name === name);
  if (!skill) return "missing" as const;
  return skill.enabled === false ? "disabled" as const : "enabled" as const;
}

function skillStateLabel(name: string) {
  const state = skillState(name);
  return state === "missing" ? translate("（未安装）") : state === "disabled" ? translate("（已禁用）") : "";
}

function showAvatar(item: SkillExpert) {
  return !!item.avatarUrl && !failedAvatars.value[avatarKey(item)];
}

// ACT: 以「ID + 封面地址」为键，管理员修正 avatarUrl 后自动重新尝试加载。
function avatarKey(item: SkillExpert) {
  return `${item.id}:${item.avatarUrl}`;
}

function markAvatarFailed(item: SkillExpert) {
  failedAvatars.value = { ...failedAvatars.value, [avatarKey(item)]: true };
}

function nextExpertId() {
  let id = "";
  do {
    id = `expert${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  } while (items.value.some(item => item.id === id));
  return id;
}

function applySnapshot(snapshot: ExpertsSnapshotPayload) {
  items.value = snapshot.items.map(copyItem);
  savedItems.value = snapshot.items.map(copyItem);
  revision.value = snapshot.revision;
  failedAvatars.value = {};
  loaded.value = true;
}

function showError(cause: unknown, fallback: string, inForm = false) {
  if (controller.signal.aborted) return;
  if ((cause as { status?: number } | null)?.status === 401) props.onSessionExpired?.();
  const message = cause instanceof Error ? cause.message : fallback;
  if (inForm) formError.value = message;
  else requestError.value = message;
}

async function load() {
  loading.value = true;
  requestError.value = "";
  try {
    const result = await props.request<ExpertsSnapshot>({ method: "GET", url: props.getUrl, signal: controller.signal });
    if (controller.signal.aborted) return;
    skills.value = result.skills ?? [];
    storage.value = result.storage;
    applySnapshot(result);
  } catch (cause) {
    showError(cause, translate("读取技能专家配置失败"));
  } finally {
    loading.value = false;
  }
}

async function reload() {
  if (busy.value) return;
  if (dirty.value) {
    confirmingReload.value = true;
    try {
      await ElMessageBox.confirm(translate("重新加载会放弃未保存的修改，是否继续？"), translate("重新加载"), {
        confirmButtonText: translate("重新加载"), cancelButtonText: translate("取消"), type: "warning",
      });
    } catch { return; }
    finally { confirmingReload.value = false; }
  }
  if (!controller.signal.aborted) await load();
}

async function save() {
  if (busy.value || saving.value || !dirty.value) return;
  saving.value = true;
  requestError.value = "";
  try {
    const result = await props.request<ExpertsSnapshot>({
      method: "PUT", url: props.saveUrl,
      data: { items: items.value.map(copyItem), revision: revision.value }, signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    applySnapshot(result);
    emit("saved", result.items.map(copyItem));
    ElMessage.success(translate("技能专家配置已保存"));
  } catch (cause) {
    // ACT: 409 表示配置已被其他人更新，保留本地草稿，由用户决定是否重新加载。
    showError(cause, translate("保存技能专家配置失败"));
  } finally {
    saving.value = false;
  }
}

function normalizeOrder(list: ExpertRecord[]) {
  return list.map((item, index) => ({ ...item, sortOrder: index }));
}

function toggleVisible(item: SkillExpert, value: string | number | boolean) {
  item.visible = value === true;
  if (!item.visible) item.isDefault = false;
}

function setDefault(item: SkillExpert) {
  if (item.isDefault) return;
  items.value = items.value.map(entry => entry.id === item.id
    ? { ...entry, visible: true, isDefault: true }
    : { ...entry, isDefault: false });
}

function moveItem(index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= items.value.length) return;
  const next = [...items.value];
  [next[index], next[target]] = [next[target]!, next[index]!];
  items.value = normalizeOrder(next);
}

async function removeItem(item: SkillExpert) {
  if (busy.value) return;
  try {
    await ElMessageBox.confirm(translate("确定删除该技能专家吗？仅删除该配置条目，不会删除任何技能或用户数据。"), translate("删除技能专家"), {
      confirmButtonText: translate("删除"), cancelButtonText: translate("取消"), type: "warning",
    });
  } catch { return; }
  items.value = normalizeOrder(items.value.filter(entry => entry.id !== item.id));
  ElMessage.success(translate("已从配置中移除，保存后生效"));
}

function openCreate() {
  if (busy.value) return;
  resetAiFill();
  editingId.value = "";
  formError.value = "";
  formAvatarFailed.value = false;
  form.value = {
    ...blankForm(),
    id: nextExpertId(),
    isDefault: items.value.length === 0,
    sortOrder: items.value.length,
  };
  dialogVisible.value = true;
}

function openEdit(item: SkillExpert) {
  if (busy.value) return;
  resetAiFill();
  editingId.value = item.id;
  formError.value = "";
  formAvatarFailed.value = false;
  form.value = copyItem(item);
  dialogVisible.value = true;
}

function resetAiFill() {
  aiFillController?.abort();
  aiFillController = undefined;
  aiFilling.value = false;
  aiBrief.value = "";
  aiError.value = "";
}

function applyAiFillResult(result: AiFillExpertResult) {
  if (!editingId.value && result.id && skillExpertIdPattern.test(result.id) && !items.value.some(item => item.id === result.id)) {
    form.value.id = result.id;
  }
  form.value.name = result.name.slice(0, 40);
  if (result.subtitle) form.value.subtitle = result.subtitle.slice(0, 80);
  if (skillExpertIcons.includes(result.icon)) form.value.icon = result.icon;
  if (skillExpertColorPattern.test(result.accentColor)) form.value.accentColor = result.accentColor;
  const nextSkills = result.skillNames.filter(name => skills.value.some(skill => skill.name === name && skill.enabled !== false)).slice(0, 5);
  if (nextSkills.length || !form.value.skillNames.length) form.value.skillNames = nextSkills;
  if (result.starterPrompts.length) form.value.starterPrompts = result.starterPrompts.map(prompt => prompt.slice(0, 120)).filter(Boolean).slice(0, 6);
  if (result.systemPrompt) form.value.systemPrompt = result.systemPrompt.slice(0, 8000);
  if (result.autoDefaults) form.value.autoDefaults = result.autoDefaults.slice(0, 2000);
  if (result.placeholder) form.value.placeholder = result.placeholder.slice(0, 200);
  formRef.value?.clearValidate();
}

async function aiFill() {
  if (formSaving.value || aiFilling.value) return;
  const brief = aiBrief.value.trim();
  const skillNames = form.value.skillNames.filter(name => skills.value.some(skill => skill.name === name && skill.enabled !== false));
  if (!brief && !skillNames.length) {
    aiError.value = translate("请输入专家方向描述，或先选择至少一个已启用的关联技能");
    return;
  }
  aiError.value = "";
  aiFilling.value = true;
  const fillController = new AbortController();
  aiFillController = fillController;
  try {
    const result = await props.request<AiFillExpertResult>({
      method: "POST", url: props.aiFillUrl,
      data: { ...(brief ? { brief } : {}), skillNames },
      signal: fillController.signal, timeout: 120_000,
    });
    if (fillController.signal.aborted || aiFillController !== fillController) return;
    applyAiFillResult(result);
    ElMessage.success(translate("已识别并填充，请核对后保存"));
  } catch (cause) {
    if (fillController.signal.aborted) return;
    if ((cause as { status?: number } | null)?.status === 401) props.onSessionExpired?.();
    aiError.value = cause instanceof Error ? cause.message : translate("智能识别填充失败，请重试");
  } finally {
    if (aiFillController === fillController) {
      aiFillController = undefined;
      aiFilling.value = false;
    }
  }
}

function changeAccent(value: string | null) {
  if (typeof value === "string" && skillExpertColorPattern.test(value)) form.value.accentColor = value;
}

async function submitForm() {
  if (!formRef.value || formSaving.value || aiFilling.value) return;
  formSaving.value = true;
  try {
    await formRef.value.validate();
  } catch {
    formSaving.value = false;
    return;
  }
  const starterPrompts = [...new Set(form.value.starterPrompts.map(prompt => prompt.trim()).filter(Boolean))];
  if (starterPrompts.length > 6) {
    formError.value = translate("一键灵感开场模板最多 6 条");
    formSaving.value = false;
    return;
  }
  if (starterPrompts.some(prompt => prompt.length > 120)) {
    formError.value = translate("每条灵感不能超过 120 个字符");
    formSaving.value = false;
    return;
  }
  formError.value = "";
  const value: ExpertRecord = {
    ...form.value,
    id: form.value.id.trim(),
    name: form.value.name.trim(),
    subtitle: form.value.subtitle.trim(),
    avatarUrl: form.value.avatarUrl.trim(),
    accentColor: form.value.accentColor.trim(),
    systemPrompt: form.value.systemPrompt.trim(),
    autoDefaults: form.value.autoDefaults.trim(),
    placeholder: form.value.placeholder.trim(),
    skillNames: [...new Set(form.value.skillNames.map(name => name.trim()).filter(Boolean))],
    starterPrompts,
  };
  if (!value.visible) value.isDefault = false;
  const merged = editingId.value
    ? items.value.map(item => item.id === editingId.value ? value : item)
    : [...items.value, value];
  items.value = normalizeOrder(merged
    .map(item => value.isDefault && item.id !== value.id ? { ...item, isDefault: false } : item)
    .sort((left, right) => left.sortOrder - right.sortOrder));
  dialogVisible.value = false;
  formSaving.value = false;
}

onMounted(load);
onBeforeUnmount(() => {
  controller.abort();
  aiFillController?.abort();
  // ACT: 路由卸载时统一关闭确认弹窗，避免留下全局遮罩与悬空的 Promise。
  ElMessageBox.close();
});
</script>

<style lang="scss" scoped>
.expertsPage {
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

    .headingText {
      flex: 1 1 320px;
      min-width: 0;

      h1 { margin: 0; font-size: 26px; font-weight: 600; line-height: 1.4; letter-spacing: 0; }
      p { max-width: 72ch; margin: 8px 0 0; color: var(--el-text-color-regular); font-size: 14px; line-height: 1.7; overflow-wrap: anywhere; }

      .headingMeta {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        margin-top: 10px;

        .storageTag {
          max-width: min(100%, 460px);

          :deep(.el-tag__content) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        }
      }
    }

    .headingActions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;

      .el-button { min-height: 36px; margin: 0; }
      .el-button + .el-button { margin-left: 0; }
      .dirtyHighlight { box-shadow: 0 0 0 3px color-mix(in srgb, var(--el-color-primary) 18%, transparent); }
    }
  }

  .requestError {
    align-items: flex-start;

    :deep(.el-alert__title) { line-height: 1.7; overflow-wrap: anywhere; }
  }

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

  .expertList {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .expertItem {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr) auto;
    align-items: center;
    gap: 18px;
    padding: 18px 20px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 16px;
    background: var(--el-bg-color-overlay);
    transition: border-color 0.2s, box-shadow 0.2s;

    &:hover {
      border-color: color-mix(in srgb, var(--expertAccent) 28%, var(--el-border-color-lighter));
      box-shadow: 0 6px 18px color-mix(in srgb, var(--expertAccent) 8%, transparent);
    }

    .itemCover {
      display: grid;
      place-items: center;
      width: 56px;
      height: 56px;
      overflow: hidden;
      border-radius: calc(var(--el-border-radius-base) * 1.6);
      color: var(--expertAccent);
      background:
        radial-gradient(120% 90% at 22% 0%, color-mix(in srgb, var(--expertAccent) 34%, transparent), transparent 72%),
        linear-gradient(155deg, color-mix(in srgb, var(--expertAccent) 20%, var(--el-bg-color-overlay)), color-mix(in srgb, var(--expertAccent) 6%, var(--el-bg-color-overlay)));

      img { width: 100%; height: 100%; object-fit: cover; }
    }

    .itemInfo {
      min-width: 0;

      .itemTitle {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;

        strong { font-size: 15px; font-weight: 600; line-height: 1.5; overflow-wrap: anywhere; }
      }

      .itemSubtitle {
        margin: 4px 0 0;
        color: var(--el-text-color-regular);
        font-size: 13px;
        line-height: 1.6;
        overflow-wrap: anywhere;
      }

      .itemSkills {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin-top: 6px;
      }
    }

    .itemActions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;

      .el-button { min-height: 30px; margin: 0; padding-block: 4px; }
      .el-button + .el-button { margin-left: 0; }
      .actionDivider { width: 1px; height: 20px; margin: 0 4px; background: var(--el-border-color-lighter); }

      .visibilityField {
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

  &.embedded {
    .pageHeading { margin-bottom: 0; }
  }

  @media (max-width: 1000px) {
    .expertItem { grid-template-columns: 56px minmax(0, 1fr); }

    .itemActions {
      grid-column: 1 / -1;
      justify-content: flex-start;
    }
  }

  @media (max-width: 640px) {
    .pageHeading {
      .headingText h1 { font-size: 23px; }
      .headingActions { width: 100%; }
    }

    .expertItem { padding: 16px 14px; gap: 12px; }
  }
}

.aiFillPanel {
  display: grid;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 14px;
  background: var(--el-fill-color-lighter);

  .aiFillHeading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
  }

  .aiFillTitle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--el-text-color-primary);
    font-size: 14px;
    font-weight: 600;
  }

  .fieldHint {
    color: var(--el-text-color-secondary);
    font-size: 12px;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }

  .aiFillActions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;

    .el-button { min-height: 36px; margin: 0; }
  }
}

.dialogBody {
  display: grid;
  gap: 18px;
  max-height: min(66vh, 640px);
  overflow-y: auto;
  padding: 2px 4px 2px 2px;
}

.expertPreview {
  padding: 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 16px;
  background: var(--el-fill-color-lighter);

  .previewLabel {
    margin: 0 0 10px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
    line-height: 1.5;
  }

  .previewRow { display: flex; flex-wrap: wrap; gap: 16px; }

  .previewColumn {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;

    .previewStateLabel {
      color: var(--el-text-color-secondary);
      font-size: 11px;
      line-height: 1.5;
    }
  }

  .previewCard {
    display: flex;
    flex: 0 0 128px;
    flex-direction: column;
    width: 128px;
    height: 120px;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--expertAccent) 18%, var(--el-border-color-light));
    border-radius: 16px;
    background: var(--el-bg-color-overlay);

    &.selected {
      border-color: color-mix(in srgb, var(--expertAccent) 58%, var(--el-color-primary));
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--expertAccent) 32%, transparent), 0 10px 24px color-mix(in srgb, var(--expertAccent) 16%, transparent);

      .previewName { color: color-mix(in srgb, var(--expertAccent) 72%, var(--el-text-color-primary)); }
    }
  }

  .previewCover {
    display: grid;
    flex: 0 0 68px;
    place-items: center;
    overflow: hidden;
    color: var(--expertAccent);
    background:
      radial-gradient(120% 90% at 22% 0%, color-mix(in srgb, var(--expertAccent) 34%, transparent), transparent 72%),
      linear-gradient(155deg, color-mix(in srgb, var(--expertAccent) 20%, var(--el-bg-color-overlay)), color-mix(in srgb, var(--expertAccent) 6%, var(--el-bg-color-overlay)));

    img { width: 100%; height: 100%; object-fit: cover; }
  }

  .previewName {
    padding: 8px 10px 0;
    overflow: hidden;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.5;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .previewStatus {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 2px 10px 9px;
    color: var(--el-text-color-secondary);
    font-size: 11px;
    line-height: 1.5;

    .previewDot { width: 6px; height: 6px; border-radius: 50%; background: var(--el-border-color-darker); }

    &.ready {
      color: var(--el-color-success);

      .previewDot { background: var(--el-color-success); }
    }
  }
}

.expertForm {
  .formGrid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 18px;

    .fullField { grid-column: 1 / -1; }
  }

  :deep(.el-select) { width: 100%; }
  :deep(.el-form-item) { margin-bottom: 18px; }
  :deep(.el-form-item:last-child) { margin-bottom: 0; }
  :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 40px; }

  .fieldHint {
    margin: 6px 0 0;
    color: var(--el-text-color-secondary);
    font-size: 12px;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }

  .iconGrid {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    .iconChoice {
      display: grid;
      place-items: center;
      width: 38px;
      height: 38px;
      padding: 0;
      border: 1px solid var(--el-border-color);
      border-radius: calc(var(--el-border-radius-base) * 1.2);
      background: var(--el-bg-color-overlay);
      color: var(--el-text-color-regular);
      cursor: pointer;
      transition: border-color 0.2s, color 0.2s, background-color 0.2s;

      &:hover { border-color: var(--el-color-primary-light-5); color: var(--el-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
      &.selected { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
    }
  }

  .colorField {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;

    .colorSwatch {
      width: 24px;
      height: 24px;
      padding: 0;
      border: 2px solid transparent;
      border-radius: 50%;
      cursor: pointer;
      transition: transform 0.2s, border-color 0.2s;

      &:hover { transform: scale(1.08); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
      &.selected { border-color: var(--el-text-color-primary); }
    }

    .colorInput { width: 106px; }
  }

  .avatarField {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 8px;

    .el-input { flex: 1; min-width: 0; }
    .el-button { flex-shrink: 0; min-height: 36px; margin: 0; }
    :deep(.el-input__wrapper) { min-height: 36px; }
  }

  .starterEditor {
    display: grid;
    width: 100%;
    gap: 8px;
  }

  .starterRow {
    display: flex;
    align-items: center;
    gap: 8px;

    .el-input { flex: 1; min-width: 0; }
    .el-button { flex-shrink: 0; min-height: 36px; margin: 0; }
    :deep(.el-input__wrapper) { min-height: 36px; }
  }

  .starterActions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;

    .el-button { min-height: 36px; margin: 0; }
    .fieldHint { margin: 0; }
  }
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

.formError {
  align-items: flex-start;

  :deep(.el-alert__title) { line-height: 1.7; overflow-wrap: anywhere; }
}

@media (max-width: 640px) {
  .expertForm .formGrid { grid-template-columns: minmax(0, 1fr); }
}
</style>
