<template>
  <div ref="menu" v-click-outside:[editor]="dismiss" class="expertCommands" :class="{ below }" :style="{ maxHeight: height + 'px' }" @mousedown.prevent>
    <div class="menuHeading">{{ translate("切换专家") }}</div>
    <div :id="listId" ref="options" class="options" role="listbox" :aria-label="translate('切换专家')">
      <button v-for="(expert, index) in matches" :id="`${listId}-${index}`" :key="expert.id" type="button" class="option" role="option" tabindex="-1"
        :aria-selected="index === activeIndex" @mousemove="activeIndex = index" @click="emit('select', expert.id)">
        <span class="name">/{{ expert.name }}<span v-if="expert.id === selectedId" class="current">{{ translate("当前专家") }}</span></span>
        <span class="description">{{ expert.subtitle }}</span>
      </button>
    </div>
    <div v-if="!matches.length" class="empty" role="status">{{ translate("没有匹配的技能专家") }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from "vue";
import { ClickOutside as vClickOutside } from "element-plus";
import { translate } from "@toonflow/i18n/vue";
import type { PublicSkillExpert } from "@toonflow/multi-tenant-experts/config";

const props = defineProps<{ editor?: HTMLTextAreaElement; experts: PublicSkillExpert[]; skillLabels: Record<string, string>; query: string; selectedId: string }>();
const emit = defineEmits<{ select: [expertId?: string]; dismiss: [] }>();
const menu = ref<HTMLElement>();
const options = ref<HTMLElement>();
const height = ref(320);
const below = ref(false);
const listId = useId();
const activeIndex = ref(0);
const activeId = computed(() => matches.value.length ? `${listId}-${activeIndex.value}` : undefined);
const matches = computed(() => {
  const keyword = props.query.toLowerCase();
  if (!keyword) return props.experts;
  return props.experts.filter(expert => expert.name.toLowerCase().includes(keyword)
    || expert.subtitle.toLowerCase().includes(keyword)
    || expert.skillNames.some(name => name.toLowerCase().includes(keyword) || props.skillLabels[name]?.toLowerCase().includes(keyword)));
});

function positionMenu() {
  const area = menu.value?.parentElement;
  if (!area) return;
  const bounds = area.getBoundingClientRect();
  const top = area.closest(".pageScroll")?.getBoundingClientRect().top ?? 0;
  const above = bounds.top - top - 12;
  const remaining = window.innerHeight - bounds.bottom - 12;
  below.value = above < 144 && remaining > above;
  height.value = Math.min(320, Math.max(96, below.value ? remaining : above));
}

function dismiss() {
  emit("dismiss");
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === "Tab") return dismiss();
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
  if (!["ArrowUp", "ArrowDown", "Enter", "Escape"].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.key === "Escape") return emit("select");
  const count = matches.value.length;
  if (!count) return;
  if (event.key === "Enter") return emit("select", matches.value[activeIndex.value]?.id);
  activeIndex.value = (activeIndex.value + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
  options.value?.children[activeIndex.value]?.scrollIntoView({ block: "nearest" });
}

watch(matches, () => {
  activeIndex.value = 0;
  options.value?.scrollTo(0, 0);
});
onMounted(() => {
  positionMenu();
  window.addEventListener("resize", positionMenu);
  window.addEventListener("scroll", positionMenu, true);
});
onUnmounted(() => {
  window.removeEventListener("resize", positionMenu);
  window.removeEventListener("scroll", positionMenu, true);
});
defineExpose({ listId, activeId, handleKeydown });
</script>

<style scoped lang="scss">
.expertCommands {
  position: absolute;
  inset-inline: 0;
  bottom: calc(100% + 6px);
  z-index: 6;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding: 6px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 14px;
  background: var(--el-bg-color-overlay);
  box-shadow: var(--el-box-shadow);

  &.below { top: calc(100% + 6px); bottom: auto; }
  .menuHeading, .empty {
    padding: 4px 10px 6px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }
  .options {
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;

    .option {
      display: flex;
      flex-direction: column;
      gap: 2px;
      width: 100%;
      padding: 7px 10px;
      border: 1px solid transparent;
      border-radius: 9px;
      background: transparent;
      color: var(--el-text-color-primary);
      text-align: start;
      font: inherit;
      font-size: 14px;
      line-height: 1.4;
      cursor: pointer;

      &[aria-selected="true"] {
        background: var(--el-fill-color-light);
        border-color: var(--el-border-color-lighter);
      }
      .name {
        font-weight: 500;
        .current { margin-inline-start: 8px; color: var(--el-color-primary); font-size: 12px; }
      }
      .description {
        color: var(--el-text-color-regular);
        font-size: 12px;
        overflow-wrap: anywhere;
      }
    }
  }
}
</style>
