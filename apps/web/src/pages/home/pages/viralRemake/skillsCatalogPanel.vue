<template>
  <div class="skillsCatalog" role="tabpanel" :aria-label="translate('662 视频技能库')">
    <section class="catalogOverview" aria-label="技能库概览">
      <div class="overviewStat">
        <span class="statLabel">{{ translate("全库技能") }}</span>
        <strong class="statValue">{{ totalSkills || "—" }}</strong>
        <span class="statHint">{{ translate("覆盖 10 大视频创作分类") }}</span>
      </div>
      <div class="overviewStat">
        <span class="statLabel">SAFE</span>
        <strong class="statValue">{{ securitySummary.safe || "—" }}</strong>
        <span class="statHint">{{ translate("通过安全审查，可直接参考") }}</span>
      </div>
      <div class="overviewStat">
        <span class="statLabel">CAUTION</span>
        <strong class="statValue">{{ securitySummary.caution || "—" }}</strong>
        <span class="statHint">{{ translate("需谨慎审查，使用前建议查阅安全审计报告") }}</span>
      </div>
      <div class="overviewStat">
        <span class="statLabel">{{ translate("端到端实测标杆") }}</span>
        <strong class="statValue">{{ testedStandardCount }}</strong>
        <span class="statHint">{{ translate("完整跑通生成链路并留存结果") }}</span>
      </div>
      <span v-if="snapshotDate" class="snapshotDate">{{ translate("数据快照") }} {{ snapshotDate }}</span>
    </section>

    <div class="categoryBar" role="group" :aria-label="translate('视频技能分类')">
      <button class="categoryChip" :class="{ active: category === 'all' }" type="button" :aria-pressed="category === 'all'" :disabled="loading" @click="selectCategory('all')">
        <span>{{ translate("全部") }}</span>
        <em>{{ totalSkills || "—" }}</em>
      </button>
      <button v-for="item in categories" :key="item.id" class="categoryChip" :class="{ active: category === item.id }" type="button" :aria-pressed="category === item.id" :title="item.summary" :disabled="loading" @click="selectCategory(item.id)">
        <span>{{ item.zh || item.nameZh }}</span>
        <em>{{ item.count }}</em>
      </button>
    </div>

    <div class="catalogToolbar">
      <el-input v-model="search" class="catalogSearch" :prefixIcon="IconSearch" clearable :disabled="loading" :placeholder="translate('搜索仓库名、简介或方法论')" :aria-label="translate('搜索视频技能')" />
      <div class="toolbarFilters">
        <span class="switchField">
          <el-switch v-model="safeOnly" size="small" :disabled="loading" :aria-label="translate('仅看 SAFE')" @change="reload" />
          <span>{{ translate("仅看 SAFE") }}</span>
        </span>
        <span class="switchField">
          <el-switch v-model="testedOnly" size="small" :disabled="loading" :aria-label="translate('仅看实测标杆')" @change="reload" />
          <span>{{ translate("仅看实测标杆") }}</span>
        </span>
        <div class="sortSwitch" role="group" :aria-label="translate('排序方式')">
          <button type="button" :class="{ active: sort === 'stars' }" :aria-pressed="sort === 'stars'" :disabled="loading" @click="setSort('stars')">{{ translate("按 Star") }}</button>
          <button type="button" :class="{ active: sort === 'tested' }" :aria-pressed="sort === 'tested'" :disabled="loading" @click="setSort('tested')">{{ translate("实测优先") }}</button>
        </div>
      </div>
    </div>

    <div v-if="loadError" class="catalogStatus" role="alert">
      <span>{{ loadError }}</span>
      <el-button text @click="load">{{ translate("重试") }}</el-button>
    </div>
    <div v-else-if="loading && !items.length" class="skillGrid" aria-busy="true">
      <el-skeleton v-for="index in 6" :key="index" animated :rows="4" />
    </div>
    <div v-else-if="!items.length" class="catalogStatus" role="status">
      <icon-search :size="22" aria-hidden="true" />
      <span>{{ translate("没有匹配的技能，试试其他关键词或筛选条件。") }}</span>
    </div>
    <div v-else class="skillGrid" :aria-busy="loading">
      <article v-for="skill in items" :key="skill.id" class="skillCard">
        <header class="skillHeader">
          <h3 :title="skill.repoFullName">{{ skill.repoFullName }}</h3>
          <span class="starCount" :title="`${skill.stars} Star`"><icon-star :size="13" aria-hidden="true" />{{ formatStars(skill.stars) }}</span>
        </header>
        <div class="skillBadges">
          <span class="securityBadge" :class="skill.securityGrade" :title="skill.securityGrade === 'caution' ? translate('需谨慎审查后再使用') : translate('已通过安全审查')">
            {{ skill.securityGrade === "safe" ? "SAFE" : "CAUTION" }}
          </span>
          <span v-if="skill.tested" class="testedBadge">{{ testedLabel(skill) }}</span>
          <span v-if="skill.language" class="metaTag">{{ skill.language }}</span>
          <span v-else-if="skill.license" class="metaTag">{{ skill.license }}</span>
        </div>
        <p class="skillDesc" :title="skill.descriptionZh">{{ skill.descriptionZh }}</p>
        <p v-if="skill.securityGrade === 'caution'" class="cautionNote">{{ translate("安全评级为 CAUTION，使用前建议查阅安全审计报告") }}</p>
        <footer class="skillFooter">
          <el-button class="ideaButton" @click="useSkill(skill)">{{ translate("用此思路启动创作") }}</el-button>
          <a class="skillLink" :href="skill.url" target="_blank" rel="noopener noreferrer">GitHub<icon-arrow-up-right :size="13" aria-hidden="true" /></a>
          <a v-if="skill.securityGrade === 'caution' && skill.auditUrl" class="skillLink caution" :href="skill.auditUrl" target="_blank" rel="noopener noreferrer">{{ translate("安全审计") }}</a>
        </footer>
      </article>
    </div>

    <div v-if="!loadError && loaded && total > pageLimit" class="catalogPagination">
      <el-pagination :currentPage="page" :pageSize="pageLimit" :total="total" :pagerCount="5" :disabled="loading" layout="prev, pager, next, total" @update:currentPage="changePage" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { translate } from "@toonflow/i18n/vue";
