<template>
  <div ref="switcherRoot" class="expertSwitcher" :class="{ expanded, disabled }" @mouseenter="cancelClose" @mouseleave="scheduleClose" @focusin="expandFromFocus" @focusout="focusOut" @keydown.escape="collapse">
    <div class="switcherStage">
      <div class="collapsedRow" :class="{ faded: expanded }">
        <div class="expertDeck" role="group" :aria-label="translate('技能专家')" @mouseenter="hoverEnter">
          <div v-for="(expert, index) in deckExperts" :key="expert.id" class="deckCard" :class="`deckCard${index}`" :style="accentStyle(expert)">
            <span class="deckCover">
              <img v-if="showAvatar(expert)" :src="expert.avatarUrl" alt="" @error="markAvatarFailed(expert)" />
              <component :is="expertIcon(expert.icon)" v-else :size="22" aria-hidden="true" />
            </span>
            <span class="deckName">{{ expert.name }}</span>
          </div>
          <button class="deckToggle" type="button" :disabled="disabled" :aria-expanded="expanded" :aria-label="translate('切换技能专家')" :title="translate('切换技能专家')" @click="toggle">
            <icon-arrows-exchange :size="15" aria-hidden="true" />
          </button>
        </div>
        <div class="headingSlot"><slot name="heading" /></div>
      </div>
      <div class="expertRow" :class="{ visible: expanded }" :aria-hidden="!expanded" :aria-label="translate('技能专家')">
        <button v-for="expert in rowExperts" :key="expert.id" class="expertCard" :class="{ selected: expert.id === modelValue }" type="button" :disabled="disabled" :aria-pressed="expert.id === modelValue" :style="accentStyle(expert)" @click="selectExpert(expert.id)">
          <span class="cardCover">
            <img v-if="showAvatar(expert)" :src="expert.avatarUrl" alt="" @error="markAvatarFailed(expert)" />
            <component :is="expertIcon(expert.icon)" v-else :size="24" aria-hidden="true" />
          </span>
          <span class="cardName">{{ expert.name }}</span>
          <span class="cardStatus" :class="{ ready: expert.id === modelValue }">
            <span class="statusDot" aria-hidden="true" />
            {{ translate(expert.id === modelValue ? "当前专家" : "点击切换") }}
          </span>
        </button>
        <button v-if="experts.length > rowLimit" class="moreCard" type="button" :disabled="disabled" @click.stop="openDialog">
          <span>{{ translate("更多") }}</span>
          <icon-chevron-right :size="14" aria-hidden="true" />
        </button>
      </div>
    </div>
    <el-dialog v-model="dialogVisible" class="expertPickerModal" :title="translate('全部创作专家')" width="min(920px, calc(100vw - 32px))" alignCenter appendToBody>
      <div class="expertPickerDialog">
        <div class="pickerToolbar">
          <el-input v-model="searchKeyword" class="pickerSearch" :placeholder="translate('搜索专家名称、题材或灵感词')" clearable :prefixIcon="IconSearch" />
          <span class="pickerCount">{{ pickerCount }}</span>
        </div>
        <div class="pickerGrid">
          <div v-for="expert in dialogExperts" :key="expert.id" class="pickerCard" :class="{ selected: expert.id === modelValue }" :style="accentStyle(expert)">
            <button class="pickerHeader" type="button" :disabled="disabled" :aria-pressed="expert.id === modelValue" @click="selectExpert(expert.id)">
              <span class="pickerCover">
                <img v-if="showAvatar(expert)" :src="expert.avatarUrl" alt="" @error="markAvatarFailed(expert)" />
                <component :is="expertIcon(expert.icon)" v-else :size="20" aria-hidden="true" />
              </span>
              <span class="pickerBody">
                <span class="pickerNameLine">
                  <strong class="pickerName">{{ expert.name }}</strong>
                  <span class="pickerStatus" :class="{ current: expert.id === modelValue }">
                    <template v-if="expert.id === modelValue">
                      <icon-check :size="11" aria-hidden="true" />
                      <span>{{ translate("当前专家") }}</span>
                    </template>
                    <template v-else>
                      <span class="pickerStatusIdle">{{ translate("切换") }}</span>
                      <span class="pickerStatusHover">{{ translate("点击切换") }}</span>
                    </template>
                  </span>
                </span>
                <span v-if="expert.subtitle" class="pickerSubtitle">{{ expert.subtitle }}</span>
              </span>
            </button>
            <div v-if="expert.skillNames.length" class="pickerSkills">
              <span v-for="skill in expert.skillNames" :key="skill" class="pickerSkillTag">{{ skillText(skill) }}</span>
            </div>
            <div v-if="expert.starterPrompts.length" class="pickerPromptsSection">
              <p class="pickerPromptsTitle">{{ translate("精选灵感 · 点击直接开写") }}</p>
              <div class="pickerPromptList" role="group" :aria-label="translate('点击灵感开场词直接开始创作')">
                <button v-for="(prompt, index) in expert.starterPrompts.slice(0, 3)" :key="`${index}-${prompt}`" class="pickerPromptRow" type="button" :title="prompt" @click="pickPrompt(expert.id, prompt)">
                  <icon-sparkles :size="13" aria-hidden="true" />
                  <span class="pickerPromptText">{{ prompt }}</span>
                  <icon-chevron-right class="pickerPromptArrow" :size="13" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
          <p v-if="!dialogExperts.length" class="pickerEmpty">{{ translate("没有匹配的技能专家") }}</p>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type CSSProperties, type Component } from "vue";
