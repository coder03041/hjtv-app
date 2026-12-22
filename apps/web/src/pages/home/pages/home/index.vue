<template>
  <div class="homePanel">
    <div v-if="welcomeVisible" class="welcomeBar" role="status">
      <span class="welcomeIcon" aria-hidden="true"><icon-sparkles :size="16" /></span>
      <p>{{ translate("新用户体验权益已就位，选一位专家并点灵感词即可一键成片") }}</p>
      <button class="welcomeClose" type="button" aria-label="关闭提示" title="关闭提示" @click="dismissWelcome"><icon-x :size="14" aria-hidden="true" /></button>
    </div>
    <section class="creationPanel" aria-label="创建项目">
      <expertSwitcher v-if="experts.length" v-model="selectedExpertId" class="expertSwitcherHeader" :experts="experts" :skillLabels="skillLabels" :disabled="disabled" @pickPrompt="applyExpertSelection">
        <template #heading>
          <div class="brand">
            <el-image class="brandLogo" :src="logoUrl" fit="contain" alt="hjtv" />
            <h1>今天要做点什么？</h1>
          </div>
        </template>
      </expertSwitcher>
      <div v-else-if="expertsLoading" class="expertLoading" aria-busy="true">
        <div class="expertLoadingDeck" aria-hidden="true">
          <span class="deckShimmer deckShimmer0" />
          <span class="deckShimmer deckShimmer1" />
          <span class="deckShimmer deckShimmer2" />
        </div>
        <div class="brand">
          <el-image class="brandLogo" :src="logoUrl" fit="contain" alt="hjtv" />
          <h1>今天要做点什么？</h1>
        </div>
      </div>
      <div v-else class="brand">
        <el-image class="brandLogo" :src="logoUrl" fit="contain" alt="hjtv" />
        <h1>今天要做点什么？</h1>
      </div>
      <div class="promptArea">
        <el-card class="promptCard" :class="{ draggingAttachments }" shadow="never" @dragenter.capture="dragEnterAttachments" @dragover.capture="dragOverAttachments" @dragleave.capture="dragLeaveAttachments" @drop.capture="dropAttachments">
          <div v-if="draggingAttachments" class="attachmentDropOverlay" role="status" aria-live="polite">
            <icon-paperclip :size="20" aria-hidden="true" />
            <strong>松开添加附件</strong>
            <span>图片、视频、文档或代码文件</span>
          </div>
          <input ref="attachmentInput" type="file" :accept="attachmentAccept" multiple hidden :disabled="disabled" @change="selectAttachments" />
          <attachmentList v-if="promptAttachments.length" class="promptAttachments" :attachments="promptAttachments" removable restorable :disabled="disabled" @remove="promptAttachments.splice($event, 1)" @restore="restoreAttachment" />
          <el-input ref="promptInput" v-model="prompt" type="textarea" :autosize="{ minRows: 4, maxRows: 9 }" resize="none" :disabled="disabled" :placeholder="effectivePlaceholder" aria-label="创作描述" aria-keyshortcuts="Enter" @keydown.enter="handlePromptEnter" @paste.capture="pasteAttachments" />
          <div v-if="creationMode === 'manual'" class="creationSpecs" role="group" :aria-label="translate('创作规格')">
            <div class="specGroup" role="group" :aria-label="translate('画幅')">
              <span class="specLabel">{{ translate("画幅") }}</span>
              <button v-for="option in aspectOptions" :key="option.value || 'default'" type="button" class="specChip" :class="{ active: aspectRatio === option.value }" :aria-pressed="aspectRatio === option.value" :disabled="disabled" @click="aspectRatio = option.value">{{ translate(option.label) }}</button>
            </div>
            <span class="specDivider" aria-hidden="true" />
            <div class="specGroup" role="group" :aria-label="translate('目标时长')">
              <span class="specLabel">{{ translate("时长") }}</span>
              <button v-for="option in durationOptions" :key="option.value || 'default'" type="button" class="specChip" :class="{ active: targetDuration === option.value }" :aria-pressed="targetDuration === option.value" :disabled="disabled" @click="targetDuration = option.value">{{ translate(option.label) }}</button>
            </div>
          </div>
          <template #footer>
            <div class="composerFooter">
              <div class="composerTools">
                <el-button class="attachmentButton" text circle :icon="IconPaperclip" :disabled="disabled" aria-label="添加附件" title="添加附件" @click="attachmentInput?.click()" />
                <div class="modeSwitch" role="group" :aria-label="translate('创作模式')">
                  <button v-for="option in creationModeOptions" :key="option.value" class="modeChip" :class="{ active: creationMode === option.value, auto: option.value === 'auto' }" type="button" :aria-pressed="creationMode === option.value" :title="translate(option.tooltip)" :disabled="disabled" @click="setCreationMode(option.value)">
                    <component :is="option.icon" :size="13" aria-hidden="true" />
                    <span>{{ translate(option.label) }}</span>
                  </button>
                </div>
                <workspacePicker ref="promptWorkspacePicker" v-model="workspaceDirectory" :disabled="disabled" />
              </div>
              <div class="sendActions">
                <modelPopover v-model="selectedModel" v-model:reasoningEffort="reasoningEffort" class="modelSelect" :disabled="disabled" />
                <el-button class="sendButton" type="primary" :icon="IconArrowUp" :loading="loading" :disabled="!canSubmit" :aria-label="translate('开始创作')" :title="workspaceDirectory ? translate('Enter 发送，Shift+Enter 换行') : translate('开始创作前需先选择工作目录')" @click="workspaceDirectory ? submit() : promptWorkspacePicker?.chooseDirectory()">
                  {{ translate("开始创作") }}
                </el-button>
              </div>
            </div>
          </template>
        </el-card>
        <p v-if="!workspaceDirectory" class="workspaceHint" role="status">先选择一个空文件夹作为工作目录，画布和素材会保存在这里。</p>
      </div>
      <div v-if="starterPrompts.length" class="starterSection" role="group" :aria-label="translate('一键灵感开场')">
        <div class="starterHeader">
          <span class="starterTitle"><icon-sparkles :size="13" aria-hidden="true" />{{ translate("精选灵感 · 点击填入") }}</span>
          <button v-if="hasMoreStarters" type="button" class="starterRefreshButton" :disabled="disabled" :title="translate('换一批灵感词')" @click="rotateStarters">
            <icon-refresh :size="13" aria-hidden="true" />
            <span>{{ translate("换一批") }}</span>
          </button>
        </div>
        <div class="starterGrid">
          <button v-for="(starter, index) in starterPrompts" :key="`${index}-${starter}`" type="button" class="starterCard" :disabled="disabled" :title="starter" @click="applyStarterPrompt(starter)">
            <span class="starterText">{{ starter }}</span>
            <icon-arrow-up-right class="starterArrow" :size="14" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
    <section class="previewSection" aria-labelledby="homeProjectsTitle">
      <div class="sectionHeader">
        <h2 id="homeProjectsTitle">项目</h2>
        <button class="moreButton" type="button" @click="emit('showSection', 'projects')">更多<icon-chevron-right :size="16" aria-hidden="true" /></button>
      </div>
      <div class="previewGrid">
        <projectLaunchCard :disabled="disabled" :loading="loading" @create="emit('create')" />
        <projectCard v-for="project in recentProjects" :key="project.directory" :project="project" :disabled="disabled" @select="emit('open', project)" />
      </div>
    </section>
    <section v-if="exploreProjects.length" class="previewSection" aria-labelledby="homeExploreTitle">
      <div class="sectionHeader">
        <h2 id="homeExploreTitle">探索</h2>
        <button class="moreButton" type="button" @click="emit('showSection', 'explore')">更多<icon-chevron-right :size="16" aria-hidden="true" /></button>
      </div>
      <div class="previewGrid exploreGrid">
        <exploreCard v-for="item in exploreProjects" :key="item.id" :item="item" @click="selectedProjectId = item.id" />
      </div>
    </section>
    <exploreDetail v-if="selectedProjectId" :projectId="selectedProjectId" @close="selectedProjectId = ''" />
  </div>
