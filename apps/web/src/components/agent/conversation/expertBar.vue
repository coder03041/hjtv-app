<template>
  <div v-if="experts.length || modelValue" class="expertBar">
    <template v-if="staleOnly">
      <button class="expertPill stale" type="button" disabled>
        <icon-sparkles :size="13" aria-hidden="true" />
        <span>{{ translate("原专家已下线") }}</span>
      </button>
      <button class="expertExit" type="button" :disabled="disabled" @click="selectExpert('')">
        {{ translate("退出专家") }}
      </button>
    </template>
    <template v-else>
      <el-popover v-model:visible="open" placement="top-start" :width="300" :disabled="disabled" trigger="click">
        <template #reference>
          <button
            class="expertPill"
            :class="{ selected: !!current, stale }"
            :style="accentStyle"
            type="button"
            :disabled="disabled"
            :title="triggerLabel"
          >
            <span v-if="current" class="expertDot" aria-hidden="true" />
            <icon-sparkles v-else :size="13" aria-hidden="true" />
            <span class="pillName">{{ current?.name ?? translate("选择技能专家") }}</span>
            <span v-if="current" class="pillAction">{{ translate("切换") }}</span>
            <icon-chevron-down :size="12" aria-hidden="true" />
          </button>
        </template>
        <div class="expertPanel" role="listbox" :aria-label="translate('技能专家')">
          <p v-if="stale" class="staleHint">{{ translate("原来的技能专家已下线，请重新选择或退出专家模式。") }}</p>
          <button
            v-for="expert in experts"
            :key="expert.id"
            class="expertOption"
            :class="{ selected: expert.id === modelValue }"
            type="button"
            role="option"
            :aria-selected="expert.id === modelValue"
            @click="selectExpert(expert.id)"
          >
            <span class="optionDot" :style="{ backgroundColor: expert.accentColor }" aria-hidden="true" />
            <span class="optionBody">
              <strong>{{ expert.name }}</strong>
              <small v-if="expert.subtitle">{{ expert.subtitle }}</small>
            </span>
            <icon-check v-if="expert.id === modelValue" :size="14" aria-hidden="true" />
          </button>
        </div>
      </el-popover>
      <button
        v-if="modelValue"
        class="expertClear"
        type="button"
        :disabled="disabled"
        :aria-label="translate('退出专家模式')"
        :title="translate('退出专家模式')"
        @click="selectExpert('')"
      >
        <icon-x :size="13" aria-hidden="true" />
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, type CSSProperties } from "vue";
import { translate } from "@toonflow/i18n/vue";
import { IconCheck, IconChevronDown, IconSparkles, IconX } from "@tabler/icons-vue";
import type { PublicSkillExpert } from "@/lib/experts";

const props = withDefaults(defineProps<{ experts: PublicSkillExpert[]; disabled?: boolean }>(), { disabled: false });
const modelValue = defineModel<string>({ required: true });
const open = ref(false);

const current = computed(() => props.experts.find(item => item.id === modelValue.value));
const stale = computed(() => !!modelValue.value && !current.value);
const staleOnly = computed(() => stale.value && props.experts.length === 0);
const triggerLabel = computed(() => current.value ? `${current.value.name} · ${translate("切换技能专家")}` : translate("选择技能专家"));
const accentStyle = computed<CSSProperties | undefined>(() => current.value
  ? { "--expertAccent": current.value.accentColor } as CSSProperties
  : undefined);

function selectExpert(id: string) {
  if (props.disabled) return;
  modelValue.value = id;
  open.value = false;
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
}

.expertPill,
.expertExit,
.expertClear {
  display: inline-flex;
  align-items: center;
  height: 30px;
  border: 1px solid var(--el-border-color-light);
  background: var(--el-fill-color-lighter);
  color: var(--el-text-color-regular);
  font: inherit;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.2s, background-color 0.2s, color 0.2s;
}

.expertPill {
  min-width: 0;
  max-width: 100%;
  gap: 6px;
  padding: 0 12px;
  border-radius: calc(var(--ui-radius, 10px) * 2);

  &.selected {
    border-color: color-mix(in srgb, var(--expertAccent, var(--el-color-primary)) 32%, var(--el-border-color-light));
    background: color-mix(in srgb, var(--expertAccent, var(--el-color-primary)) 7%, var(--el-fill-color-lighter));
    color: var(--el-text-color-primary);
  }

  &.stale {
    border-color: var(--el-color-warning-light-5);
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }

  &:hover:not(:disabled) {
    border-color: var(--el-color-primary-light-5);
    color: var(--el-text-color-primary);
  }
}

.expertExit {
  padding: 0 12px;
  border-color: var(--el-color-warning-light-5);
  border-radius: calc(var(--ui-radius, 10px) * 2);
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning);
}

.expertClear {
  justify-content: center;
  width: 30px;
  padding: 0;
  border-radius: 50%;

  &:hover:not(:disabled) {
    border-color: var(--el-color-danger-light-5);
    color: var(--el-color-danger);
  }
}

.expertPill:disabled,
.expertExit:disabled,
.expertClear:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.expertDot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--expertAccent, var(--el-color-primary));
}

.pillName {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pillAction {
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.expertPanel {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: min(60vh, 420px);
  overflow-y: auto;
}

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

  &:hover,
  &.selected {
    background: var(--el-fill-color-light);
  }

  &.selected {
    background: var(--el-color-primary-light-9);
  }
}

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

  strong {
    overflow: hidden;
    font-size: 13px;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    overflow: hidden;
    color: var(--el-text-color-secondary);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