import { t, translate } from "@toonflow/i18n/vue";
import { IconArrowsExchange, IconBolt, IconCamera, IconCheck, IconChevronRight, IconMicrophone, IconMovie, IconPalette, IconSearch, IconShoppingCart, IconSpeakerphone, IconSparkles, IconVideo, IconWand } from "@tabler/icons-vue";
import type { PublicSkillExpert, SkillExpertIcon } from "@toonflow/multi-tenant-experts/config";

const props = withDefaults(defineProps<{ experts: PublicSkillExpert[]; modelValue: string; disabled?: boolean; skillLabels?: Record<string, string> }>(), { disabled: false, skillLabels: () => ({}) });
const emit = defineEmits<{
  "update:modelValue": [id: string];
  pickPrompt: [expertId: string, prompt: string];
}>();

const rowLimit = 4;
const switcherRoot = ref<HTMLDivElement>();
const expanded = ref(false);
const dialogVisible = ref(false);
const searchKeyword = ref("");
const failedAvatars = ref<Record<string, boolean>>({});
// ACT: 触屏点击会派发模拟 mouseenter，按悬停能力区分，避免点一下先展开又立即收起。
const hoverPointer = window.matchMedia("(hover: hover)").matches;
let closeTimer: ReturnType<typeof setTimeout> | undefined;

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

const deckExperts = computed(() => {
  if (!props.experts.length) return [];
  const currentIndex = Math.max(0, props.experts.findIndex(item => item.id === props.modelValue));
  const current = props.experts[currentIndex]!;
  return [current, ...props.experts.filter(item => item.id !== current.id)].slice(0, 3);
});

const rowExperts = computed(() => {
  if (props.experts.length <= rowLimit) return props.experts;
  const current = props.experts.find(item => item.id === props.modelValue);
  if (!current) return props.experts.slice(0, rowLimit);
  return [current, ...props.experts.filter(item => item.id !== current.id).slice(0, rowLimit - 1)];
});

const dialogExperts = computed(() => {
  const keyword = searchKeyword.value.trim().toLowerCase();
  if (!keyword) return props.experts;
  return props.experts.filter(item => item.name.toLowerCase().includes(keyword)
    || item.subtitle.toLowerCase().includes(keyword)
    || item.skillNames.some(name => name.toLowerCase().includes(keyword))
    || item.starterPrompts.some(prompt => prompt.toLowerCase().includes(keyword)));
});