</template>

<script setup lang="ts">
import { locale, translate } from "@toonflow/i18n/vue";
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { ElMessage, type InputInstance } from "element-plus";
import { getReadableFileMimeType, readableFileAccept } from "@toonflow/server/documentFormats";
import { getMediaMimeType } from "@toonflow/node-shared/mediaTypes";
import type { ExplorePage, ExploreProject } from "@toonflow/server/channel";
import type { PublicSkillExpert } from "@toonflow/multi-tenant-experts/config";
import { IconAdjustments, IconArrowUp, IconArrowUpRight, IconBolt, IconPaperclip, IconRefresh, IconSparkles, IconX } from "@tabler/icons-vue";
import modelPopover from "@/components/modelPopover.vue";
import attachmentList from "@/components/agent/attachmentList.vue";
import { createPastedTextFile, readTextAttachment } from "@/components/agent/textAttachments";
import type { AgentAttachment } from "@/components/agent/types";
import logoUrl from "@toonflow/assets/logoMark.png";
import { useWorkspaceStore, type Project } from "@/stores/workspace";
import { currentUser, publicWeb } from "@/stores/multiTenant";
import { getClipboardFiles } from "@/lib/clipboard";
import { useCreationMode, type CreationMode } from "@/lib/creationMode";
import http from "@/lib/http";
import workspacePicker from "@/pages/home/workspacePicker.vue";
import projectCard from "../projects/projectCard.vue";
import projectLaunchCard from "../projects/projectLaunchCard.vue";
import exploreCard from "../explore/exploreCard.vue";
import exploreDetail from "../explore/exploreDetail.vue";
import expertSwitcher from "./expertSwitcher.vue";

