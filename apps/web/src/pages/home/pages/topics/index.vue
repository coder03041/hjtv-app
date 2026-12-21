<template>
  <section class="topicsPage" aria-labelledby="topicsTitle">
    <header class="topicsHero">
      <span class="heroBadge">
        <icon-sparkles :size="14" aria-hidden="true" />
        {{ translate("热门题材") }}
      </span>
      <h1 id="topicsTitle">{{ translate("热门题材与创作专家") }}</h1>
      <p>{{ translate("挑选一个热门题材，让专属创作专家陪你从一句灵感直接开始创作。") }}</p>
    </header>

    <div class="topicsToolbar">
      <el-input v-model="search" class="topicSearch" :prefixIcon="IconSearch" clearable :placeholder="translate('搜索题材、专家或灵感词')" :aria-label="translate('搜索题材、专家或灵感词')" />
      <div v-if="skillOptions.length" class="skillFilters" role="group" :aria-label="translate('按技能筛选')">
        <button class="skillChip" type="button" :class="{ active: !activeSkill }" :aria-pressed="!activeSkill" @click="activeSkill = ''">{{ translate("全部技能") }}</button>
        <button v-for="skill in skillOptions" :key="skill" class="skillChip" type="button" :class="{ active: activeSkill === skill }" :aria-pressed="activeSkill === skill" @click="activeSkill = activeSkill === skill ? '' : skill">{{ skillLabel(skill) }}</button>
      </div>
      <div class="modeSwitch" role="group" :aria-label="translate('创作模式')">
        <button v-for="option in creationModeOptions" :key="option.value" class="modeChip" :class="{ active: creationMode === option.value, auto: option.value === 'auto' }" type="button" :aria-pressed="creationMode === option.value" :title="translate(option.tooltip)" @click="setCreationMode(option.value)">
          <component :is="option.icon" :size="12" aria-hidden="true" />
          <span>{{ translate(option.label) }}</span>
        </button>
      </div>
    </div>

    <div v-if="loading" class="topicGrid topicSkeleton" aria-busy="true">
      <el-skeleton v-for="index in 3" :key="index" animated :rows="4" />
    </div>
    <div v-else-if="loadError && !experts.length" class="topicsStatus" role="alert">
      <p>{{ loadError }}</p>
      <el-button @click="loadExperts()">{{ translate("重试") }}</el-button>
    </div>
    <div v-else-if="!experts.length" class="topicsEmpty">
      <icon-sparkles :size="30" aria-hidden="true" />
      <p>{{ translate("创作专家正在准备中，先直接描述你的创意吧") }}</p>
      <el-button type="primary" @click="emit('useExpert', { expertId: '' })">{{ translate("去创作") }}</el-button>
    </div>
    <div v-else-if="!visibleExperts.length" class="topicsEmpty">
      <icon-search :size="30" aria-hidden="true" />
      <p>{{ translate("没有匹配的题材或专家，试试其他关键词。") }}</p>
    </div>
    <div v-else class="topicGrid">
      <article v-for="expert in visibleExperts" :key="expert.id" class="topicCard" :style="accentStyle(expert)">
        <span class="cardGlow" aria-hidden="true" />
        <div class="cardCover">
          <img v-if="showAvatar(expert)" :src="expert.avatarUrl" alt="" loading="lazy" @error="markAvatarFailed(expert)" />
          <component :is="expertIcon(expert.icon)" v-else :size="30" aria-hidden="true" />
        </div>
        <div class="cardBody">
          <h2 class="cardName">{{ expert.name }}</h2>
          <p v-if="expert.subtitle" class="cardSubtitle">{{ expert.subtitle }}</p>
          <div v-if="expert.skillNames.length" class="cardSkills">
            <span v-for="skill in expert.skillNames" :key="skill" class="skillTag">{{ skillLabel(skill) }}</span>
          </div>
          <div v-if="expertPrompts(expert).length" class="cardPrompts" role="group" :aria-label="translate('一键灵感开场')">
            <button v-for="(prompt, index) in expertPrompts(expert)" :key="`${index}-${prompt}`" class="promptButton" type="button" :title="prompt" @click="pickPrompt(expert, prompt)">
              <icon-sparkles :size="12" aria-hidden="true" />
              <span>{{ prompt }}</span>
            </button>
          </div>
        </div>
        <button class="cardAction" type="button" @click="useExpert(expert)">
          <icon-wand :size="16" aria-hidden="true" />
          {{ translate("用此专家开始创作") }}
        </button>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type Component, type CSSProperties } from "vue";
