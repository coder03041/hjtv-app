<template>
  <section class="viralRemake" aria-labelledby="viralRemakeTitle">
    <header class="remakeHero">
      <div class="heroCopy">
        <span class="heroBadge">
          <icon-repeat :size="14" aria-hidden="true" />
          {{ translate("爆款复刻工坊") }}
        </span>
        <h1 id="viralRemakeTitle">{{ translate("爆款复刻") }}</h1>
        <p>{{ translate("上传参考视频自动切镜抽帧、反推提示词、换主角换产品二创，或用纯代码导演动画") }}</p>
      </div>
      <div class="modeSwitch" role="group" :aria-label="translate('创作模式')">
        <button v-for="option in creationModeOptions" :key="option.value" class="modeChip" :class="{ active: creationMode === option.value, auto: option.value === 'auto' }" type="button" :aria-pressed="creationMode === option.value" :title="translate(option.tooltip)" @click="setCreationMode(option.value)">
          <component :is="option.icon" :size="12" aria-hidden="true" />
          <span>{{ translate(option.label) }}</span>
        </button>
      </div>
    </header>

    <div class="remakeTabs" role="tablist" :aria-label="translate('爆款复刻工作台')">
      <button v-for="tab in tabs" :key="tab.id" class="tabButton" :class="{ active: activeTab === tab.id }" type="button" role="tab" :aria-selected="activeTab === tab.id" @click="selectTab(tab.id)">
        <component :is="tab.icon" :size="15" aria-hidden="true" />
        <span>{{ translate(tab.label) }}</span>
      </button>
    </div>

    <div v-show="activeTab === 'remake'" class="remakePanel" role="tabpanel" :aria-label="translate('视频拉片与复刻')">
      <section class="panelCard" aria-labelledby="sourceTitle">
        <div class="cardHeading">
          <span class="stepIndex" aria-hidden="true">1</span>
          <div class="headingText">
            <h2 id="sourceTitle">{{ translate("参考视频与切镜") }}</h2>
            <p>{{ translate("选择参考视频、复刻项目空间与切镜灵敏度，系统会自动切镜抽帧并生成拉片产物。") }}</p>
          </div>
        </div>

        <div class="sourceGrid">
          <div class="uploadField">
            <div class="uploadZone" :class="{ dragging: draggingVideo, filled: !!selectedVideo }" role="button" tabindex="0" :aria-disabled="busy" @click="videoInput?.click()" @keydown.enter.prevent="videoInput?.click()" @keydown.space.prevent="videoInput?.click()" @dragenter.prevent="dragEnterVideo" @dragover.prevent="dragOverVideo" @dragleave.prevent="dragLeaveVideo" @drop.prevent="dropVideo">
              <input ref="videoInput" class="videoInput" type="file" :accept="videoAccept" :disabled="busy" hidden @click.stop @change="selectVideo" />
              <template v-if="selectedVideo">
                <span class="uploadIcon"><icon-movie :size="24" aria-hidden="true" /></span>
                <strong class="uploadName" :title="selectedVideo.name">{{ selectedVideo.name }}</strong>
                <span class="uploadMeta">{{ formatFileSize(selectedVideo.size) }} · {{ translate("点击可重新选择") }}</span>
              </template>
              <template v-else>
                <span class="uploadIcon"><icon-upload :size="24" aria-hidden="true" /></span>
                <strong>{{ translate("点击或拖拽上传参考视频") }}</strong>
                <span class="uploadMeta">{{ translate("支持 MP4 / MOV / WebM / MKV / M4V，不超过 100 MB") }}</span>
              </template>
            </div>
          </div>

          <div class="sourceSettings">
            <div class="fieldBlock">
              <span class="fieldLabel">{{ translate("目标项目空间") }}</span>
              <workspacePicker v-model="directory" mode="project" :disabled="busy" />
              <p class="fieldHint">{{ translate("请选择一个空文件夹作为复刻项目空间，拉片帧与画布产物会保存在这里") }}</p>
            </div>
            <div class="fieldBlock">
              <span class="fieldLabel">{{ translate("切镜灵敏度") }}</span>
              <div class="chipGroup" role="group" :aria-label="translate('切镜灵敏度')">
                <button v-for="option in sensitivityOptions" :key="option.value" class="optionChip" :class="{ active: sceneThreshold === option.value }" type="button" :aria-pressed="sceneThreshold === option.value" :disabled="busy" @click="sceneThreshold = option.value">
                  <strong>{{ translate(option.label) }}</strong>
                  <span>{{ option.hint }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="analyzeFooter">
          <el-button class="primaryCta" type="primary" size="large" :loading="analyzing" :disabled="busy || !selectedVideo || !directory" @click="analyze">
            {{ translate("开始智能切镜与抽帧") }}
          </el-button>
          <p v-if="analyzing" class="analyzeProgress" role="status" aria-live="polite">
            <icon-loader-2 class="spin" :size="15" aria-hidden="true" />
            {{ analyzePhaseText }}
          </p>
          <p v-else class="analyzeHint">{{ translate("切镜与抽帧在服务器端完成，通常需要数十秒。") }}</p>
        </div>
      </section>

      <section v-if="analysis" class="panelCard" aria-labelledby="resultTitle">
        <div class="cardHeading">
          <span class="stepIndex" aria-hidden="true">2</span>
          <div class="headingText">
            <h2 id="resultTitle">{{ translate("拉片结果") }}</h2>
            <p>{{ translate("核对技术参数与逐镜关键帧，勾选需要重点复刻的镜头。") }}</p>
          </div>
        </div>

        <el-alert v-if="!analysis.ffmpegReady" class="fallbackAlert" type="warning" :closable="false" showIcon :title="translate('当前环境未启用 FFmpeg 自动切镜')" :description="fallbackDescription" />

        <div v-if="mediaMetrics.length" class="metricBar">
          <div v-for="metric in mediaMetrics" :key="metric.label" class="metricItem">
            <span class="metricLabel">{{ translate(metric.label) }}</span>
            <strong class="metricValue">{{ metric.value }}</strong>
          </div>
        </div>

        <div v-if="hintBadges.length" class="hintBadges" role="list" :aria-label="translate('视频线索')">
          <span v-for="hint in hintBadges" :key="hint" class="hintBadge" role="listitem">{{ hint }}</span>
        </div>

        <div v-if="analysis.storyboardPath || videoDocumentPath(analysis) || storyboardUrl" class="storyboardBlock">
          <div class="storyboardImage">
            <img v-if="storyboardUrl" :src="storyboardUrl" :alt="translate('全片总览故事板')" loading="lazy" />
            <span v-else class="imageFallback"><icon-loader-2 v-if="imagesLoading" class="spin" :size="18" aria-hidden="true" /><template v-else>{{ translate("故事板预览不可用") }}</template></span>
          </div>
          <div class="storyboardMeta">
            <span class="fieldLabel">{{ translate("全片总览故事板") }}</span>
            <span v-if="analysis.storyboardPath" class="pathText" :title="analysis.storyboardPath">{{ analysis.storyboardPath }}</span>
            <span v-if="videoDocumentPath(analysis)" class="pathText" :title="videoDocumentPath(analysis)">VIDEO.md · {{ videoDocumentPath(analysis) }}</span>
            <span v-if="analysis.manifestPath" class="pathText" :title="analysis.manifestPath">{{ translate("镜头清单") }} · {{ analysis.manifestPath }}</span>
          </div>
        </div>

        <div class="shotHeader">
          <div class="shotHeading">
            <h3>{{ translate("逐镜关键帧") }}</h3>
            <span class="shotCount">{{ translate("已选") }} {{ selectedShotIndices.length }} / {{ analysis.shots.length }}</span>
          </div>
          <el-button v-if="analysis.shots.length" text :disabled="busy" @click="toggleAllShots">{{ allShotsSelected ? translate("取消全选") : translate("全选") }}</el-button>
        </div>

        <div v-if="analysis.shots.length" class="shotGrid">
          <button v-for="shot in analysis.shots" :key="shot.index" class="shotCard" :class="{ selected: selectedShotIndices.includes(shot.index) }" type="button" :aria-pressed="selectedShotIndices.includes(shot.index)" :aria-label="`镜头 ${shot.index}`" @click="toggleShot(shot.index)">
            <span class="shotImage">
              <img v-if="shotUrls[shot.index]" :src="shotUrls[shot.index]" :alt="`镜头 ${shot.index} 三联关键帧`" loading="lazy" />
              <span v-else class="imageFallback"><icon-photo :size="18" aria-hidden="true" /></span>
              <span class="shotCheck" aria-hidden="true"><icon-check v-if="selectedShotIndices.includes(shot.index)" :size="13" /></span>
            </span>
            <span class="shotMeta">
              <span class="shotTitle">#{{ shot.index }}</span>
              <span class="shotTime">{{ formatTime(shot.start) }} – {{ formatTime(shot.end) }}</span>
            </span>
            <span class="shotFrames">{{ shotFrameLabel(shot) }}</span>
          </button>
        </div>
        <p v-else class="emptyHint">{{ translate("当前视频没有可用的逐镜关键帧，可直接用多模态 AI 直连参考视频完成拉片。") }}</p>
      </section>

      <section v-if="analysis" class="panelCard" aria-labelledby="launchTitle">
        <div class="cardHeading">
          <span class="stepIndex" aria-hidden="true">3</span>
          <div class="headingText">
            <h2 id="launchTitle">{{ translate("复刻与二创指令") }}</h2>
            <p>{{ translate("选择一条复刻路线，补充要求后一键进入工作区启动 AI 复刻。") }}</p>
          </div>
        </div>

        <div class="routeTabs" role="radiogroup" :aria-label="translate('复刻路线')">
          <button v-for="option in routeOptions" :key="option.id" class="routeOption" :class="{ active: remakeRoute === option.id }" type="button" role="radio" :aria-checked="remakeRoute === option.id" :disabled="busy" @click="remakeRoute = option.id">
            <span class="routeTitle">{{ translate(option.label) }}</span>
            <span class="routeDesc">{{ translate(option.desc) }}</span>
          </button>
        </div>

        <div v-if="remakeRoute === 'prompt'" class="routeBody">
          <ul class="detailList">
            <li>{{ translate("11 类画面判定：人物、场景、光线、色彩、构图、景别、运镜、节奏、转场、声音与 AIGC 线索") }}</li>
            <li>{{ translate("逐镜运镜说明与中英双语 image_prompt / video_prompt") }}</li>
            <li>{{ translate("汇总输出 VIDEO.md、镜头清单与可复用的提示词模板") }}</li>
          </ul>
        </div>

        <div v-else-if="remakeRoute === 'swap'" class="routeBody">
          <div class="swapList">
            <div v-for="(row, index) in swapRows" :key="row.id" class="swapRow">
              <el-input v-model="row.from" :placeholder="translate('原片元素，如：红色连衣裙女主')" :disabled="busy" maxlength="80" />
              <icon-arrow-right class="swapArrow" :size="16" aria-hidden="true" />
              <el-input v-model="row.to" :placeholder="translate('替换为我的主角 / 产品')" :disabled="busy" maxlength="80" />
              <label class="swapUpload" :class="{ filled: !!row.previewUrl }" :title="row.name || translate('上传新主体参考图')">
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden :disabled="busy" @change="pickSwapImage(row, $event)" />
                <img v-if="row.previewUrl" :src="row.previewUrl" alt="" />
                <icon-photo v-else :size="16" aria-hidden="true" />
              </label>
              <el-button text :icon="IconTrash" :disabled="busy || swapRows.length <= 1" :aria-label="`删除第 ${index + 1} 组替换`" @click="removeSwapRow(row.id)" />
            </div>
          </div>
          <el-button text :icon="IconPlus" :disabled="busy || swapRows.length >= 5" @click="addSwapRow">{{ translate("添加一组替换") }}</el-button>
          <p class="fieldHint">{{ translate("AI 将自动执行物理合理性校验（adapt），防止换主体后动作穿帮。") }}</p>
        </div>

        <div v-else class="routeBody">
          <span class="fieldLabel">{{ translate("目标代码框架") }}</span>
          <div class="chipGroup" role="group" :aria-label="translate('目标代码框架')">
            <button v-for="option in frameworkOptions" :key="option.value" class="optionChip compact" :class="{ active: codeFramework === option.value }" type="button" :aria-pressed="codeFramework === option.value" :disabled="busy" @click="codeFramework = option.value">{{ translate(option.label) }}</button>
          </div>
          <p class="fieldHint">{{ translate("按反推帧号与色值还原工程，优先输出可直接运行的代码与可调参数。") }}</p>
        </div>

        <div class="launchExtras">
          <el-input v-model="notes" type="textarea" :autosize="{ minRows: 2, maxRows: 4 }" maxlength="600" showWordLimit :disabled="busy" :placeholder="translate('可选：自定义目标受众、风格微调或台词要求')" :aria-label="translate('补充说明')" />
          <div class="launchFooter">
            <modelPopover v-model="selectedModel" v-model:reasoningEffort="reasoningEffort" class="launchModel" :disabled="busy" />
            <el-button class="primaryCta" type="primary" size="large" :loading="preparing" :disabled="busy || !analysis" @click="launch">{{ translate("一键进入工作区启动 AI 复刻") }}</el-button>
          </div>
        </div>
      </section>
    </div>

    <skillsCatalogPanel v-if="catalogVisited" v-show="activeTab === 'catalog'" :active="props.active && activeTab === 'catalog'" @useIdea="forwardIdea" />

    <div v-show="activeTab === 'code'" class="codePanel" role="tabpanel" :aria-label="translate('纯代码动画工坊')">
      <section class="panelCard" aria-labelledby="codeCardsTitle">
        <div class="cardHeading">
          <span class="stepIndex" aria-hidden="true">A</span>
          <div class="headingText">
            <h2 id="codeCardsTitle">{{ translate("纯代码视频导演实战") }}</h2>
            <p>{{ translate("不用拍摄和素材，直接用代码还原节奏、图形与品牌表达。") }}</p>
          </div>
        </div>
        <div class="codeCardGrid">
          <article v-for="card in codeStudioCards" :key="card.id" class="codeCard">
            <span class="codeCardIcon"><component :is="card.icon" :size="20" aria-hidden="true" /></span>
            <h3>{{ translate(card.title) }}</h3>
            <div class="codeCardTags">
              <span class="techTag">{{ card.tech }}</span>
              <span class="specTag">{{ card.spec }}</span>
            </div>
            <p>{{ translate(card.desc) }}</p>
          </article>
        </div>
      </section>

      <section class="panelCard" aria-labelledby="codeLaunchTitle">
        <div class="cardHeading">
          <span class="stepIndex" aria-hidden="true">B</span>
          <div class="headingText">
            <h2 id="codeLaunchTitle">{{ translate("快速启动") }}</h2>
            <p>{{ translate("描述主题、品牌或数据要点，选择画幅、时长与技术栈。") }}</p>
          </div>
        </div>
        <el-input v-model="codeTopic" type="textarea" :autosize="{ minRows: 3, maxRows: 6 }" maxlength="600" showWordLimit :disabled="busy" :placeholder="translate('例如：为一款 AI 剪辑工具做 30 秒产品发布片，突出三步成片与实时预览')" :aria-label="translate('主题 / 品牌 / 数据要点')" />
        <div class="codeOptions">
          <div class="fieldBlock">
            <span class="fieldLabel">{{ translate("画幅") }}</span>
            <div class="chipGroup" role="group" :aria-label="translate('画幅')">
              <button v-for="option in codeAspectOptions" :key="option" class="optionChip compact" :class="{ active: codeAspect === option }" type="button" :aria-pressed="codeAspect === option" :disabled="busy" @click="codeAspect = option">{{ option }}</button>
            </div>
          </div>
          <div class="fieldBlock">
            <span class="fieldLabel">{{ translate("时长") }}</span>
            <div class="chipGroup" role="group" :aria-label="translate('时长')">
              <button v-for="option in codeDurationOptions" :key="option" class="optionChip compact" :class="{ active: codeDuration === option }" type="button" :aria-pressed="codeDuration === option" :disabled="busy" @click="codeDuration = option">{{ option }}</button>
            </div>
          </div>
          <div class="fieldBlock">
            <span class="fieldLabel">{{ translate("技术栈") }}</span>
            <div class="chipGroup" role="group" :aria-label="translate('技术栈')">
              <button v-for="option in frameworkOptions" :key="option.value" class="optionChip compact" :class="{ active: codeTech === option.value }" type="button" :aria-pressed="codeTech === option.value" :disabled="busy" @click="codeTech = option.value">{{ translate(option.label) }}</button>
            </div>
          </div>
        </div>
        <div class="launchFooter">
          <p class="fieldHint">{{ translate("将自动拼装代码动画制作 brief，并切回首页交给爆款复刻专家继续。") }}</p>
          <el-button class="primaryCta" type="primary" size="large" :disabled="busy || !codeTopic.trim()" @click="launchCodeStudio">{{ translate("带入纯代码导演开始制作") }}</el-button>
        </div>
      </section>
    </div>
  </section>
</template>

<script setup lang="ts">
import { translate } from "@toonflow/i18n/vue";
import { computed, onBeforeUnmount, ref, watch, type Component } from "vue";
import { ElMessage } from "element-plus";
import {
  IconAdjustments, IconArrowRight, IconBolt, IconChartBar, IconCheck, IconCode, IconHexagon, IconList, IconLoader2,
  IconMovie, IconMusic, IconPhoto, IconPlus, IconPresentation, IconRepeat, IconScissors, IconTrash, IconUpload,
} from "@tabler/icons-vue";
import modelPopover from "@/components/modelPopover.vue";
import type { AgentAttachment } from "@/components/agent/types";
import http from "@/lib/http";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import { isRemakeProjectSpace } from "@/lib/workspaceProjects";
import { useCreationMode, type CreationMode } from "@/lib/creationMode";
import workspacePicker from "@/pages/home/workspacePicker.vue";
import skillsCatalogPanel from "./skillsCatalogPanel.vue";

type ViralMediaInfo = {
  duration: number;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  videoCodec: string;
  hasAudio: boolean;
  audioCodec: string | null;
  bitrateKbps: number;
  transcodedHints: string[];
  aigcHints: string[];
};

// 兼容契约字段（media / stripPath）与当前服务端字段（metadata / contactSheet）。
type ViralShot = {
  index: number;
  start: number;
  end: number;
  duration: number;
  startFrame?: number;
  endFrame?: number;
  stripPath?: string;
  contactSheet?: string;
  keyframes?: Array<{ position: string; time: number }>;
};

type ViralRemakeAnalysis = {
  ffmpegReady: boolean;
  fallbackReason?: string;
  outputDir: string;
  videoPath: string;
  videoMdPath?: string;
  videoDocumentPath?: string;
  manifestPath?: string;
  storyboardPath?: string;
  media?: ViralMediaInfo;
  metadata?: ViralMediaInfo;
  audio?: { meanVolumeDb: number | null; maxVolumeDb: number | null; silenceCount: number } | null;
  shots: ViralShot[];
};

type TabId = "remake" | "catalog" | "code";
type RemakeRoute = "prompt" | "swap" | "code";

type SwapRow = {
  id: string;
  from: string;
  to: string;
  file?: File;
  name?: string;
  path?: string;
  previewUrl?: string;
};

type LaunchRequest = {
  directory: string;
  prompt: string;
  attachments: AgentAttachment[];
  model: string;
  reasoningEffort: string;
  expertId: string;
  creationMode: CreationMode;
  allowRemakeOnly: true;
};

const props = withDefaults(defineProps<{ active?: boolean; disabled?: boolean; loading?: boolean }>(), { active: true, disabled: false, loading: false });
const emit = defineEmits<{
  launchProject: [request: LaunchRequest];
  useIdea: [payload: { expertId: string; prompt: string }];
}>();

const pageLifetime = new AbortController();
const { creationMode, setCreationMode } = useCreationMode();
const creationModeOptions = [
  { value: "auto", label: "一键成片", tooltip: "按专家推荐规格全自动完成脚本、资产、分镜与成片，自动质量自检、无需逐步确认", icon: IconBolt },
  { value: "manual", label: "分步精修", tooltip: "逐阶段确认剧本、画风、资产与算力方案，精细掌控每个镜头走向", icon: IconAdjustments },
] as const;
const tabs: Array<{ id: TabId; label: string; icon: Component }> = [
  { id: "remake", label: "视频拉片与复刻", icon: IconScissors },
  { id: "catalog", label: "662 视频技能库", icon: IconList },
  { id: "code", label: "纯代码动画工坊", icon: IconCode },
];
const activeTab = ref<TabId>("remake");
const catalogVisited = ref(false);

const videoAccept = ".mp4,.mov,.webm,.mkv,.m4v";
const maxVideoBytes = 100 * 1024 * 1024;
const maxImageBytes = 20 * 1024 * 1024;
const imageExtensionByType: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};
const videoInput = ref<HTMLInputElement>();
const selectedVideo = ref<File>();
const draggingVideo = ref(false);
let videoDragDepth = 0;