const props = defineProps<{ disabled: boolean; loading: boolean }>();
const emit = defineEmits<{
  // 新建项目卡片不传请求，由外壳选择文件夹新建或打开。
  create: [request?: { directory: string; prompt: string; attachments: AgentAttachment[]; model: string; reasoningEffort: string; expertId?: string; creationMode?: CreationMode }];
  open: [project: Project];
  showSection: [section: string];
}>();
const workspaceStore = useWorkspaceStore();
const pageLifetime = new AbortController();
const recentProjects = computed(() => [...workspaceStore.projectList].sort((left, right) => right.lastOpenedAt - left.lastOpenedAt).slice(0, 3));
const exploreProjects = shallowRef<ExploreProject[]>([]);
const selectedProjectId = ref("");
const promptWorkspacePicker = ref<InstanceType<typeof workspacePicker>>();
// 首页每次创建都应重新选择或新建空工作空间，不沿用上一次项目目录。
const workspaceDirectory = ref("");
const selectedModel = ref("");
const reasoningEffort = ref("");
const prompt = ref("");
const promptInput = ref<InputInstance>();
const promptAttachments = ref<AgentAttachment[]>([]);
const pendingPastes = ref(0);
// 未选工作目录时按钮只负责打开目录选择；选定目录后必须有文字或附件才能真正发送。
const canSubmit = computed(() => !props.disabled && !props.loading && pendingPastes.value === 0
  && (!workspaceDirectory.value || prompt.value.trim().length > 0 || promptAttachments.value.length > 0));
const attachmentInput = ref<HTMLInputElement>();
const attachmentAccept = `image/*,video/*,${readableFileAccept}`;
const draggingAttachments = ref(false);
let attachmentDragDepth = 0;
const placeholderPhrases = [
  "描述你想创作的内容，让灵感从这里开始…",
  "把一个故事灵感，变成一段精彩的短片…",
  "为你的主角设计独特的外形和性格…",
  "创作一段雨夜街头的电影感镜头…",
  "把这段文字拆解成连贯的分镜画面…",
  "为一场奇幻冒险生成场景和角色…",
  "为你的画面配上一段合适的音乐…",
  "写一段温暖的旁白，讲述这个故事…",
  "设计一支富有想象力的产品宣传片…",
  "从一句话开始，搭建你的创作工作流…",
];
const promptPlaceholder = ref(translate(placeholderPhrases[0]!));
const experts = ref<PublicSkillExpert[]>([]);
const expertsLoading = ref(true);
const skillLabels = ref<Record<string, string>>({});
const selectedExpertId = ref("");
const expertRefreshGap = 10_000;
let lastExpertLoadedAt = 0;
let loadingExperts = false;
const currentExpert = computed(() => experts.value.find(item => item.id === selectedExpertId.value));
const expertPlaceholder = computed(() => currentExpert.value?.placeholder.trim() ?? "");
const effectivePlaceholder = computed(() => expertPlaceholder.value || promptPlaceholder.value);
const allStarterPrompts = computed(() => (currentExpert.value?.starterPrompts ?? []).filter(Boolean));
const hasMoreStarters = computed(() => allStarterPrompts.value.length > 3);
const starterOffset = ref(0);
// 首屏每次最多展示 3 条灵感词，超过时用「换一批」轮换。
const starterPrompts = computed(() => {
  const list = allStarterPrompts.value;
  if (list.length <= 3) return list;
  const offset = starterOffset.value % list.length;
  return Array.from({ length: 3 }, (_, index) => list[(offset + index) % list.length]!);
});
const aspectOptions = [
  { value: "", label: "默认" },
  { value: "9:16 竖屏", label: "9:16 竖屏" },
  { value: "16:9 横屏", label: "16:9 横屏" },
  { value: "1:1 方形", label: "1:1 方形" },
];
const durationOptions = [
  { value: "", label: "默认" },
  { value: "15秒", label: "15秒" },
  { value: "30秒", label: "30秒" },
  { value: "60秒", label: "60秒" },
];
const aspectRatio = ref("");
const targetDuration = ref("");
const { creationMode, setCreationMode } = useCreationMode();
const creationModeOptions = [
  { value: "auto", label: "一键成片", tooltip: "按专家推荐规格全自动完成脚本、资产、分镜与成片生成，自动配音降级、合成并输出成片 mp4，无需逐步确认", icon: IconBolt },
  { value: "manual", label: "分步精修", tooltip: "逐阶段确认剧本、画风、资产与算力方案，精细掌控每个镜头走向", icon: IconAdjustments },
] as const;
const welcomeDismissKey = "toonflow:welcomePointsDismissed";
const welcomeVisible = ref(readWelcomeVisible());