import { onBeforeUnmount, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { IconArrowUpRight, IconSearch, IconStar } from "@tabler/icons-vue";
import http from "@/lib/http";

type VideoSkillCategory = {
  id: string;
  icon: string;
  zh?: string;
  en?: string;
  nameZh?: string;
  nameEn?: string;
  summary: string;
  count: number;
};

type VideoSkillCatalogItem = {
  id: string;
  repoFullName: string;
  url: string;
  stars: number;
  kind: string;
  descriptionZh: string;
  descriptionEn: string;
  securityGrade: "safe" | "caution";
  auditUrl?: string;
  language?: string | null;
  license?: string | null;
  tested: boolean;
  benchmark?: {
    rank?: number;
    checksPassed?: string;
    copyReadable?: string;
    visualVerdict?: string;
    duration?: string;
  } | null;
};

type VideoSkillCatalogResponse = {
  snapshotDate: string;
  totalSkills: number;
  securitySummary: { safe: number; caution: number };
  categories: VideoSkillCategory[];
  total: number;
  page: number;
  limit: number;
  items: VideoSkillCatalogItem[];
};

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true });
const emit = defineEmits<{ useIdea: [payload: { expertId: string; prompt: string }] }>();

const pageLimit = 12;
const testedStandardCount = 16;
const totalSkills = ref(0);
const snapshotDate = ref("");
const securitySummary = ref({ safe: 0, caution: 0 });
const categories = ref<VideoSkillCategory[]>([]);
const items = ref<VideoSkillCatalogItem[]>([]);
const total = ref(0);
const page = ref(1);
const category = ref("all");
const search = ref("");
const safeOnly = ref(false);
const testedOnly = ref(false);
const sort = ref<"stars" | "tested">("stars");
const loading = ref(false);
const loadError = ref("");
const loaded = ref(false);
let controller: AbortController | undefined;
let searchTimer: ReturnType<typeof setTimeout> | undefined;