const pickerCount = computed(() => searchKeyword.value.trim()
  ? t`找到 ${dialogExperts.value.length} 位`
  : t`共 ${props.experts.length} 位创作专家`);

function expertIcon(icon: SkillExpertIcon) {
  return expertIcons[icon] ?? IconSparkles;
}

// 技能 ID 优先展示后台提供的中文名，缺失时回退原始 ID。
function skillText(skill: string) {
  return props.skillLabels?.[skill] ?? skill;
}

function accentStyle(expert: PublicSkillExpert) {
  return { "--expertAccent": expert.accentColor } as CSSProperties;
}

function showAvatar(expert: PublicSkillExpert) {
  return !!expert.avatarUrl && !failedAvatars.value[avatarKey(expert)];
}

// ACT: 以「ID + 封面地址」为键，管理员修改 avatarUrl 后自动重新尝试加载，避免旧失败记录永久屏蔽图片。
function avatarKey(expert: PublicSkillExpert) {
  return `${expert.id}:${expert.avatarUrl}`;
}

function markAvatarFailed(expert: PublicSkillExpert) {
  failedAvatars.value = { ...failedAvatars.value, [avatarKey(expert)]: true };
}

function cancelClose() {
  if (closeTimer) clearTimeout(closeTimer);
  closeTimer = undefined;
}

function expand() {
  if (props.disabled) return;
  cancelClose();
  expanded.value = true;
}

// ACT: 仅在键盘聚焦（:focus-visible）时自动展开；鼠标/触屏点击的 focusin 不展开，交由 click 处理，避免展开后立刻被 toggle 收起。
function expandFromFocus(event: FocusEvent) {
  if (event.target instanceof HTMLElement && event.target.matches(":focus-visible")) expand();
}

function hoverEnter() {
  if (hoverPointer) expand();
}

function scheduleClose() {
  if (props.disabled || dialogVisible.value) return;
  cancelClose();
  // ACT: 延时收起，避免鼠标穿过卡片间隙时反复抖动。
  closeTimer = setTimeout(() => { expanded.value = false; }, 180);
}

function collapse() {
  cancelClose();
  const active = document.activeElement;
  const row = switcherRoot.value?.querySelector(".expertRow");
  if (row && active instanceof Node && row.contains(active) && active instanceof HTMLElement) active.blur();
  expanded.value = false;
}

function toggle() {
  if (props.disabled) return;
  if (expanded.value) collapse();
  else expand();
}

function selectExpert(id: string) {
  if (props.disabled) return;
  if (id !== props.modelValue) emit("update:modelValue", id);
  dialogVisible.value = false;
  collapse();
}

function pickPrompt(expertId: string, prompt: string) {
  if (props.disabled) return;
  const value = prompt.trim();
  if (!value) return;
  emit("pickPrompt", expertId, value);
  dialogVisible.value = false;
  collapse();
}

function openDialog() {
  cancelClose();
  searchKeyword.value = "";
  dialogVisible.value = true;
}

function focusOut(event: FocusEvent) {
  if (!expanded.value || dialogVisible.value) return;
  const next = event.relatedTarget;
  if (next instanceof Node && switcherRoot.value?.contains(next)) return;
  collapse();
}

function onDocumentPointerDown(event: PointerEvent) {
  if (!expanded.value || dialogVisible.value) return;
  const target = event.target;
  if (target instanceof Node && switcherRoot.value?.contains(target)) return;
  collapse();
}

onMounted(() => document.addEventListener("pointerdown", onDocumentPointerDown));
onBeforeUnmount(() => {
  cancelClose();
  document.removeEventListener("pointerdown", onDocumentPointerDown);
});
watch(() => props.disabled, disabled => {
  if (disabled) collapse();
});
</script>