function readWelcomeVisible() {
  if (!publicWeb.value || currentUser.value?.role !== "user") return false;
  try { return localStorage.getItem(welcomeDismissKey) !== "1"; }
  catch { return true; }
}
function dismissWelcome() {
  welcomeVisible.value = false;
  try { localStorage.setItem(welcomeDismissKey, "1"); }
  catch { /* 隐私模式等存储不可用时仅本次隐藏 */ }
}
function rotateStarters() {
  const length = allStarterPrompts.value.length;
  if (length <= 3) return;
  starterOffset.value = (starterOffset.value + 3) % length;
}

onMounted(() => {
  void loadExploreProjects();
  void loadExperts();
  window.addEventListener("toonflow:experts-updated", loadExperts);
  window.addEventListener("focus", refreshExpertsSilently);
  document.addEventListener("visibilitychange", refreshExpertsSilently);
  window.addEventListener("dragend", clearAttachmentDrag, true);
  window.addEventListener("drop", clearAttachmentDrag, true);
  window.addEventListener("blur", clearAttachmentDrag);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let phraseIndex = 0;
  watch([() => !!prompt.value, locale, expertPlaceholder], ([hasInput], _previous, onCleanup) => {
    if (expertPlaceholder.value) {
      promptPlaceholder.value = "";
      return;
    }
    if (reduceMotion) {
      promptPlaceholder.value = translate(placeholderPhrases[0]!);
      return;
    }
    if (hasInput) return;
    const segmenter = new Intl.Segmenter(locale.value, { granularity: "grapheme" });
    const phrases = placeholderPhrases.map(phrase => [...segmenter.segment(translate(phrase))].map(part => part.segment));
    let characterCount = 0;
    let deleting = false;
    let timer: ReturnType<typeof setTimeout>;
    promptPlaceholder.value = "";

    function typePlaceholder() {
      const phrase = phrases[phraseIndex]!;
      characterCount += deleting ? -1 : 1;
      promptPlaceholder.value = phrase.slice(0, characterCount).join("");
      let delay = deleting ? 35 : 85;
      if (characterCount === phrase.length) {
        deleting = true;
        delay = 1800;
      } else if (characterCount === 0) {
        deleting = false;
        phraseIndex = (phraseIndex + 1) % placeholderPhrases.length;
        delay = 300;
      }
      timer = setTimeout(typePlaceholder, delay);
    }

    timer = setTimeout(typePlaceholder, 300);
    onCleanup(() => clearTimeout(timer));
  }, { immediate: true });
});

onUnmounted(() => {
  pageLifetime.abort();
  window.removeEventListener("toonflow:experts-updated", loadExperts);
  window.removeEventListener("focus", refreshExpertsSilently);
  document.removeEventListener("visibilitychange", refreshExpertsSilently);
  window.removeEventListener("dragend", clearAttachmentDrag, true);
  window.removeEventListener("drop", clearAttachmentDrag, true);
  window.removeEventListener("blur", clearAttachmentDrag);
});
watch(() => props.disabled, disabled => {
  if (disabled) clearAttachmentDrag();
}, { flush: "sync" });
// 切换专家后回到第一组灵感词。
watch(selectedExpertId, () => { starterOffset.value = 0; });
// 登录身份变化时重新判断欢迎条是否展示。
watch([publicWeb, () => currentUser.value?.role], () => { welcomeVisible.value = readWelcomeVisible(); });

// 首页只预览前 3 个作品：云端未开放或加载失败时不显示该区块，完整列表、错误提示与重试在探索面板。
async function loadExploreProjects() {
  try {
    const result = await http<ExplorePage>({ method: "POST", url: "/api/channel/community/getExploreProjects", signal: pageLifetime.signal, data: { limit: 3 } });
    exploreProjects.value = result.list.slice(0, 3);
  } catch (error) {
    if (!pageLifetime.signal.aborted) console.warn("加载探索作品失败", error);
  }
}

async function loadExperts() {
  if (loadingExperts) return;
  loadingExperts = true;
  expertsLoading.value = true;
  try {
    const result = await http<{ items: PublicSkillExpert[]; skillLabels?: Record<string, string> }>({ method: "GET", url: "/api/experts/list", signal: pageLifetime.signal });
    if (pageLifetime.signal.aborted) return;
    lastExpertLoadedAt = Date.now();
    experts.value = result.items;
    skillLabels.value = result.skillLabels ?? {};
    if (!result.items.some(item => item.id === selectedExpertId.value)) {
      selectedExpertId.value = result.items.find(item => item.isDefault)?.id ?? result.items[0]?.id ?? "";
    }
  } catch (error) {
    if (!pageLifetime.signal.aborted) console.warn("加载技能专家失败", error);
  } finally {
    loadingExperts = false;
    expertsLoading.value = false;
  }
}

// ACT: 切回首页时静默同步后台专家配置，10 秒内不重复请求，避免频繁切换窗口刷接口。
function refreshExpertsSilently() {
  if (document.visibilityState !== "visible") return;
  if (Date.now() - lastExpertLoadedAt < expertRefreshGap) return;
  void loadExperts();
}

