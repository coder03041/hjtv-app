<template>
  <div class="expertBar">
    <template v-if="showExpertPicker">
      <template v-if="staleOnly">
        <button class="expertPill stale" type="button" disabled :title="translate('原专家已下线')">
          <icon-sparkles :size="13" aria-hidden="true" />
          <span class="pillName">{{ translate("原专家已下线") }}</span>
        </button>
        <button class="expertExit" type="button" :disabled="disabled" @click="selectExpert('')">{{ translate("退出专家") }}</button>
      </template>
      <template v-else>
        <el-popover v-model:visible="open" placement="top-start" :width="300" :disabled="disabled" trigger="click">
          <template #reference>
            <button class="expertPill" :class="{ selected: !!current, stale }" :style="accentStyle" type="button" :disabled="disabled" :aria-label="triggerLabel" :aria-expanded="open" aria-haspopup="listbox" :title="triggerLabel">
              <span v-if="current" class="expertDot" aria-hidden="true" />
              <icon-sparkles v-else :size="13" aria-hidden="true" />
              <span class="pillName">{{ current?.name ?? (stale ? translate("原专家已下线") : translate("选择技能专家")) }}</span>
              <span v-if="current" class="pillAction">{{ translate("切换") }}</span>
              <icon-chevron-down :size="12" aria-hidden="true" />
            </button>
          </template>
          <div class="expertPanel" role="listbox" :aria-label="translate('技能专家')">
            <p v-if="stale" class="staleHint">{{ translate("原来的技能专家已下线，请重新选择或退出专家模式。") }}</p>
            <button v-for="expert in experts" :key="expert.id" class="expertOption" :class="{ selected: expert.id === activeExpertId }" type="button" role="option" :aria-selected="expert.id === activeExpertId" @click="selectExpert(expert.id)">
              <span class="optionDot" :style="{ backgroundColor: expert.accentColor }" aria-hidden="true" />
              <span class="optionBody">
                <strong>{{ expert.name }}</strong>
                <small v-if="expert.subtitle">{{ expert.subtitle }}</small>
              </span>
              <icon-check v-if="expert.id === activeExpertId" class="optionCheck" :size="14" aria-hidden="true" />
            </button>
          </div>
        </el-popover>
        <button v-if="activeExpertId" class="expertClear" type="button" :disabled="disabled" :aria-label="translate('退出专家模式')" :title="translate('退出专家模式')" @click="selectExpert('')">
          <icon-x :size="13" aria-hidden="true" />
        </button>
      </template>
    </template>
    <div class="modeSwitch" role="group" :aria-label="translate('创作模式')">
      <button v-for="option in creationModeOptions" :key="option.value" class="modeChip" :class="{ active: creationMode === option.value, auto: option.value === 'auto' }" type="button" :aria-pressed="creationMode === option.value" :disabled="disabled" :title="translate(option.tooltip)" @click="selectCreationMode(option.value)">
        <component :is="option.icon" :size="12" aria-hidden="true" />
        <span>{{ translate(option.label) }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, type CSSProperties } from "vue";
import { translate } from "@toonflow/i18n/vue";
import { IconAdjustments, IconBolt, IconCheck, IconChevronDown, IconSparkles, IconX } from "@tabler/icons-vue";
import type { PublicSkillExpert } from "@toonflow/multi-tenant-experts/config";
import type { CreationMode } from "@/lib/creationMode";

const props = withDefaults(defineProps<{ experts: PublicSkillExpert[]; disabled?: boolean }>(), { disabled: false });
const activeExpertId = defineModel<string>({ required: true });
const creationMode = defineModel<CreationMode>("creationMode", { required: true });
const creationModeOptions = [
  { value: "auto", label: "一键成片", tooltip: "按专家推荐规格全自动完成脚本、资产、分镜与成片生成，自动配音降级、合成并输出成片 mp4，无需逐步确认", icon: IconBolt },
  { value: "manual", label: "分步精修", tooltip: "逐阶段确认剧本、画风、资产与算力方案，精细掌控每个镜头走向", icon: IconAdjustments },
] as const;
const open = ref(false);
// ACT: 没有可用专家时只展示创作模式切换，模式与专家选择互不影响。
const showExpertPicker = computed(() => props.experts.length > 0 || !!activeExpertId.value);
const current = computed(() => props.experts.find(item => item.id === activeExpertId.value));
const stale = computed(() => !!activeExpertId.value && !current.value);
// ACT: 没有可选专家但会话仍绑定专家时，只提供失效提示与退出入口。
const staleOnly = computed(() => !props.experts.length && !!activeExpertId.value);
const triggerLabel = computed(() => current.value ? `${current.value.name} · ${translate("切换技能专家")}` : stale.value ? translate("原专家已下线") : translate("选择技能专家"));
const accentStyle = computed<CSSProperties | undefined>(() => current.value ? { "--expertAccent": current.value.accentColor } as CSSProperties : undefined);