import { translate } from "@toonflow/i18n/vue";
import { IconAdjustments, IconBolt, IconCamera, IconMicrophone, IconMovie, IconPalette, IconSearch, IconShoppingCart, IconSpeakerphone, IconSparkles, IconVideo, IconWand } from "@tabler/icons-vue";
import type { PublicSkillExpert, SkillExpertIcon } from "@toonflow/multi-tenant-experts/config";
import { useCreationMode } from "@/lib/creationMode";
import http from "@/lib/http";

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true });
const emit = defineEmits<{ useExpert: [payload: { expertId: string; prompt?: string }] }>();

const expertIcons: Record<SkillExpertIcon, Component> = {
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

const { creationMode, setCreationMode } = useCreationMode();
const creationModeOptions = [
  { value: "auto", label: "一键成片", tooltip: "按专家推荐规格全自动完成脚本、资产、分镜与成片，自动质量自检、无需逐步确认", icon: IconBolt },
  { value: "manual", label: "分步精修", tooltip: "逐阶段确认剧本、画风、资产与算力方案，精细掌控每个镜头走向", icon: IconAdjustments },
] as const;
const experts = ref<PublicSkillExpert[]>([]);
const skillLabels = ref<Record<string, string>>({});
const search = ref("");
const activeSkill = ref("");
const loading = ref(false);
const loadError = ref("");
const failedAvatars = ref<Record<string, boolean>>({});
const lifetime = new AbortController();
const expertRefreshGap = 10_000;
let lastLoadedAt = 0;
let loadingExperts = false;

const skillOptions = computed(() => [...new Set(experts.value.flatMap(expert => expert.skillNames))]);
// 技能 ID 优先展示后台提供的中文名，缺失时回退原始 ID。
function skillLabel(skill: string) {
  return skillLabels.value[skill] ?? skill;
}
const visibleExperts = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  return experts.value.filter(expert => {
    if (activeSkill.value && !expert.skillNames.includes(activeSkill.value)) return false;
    if (!keyword) return true;
    const skillTerms = expert.skillNames.flatMap(skill => [skill, skillLabel(skill)]);
    return [expert.name, expert.subtitle, ...skillTerms, ...expert.starterPrompts].some(value => value.toLowerCase().includes(keyword));
  });
});

function expertIcon(icon: SkillExpertIcon) {
  return expertIcons[icon] ?? IconSparkles;
}

function accentStyle(expert: PublicSkillExpert) {
  return { "--topicAccent": expert.accentColor } as CSSProperties;
}

// ACT: 以「ID + 封面地址」为键，管理员更换封面后自动重试加载。
function avatarKey(expert: PublicSkillExpert) {
  return `${expert.id}:${expert.avatarUrl}`;
}

function showAvatar(expert: PublicSkillExpert) {
  return !!expert.avatarUrl && !failedAvatars.value[avatarKey(expert)];
}

function markAvatarFailed(expert: PublicSkillExpert) {
  failedAvatars.value = { ...failedAvatars.value, [avatarKey(expert)]: true };
}

function expertPrompts(expert: PublicSkillExpert) {
  return (expert.starterPrompts ?? []).filter(Boolean).slice(0, 3);
}

function pickPrompt(expert: PublicSkillExpert, prompt: string) {
  const value = prompt.trim();
  if (!value) return;
  emit("useExpert", { expertId: expert.id, prompt: value });
}

function useExpert(expert: PublicSkillExpert) {
  emit("useExpert", { expertId: expert.id });
}

async function loadExperts() {
  if (loadingExperts) return;
  loadingExperts = true;
  if (!experts.value.length) loading.value = true;
  loadError.value = "";
  try {
    const result = await http<{ items: PublicSkillExpert[]; skillLabels?: Record<string, string> }>({ method: "GET", url: "/api/experts/list", signal: lifetime.signal });
    if (lifetime.signal.aborted) return;
    lastLoadedAt = Date.now();
    experts.value = Array.isArray(result?.items) ? result.items : [];
    skillLabels.value = result?.skillLabels ?? {};
  } catch (cause) {
    if (!lifetime.signal.aborted) loadError.value = cause instanceof Error ? cause.message : translate("加载创作专家失败");
  } finally {
    loadingExperts = false;
    loading.value = false;
  }
}