function composeSpec() {
  // 一键成片使用专家推荐规格，只有分步精修才携带用户手动选择的画幅与时长。
  if (creationMode.value !== "manual") return "";
  const parts: string[] = [];
  if (aspectRatio.value) parts.push(`${translate("画幅")}：${aspectRatio.value}`);
  if (targetDuration.value) parts.push(`${translate("目标时长")}：${targetDuration.value}`);
  return parts.length ? `【${parts.join("｜")}】\n` : "";
}

function submit() {
  if (!canSubmit.value || !workspaceDirectory.value) return;
  const hasContent = !!prompt.value.trim() || promptAttachments.value.length > 0;
  const outgoingPrompt = hasContent ? `${composeSpec()}${prompt.value}` : prompt.value;
  emit("create", { directory: workspaceDirectory.value, prompt: outgoingPrompt, attachments: [...promptAttachments.value], model: selectedModel.value, reasoningEffort: reasoningEffort.value, expertId: selectedExpertId.value || undefined, creationMode: creationMode.value });
}

function handlePromptEnter(event: Event | KeyboardEvent) {
  if (!(event instanceof KeyboardEvent)) return;
  // 中文输入法选词时 Enter 会携带 isComposing / 229，不能当成发送。
  if (event.shiftKey || event.isComposing || event.keyCode === 229) return;
  if (props.disabled || props.loading) return;
  if (!workspaceDirectory.value) {
    event.preventDefault();
    promptWorkspacePicker.value?.chooseDirectory();
    return;
  }
  if (!prompt.value.trim() && !promptAttachments.value.length) return;
  event.preventDefault();
  submit();
}

async function applyStarterPrompt(text: string) {
  if (props.disabled) return;
  const value = text.trim();
  if (!value) return;
  prompt.value = prompt.value.trim() ? `${prompt.value.replace(/\s+$/, "")}\n${value}` : value;
  await nextTick();
  promptInput.value?.focus();
  promptInput.value?.textarea?.setSelectionRange(prompt.value.length, prompt.value.length);
}

// 热门题材广场与专家弹窗的灵感词共用同一入口：先切专家，再填入开场词并聚焦输入框。
async function applyExpertSelection(expertId: string, promptText?: string) {
  if (props.disabled) return;
  if (experts.value.some(item => item.id === expertId)) selectedExpertId.value = expertId;
  const value = promptText?.trim();
  if (!value) return;
  prompt.value = prompt.value.trim() ? `${prompt.value.replace(/\s+$/, "")}\n${value}` : value;
  await nextTick();
  promptInput.value?.focus();
  promptInput.value?.textarea?.setSelectionRange(prompt.value.length, prompt.value.length);
}

async function pasteAttachments(event: ClipboardEvent) {
  if (props.disabled) return;
  pendingPastes.value++;
  try {
    const pending = getClipboardFiles(event, createPastedTextFile);
    if (!pending) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const files = await pending;
    if (!pageLifetime.signal.aborted) addAttachments(files);
  } catch (error) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!pageLifetime.signal.aborted) ElMessage.error(error instanceof Error ? error.message : "添加附件失败，请重试");
  } finally {
    pendingPastes.value--;
  }
}

function selectAttachments(event: Event) {
  const input = event.target as HTMLInputElement;
  addAttachments(Array.from(input.files ?? []));
  input.value = "";
}

function clearAttachmentDrag() {
  attachmentDragDepth = 0;
  draggingAttachments.value = false;
}

function dragEnterAttachments(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.stopPropagation();
  if (props.disabled) return clearAttachmentDrag();
  attachmentDragDepth++;
  draggingAttachments.value = true;
}

function dragOverAttachments(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.stopPropagation();
  event.dataTransfer.dropEffect = props.disabled ? "none" : "copy";
  if (props.disabled) return clearAttachmentDrag();
  attachmentDragDepth = Math.max(1, attachmentDragDepth);
  draggingAttachments.value = true;
}

function dragLeaveAttachments(event: DragEvent) {
  if (!draggingAttachments.value) return;
  attachmentDragDepth = Math.max(0, attachmentDragDepth - 1);
  const target = event.currentTarget;
  if (!attachmentDragDepth || (target instanceof Node && event.relatedTarget instanceof Node && !target.contains(event.relatedTarget))) clearAttachmentDrag();
}

function dropAttachments(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.stopPropagation();
  clearAttachmentDrag();
  addAttachments(Array.from(event.dataTransfer.files));
}

function addAttachments(files: File[]) {
  if (props.disabled) return;
  for (const file of files) {
    const readableMimeType = getReadableFileMimeType(file.name, file.type);
    const mimeType = readableMimeType ?? getMediaMimeType(file);
    if (!readableMimeType && !/^(image|video)\//.test(mimeType)) {
      ElMessage.warning("只支持图片、视频和受支持的文本或文档文件");
      continue;
    }
    if (!file.size || file.size > 100 * 1024 * 1024) {
      ElMessage.warning("附件不能为空且不能超过 100 MB");
      continue;
    }
    if (mimeType === "text/plain" && file.size > 400000) {
      ElMessage.warning("文本附件不能超过 400 KB（400000 字节），请缩减内容后重试。");
      continue;
    }
    if (promptAttachments.value.length >= 20) {
      ElMessage.warning("每条消息最多添加 20 个附件");
      break;
    }
    promptAttachments.value.push({ name: file.name, path: "", mimeType, file });
  }
}

