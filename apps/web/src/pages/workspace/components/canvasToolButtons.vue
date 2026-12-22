<template>
  <template v-for="button in buttons" :key="button">
    <el-tooltip v-if="button === 'add'" content="添加节点" :placement="placement" :showArrow="false" :hideAfter="0" :enterable="false" :triggerKeys="[]">
      <el-button class="toolButton addNodeButton" :class="{ sideAddButton: placement === 'right' }" :disabled="!ready" aria-label="添加节点" aria-haspopup="menu" @click="emit('add')">
        <icon-plus :size="16" aria-hidden="true" />
      </el-button>
    </el-tooltip>
    <el-tooltip v-else-if="button === 'pointer'" :content="toolHint" :placement="placement" :showArrow="false" :hideAfter="0" :enterable="false" :triggerKeys="[]">
      <el-button class="toolButton" text :type="selectedTool === 'move' ? 'default' : 'primary'" :aria-label="toolHint" @click="selectedTool = currentTool.next">
        <component :is="currentTool.icon" :size="16" aria-hidden="true" />
      </el-button>
    </el-tooltip>
    <el-tooltip v-else-if="button === 'search'" content="搜索节点" :placement="placement" :showArrow="false" :hideAfter="0" :enterable="false" :triggerKeys="[]">
      <el-button class="toolButton" text :disabled="!ready" aria-label="搜索节点" @click="emit('search')">
        <icon-search :size="16" aria-hidden="true" />
      </el-button>
    </el-tooltip>
    <el-tooltip v-else-if="button === 'assets' && hasCanvas && !publicWeb" :content="assetsVisible ? '关闭素材库' : '打开素材库'" :placement="placement" :showArrow="false" :hideAfter="0" :enterable="false" :triggerKeys="[]">
      <el-button class="toolButton" text :type="assetsVisible ? 'primary' : 'default'" :aria-pressed="assetsVisible" aria-label="素材库" @click="assetsVisible = !assetsVisible">
        <icon-library-photo :size="16" aria-hidden="true" />
      </el-button>
    </el-tooltip>
    <el-tooltip v-else-if="button === 'help' && hasHelp" content="帮助" :placement="placement" :showArrow="false" :hideAfter="0" :enterable="false" :triggerKeys="[]" :disabled="helpVisible">
      <span class="toolTrigger">
        <el-popover v-model:visible="helpVisible" trigger="click" :placement="`${placement}-end`" width="max-content" popperClass="canvasToolPopover">
          <template #reference>
            <el-button class="toolButton" text aria-label="帮助"><icon-help :size="16" /></el-button>
          </template>
          <div class="helpMenu">
            <el-button tag="a" text :icon="IconBook" href="https://qcn7xdsqgc4z.feishu.cn/docx/RXFqdgR2Xo0dXZxGfd0cZCGgnwf" target="_blank" rel="noopener noreferrer" @click="helpVisible = false">
              使用教程
            </el-button>
            <el-button tag="a" text :icon="IconBug" href="https://docs.qq.com/smartsheet/form/EmvmQBrmlPmr%2Fss_vsqk2v%2FvhiGzE?tab=ss_vsqk2v" target="_blank" rel="noopener noreferrer" title="hjTV 需求/BUG反馈表" @click="helpVisible = false">
              汇报 BUG
            </el-button>
          </div>
        </el-popover>
      </span>
    </el-tooltip>
  </template>
</template>

<script setup lang="ts">
import { markMessages, translate } from "@toonflow/i18n/vue";
import { computed, ref } from "vue";
import { IconPointer, IconHandStop, IconMarquee2, IconPlus, IconSearch, IconLibraryPhoto, IconHelp, IconBook, IconBug } from "@tabler/icons-vue";
import { touchScreen } from "@/lib/platform";
import { publicWeb } from "@/stores/multiTenant";

export type CanvasToolButton = "add" | "pointer" | "search" | "assets" | "help";
export type CanvasPointerTool = "move" | "hand" | "select";
const props = withDefaults(defineProps<{
  buttons: readonly CanvasToolButton[];
  placement?: "top" | "right" | "bottom";
  ready?: boolean;
  hasCanvas?: boolean;
}>(), { placement: "top" });
const emit = defineEmits<{ add: []; search: [] }>();
const selectedTool = defineModel<CanvasPointerTool>("selectedTool", { default: "move" });
const assetsVisible = defineModel<boolean>("assetsVisible", { default: false });
const canvasTools = markMessages({
  move: { label: "移动", icon: IconPointer, next: "hand" },
  hand: { label: "抓手工具", icon: IconHandStop, next: touchScreen ? "select" : "move" },
  select: { label: "框选与多选", icon: IconMarquee2, next: "move" },
} as const);
const currentTool = computed(() => canvasTools[selectedTool.value]);
const toolHint = computed(() => `${translate(currentTool.value.label)} → ${translate(canvasTools[currentTool.value.next].label)}`);

// 帮助菜单里都是 hjTV 官方的教程和反馈表；多租户站点有自己的名称与标识，不显示帮助按钮。
const hasHelp = computed(() => !publicWeb.value && props.buttons.includes("help"));
const helpVisible = ref(false);
</script>

<style scoped lang="scss">
.toolButton.el-button {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  margin: 0;
  padding: 0;

  &.addNodeButton {
    margin-right: 6px;
    color: var(--el-bg-color);
    background: var(--el-text-color-primary);
    border-color: transparent;

    &.sideAddButton { margin: 0 0 6px; }
    &:hover { opacity: 0.85; }
    &.is-disabled { opacity: 0.45; }
  }

  @media (any-pointer: coarse) {
    width: 36px;
    height: 36px;
  }
}

.toolTrigger { display: inline-flex; }

.helpMenu {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

</style>