// 切回页面时静默同步后台专家配置，10 秒内不重复请求。
function refreshExpertsSilently() {
  if (!props.active || document.visibilityState !== "visible") return;
  if (Date.now() - lastLoadedAt < expertRefreshGap) return;
  void loadExperts();
}

watch(() => props.active, active => {
  if (active && Date.now() - lastLoadedAt >= expertRefreshGap) void loadExperts();
}, { immediate: true });

onMounted(() => {
  window.addEventListener("toonflow:experts-updated", loadExperts);
  window.addEventListener("focus", refreshExpertsSilently);
  document.addEventListener("visibilitychange", refreshExpertsSilently);
});

onBeforeUnmount(() => {
  lifetime.abort();
  window.removeEventListener("toonflow:experts-updated", loadExperts);
  window.removeEventListener("focus", refreshExpertsSilently);
  document.removeEventListener("visibilitychange", refreshExpertsSilently);
});
</script>

<style lang="scss" scoped>
.topicsPage {
  width: 100%;
  max-width: 1120px;
  margin-inline: auto;
  padding: 32px 28px 56px;
  color: var(--el-text-color-primary);

  .el-button + .el-button { margin-left: 0; }

  .topicsHero {
    margin-bottom: 28px;

    .heroBadge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 12px;
      border: 1px solid color-mix(in srgb, var(--el-color-primary) 26%, transparent);
      border-radius: var(--el-border-radius-round);
      background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
      color: var(--el-color-primary);
      font-size: 12px;
      line-height: 1.5;
    }

    h1 {
      margin: 12px 0 0;
      font-size: clamp(24px, 3vw, 34px);
      font-weight: 600;
      line-height: 1.3;
      letter-spacing: 0;
    }

    p {
      max-width: 62ch;
      margin: 8px 0 0;
      color: var(--el-text-color-regular);
      font-size: 14px;
      line-height: 1.7;
      overflow-wrap: anywhere;
    }
  }

  .topicsToolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px 20px;
    margin-bottom: 24px;

    .topicSearch { flex: 1 1 260px; max-width: 380px; }

    .modeSwitch {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      margin-inline-start: auto;
      padding: 2px;
      gap: 2px;
      border: 1px solid var(--el-border-color-light);
      border-radius: var(--el-border-radius-round);
      background: var(--el-fill-color-lighter);

      .modeChip {
        display: inline-flex;
        align-items: center;
        min-height: 26px;
        gap: 4px;
        padding: 3px 11px;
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
        &:hover { color: var(--el-text-color-primary); }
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
          box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--el-color-primary) 32%, transparent), 0 2px 8px color-mix(in srgb, var(--el-color-primary) 16%, transparent);
        }

        @media (prefers-reduced-motion: reduce) { transition: none; }
      }
    }
  }

  .skillFilters {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    min-width: 0;
  }

  .skillChip {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    min-height: 32px;
    padding: 4px 14px;
    border: 1px solid var(--el-border-color-light);
    border-radius: var(--el-border-radius-round);
    background: var(--el-fill-color-lighter);
    color: var(--el-text-color-regular);
    font: inherit;
    font-size: 12px;
    line-height: 1.5;
    cursor: pointer;
    transition: background-color 0.18s, border-color 0.18s, color 0.18s;

    &:hover { border-color: var(--el-color-primary-light-5); color: var(--el-color-primary); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    &.active {
      border-color: var(--el-color-primary-light-5);
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
      font-weight: 600;
    }
    @media (prefers-reduced-motion: reduce) { transition: none; }
  }

  .topicGrid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
    gap: 20px;
  }

  .topicSkeleton {
    :deep(.el-skeleton) {
      padding: 18px;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: calc(var(--el-border-radius-base) * 2);
      background: var(--el-bg-color-overlay);
    }
  }

  .topicCard {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--el-border-color-light);
    border-radius: calc(var(--el-border-radius-base) * 2.2);
    background: var(--el-bg-color-overlay);
    box-shadow: 0 8px 24px rgb(0 0 0 / 6%);
    transition: transform 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease;

    .cardGlow {
      position: absolute;
      inset: 0 0 auto;
      height: 88px;
      background:
        radial-gradient(120% 140% at 18% 0%, color-mix(in srgb, var(--topicAccent) 30%, transparent), transparent 72%),
        linear-gradient(180deg, color-mix(in srgb, var(--topicAccent) 12%, transparent), transparent);
      pointer-events: none;
    }

    .cardCover {
      position: relative;
      display: grid;
      place-items: center;
      width: 100%;
      aspect-ratio: 16 / 7;
      overflow: hidden;
      color: var(--topicAccent);
      background:
        radial-gradient(110% 100% at 22% 0%, color-mix(in srgb, var(--topicAccent) 34%, transparent), transparent 74%),
        linear-gradient(155deg, color-mix(in srgb, var(--topicAccent) 18%, var(--el-bg-color-overlay)), color-mix(in srgb, var(--topicAccent) 5%, var(--el-bg-color-overlay)));

      img { width: 100%; height: 100%; object-fit: cover; }
    }

    .cardBody {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
      gap: 10px;
      padding: 22px 22px 18px;
    }

    .cardName {
      margin: 0;
      font-size: 17px;
      font-weight: 600;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }

    .cardSubtitle {
      margin: 0;
      color: var(--el-text-color-secondary);
      font-size: 13px;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }

    .cardSkills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .skillTag {
      display: inline-flex;
      align-items: center;
      max-width: 100%;
      padding: 2px 9px;
      border-radius: var(--el-border-radius-round);
      background: var(--el-fill-color-light);
      color: var(--el-text-color-regular);
      font-size: 11px;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }

    .cardPrompts {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 2px;
    }

    .promptButton {
      display: flex;
      align-items: center;
      width: 100%;
      min-width: 0;
      gap: 6px;
      padding: 7px 10px;
      border: 1px solid var(--el-border-color-light);
      border-radius: var(--el-border-radius-base);
      background: var(--el-fill-color-lighter);
      color: var(--el-text-color-regular);
      font: inherit;
      font-size: 12px;
      line-height: 1.5;
      text-align: start;
      cursor: pointer;
      transition: border-color 0.18s, background-color 0.18s, color 0.18s;

      span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      svg { flex-shrink: 0; color: var(--el-text-color-secondary); }

      &:hover {
        border-color: var(--el-color-primary-light-5);
        background: var(--el-color-primary-light-9);
        color: var(--el-color-primary);
      }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
      @media (prefers-reduced-motion: reduce) { transition: none; }
    }

    .cardAction {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 36px;
      margin: auto 22px 22px;
      padding: 0 16px;
      border: 1px solid var(--el-color-primary-light-5);
      border-radius: var(--el-border-radius-round);
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      line-height: 1.5;
      cursor: pointer;
      transition: background-color 0.18s, border-color 0.18s, color 0.18s, transform 0.18s;

      &:hover {
        border-color: var(--el-color-primary);
        background: var(--el-color-primary);
        color: #fff;
      }
      &:active { transform: scale(0.99); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
      @media (prefers-reduced-motion: reduce) { transition: none; }
    }

    &:hover {
      border-color: var(--el-border-color);
      box-shadow: 0 12px 28px rgb(0 0 0 / 8%);
      transform: translateY(-2px);
    }

    @media (prefers-reduced-motion: reduce) {
      transition: none;
      &:hover { transform: none; }
    }
  }

  .topicsEmpty,
  .topicsStatus {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 56px 20px;
    border: 1px dashed var(--el-border-color);
    border-radius: calc(var(--el-border-radius-base) * 2);
    background: var(--el-fill-color-lighter);
    color: var(--el-text-color-secondary);
    text-align: center;

    p { max-width: 52ch; margin: 0; font-size: 14px; line-height: 1.7; overflow-wrap: anywhere; }
  }

  @media (max-width: 560px) {
    padding: 20px 16px 40px;

    .topicsToolbar .topicSearch { flex-basis: 100%; max-width: 100%; }
    .topicGrid { grid-template-columns: minmax(0, 1fr); }
  }
}
</style>