const directory = ref("");
const activeDirectory = ref("");
const sceneThreshold = ref(0.3);
const sensitivityOptions = [
  { value: 0.3, label: "标准", hint: "0.30" },
  { value: 0.22, label: "快剪细腻", hint: "0.22" },
  { value: 0.38, label: "长镜柔和", hint: "0.38" },
];

const analyzing = ref(false);
const analyzePhase = ref<"idle" | "uploading" | "analyzing">("idle");
const analysis = ref<ViralRemakeAnalysis>();
const referencePath = ref("");
let analyzeController: AbortController | undefined;
const analyzePhaseText = computed(() => analyzePhase.value === "uploading"
  ? translate("正在上传参考视频至项目空间…")
  : translate("正在执行切镜检测、抽帧与音轨探查…"));

const storyboardUrl = ref("");
const shotUrls = ref<Record<number, string>>({});
const imagesLoading = ref(false);
let imageReleases: Array<() => void> = [];
let imageGeneration = 0;

const selectedShotIndices = ref<number[]>([]);
const allShotsSelected = computed(() => !!analysis.value?.shots.length && selectedShotIndices.value.length === analysis.value.shots.length);

const remakeRoute = ref<RemakeRoute>("prompt");
const routeOptions: Array<{ id: RemakeRoute; label: string; desc: string }> = [
  { id: "prompt", label: "路线 A · 反推提示词 & VIDEO.md", desc: "逐镜拆片，输出中英双语提示词与结构化拉片文档" },
  { id: "swap", label: "路线 B · 换主角 / 换产品", desc: "保留运镜与节奏，替换主体并做物理合理性校验" },
  { id: "code", label: "路线 C · 纯代码动画复刻", desc: "按反推帧号与色值还原可运行的代码工程" },
];
const frameworkOptions = [
  { value: "auto", label: "自动推荐" },
  { value: "canvas", label: "HTML5 Canvas 2D" },
  { value: "remotion", label: "Remotion" },
  { value: "svg", label: "SVG 信息图" },
  { value: "three", label: "Three.js 3D" },
];
const codeFramework = ref("auto");
const swapRows = ref<SwapRow[]>([createSwapRow()]);
const notes = ref("");
const selectedModel = ref("");
const reasoningEffort = ref("");
const preparing = ref(false);