function selectExpert(id: string) {
  if (props.disabled) return;
  if (id !== activeExpertId.value) activeExpertId.value = id;
  open.value = false;
}

function selectCreationMode(mode: CreationMode) {
  if (props.disabled) return;
  if (mode !== creationMode.value) creationMode.value = mode;
}
</script>

<style lang="scss" scoped>
.expertBar {
  display: flex;
  flex-shrink: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 20px 8px;

  .modeSwitch {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    height: 30px;
    margin-inline-start: auto;
    padding: 2px;
    gap: 2px;
    border: 1px solid var(--el-border-color-light);
    border-radius: calc(var(--ui-radius) * 2);
    background: var(--el-fill-color-lighter);

    .modeChip {
      display: inline-flex;
      align-items: center;
      height: 100%;
      gap: 4px;
      padding: 0 10px;
      border: 0;
      border-radius: calc(var(--ui-radius) * 2);
      background: transparent;
      color: var(--el-text-color-secondary);
      font: inherit;
      font-size: 12px;
      line-height: 1.4;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 0.2s, color 0.2s, box-shadow 0.2s;

      > svg { flex-shrink: 0; }
      &:hover:not(:disabled) { color: var(--el-text-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
      &:disabled { cursor: not-allowed; opacity: 0.6; }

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

  .expertPill {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    gap: 6px;
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--el-border-color-light);
    border-radius: calc(var(--ui-radius) * 2);
    background: var(--el-fill-color-lighter);
    color: var(--el-text-color-regular);
    font: inherit;
    font-size: 12px;
    line-height: 1;
    cursor: pointer;
    transition: border-color 0.2s, background-color 0.2s, color 0.2s;

    &:hover:not(:disabled) { border-color: var(--el-color-primary-light-5); color: var(--el-text-color-primary); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    &:disabled { cursor: not-allowed; opacity: 0.6; }

    &.selected {
      border-color: color-mix(in srgb, var(--expertAccent) 32%, var(--el-border-color-light));
      background: color-mix(in srgb, var(--expertAccent) 7%, var(--el-fill-color-lighter));
      color: var(--el-text-color-primary);
    }

    &.stale {
      border-color: var(--el-color-warning-light-5);
      background: var(--el-color-warning-light-9);
      color: var(--el-color-warning);
    }

    .expertDot {
      flex-shrink: 0;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--expertAccent);
    }

    .pillName {
      max-width: 180px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .pillAction {
      flex-shrink: 0;
      color: var(--el-text-color-secondary);
      font-size: 11px;
    }

    > svg { flex-shrink: 0; }
  }

  .expertExit {
    flex-shrink: 0;
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--el-color-warning-light-5);
    border-radius: calc(var(--ui-radius) * 2);
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
    font: inherit;
    font-size: 12px;
    line-height: 1;
    cursor: pointer;

    &:hover:not(:disabled) { border-color: var(--el-color-warning); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    &:disabled { cursor: not-allowed; opacity: 0.6; }
  }

  .expertClear {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 1px solid var(--el-border-color-light);
    border-radius: 50%;
    background: var(--el-fill-color-lighter);
    color: var(--el-text-color-secondary);
    cursor: pointer;

    &:hover:not(:disabled) { border-color: var(--el-color-danger-light-5); color: var(--el-color-danger); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    &:disabled { cursor: not-allowed; opacity: 0.6; }
  }
}

.expertPanel {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: min(60vh, 420px);
  overflow-y: auto;

  .staleHint {
    margin: 0 0 6px;
    padding: 8px 10px;
    border-radius: var(--el-border-radius-base);
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
    font-size: 12px;
    line-height: 1.6;
  }

  .expertOption {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 10px;
    padding: 8px 10px;
    border: 1px solid transparent;
    border-radius: var(--el-border-radius-base);
    background: transparent;
    color: var(--el-text-color-primary);
    font: inherit;
    text-align: start;
    cursor: pointer;

    &:hover { background: var(--el-fill-color-light); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }
    &.selected { background: var(--el-color-primary-light-9); }

    .optionDot {
      flex-shrink: 0;
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }

    .optionBody {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
      gap: 2px;

      strong { overflow: hidden; font-size: 13px; font-weight: 500; line-height: 1.5; text-overflow: ellipsis; white-space: nowrap; }
      small { overflow: hidden; color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.5; text-overflow: ellipsis; white-space: nowrap; }
    }

    .optionCheck { flex-shrink: 0; color: var(--el-color-primary); }
  }
}
</style>