watch(() => props.active, active => {
  if (active && !loaded.value && !loading.value) void load();
}, { immediate: true });

watch(search, () => {
  page.value = 1;
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { searchTimer = undefined; void load(); }, 250);
});

onBeforeUnmount(() => {
  controller?.abort();
  if (searchTimer) clearTimeout(searchTimer);
  ElMessageBox.close();
});

async function load() {
  controller?.abort();
  const current = new AbortController();
  controller = current;
  loading.value = true;
  loadError.value = "";
  try {
    const result = await http<VideoSkillCatalogResponse>({
      method: "GET",
      url: "/api/viralRemake/catalog",
      params: {
        category: category.value,
        q: search.value.trim(),
        securityGrade: safeOnly.value ? "safe" : "all",
        testedOnly: testedOnly.value ? "true" : "false",
        sort: sort.value,
        page: String(page.value),
        limit: String(pageLimit),
      },
      signal: current.signal,
    });
    if (current.signal.aborted) return;
    totalSkills.value = result.totalSkills;
    snapshotDate.value = result.snapshotDate;
    securitySummary.value = result.securitySummary;
    categories.value = result.categories;
    items.value = result.items;
    total.value = result.total;
    page.value = result.page || page.value;
    loaded.value = true;
  } catch (error) {
    if (!current.signal.aborted) {
      // 筛选失败时不能沿用旧列表，避免把过期数据当成当前安全筛选结果。
      items.value = [];
      loadError.value = error instanceof Error ? error.message : "加载视频技能库失败";
    }
  } finally {
    if (controller === current) {
      controller = undefined;
      loading.value = false;
    }
  }
}

function reload() {
  page.value = 1;
  void load();
}

function selectCategory(id: string) {
  if (category.value === id) return;
  category.value = id;
  page.value = 1;
  void load();
}

function setSort(value: "stars" | "tested") {
  if (sort.value === value) return;
  sort.value = value;
  page.value = 1;
  void load();
}

function changePage(value: number) {
  if (value === page.value) return;
  page.value = value;
  void load();
}

async function useSkill(skill: VideoSkillCatalogItem) {
  if (skill.securityGrade === "caution") {
    const confirmed = await ElMessageBox.confirm(
      translate("该技能的安全评级为 CAUTION，使用前建议查阅安全审计报告，确认是否继续？"),
      translate("安全提示"),
      { confirmButtonText: translate("继续使用"), cancelButtonText: translate("取消"), type: "warning" },
    ).then(() => true, () => false);
    if (!confirmed) return;
  }
  const methodology = skill.benchmark?.visualVerdict || skill.descriptionEn || skill.descriptionZh;
  const prompt = [
    `请参考视频技能「${skill.repoFullName}」的核心方法论，帮我完成一支爆款短视频。`,
    `【技能名称】${skill.repoFullName}`,
    `【仓库地址】${skill.url}`,
    `【适用场景】${skill.descriptionZh}`,
    `【核心方法论】${methodology}`,
    "请先给出可执行的创作方案与分镜节奏，再进入制作。",
  ].join("\n");
  emit("useIdea", { expertId: "viralRemake", prompt });
}

function testedLabel(skill: VideoSkillCatalogItem) {
  return skill.benchmark?.checksPassed ? `${translate("实测")} ${skill.benchmark.checksPassed}` : translate("实测标杆");
}

function formatStars(stars: number) {
  if (stars >= 10000) return `${(stars / 10000).toFixed(1)}w`;
  if (stars >= 1000) return `${(stars / 1000).toFixed(1)}k`;
  return String(stars);
}
</script>