const codeStudioCards = [
  { id: "saas", title: "SaaS 产品发布动效片", tech: "Canvas 2D", spec: "16:9 · 30s · 60fps", desc: "以品牌主色驱动界面浮层、数据生长与转场，适合官网首屏与发布会。", icon: IconPresentation },
  { id: "data", title: "数据科普信息图动画", tech: "SVG", spec: "16:9 · 60s · 30fps", desc: "数字滚动、图表生长与解说节奏同步，把复杂指标讲成一条清晰曲线。", icon: IconChartBar },
  { id: "logo", title: "品牌 Logo 动态演绎", tech: "Remotion", spec: "16:9 · 15s · 60fps", desc: "标志拆解、描边与聚合，配合粒子与光影完成品牌记忆点。", icon: IconHexagon },
  { id: "mv", title: "节拍卡点代码 MV", tech: "Three.js", spec: "9:16 · 30s · 60fps", desc: "音频节拍驱动粒子与几何变形，适合竖屏传播与音乐卡点。", icon: IconMusic },
] as const;
const codeTopic = ref("");
const codeAspectOptions = ["16:9", "9:16"] as const;
const codeDurationOptions = ["15s", "30s", "60s"] as const;
const codeAspect = ref("16:9");
const codeDuration = ref("30s");
const codeTech = ref("auto");