<style lang="scss" scoped>
.expertSwitcher {
  position: relative;
  min-height: 128px;
  margin-bottom: 32px;

  .switcherStage {
    position: relative;
    min-height: 128px;
    display: flex;
    align-items: center;
  }

  .collapsedRow {
    display: flex;
    align-items: center;
    width: 100%;
    min-width: 0;
    gap: clamp(16px, 2.4vw, 28px);
    transition: opacity 0.28s ease, transform 0.34s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.28s;

    &.faded {
      opacity: 0;
      visibility: hidden;
      transform: translateY(-6px);
      pointer-events: none;
    }
  }

  .expertDeck {
    position: relative;
    flex: 0 0 92px;
    width: 92px;
    height: 112px;
    margin-inline-end: 26px;
    cursor: pointer;
  }

  .deckCard {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--expertAccent) 26%, var(--el-border-color));
    border-radius: calc(var(--ui-radius) * 2.4);
    background: var(--el-bg-color-overlay);
    box-shadow: 0 8px 22px rgb(0 0 0 / 10%);
    transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease, box-shadow 0.3s ease;

    &:hover .deckCover img, &:hover .deckCover svg { transform: scale(1.03); }
  }

  .deckCard0 { z-index: 3; transform: rotate(-3deg); }
  .deckCard1 { z-index: 2; opacity: 0.9; transform: translate(9px, -4px) rotate(4.5deg) scale(0.94); }
  .deckCard2 { z-index: 1; opacity: 0.66; transform: translate(-9px, 4px) rotate(-7deg) scale(0.88); }

  .deckCover {
    display: grid;
    flex: 1;
    place-items: center;
    min-height: 0;
    color: var(--expertAccent);
    background:
      radial-gradient(120% 90% at 22% 0%, color-mix(in srgb, var(--expertAccent) 34%, transparent), transparent 72%),
      linear-gradient(155deg, color-mix(in srgb, var(--expertAccent) 20%, var(--el-bg-color-overlay)), color-mix(in srgb, var(--expertAccent) 6%, var(--el-bg-color-overlay)));

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1);
    }

    svg { transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
  }

  .deckName {
    flex-shrink: 0;
    padding: 6px 8px;
    overflow: hidden;
    background: var(--el-bg-color-overlay);
    font-size: 11px;
    font-weight: 500;
    line-height: 1.5;
    text-align: center;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .deckToggle {
    position: absolute;
    z-index: 5;
    top: 50%;
    inset-inline-end: -28px;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 1px solid var(--el-border-color);
    border-radius: 50%;
    background: var(--el-bg-color-overlay);
    color: var(--el-text-color-regular);
    box-shadow: 0 4px 12px rgb(0 0 0 / 10%);
    cursor: pointer;
    transform: translate(50%, -50%);
    transition: color 0.2s, border-color 0.2s, transform 0.2s;

    &:hover:not(:disabled) {
      border-color: var(--el-color-primary-light-5);
      color: var(--el-color-primary);
      transform: translate(50%, -50%) scale(1.06);
    }

    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    &:disabled { cursor: not-allowed; opacity: 0.55; }
  }

  .headingSlot {
    flex: 1;
    min-width: 0;

    :deep(.brand) { margin-bottom: 0; }
  }

  .expertRow {
    position: absolute;
    z-index: 4;
    inset: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 2px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transform: translateY(8px) scale(0.98);
    transition: opacity 0.26s ease, transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.26s;

    &.visible {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      transform: none;
    }
  }

  .expertCard {
    display: flex;
    flex: 0 0 128px;
    flex-direction: column;
    width: 128px;
    height: 120px;
    padding: 0;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--expertAccent) 18%, var(--el-border-color-light));
    border-radius: calc(var(--ui-radius) * 2.2);
    background: var(--el-bg-color-overlay);
    color: var(--el-text-color-primary);
    font: inherit;
    text-align: start;
    cursor: pointer;
    transition: transform 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease;

    &:hover:not(:disabled) { transform: translateY(-2px); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    &:disabled { cursor: not-allowed; opacity: 0.6; }

    &.selected {
      border-color: color-mix(in srgb, var(--expertAccent) 48%, var(--el-border-color));
      box-shadow: 0 8px 20px rgb(0 0 0 / 10%);
    }

    &:hover .cardCover img, &:hover .cardCover svg { transform: scale(1.03); }

    &.selected .cardName { color: var(--el-text-color-primary); }
  }

  .cardCover {
    display: grid;
    flex: 0 0 68px;
    place-items: center;
    overflow: hidden;
    color: var(--expertAccent);
    background:
      radial-gradient(120% 90% at 22% 0%, color-mix(in srgb, var(--expertAccent) 34%, transparent), transparent 72%),
      linear-gradient(155deg, color-mix(in srgb, var(--expertAccent) 20%, var(--el-bg-color-overlay)), color-mix(in srgb, var(--expertAccent) 6%, var(--el-bg-color-overlay)));

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1);
    }

    svg { transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
  }

  .cardName {
    padding: 8px 10px 0;
    overflow: hidden;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.5;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .cardStatus {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 2px 10px 9px;
    color: var(--el-text-color-secondary);
    font-size: 11px;
    line-height: 1.5;

    .statusDot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--el-border-color-darker);
    }

    &.ready {
      color: var(--el-color-success);

      .statusDot { background: var(--el-color-success); box-shadow: 0 0 0 3px color-mix(in srgb, var(--el-color-success) 18%, transparent); }
    }
  }

  .moreCard {
    display: flex;
    flex: 0 0 64px;
    align-items: center;
    justify-content: center;
    gap: 2px;
    height: 120px;
    padding: 0 8px;
    border: 1px dashed var(--el-border-color);
    border-radius: calc(var(--ui-radius) * 2.2);
    background: color-mix(in srgb, var(--el-fill-color-light) 60%, transparent);
    color: var(--el-text-color-regular);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    transition: color 0.2s, border-color 0.2s, background-color 0.2s;

    &:hover:not(:disabled) { border-color: var(--el-color-primary-light-5); background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    &:disabled { cursor: not-allowed; opacity: 0.55; }
  }

  @media (max-width: 640px) {
    min-height: 124px;

    .switcherStage { min-height: 124px; }

    .expertCard {
      flex-basis: 118px;
      width: 118px;
      height: 114px;
    }

    .moreCard { height: 114px; }

    .expertRow { padding-bottom: 6px; }
  }

  @media (prefers-reduced-motion: reduce) {
    .collapsedRow,
    .expertRow,
    .deckCard,
    .deckToggle,
    .expertCard,
    .moreCard { transition: none; }

    .expertCard:hover:not(:disabled) { transform: none; }

    .deckCard:hover .deckCover img,
    .deckCard:hover .deckCover svg,
    .expertCard:hover .cardCover img,
    .expertCard:hover .cardCover svg { transform: none; }
  }
}