<style lang="scss" scoped>
.skillsCatalog {
  margin-top: 24px;

  .catalogOverview {
    position: relative;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
    gap: 1px;
    overflow: hidden;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: calc(var(--ui-radius) * 2.5);
    background: var(--el-border-color-lighter);

    .overviewStat {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 18px 20px;
      background: color-mix(in srgb, var(--el-bg-color-overlay) 84%, transparent);

      .statLabel { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; }
      .statValue { font-size: clamp(20px, 2.4vw, 26px); font-weight: 600; line-height: 1.3; font-variant-numeric: tabular-nums; letter-spacing: 0; }
      .statHint { color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.5; }
    }

    .snapshotDate {
      position: absolute;
      top: 12px;
      inset-inline-end: 14px;
      color: var(--el-text-color-secondary);
      font-size: 11px;
      line-height: 1.4;
      pointer-events: none;

      @media (max-width: 720px) { display: none; }
    }
  }

  .categoryBar {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 20px;

    .categoryChip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 34px;
      padding: 5px 14px;
      border: 1px solid var(--el-border-color-light);
      border-radius: var(--el-border-radius-round);
      background: var(--el-fill-color-lighter);
      color: var(--el-text-color-regular);
      font: inherit;
      font-size: 12px;
      line-height: 1.4;
      cursor: pointer;
      transition: background-color 0.18s, border-color 0.18s, color 0.18s;

      em {
        padding: 0 5px;
        border-radius: var(--el-border-radius-round);
        background: var(--el-fill-color-darker);
        color: var(--el-text-color-secondary);
        font-size: 11px;
        font-style: normal;
        font-variant-numeric: tabular-nums;
        line-height: 1.6;
      }

      &:hover:not(:disabled) { border-color: var(--el-color-primary-light-5); color: var(--el-text-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
      &:disabled { opacity: 0.6; cursor: not-allowed; }

      &.active {
        border-color: var(--el-color-primary-light-5);
        background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
        color: var(--el-color-primary);

        em { background: color-mix(in srgb, var(--el-color-primary) 14%, transparent); color: var(--el-color-primary); }
      }

      @media (prefers-reduced-motion: reduce) { transition: none; }
    }
  }

  .catalogToolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 18px;
    padding: 16px 18px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: calc(var(--ui-radius) * 1.5);
    background: color-mix(in srgb, var(--el-bg-color-overlay) 78%, transparent);

    .catalogSearch { flex: 1 1 240px; min-width: 0; max-width: 420px; }

    .toolbarFilters {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px 16px;
      margin-inline-start: auto;

      .switchField {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: var(--el-text-color-regular);
        font-size: 12px;
        line-height: 1.4;
      }

      .sortSwitch {
        display: inline-flex;
        align-items: center;
        padding: 2px;
        gap: 2px;
        border: 1px solid var(--el-border-color-light);
        border-radius: var(--el-border-radius-round);
        background: var(--el-fill-color-lighter);

        button {
          min-height: 28px;
          padding: 4px 12px;
          border: 0;
          border-radius: var(--el-border-radius-round);
          background: transparent;
          color: var(--el-text-color-secondary);
          font: inherit;
          font-size: 12px;
          line-height: 1.4;
          white-space: nowrap;
          cursor: pointer;

          &:hover:not(:disabled) { color: var(--el-text-color-primary); }
          &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
          &:disabled { opacity: 0.6; cursor: not-allowed; }

          &.active {
            background: var(--el-bg-color-overlay);
            color: var(--el-text-color-primary);
            font-weight: 600;
            box-shadow: 0 1px 3px rgb(0 0 0 / 8%);
          }
        }
      }
    }

    @media (max-width: 720px) {
      .catalogSearch { max-width: none; }
      .toolbarFilters { margin-inline-start: 0; }
    }
  }

  .skillGrid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
    gap: 20px;
    margin-top: 20px;

    :deep(.el-skeleton) {
      padding: 20px;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: calc(var(--ui-radius) * 1.8);
      background: var(--el-bg-color-overlay);
    }

    .skillCard {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
      padding: 20px;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: calc(var(--ui-radius) * 1.8);
      background: var(--el-bg-color-overlay);
      transition: border-color 0.18s, box-shadow 0.18s;

      &:hover { border-color: var(--el-color-primary-light-7); box-shadow: 0 8px 24px rgb(0 0 0 / 5%); }
      @media (prefers-reduced-motion: reduce) { transition: none; }

      .skillHeader {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 10px;
        min-width: 0;

        h3 {
          min-width: 0;
          margin: 0;
          overflow: hidden;
          font-size: 14px;
          font-weight: 600;
          line-height: 1.5;
          white-space: nowrap;
          text-overflow: ellipsis;
        }

        .starCount {
          display: inline-flex;
          align-items: center;
          flex-shrink: 0;
          gap: 3px;
          color: var(--el-text-color-secondary);
          font-size: 12px;
          line-height: 1.4;
          font-variant-numeric: tabular-nums;

          svg { color: var(--el-color-warning); }
        }
      }

      .skillBadges {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;

        .securityBadge, .testedBadge, .metaTag {
          display: inline-flex;
          align-items: center;
          min-height: 22px;
          padding: 1px 8px;
          border-radius: var(--el-border-radius-round);
          font-size: 11px;
          line-height: 1.4;
          white-space: nowrap;
        }

        .securityBadge {
          font-weight: 600;

          &.safe {
            background: color-mix(in srgb, var(--el-color-success) 12%, transparent);
            color: var(--el-color-success);
          }

          &.caution {
            background: color-mix(in srgb, var(--el-color-warning) 16%, transparent);
            color: var(--el-color-warning);
          }
        }

        .testedBadge {
          background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
          color: var(--el-color-primary);
          font-weight: 500;
        }

        .metaTag {
          border: 1px solid var(--el-border-color-light);
          color: var(--el-text-color-secondary);
        }
      }

      .skillDesc {
        display: -webkit-box;
        margin: 0;
        overflow: hidden;
        color: var(--el-text-color-regular);
        font-size: 12px;
        line-height: 1.7;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
      }

      .cautionNote {
        margin: 0;
        padding: 6px 9px;
        border: 1px solid color-mix(in srgb, var(--el-color-warning) 28%, transparent);
        border-radius: var(--ui-radius);
        background: color-mix(in srgb, var(--el-color-warning) 8%, transparent);
        color: var(--el-color-warning);
        font-size: 11px;
        line-height: 1.6;
      }

      .skillFooter {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px 12px;
        margin-top: auto;
        padding-top: 14px;
        border-top: 1px dashed var(--el-border-color-lighter);

        .ideaButton {
          height: 36px;
          min-height: 36px;
          margin: 0;
          border-color: var(--el-color-primary-light-5);
          border-radius: 999px;
          background: var(--el-color-primary-light-9);
          color: var(--el-color-primary);
          font-weight: 500;
          transition: background-color 0.18s, border-color 0.18s, color 0.18s;

          &:hover, &:focus-visible {
            border-color: var(--el-color-primary);
            background: var(--el-color-primary);
            color: #fff;
          }

          @media (prefers-reduced-motion: reduce) { transition: none; }
        }

        .skillLink {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          color: var(--el-text-color-secondary);
          font-size: 12px;
          line-height: 1.4;
          text-decoration: none;

          &:hover { color: var(--el-color-primary); }
          &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }

          &.caution { color: var(--el-color-warning); }
        }
      }
    }
  }

  .catalogStatus {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 140px;
    margin-top: 20px;
    border: 1px dashed var(--el-border-color);
    border-radius: calc(var(--ui-radius) * 1.8);
    color: var(--el-text-color-secondary);
    font-size: 13px;
    line-height: 1.6;

    svg { flex-shrink: 0; }
  }

  .catalogPagination {
    display: flex;
    justify-content: center;
    margin-top: 20px;
    overflow-x: auto;
  }
}
</style>