const busy = computed(() => props.disabled || props.loading || analyzing.value);
const fallbackDescription = computed(() => `${analysis.value?.fallbackReason || translate("服务器未检测到可用的 FFmpeg。")} ${translate("仍可直接进入下一步，由多模态 AI 直连参考视频完成拉片与复刻。")}`);

const mediaMetrics = computed(() => {
  const result = analysis.value;
  if (!result) return [];
  const media = mediaInfo(result);
  const metrics: Array<{ label: string; value: string }> = [];
  if (media) {
    metrics.push({ label: "时长", value: formatDuration(media.duration) });
    metrics.push({ label: "分辨率", value: `${media.width}×${media.height} · ${aspectLabel(media.width, media.height)}` });
    metrics.push({ label: "帧率", value: `${media.fps.toFixed(2)} FPS` });
  }
  metrics.push({ label: "检测镜头", value: `${result.shots.length} 个` });
  if (result.audio) {
    metrics.push({ label: "音轨响度", value: result.audio.meanVolumeDb === null ? translate("无音轨") : `${result.audio.meanVolumeDb.toFixed(1)} dB` });
  }
  return metrics;
});

const hintBadges = computed(() => {
  const result = analysis.value;
  const media = result ? mediaInfo(result) : undefined;
  if (!media) return [];
  return [...media.transcodedHints, ...media.aigcHints].filter(Boolean);
});

onBeforeUnmount(() => {
  pageLifetime.abort();
  analyzeController?.abort();
  clearImages();
  for (const row of swapRows.value) if (row.previewUrl) URL.revokeObjectURL(row.previewUrl);
});

function selectTab(tab: TabId) {
  activeTab.value = tab;
  if (tab === "catalog") catalogVisited.value = true;
}

function createSwapRow(): SwapRow {
  return { id: crypto.randomUUID(), from: "", to: "" };
}

function addSwapRow() {
  if (swapRows.value.length >= 5) return;
  swapRows.value.push(createSwapRow());
}

function removeSwapRow(id: string) {
  if (swapRows.value.length <= 1) return;
  const row = swapRows.value.find(item => item.id === id);
  if (row?.previewUrl) URL.revokeObjectURL(row.previewUrl);
  swapRows.value = swapRows.value.filter(item => item.id !== id);
}

function selectVideo(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file) setVideo(file);
}

function setVideo(file: File) {
  if (busy.value) return;
  if (!/\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name)) {
    ElMessage.warning("仅支持 MP4、MOV、WebM、MKV 或 M4V 视频");
    return;
  }
  if (!file.size || file.size > maxVideoBytes) {
    ElMessage.warning("参考视频不能为空且不能超过 100 MB");
    return;
  }
  selectedVideo.value = file;
}

function dragEnterVideo() {
  if (busy.value) return;
  videoDragDepth++;
  draggingVideo.value = true;
}

function dragOverVideo(event: DragEvent) {
  if (busy.value) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  draggingVideo.value = true;
}

function dragLeaveVideo() {
  videoDragDepth = Math.max(0, videoDragDepth - 1);
  if (!videoDragDepth) draggingVideo.value = false;
}

function dropVideo(event: DragEvent) {
  videoDragDepth = 0;
  draggingVideo.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (file) setVideo(file);
}