async function restoreAttachment(index: number) {
  const attachment = promptAttachments.value[index];
  if (attachment?.mimeType !== "text/plain" || props.disabled) return;
  try {
    const text = await readTextAttachment(attachment);
    const currentIndex = promptAttachments.value.indexOf(attachment);
    if (currentIndex < 0 || props.disabled) return;
    prompt.value += `${prompt.value ? "\n" : ""}${text}`;
    promptAttachments.value.splice(currentIndex, 1);
    await nextTick();
    promptInput.value?.focus();
    promptInput.value?.textarea?.setSelectionRange(prompt.value.length, prompt.value.length);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "取回文本失败，请重试");
  }
}

defineExpose({ applyExpertSelection });
</script>

<style lang="scss" scoped>
.homePanel {
  max-width: 1040px;
  margin: clamp(32px, 6vh, 64px) auto 0;

  .welcomeBar {
    display: flex;
    align-items: center;
    width: fit-content;
    max-width: 100%;
    gap: 8px;
    margin: 0 auto 24px;
    padding: 7px 8px 7px 14px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 999px;
    background: color-mix(in srgb, var(--el-bg-color-overlay) 72%, transparent);
    box-shadow: 0 4px 16px rgb(0 0 0 / 4%);

    .welcomeIcon { display: inline-grid; place-items: center; flex-shrink: 0; color: var(--el-color-primary); }
    p { flex: 1; min-width: 0; margin: 0; color: var(--el-text-color-regular); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
    .welcomeClose {
      display: grid;
      flex-shrink: 0;
      place-items: center;
      width: 24px;
      height: 24px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--el-text-color-secondary);
      cursor: pointer;

      &:hover { background: var(--el-fill-color); color: var(--el-text-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    }
  }

  .expertLoading {
    display: flex;
    align-items: center;
    min-height: 128px;
    gap: clamp(16px, 2.4vw, 28px);
    margin-bottom: 32px;

    .expertLoadingDeck { position: relative; flex: 0 0 92px; width: 92px; height: 112px; }
    .deckShimmer {
      position: absolute;
      inset: 0;
      border-radius: calc(var(--ui-radius) * 2.4);
      background: linear-gradient(100deg, var(--el-fill-color-light) 30%, var(--el-fill-color) 50%, var(--el-fill-color-light) 70%);
      background-size: 220% 100%;
      animation: expertShimmer 1.4s ease-in-out infinite;
    }
    .deckShimmer1 { opacity: 0.7; transform: translate(9px, -4px) rotate(4.5deg) scale(0.94); }
    .deckShimmer2 { opacity: 0.45; transform: translate(-9px, 4px) rotate(-7deg) scale(0.88); }

    .brand { margin-bottom: 0; }
  }

  @keyframes expertShimmer { from { background-position: 120% 0; } to { background-position: -120% 0; } }
  @media (prefers-reduced-motion: reduce) { .expertLoading .deckShimmer { animation: none; } }

  .creationPanel {
    margin-bottom: 64px;

    .brand {
      display: flex;
      align-items: center;
      gap: clamp(8px, 1vw, 12px);
      margin-bottom: 32px;

      .brandLogo {
        flex-shrink: 0;
        width: clamp(28px, 3.4vw, 44px);
        height: clamp(28px, 3.4vw, 44px);

        .dark & {
          filter: brightness(1.35) contrast(1.05);
        }
      }

      h1 {
        margin: 0;
        font-size: clamp(22px, 3vw, 34px);
        font-weight: 500;
        line-height: 1.3;
        letter-spacing: 0;
      }
    }

    .promptArea {
      position: relative;

      .promptCard {
        position: relative;
        border-radius: calc(var(--ui-radius) * 3);
        border-color: var(--el-border-color-light);
        background: color-mix(in srgb, var(--el-bg-color-overlay) 70%, transparent);
        box-shadow: 0 12px 36px rgb(0 0 0 / 6%), inset 0 1px 0 color-mix(in srgb, var(--el-text-color-primary) 4%, transparent);
        transition: border-color 0.2s, box-shadow 0.2s;

        &:focus-within, &.draggingAttachments {
          border-color: var(--el-color-primary-light-5);
          box-shadow: 0 12px 36px rgb(0 0 0 / 6%), 0 0 0 3px color-mix(in srgb, var(--el-color-primary) 8%, transparent);
        }

        :deep(.el-card__body) {
          padding: 24px 26px 14px;
        }

        .attachmentDropOverlay {
          position: absolute;
          inset: 0;
          z-index: 2;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 4px;
          border-radius: inherit;
          background: var(--el-bg-color);
          color: var(--el-text-color-primary);
          pointer-events: none;

          > svg { color: var(--el-text-color-secondary); }
          strong { font-size: 14px; font-weight: 500; }
          span { color: var(--el-text-color-secondary); font-size: 12px; }
        }

        .promptAttachments {
          margin-bottom: 12px;
        }

        :deep(.el-textarea__inner) {
          padding: 4px 0;
          box-shadow: none;
          background: transparent;
          font-size: 15px;
          line-height: 1.85;
        }

        .creationSpecs {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px 14px;
          margin-top: 14px;
          padding-top: 12px;
          border-top: 1px dashed var(--el-border-color-extra-light);

          .specGroup {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            min-width: 0;
            gap: 6px;
          }

          .specLabel {
            color: var(--el-text-color-secondary);
            font-size: 12px;
            line-height: 1.5;
            white-space: nowrap;
          }

          .specChip {
            min-height: 28px;
            padding: 4px 12px;
            border: 1px solid transparent;
            border-radius: var(--el-border-radius-round);
            background: var(--el-fill-color-lighter);
            color: var(--el-text-color-regular);
            font: inherit;
            font-size: 12px;
            line-height: 1.4;
            cursor: pointer;
            transition: background-color 0.18s, border-color 0.18s, color 0.18s;

            &:hover:not(:disabled) { background: var(--el-fill-color); color: var(--el-text-color-primary); }
            &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }

            &.active {
              border-color: var(--el-color-primary-light-5);
              background: var(--el-color-primary-light-9);
              color: var(--el-color-primary);
              font-weight: 600;
            }

            &:disabled { opacity: 0.55; cursor: default; }

            @media (prefers-reduced-motion: reduce) { transition: none; }
          }

          .specDivider { width: 1px; height: 16px; background: var(--el-border-color-light); }

          @media (max-width: 560px) {
            .specLabel { width: 100%; }
          }
        }

        :deep(.el-card__footer) {
          padding: 0;
          border-top: 0;
          background: transparent;
        }

        .composerFooter {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          padding: 14px 22px 16px;

          .composerTools {
            display: flex;
            align-items: center;
            flex: 1 1 200px;
            min-width: 0;
            gap: 8px;

            .attachmentButton {
              flex-shrink: 0;
              width: 36px;
              height: 36px;
              margin: 0;
              border-radius: 50%;
              background: var(--el-fill-color-light);
              color: var(--el-text-color-regular);

              &:hover:not(:disabled) {
                background: var(--el-color-primary-light-9);
                color: var(--el-color-primary);
              }
            }

            .modeSwitch {
              display: inline-flex;
              flex-shrink: 0;
              align-items: center;
              height: 34px;
              max-width: 100%;
              padding: 2px;
              gap: 2px;
              border: 1px solid var(--el-border-color-light);
              border-radius: 999px;
              background: var(--el-fill-color-lighter);

              .modeChip {
                display: inline-flex;
                align-items: center;
                height: 100%;
                gap: 5px;
                padding: 0 12px;
                border: 0;
                border-radius: 999px;
                background: transparent;
                color: var(--el-text-color-secondary);
                font: inherit;
                font-size: 12px;
                line-height: 1.4;
                white-space: nowrap;
                cursor: pointer;
                transition: background-color 0.18s, color 0.18s, box-shadow 0.18s;

                > svg { flex-shrink: 0; }
                &:hover:not(:disabled) { color: var(--el-text-color-primary); }
                &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
                &:disabled { opacity: 0.55; cursor: default; }

                &.active {
                  background: var(--el-bg-color-overlay);
                  color: var(--el-text-color-primary);
                  font-weight: 600;
                  box-shadow: 0 1px 4px rgb(0 0 0 / 8%);
                }

                &.auto.active {
                  background: linear-gradient(135deg, color-mix(in srgb, var(--el-color-primary) 16%, var(--el-bg-color-overlay)), color-mix(in srgb, var(--el-color-primary) 8%, var(--el-bg-color-overlay)));
                  color: var(--el-color-primary);
                  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--el-color-primary) 32%, transparent), 0 2px 8px color-mix(in srgb, var(--el-color-primary) 16%, transparent);
                }

                @media (prefers-reduced-motion: reduce) { transition: none; }
              }
            }

            :deep(.workspaceButton) {
              flex-shrink: 1;
              min-width: 0;
              max-width: calc(100% - 122px);
              height: 34px;
              margin: 0;
              padding: 0 12px;
              border-radius: 999px;
              color: var(--el-text-color-secondary);

              > span { min-width: 0; gap: 6px; }
            }

            :deep(.workspaceButton.unselected) {
              border: 1px dashed var(--el-color-primary-light-5);
              background: var(--el-color-primary-light-9);
              color: var(--el-color-primary);
            }
          }

          .sendActions {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            min-width: 0;
            max-width: 100%;
            margin-inline-start: auto;
            gap: 10px;

            .modelSelect {
              min-width: 0;
              max-width: 280px;

              :deep(.modelButton) {
                height: 34px;
                padding: 0 12px;
                border-radius: 999px;
              }
            }

            .sendButton {
              flex-shrink: 0;
              height: 38px;
              margin: 0;
              padding: 0 18px;
              border-radius: 999px;
              font-weight: 500;
            }
          }

          @media (max-width: 560px) {
            padding: 14px 16px 16px;

            .composerTools {
              flex-basis: 100%;
              flex-wrap: wrap;
            }

            :deep(.workspaceButton) { max-width: 100%; }

            .sendActions {
              width: 100%;
              justify-content: space-between;

              .modelSelect { flex: 1; }
            }
          }
        }

        @media (prefers-reduced-motion: reduce) {
          transition: none;
        }
      }

      .workspaceHint {
        margin: 10px 6px 0;
        color: var(--el-text-color-secondary);
        font-size: 12px;
        line-height: 1.6;
      }
    }

    .starterSection {
      margin-top: 22px;

      .starterHeader {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 12px;
        padding: 0 2px;

        .starterTitle {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: var(--el-text-color-secondary);
          font-size: 12px;
          line-height: 1.5;

          svg { color: var(--el-color-primary); }
        }

        .starterRefreshButton {
          display: inline-flex;
          align-items: center;
          flex-shrink: 0;
          gap: 4px;
          padding: 2px 4px;
          border: 0;
          border-radius: var(--ui-radius);
          background: transparent;
          color: var(--el-text-color-secondary);
          font: inherit;
          font-size: 12px;
          line-height: 1.5;
          cursor: pointer;
          transition: color 0.18s;

          &:hover:not(:disabled) { color: var(--el-color-primary); }
          &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
          &:disabled { opacity: 0.55; cursor: default; }
          @media (prefers-reduced-motion: reduce) { transition: none; }
        }
      }

      .starterGrid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;

        .starterCard {
          position: relative;
          display: flex;
          align-items: flex-start;
          gap: 10px;
          min-width: 0;
          padding: 14px 16px;
          border: 1px solid var(--el-border-color-lighter);
          border-radius: 14px;
          background: color-mix(in srgb, var(--el-bg-color-overlay) 76%, transparent);
          color: var(--el-text-color-regular);
          font: inherit;
          font-size: 13px;
          line-height: 1.6;
          text-align: start;
          cursor: pointer;
          transition: transform 0.18s, border-color 0.18s, background-color 0.18s, box-shadow 0.18s;

          .starterText {
            display: -webkit-box;
            flex: 1;
            min-width: 0;
            overflow: hidden;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow-wrap: anywhere;
          }

          .starterArrow {
            flex-shrink: 0;
            margin-top: 2px;
            color: var(--el-color-primary);
            opacity: 0;
            transition: opacity 0.18s, transform 0.18s;
          }

          &:hover:not(:disabled) {
            border-color: var(--el-color-primary-light-5);
            background: color-mix(in srgb, var(--el-color-primary) 5%, var(--el-bg-color-overlay));
            box-shadow: 0 6px 18px rgb(0 0 0 / 5%);
            transform: translateY(-1px);

            .starterArrow { opacity: 1; transform: translate(1px, -1px); }
          }

          &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
          &:disabled { opacity: 0.55; cursor: default; }

          @media (prefers-reduced-motion: reduce) {
            transition: none;
            &:hover:not(:disabled) { transform: none; }
            .starterArrow { transition: none; }
          }
        }

        @media (max-width: 760px) {
          grid-template-columns: minmax(0, 1fr);
        }
      }
    }
  }

  .previewSection {
    margin-bottom: 40px;

    & + .previewSection { margin-top: 48px; }

    .sectionHeader {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 16px;

      h2 {
        margin: 0;
        font-size: 18px;
        font-weight: 600;
        line-height: 1.5;
      }

      .moreButton {
        display: inline-flex;
        align-items: center;
        flex-shrink: 0;
        gap: 4px;
        min-height: 32px;
        padding: 0 10px 0 12px;
        border: 0;
        border-radius: calc(var(--ui-radius) * 2);
        background: var(--el-color-primary-light-9);
        color: var(--el-color-primary);
        font: inherit;
        font-size: 14px;
        font-weight: 500;
        cursor: pointer;
        transition: background-color 0.2s;

        &:hover { background: var(--el-color-primary-light-8); }
        &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
        &:dir(rtl) svg { transform: scaleX(-1); }

        @media (prefers-reduced-motion: reduce) { transition: none; }
      }
    }

    // 最宽 1040px 时项目区排 4 列（新建卡片加最近 3 个项目），卡片接近正方形；探索区 3 个作品排满一行。
    .previewGrid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
      gap: 20px;

      &.exploreGrid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); }
    }
  }
}
</style>