.expertPickerDialog {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  color: var(--el-text-color-primary);

  .pickerToolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;

    .pickerSearch { flex: 1 1 260px; min-width: 0; }

    .pickerCount {
      flex-shrink: 0;
      padding: 4px 10px;
      border-radius: var(--el-border-radius-round);
      background: var(--el-fill-color-light);
      color: var(--el-text-color-secondary);
      font-size: 12px;
      line-height: 1.5;
      white-space: nowrap;
    }
  }

  .pickerGrid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    max-height: min(64vh, 560px);
    overflow-y: auto;
    padding: 2px;
    scrollbar-gutter: stable;
  }

  .pickerCard {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 16px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 14px;
    background: var(--el-bg-color-overlay);
    transition: border-color 0.2s, background-color 0.2s, box-shadow 0.2s;

    &:hover {
      border-color: var(--el-border-color);
      box-shadow: 0 6px 18px rgb(0 0 0 / 6%);
    }

    &.selected {
      border-color: color-mix(in srgb, var(--el-color-primary) 52%, var(--el-border-color-lighter));
      background: color-mix(in srgb, var(--el-color-primary) 5%, var(--el-bg-color-overlay));
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--el-color-primary) 20%, transparent);
    }
  }

  .pickerHeader {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 12px;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;

    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 3px; border-radius: 10px; }
    &:disabled { cursor: not-allowed; opacity: 0.6; }

    &:hover .pickerCover img,
    &:hover .pickerCover svg { transform: scale(1.04); }
  }

  .pickerCover {
    display: grid;
    flex: 0 0 44px;
    place-items: center;
    width: 44px;
    height: 44px;
    overflow: hidden;
    border-radius: 11px;
    color: var(--expertAccent);
    background:
      radial-gradient(120% 90% at 22% 0%, color-mix(in srgb, var(--expertAccent) 30%, transparent), transparent 72%),
      linear-gradient(155deg, color-mix(in srgb, var(--expertAccent) 18%, var(--el-bg-color-overlay)), color-mix(in srgb, var(--expertAccent) 5%, var(--el-bg-color-overlay)));

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
    }

    svg { transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
  }

  .pickerBody {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    gap: 3px;
  }

  .pickerNameLine {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .pickerName {
    min-width: 0;
    overflow: hidden;
    font-size: 15px;
    font-weight: 600;
    line-height: 1.4;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .pickerStatus {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: 3px;
    padding: 2px 8px;
    border-radius: var(--el-border-radius-round);
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
    font-size: 11px;
    line-height: 1.6;
    white-space: nowrap;
    transition: background-color 0.18s, color 0.18s;

    &.current {
      background: color-mix(in srgb, var(--el-color-success) 12%, transparent);
      color: var(--el-color-success-dark-2);
    }

    .pickerStatusHover { display: none; }
  }

  .pickerHeader:hover .pickerStatus:not(.current) {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);

    .pickerStatusIdle { display: none; }
    .pickerStatusHover { display: inline; }
  }

  .pickerSubtitle {
    display: -webkit-box;
    overflow: hidden;
    color: var(--el-text-color-secondary);
    font-size: 12px;
    line-height: 1.6;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  .pickerSkills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }

  .pickerSkillTag {
    max-width: 100%;
    padding: 2px 8px;
    overflow: hidden;
    border-radius: var(--el-border-radius-round);
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
    font-size: 11px;
    line-height: 1.6;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .pickerPromptsSection {
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid var(--el-border-color-extra-light);
  }

  .pickerPromptsTitle {
    margin: 0 0 4px;
    color: var(--el-text-color-placeholder);
    font-size: 11px;
    line-height: 1.6;
  }

  .pickerPromptList {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .pickerPromptRow {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 8px;
    padding: 7px 10px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--el-text-color-regular);
    font: inherit;
    font-size: 12px;
    line-height: 1.6;
    text-align: start;
    cursor: pointer;
    transition: background-color 0.18s, color 0.18s;

    > svg {
      flex-shrink: 0;
      color: var(--el-text-color-placeholder);
      transition: color 0.18s;
    }

    .pickerPromptText {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .pickerPromptArrow {
      flex-shrink: 0;
      opacity: 0;
      transform: translateX(-2px);
      transition: opacity 0.18s, transform 0.18s;
    }

    &:hover {
      background: var(--el-fill-color-light);
      color: var(--el-text-color-primary);

      > svg { color: var(--el-color-primary); }
      .pickerPromptArrow { opacity: 1; transform: translateX(2px); }
    }

    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -1px; }
  }

  .pickerEmpty {
    grid-column: 1 / -1;
    margin: 32px 0;
    color: var(--el-text-color-secondary);
    font-size: 13px;
    line-height: 1.7;
    text-align: center;
  }

  @media (max-width: 720px) {
    .pickerGrid {
      grid-template-columns: minmax(0, 1fr);
      max-height: min(60vh, 520px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .pickerCard,
    .pickerHeader,
    .pickerStatus,
    .pickerPromptRow,
    .pickerPromptRow > svg,
    .pickerPromptArrow,
    .pickerCover img,
    .pickerCover svg { transition: none; }

    .pickerHeader:hover .pickerCover img,
    .pickerHeader:hover .pickerCover svg { transform: none; }
    .pickerPromptRow:hover .pickerPromptArrow { transform: none; }
  }
}
</style>