async function analyze() {
  if (busy.value || analyzing.value) return;
  const video = selectedVideo.value;
  const target = directory.value.trim();
  if (!target) {
    ElMessage.warning("请先选择复刻项目空间");
    return;
  }
  if (!video) {
    ElMessage.warning("请先选择参考视频");
    return;
  }
  analyzing.value = true;
  analyzePhase.value = "uploading";
  clearAnalysis();
  const controller = new AbortController();
  analyzeController = controller;
  try {
    const files = useWorkspaceFiles(target);
    const { entries } = await files.list("", controller.signal);
    controller.signal.throwIfAborted();
    const onlyRemake = !entries.length || await isRemakeProjectSpace(files, entries, controller.signal);
    if (!onlyRemake) {
      ElMessage.warning("请选择一个空项目或新建项目作为新的爆款复刻项目空间，避免影响已有项目");
      return;
    }
    await ensureFolder(files, "remake");
    controller.signal.throwIfAborted();
    const path = `remake/reference-${Date.now()}${videoExtension(video.name)}`;
    await files.write(path, video, false, controller.signal);
    controller.signal.throwIfAborted();
    referencePath.value = path;
    analyzePhase.value = "analyzing";
    const result = await http<ViralRemakeAnalysis>({
      method: "POST",
      url: "/api/viralRemake/analyze",
      data: { directory: target, videoPath: path, sceneThreshold: sceneThreshold.value, maxShots: 16 },
      timeout: 120_000,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    activeDirectory.value = target;
    analysis.value = result;
    selectedShotIndices.value = result.shots.map(shot => shot.index);
    void loadAnalysisImages(result, target);
    if (!result.ffmpegReady) ElMessage.info("未启用 FFmpeg，可直接用多模态 AI 拉片");
  } catch (error) {
    if (!controller.signal.aborted) ElMessage.error(error instanceof Error ? error.message : "拉片失败，请重试");
  } finally {
    if (analyzeController === controller) analyzeController = undefined;
    analyzing.value = false;
    analyzePhase.value = "idle";
  }
}

function clearAnalysis() {
  clearImages();
  analysis.value = undefined;
  referencePath.value = "";
  activeDirectory.value = "";
  selectedShotIndices.value = [];
}

function clearImages() {
  imageGeneration++;
  for (const release of imageReleases) release();
  imageReleases = [];
  storyboardUrl.value = "";
  shotUrls.value = {};
  imagesLoading.value = false;
}

// 目录、参考视频或灵敏度一变，旧分析结果即失效：中断在途请求并释放预览资源，避免竞态覆盖新结果。
watch([directory, selectedVideo, sceneThreshold], () => {
  if (!analyzing.value) return;
  analyzeController?.abort();
  clearAnalysis();
});

async function loadAnalysisImages(result: ViralRemakeAnalysis, target: string) {
  clearImages();
  const generation = imageGeneration;
  const files = useWorkspaceFiles(target);
  const tasks: Array<Promise<void>> = [];
  imagesLoading.value = true;
  if (result.storyboardPath) tasks.push(loadImage(files, result.storyboardPath, generation, url => { storyboardUrl.value = url; }));
  for (const shot of result.shots) {
    const path = shotStripPath(shot);
    if (path) tasks.push(loadImage(files, path, generation, url => { shotUrls.value = { ...shotUrls.value, [shot.index]: url }; }));
  }
  await Promise.all(tasks);
  if (generation === imageGeneration) imagesLoading.value = false;
}

async function loadImage(files: ReturnType<typeof useWorkspaceFiles>, path: string, generation: number, assign: (url: string) => void) {
  const relative = toRelativePath(path);
  const handle = files.acquireUrl(relative, imageMimeType(relative));
  imageReleases.push(handle.release);
  try {
    const url = await handle.url;
    if (generation === imageGeneration) assign(url);
  } catch {
    // 单张预览失败不影响其他镜头卡与后续复刻流程。
  }
}

function toggleShot(index: number) {
  selectedShotIndices.value = selectedShotIndices.value.includes(index)
    ? selectedShotIndices.value.filter(item => item !== index)
    : [...selectedShotIndices.value, index];
}

function toggleAllShots() {
  const shots = analysis.value?.shots ?? [];
  selectedShotIndices.value = selectedShotIndices.value.length === shots.length ? [] : shots.map(shot => shot.index);
}

function pickSwapImage(row: SwapRow, event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || busy.value) return;
  if (!imageExtensionByType[file.type]) {
    ElMessage.warning("仅支持 PNG、JPEG、WebP 或 GIF 格式的新主体参考图");
    return;
  }
  if (file.size > maxImageBytes) {
    ElMessage.warning("参考图不能超过 20 MB");
    return;
  }
  if (row.previewUrl) URL.revokeObjectURL(row.previewUrl);
  row.file = file;
  row.name = file.name;
  row.path = undefined;
  row.previewUrl = URL.createObjectURL(file);
}

function forwardIdea(payload: { expertId: string; prompt: string }) {
  emit("useIdea", payload);
}

async function launch() {
  const result = analysis.value;
  if (busy.value || preparing.value || !result) return;
  const target = activeDirectory.value;
  if (!target) {
    ElMessage.warning("请先选择复刻项目空间");
    return;
  }
  if (directory.value.trim() !== target) {
    ElMessage.warning("项目空间已变更，请重新执行智能切镜与抽帧");
    return;
  }
  if (!selectedModel.value) {
    ElMessage.warning("请先选择一个可用对话模型");
    return;
  }
  const shots = result.shots.filter(shot => selectedShotIndices.value.includes(shot.index));
  if (result.shots.length && !shots.length) {
    ElMessage.warning("请至少勾选一个需要复刻的镜头");
    return;
  }
  if (remakeRoute.value === "swap" && !swapRows.value.some(row => row.from.trim() || row.to.trim() || row.file)) {
    ElMessage.warning("请至少填写一组原片元素与替换主体");
    return;
  }
  preparing.value = true;
  try {
    const attachments = collectAttachments(result, shots);
    if (remakeRoute.value === "swap") await attachSwapImages(target, attachments);
    emit("launchProject", {
      directory: target,
      prompt: buildPrompt(result, shots),
      attachments,
      model: selectedModel.value,
      reasoningEffort: reasoningEffort.value,
      expertId: "viralRemake",
      creationMode: creationMode.value,
      allowRemakeOnly: true,
    });
  } catch (error) {
    if (!pageLifetime.signal.aborted) ElMessage.error(error instanceof Error ? error.message : "准备复刻任务失败，请重试");
  } finally {
    preparing.value = false;
  }
}

function collectAttachments(result: ViralRemakeAnalysis, shots: ViralShot[]) {
  const attachments: AgentAttachment[] = [];
  if (result.storyboardPath) addAttachment(attachments, result.storyboardPath);
  for (const shot of shots.slice(0, 4)) addAttachment(attachments, shotStripPath(shot));
  if (!result.ffmpegReady) addAttachment(attachments, referencePath.value || result.videoPath);
  return attachments;
}

function addAttachment(attachments: AgentAttachment[], path: string) {
  const relative = toRelativePath(path);
  if (!relative || attachments.some(item => item.path === relative)) return;
  attachments.push({ name: relative.split("/").at(-1) || relative, path: relative, mimeType: videoMimeType(relative) });
}

async function attachSwapImages(target: string, attachments: AgentAttachment[]) {
  const files = useWorkspaceFiles(target);
  const pending = swapRows.value.filter(row => row.file);
  if (!pending.length) return;
  await ensureFolder(files, "remake/swaps");
  for (const row of pending) {
    if (!row.path) {
      const file = row.file;
      if (!file) continue;
      const extension = imageExtensionByType[file.type];
      if (!extension) continue;
      const path = `remake/swaps/${crypto.randomUUID()}${extension}`;
      await files.write(path, file, true, pageLifetime.signal);
      row.path = path;
    }
    attachments.push({ name: row.name || translate("新主体参考图"), path: row.path, mimeType: imageMimeType(row.path) });
  }
}

function buildPrompt(result: ViralRemakeAnalysis, shots: ViralShot[]) {
  const lines: string[] = [];
  lines.push("请以「爆款复刻」专家身份，基于我提供的视频拉片结果完成复刻创作。");
  lines.push("");
  lines.push(`【参考视频】${referencePath.value || result.videoPath}`);
  const documentPath = videoDocumentPath(result);
  if (documentPath) lines.push(`【VIDEO.md 拆片】${documentPath}`);
  if (result.storyboardPath) lines.push(`【全片故事板】${result.storyboardPath}`);
  if (result.manifestPath) lines.push(`【镜头清单】${result.manifestPath}`);
  const media = mediaInfo(result);
  if (media) lines.push(`【技术参数】时长 ${formatDuration(media.duration)}；分辨率 ${media.width}×${media.height}；${media.fps.toFixed(2)} FPS；编码 ${media.videoCodec}；${media.hasAudio ? `音轨 ${media.audioCodec || "未知"}` : "无音轨"}`);
  if (!result.ffmpegReady) lines.push("【环境说明】当前未启用 FFmpeg，请直接以多模态方式分析参考视频，必要时结合我附加的视频文件完成逐镜拆解。");
  lines.push("");
  if (shots.length) {
    lines.push(`【重点复刻镜头】共 ${shots.length} 个：`);
    for (const shot of shots) lines.push(`- #${shot.index} ${formatTime(shot.start)}–${formatTime(shot.end)}（${shotFrameLabel(shot)}）`);
  } else {
    lines.push("【重点复刻镜头】无逐镜产物，请按参考视频整体节奏拆解。");
  }
  lines.push("");
  if (remakeRoute.value === "prompt") {
    lines.push("【复刻路线】路线 A · 反推提示词与 VIDEO.md 拆片");
    lines.push("请完整输出 11 类画面判定（人物、场景、光线、色彩、构图、景别、运镜、节奏、转场、声音、AIGC 线索），逐镜说明运镜与节奏，并给出中英双语 image_prompt / video_prompt，最后汇总为 VIDEO.md 与镜头清单。");
  } else if (remakeRoute.value === "swap") {
    lines.push("【复刻路线】路线 B · 换主角 / 换产品二创");
    lines.push("请保留原片的运镜、节奏与转场结构，按以下映射替换主体，并自动执行物理合理性校验（adapt），防止换主体后动作穿帮：");
    for (const row of swapRows.value) {
      if (!row.from.trim() && !row.to.trim() && !row.path) continue;
      lines.push(`- ${row.from.trim() || "原片主体"} → ${row.to.trim() || "我的主体"}${row.path ? `（参考图：${row.path}）` : ""}`);
    }
  } else {
    const framework = frameworkOptions.find(option => option.value === codeFramework.value)?.label ?? "自动推荐";
    lines.push("【复刻路线】路线 C · 纯代码动画复刻");
    lines.push(`目标代码框架：${translate(framework)}。请按反推帧号与色值还原可运行的工程，先给出分镜与时间轴，再输出可直接运行的代码与可调参数。`);
  }
  if (notes.value.trim()) {
    lines.push("");
    lines.push(`【补充要求】${notes.value.trim()}`);
  }
  return lines.join("\n");
}

function launchCodeStudio() {
  const topic = codeTopic.value.trim();
  if (!topic || busy.value) return;
  const framework = frameworkOptions.find(option => option.value === codeTech.value)?.label ?? "自动推荐";
  const prompt = [
    "请用纯代码方式导演一支动画短片，不要依赖实拍素材。",
    `【主题 / 品牌 / 数据要点】${topic}`,
    `【画幅】${codeAspect.value}`,
    `【时长】${codeDuration.value}`,
    `【技术栈】${translate(framework)}`,
    "请先给出分镜与精确时间轴，再实现可直接运行的工程；保留可调参数与导出说明。",
  ].join("\n");
  emit("useIdea", { expertId: "viralRemake", prompt });
}

function ensureFolder(files: ReturnType<typeof useWorkspaceFiles>, path: string) {
  return files.mkdir(path).catch(error => {
    const code = (error as { response?: { data?: { data?: { code?: string } } } })?.response?.data?.data?.code;
    if (code !== "EEXIST") throw error;
  });
}

function toRelativePath(path: string) {
  const normalized = path.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
  const base = activeDirectory.value.replaceAll("\\", "/").replace(/\/+$/, "");
  if (base && normalized.toLowerCase().startsWith(`${base.toLowerCase()}/`)) return normalized.slice(base.length + 1);
  return normalized;
}

function mediaInfo(result: ViralRemakeAnalysis) {
  return result.media ?? result.metadata;
}

function videoDocumentPath(result: ViralRemakeAnalysis) {
  return result.videoMdPath ?? result.videoDocumentPath ?? "";
}

function shotStripPath(shot: ViralShot) {
  return shot.stripPath ?? shot.contactSheet ?? "";
}

function shotFrameRange(shot: ViralShot) {
  if (shot.startFrame !== undefined && shot.endFrame !== undefined) return `@${shot.startFrame}–@${shot.endFrame}`;
  const fps = analysis.value ? mediaInfo(analysis.value)?.fps : undefined;
  return fps ? `@${Math.round(shot.start * fps)}–@${Math.round(shot.end * fps)}` : "";
}

function shotFrameLabel(shot: ViralShot) {
  return [shotFrameRange(shot), `${shot.duration.toFixed(1)}s`].filter(Boolean).join(" · ");
}

function videoExtension(name: string) {
  const match = name.match(/\.(mp4|mov|webm|mkv|m4v)$/i);
  return match ? `.${match[1]!.toLowerCase()}` : ".mp4";
}

function imageMimeType(path: string) {
  const extension = path.split(".").at(-1)?.toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  if (extension === "gif") return "image/gif";
  return "image/jpeg";
}

function videoMimeType(path: string) {
  const extension = path.split(".").at(-1)?.toLowerCase();
  if (extension === "mov") return "video/quicktime";
  if (extension === "webm") return "video/webm";
  if (extension === "mkv") return "video/x-matroska";
  if (extension === "m4v") return "video/x-m4v";
  return "video/mp4";
}

function formatFileSize(bytes: number) {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}分${Math.round(seconds % 60)}秒`;
}

function formatTime(seconds: number) {
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  return `${String(minutes).padStart(2, "0")}:${rest.toFixed(1).padStart(4, "0")}`;
}

function aspectLabel(width: number, height: number) {
  if (!width || !height) return "—";
  const divisor = greatestCommonDivisor(width, height);
  return `${Math.round(width / divisor)}:${Math.round(height / divisor)}`;
}

function greatestCommonDivisor(left: number, right: number): number {
  return right ? greatestCommonDivisor(right, left % right) : left;
}
</script>

<style lang="scss" scoped>
.viralRemake {
  max-width: 1120px;
  margin-inline: auto;
  padding: 12px 10px 56px;

  .el-button + .el-button { margin-left: 0; }

  .remakeHero {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 20px 24px;
    margin-bottom: 28px;

    .heroCopy {
      min-width: 0;

      .heroBadge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 26px;
        padding: 2px 10px;
        border: 1px solid var(--el-color-primary-light-7);
        border-radius: var(--el-border-radius-round);
        background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
        color: var(--el-color-primary);
        font-size: 12px;
        line-height: 1.4;
      }

      h1 {
        margin: 10px 0 6px;
        font-size: clamp(24px, 3vw, 34px);
        font-weight: 600;
        line-height: 1.3;
        letter-spacing: 0;
      }

      p {
        max-width: 620px;
        margin: 0;
        color: var(--el-text-color-secondary);
        font-size: 14px;
        line-height: 1.7;
      }
    }

    .modeSwitch {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      max-width: 100%;
      padding: 3px;
      gap: 2px;
      border: 1px solid var(--el-border-color-light);
      border-radius: var(--el-border-radius-round);
      background: var(--el-fill-color-lighter);

      .modeChip {
        display: inline-flex;
        align-items: center;
        min-height: 26px;
        gap: 4px;
        padding: 3px 12px;
        border: 0;
        border-radius: var(--el-border-radius-round);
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

        &.active {
          background: var(--el-bg-color-overlay);
          color: var(--el-text-color-primary);
          font-weight: 600;
          box-shadow: 0 1px 4px rgb(0 0 0 / 8%);
        }

        &.auto.active {
          background: linear-gradient(135deg, color-mix(in srgb, var(--el-color-primary) 16%, var(--el-bg-color-overlay)), color-mix(in srgb, var(--el-color-primary) 8%, var(--el-bg-color-overlay)));
          color: var(--el-color-primary);
          box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--el-color-primary) 32%, transparent);
        }

        @media (prefers-reduced-motion: reduce) { transition: none; }
      }
    }
  }

  .remakeTabs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--el-border-color-lighter);

    .tabButton {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 40px;
      padding: 8px 16px;
      border: 0;
      border-radius: var(--ui-radius) var(--ui-radius) 0 0;
      background: transparent;
      color: var(--el-text-color-secondary);
      font: inherit;
      font-size: 13px;
      line-height: 1.4;
      cursor: pointer;
      transition: background-color 0.18s, color 0.18s;

      > svg { flex-shrink: 0; }
      &:hover { background: var(--el-fill-color-lighter); color: var(--el-text-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }

      &.active {
        background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
        color: var(--el-color-primary);
        font-weight: 600;
      }

      @media (prefers-reduced-motion: reduce) { transition: none; }
    }
  }

  .panelCard {
    margin-top: 24px;
    padding: clamp(22px, 2.8vw, 24px);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: calc(var(--ui-radius) * 2.5);
    background: color-mix(in srgb, var(--el-bg-color-overlay) 82%, transparent);
    box-shadow: 0 10px 30px rgb(0 0 0 / 4%);

    .cardHeading {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: 22px;

      .stepIndex {
        display: inline-grid;
        flex-shrink: 0;
        place-items: center;
        width: 26px;
        height: 26px;
        margin-top: 1px;
        border-radius: 50%;
        background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
        color: var(--el-color-primary);
        font-size: 13px;
        font-weight: 600;
      }

      .headingText {
        min-width: 0;

        h2 {
          margin: 0;
          font-size: 16px;
          font-weight: 600;
          line-height: 1.5;
          letter-spacing: 0;
        }

        p {
          margin: 3px 0 0;
          color: var(--el-text-color-secondary);
          font-size: 12px;
          line-height: 1.6;
        }
      }
    }
  }

  .sourceGrid {
    display: grid;
    grid-template-columns: minmax(0, 320px) minmax(0, 1fr);
    gap: 24px;

    @media (max-width: 900px) { grid-template-columns: minmax(0, 1fr); }

    .uploadField {
      display: flex;

      .uploadZone {
        display: flex;
        flex: 1;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 156px;
        padding: 18px;
        border: 1px dashed var(--el-border-color);
        border-radius: calc(var(--ui-radius) * 2);
        background: var(--el-fill-color-lighter);
        color: var(--el-text-color-regular);
        text-align: center;
        cursor: pointer;
        transition: border-color 0.18s, background-color 0.18s;

        .uploadIcon {
          display: inline-grid;
          place-items: center;
          width: 44px;
          height: 44px;
          border-radius: 50%;
          background: var(--el-bg-color-overlay);
          color: var(--el-text-color-secondary);
        }

        strong { max-width: 100%; font-size: 13px; font-weight: 600; line-height: 1.5; overflow-wrap: anywhere; }
        .uploadName { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .uploadMeta { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; }

        &:hover, &.dragging {
          border-color: var(--el-color-primary-light-5);
          background: color-mix(in srgb, var(--el-color-primary) 5%, var(--el-fill-color-lighter));
        }

        &.filled {
          border-style: solid;
          border-color: var(--el-color-primary-light-7);
          background: color-mix(in srgb, var(--el-color-primary) 4%, var(--el-bg-color-overlay));

          .uploadIcon { background: color-mix(in srgb, var(--el-color-primary) 12%, transparent); color: var(--el-color-primary); }
        }

        &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
        &[aria-disabled="true"] { cursor: not-allowed; opacity: 0.65; }

        @media (prefers-reduced-motion: reduce) { transition: none; }
      }
    }

    .sourceSettings {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 20px;
      min-width: 0;
    }
  }

  .fieldBlock {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  .fieldLabel { color: var(--el-text-color-regular); font-size: 12px; font-weight: 500; line-height: 1.5; }
  .fieldHint { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }

  .chipGroup {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;

    .optionChip {
      display: inline-flex;
      align-items: baseline;
      gap: 6px;
      min-height: 36px;
      padding: 7px 14px;
      border: 1px solid var(--el-border-color-light);
      border-radius: var(--el-border-radius-round);
      background: var(--el-fill-color-lighter);
      color: var(--el-text-color-regular);
      font: inherit;
      font-size: 12px;
      line-height: 1.4;
      cursor: pointer;
      transition: background-color 0.18s, border-color 0.18s, color 0.18s;

      strong { font-weight: 500; }
      span { color: var(--el-text-color-secondary); font-variant-numeric: tabular-nums; }
      &:hover:not(:disabled) { border-color: var(--el-color-primary-light-5); color: var(--el-text-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }

      &.active {
        border-color: var(--el-color-primary-light-5);
        background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
        color: var(--el-color-primary);

        strong { font-weight: 600; }
        span { color: var(--el-color-primary); }
      }

      &.compact { min-height: 36px; padding: 7px 14px; }
      &:disabled { opacity: 0.6; cursor: not-allowed; }
      @media (prefers-reduced-motion: reduce) { transition: none; }
    }
  }

  .analyzeFooter {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px 16px;
    margin-top: 24px;

    .primaryCta { height: 36px; min-height: 36px; padding: 0 18px; border-radius: calc(var(--ui-radius) * 1.5); }

    .analyzeProgress, .analyzeHint {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin: 0;
      color: var(--el-text-color-secondary);
      font-size: 12px;
      line-height: 1.6;
    }

    .analyzeProgress { color: var(--el-color-primary); }
  }

  .spin { animation: remakeSpin 1s linear infinite; }
  @keyframes remakeSpin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }

  .fallbackAlert { margin-bottom: 16px; border-radius: calc(var(--ui-radius) * 1.5); }

  .metricBar {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 128px), 1fr));
    gap: 1px;
    margin-bottom: 14px;
    overflow: hidden;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: calc(var(--ui-radius) * 1.5);
    background: var(--el-border-color-lighter);

    .metricItem {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 10px 14px;
      background: var(--el-bg-color-overlay);

      .metricLabel { color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.4; }
      .metricValue { font-size: 13px; font-weight: 500; line-height: 1.5; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
    }
  }

  .hintBadges {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 16px;

    .hintBadge {
      display: inline-flex;
      align-items: center;
      min-height: 24px;
      padding: 2px 9px;
      border: 1px solid var(--el-border-color-light);
      border-radius: var(--el-border-radius-round);
      background: var(--el-fill-color-lighter);
      color: var(--el-text-color-secondary);
      font-size: 11px;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }
  }

  .storyboardBlock {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    gap: 20px;
    margin-bottom: 24px;

    @media (max-width: 720px) { grid-template-columns: minmax(0, 1fr); }

    .storyboardImage {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 120px;
      overflow: hidden;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: calc(var(--ui-radius) * 1.5);
      background: var(--el-fill-color-lighter);

      img { display: block; width: 100%; height: auto; max-height: 280px; object-fit: contain; }
    }

    .imageFallback {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--el-text-color-secondary);
      font-size: 12px;
    }

    .storyboardMeta {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 6px;
      min-width: 0;

      .pathText {
        color: var(--el-text-color-secondary);
        font-size: 12px;
        line-height: 1.6;
        overflow-wrap: anywhere;
      }
    }
  }

  .shotHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 14px;

    .shotHeading {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 8px;

      h3 { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.5; }
      .shotCount { color: var(--el-text-color-secondary); font-size: 12px; }
    }
  }

  .shotGrid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
    gap: 16px;

    .shotCard {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
      padding: 8px;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: calc(var(--ui-radius) * 1.5);
      background: var(--el-bg-color-overlay);
      color: var(--el-text-color-regular);
      font: inherit;
      text-align: start;
      cursor: pointer;
      transition: border-color 0.18s, box-shadow 0.18s;

      .shotImage {
        position: relative;
        display: block;
        width: 100%;
        aspect-ratio: 3 / 1;
        overflow: hidden;
        border-radius: var(--ui-radius);
        background: var(--el-fill-color-lighter);

        img { display: block; width: 100%; height: 100%; object-fit: cover; }

        .imageFallback {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          color: var(--el-text-color-secondary);
        }

        .shotCheck {
          position: absolute;
          top: 6px;
          inset-inline-end: 6px;
          display: grid;
          place-items: center;
          width: 20px;
          height: 20px;
          border: 1px solid var(--el-border-color-light);
          border-radius: 50%;
          background: color-mix(in srgb, var(--el-bg-color) 70%, transparent);
          color: transparent;
        }
      }

      .shotMeta {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        min-width: 0;

        .shotTitle { flex-shrink: 0; font-size: 13px; font-weight: 600; }
        .shotTime { color: var(--el-text-color-secondary); font-size: 12px; font-variant-numeric: tabular-nums; }
      }

      .shotFrames { color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.4; font-variant-numeric: tabular-nums; }

      &:hover { border-color: var(--el-color-primary-light-7); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }

      &.selected {
        border-color: var(--el-color-primary-light-5);
        background: color-mix(in srgb, var(--el-color-primary) 5%, var(--el-bg-color-overlay));
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--el-color-primary) 12%, transparent);

        .shotCheck { border-color: var(--el-color-primary); background: var(--el-color-primary); color: var(--el-color-white); }
      }

      @media (prefers-reduced-motion: reduce) { transition: none; }
    }
  }

  .emptyHint { margin: 4px 0 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.7; }

  .routeTabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 20px;

    @media (max-width: 860px) { grid-template-columns: minmax(0, 1fr); }

    .routeOption {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      padding: 12px 14px;
      border: 1px solid var(--el-border-color-light);
      border-radius: calc(var(--ui-radius) * 1.5);
      background: var(--el-fill-color-lighter);
      color: var(--el-text-color-regular);
      font: inherit;
      text-align: start;
      cursor: pointer;
      transition: border-color 0.18s, background-color 0.18s;

      .routeTitle { font-size: 13px; font-weight: 600; line-height: 1.5; }
      .routeDesc { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }

      &:hover:not(:disabled) { border-color: var(--el-color-primary-light-7); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
      &:disabled { opacity: 0.6; cursor: not-allowed; }

      &.active {
        border-color: var(--el-color-primary-light-5);
        background: color-mix(in srgb, var(--el-color-primary) 7%, var(--el-bg-color-overlay));

        .routeTitle { color: var(--el-color-primary); }
      }

      @media (prefers-reduced-motion: reduce) { transition: none; }
    }
  }

  .routeBody { margin-bottom: 20px; }

  .detailList {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding-inline-start: 18px;
    color: var(--el-text-color-regular);
    font-size: 12px;
    line-height: 1.7;

    li::marker { color: var(--el-color-primary); }
  }

  .swapList {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 12px;

    .swapRow {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;

      :deep(.el-input) { flex: 1 1 170px; min-width: 0; }
      .swapArrow { flex-shrink: 0; color: var(--el-text-color-secondary); }

      @media (max-width: 620px) {
        .swapArrow { display: none; }
      }
    }
  }

  .swapUpload {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    overflow: hidden;
    border: 1px dashed var(--el-border-color);
    border-radius: var(--ui-radius);
    background: var(--el-fill-color-lighter);
    color: var(--el-text-color-secondary);
    cursor: pointer;

    img { width: 100%; height: 100%; object-fit: cover; }
    &.filled { border-style: solid; border-color: var(--el-color-primary-light-7); }
    &:focus-within { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
  }

  .launchExtras {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding-top: 16px;
    border-top: 1px dashed var(--el-border-color-lighter);
  }

  .launchFooter {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px 16px;

    .fieldHint { flex: 1 1 240px; }
    .launchModel { min-width: 0; max-width: 280px; }

    .launchModel :deep(.modelButton) {
      height: 36px;
      padding: 0 12px;
      border-radius: 999px;
    }

    .primaryCta { height: 36px; min-height: 36px; padding: 0 18px; border-radius: calc(var(--ui-radius) * 1.5); }
  }

  .codePanel .launchFooter { margin-top: 20px; }

  .codeCardGrid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
    gap: 16px;

    .codeCard {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
      padding: 18px;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: calc(var(--ui-radius) * 1.8);
      background: var(--el-fill-color-lighter);

      .codeCardIcon {
        display: inline-grid;
        place-items: center;
        width: 36px;
        height: 36px;
        border-radius: calc(var(--ui-radius) * 1.2);
        background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
        color: var(--el-color-primary);
      }

      h3 { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.5; }

      .codeCardTags { display: flex; flex-wrap: wrap; gap: 6px; }

      .techTag, .specTag {
        display: inline-flex;
        align-items: center;
        min-height: 22px;
        padding: 1px 8px;
        border-radius: var(--el-border-radius-round);
        font-size: 11px;
        line-height: 1.4;
      }

      .techTag {
        background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
        color: var(--el-color-primary);
        font-weight: 500;
      }

      .specTag {
        border: 1px solid var(--el-border-color-light);
        color: var(--el-text-color-secondary);
        font-variant-numeric: tabular-nums;
      }

      p { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.7; }
    }
  }

  .codeOptions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
    gap: 18px;
    margin-top: 20px;
  }

  @media (max-width: 560px) {
    padding: 8px 4px 40px;

    .panelCard { padding: 16px; }
    .analyzeFooter .primaryCta, .launchFooter .primaryCta { width: 100%; }
    .launchFooter { flex-direction: column; align-items: stretch; }
  }
}
</style>
