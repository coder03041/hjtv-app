<template>
  <section class="orgAdminPage" aria-labelledby="orgAdminTitle">
    <header class="orgBanner" :class="{ disabled: organization?.disabled }">
      <div class="bannerIdentity">
        <span class="bannerIcon"><icon-building-skyscraper :size="22" aria-hidden="true" /></span>
        <div class="bannerText">
          <h1 id="orgAdminTitle">{{ organization?.name || translate("企业管理") }}</h1>
          <div class="bannerMeta">
            <span class="orgCode" dir="ltr">{{ organization?.code || translate("—") }}</span>
            <el-tag v-if="organization" :type="organization.disabled ? 'info' : 'success'" size="small">{{ organization.disabled ? translate("已停用") : translate("已启用") }}</el-tag>
            <el-tag type="warning" size="small" effect="plain">{{ roleLabel(myRole) }}</el-tag>
          </div>
        </div>
      </div>
      <div class="bannerActions">
        <span v-if="organization?.disabled" class="disabledHint">{{ translate("企业已停用，成员消费不会使用共享积分池。") }}</span>
        <el-button :icon="IconRefresh" :loading="overviewLoading" :disabled="overviewLoading" @click="refreshCurrent">{{ translate("刷新") }}</el-button>
      </div>
    </header>

    <el-alert v-if="orgDisabled" class="orgDisabledAlert" :title="translate('企业已停用，当前仅支持查看经营数据、成员与账单导出，所有写操作已被禁用。')" type="warning" :closable="false" showIcon />

    <div class="tabBar" role="tablist" :aria-label="translate('企业管理视图')">
      <button v-for="tab in tabs" :key="tab.value" type="button" class="tabButton" role="tab" :class="{ active: activeTab === tab.value }" :aria-selected="activeTab === tab.value" @click="switchTab(tab.value)">{{ tab.label }}</button>
    </div>

    <el-alert v-if="overviewError" :title="overviewError" type="error" :closable="false" showIcon />

    <template v-if="activeTab === 'overview'">
      <el-skeleton v-if="overviewLoading && !overview" class="pageSkeleton" :rows="6" animated />
      <template v-else-if="overview">
        <section v-if="showSetupGuide" class="setupGuide" aria-labelledby="orgSetupTitle">
          <div class="setupIntro">
            <span class="setupIcon"><icon-rocket :size="20" aria-hidden="true" /></span>
            <div>
              <h2 id="orgSetupTitle">{{ translate("3 步启用企业版") }}</h2>
              <p>{{ translate("完成以下步骤，团队成员即可共享企业积分开始创作。") }}</p>
            </div>
          </div>
          <ol class="setupSteps">
            <li>
              <button type="button" class="setupStep" @click="switchTab('recharge')">
                <span class="stepIndex" aria-hidden="true">1</span>
                <span class="stepBody"><strong>{{ translate("兑换企业共享池") }}</strong><span>{{ translate("使用兑换码为团队充值积分") }}</span></span>
                <icon-chevron-right :size="16" aria-hidden="true" />
              </button>
            </li>
            <li>
              <button type="button" class="setupStep" @click="switchTab('members')">
                <span class="stepIndex" aria-hidden="true">2</span>
                <span class="stepBody"><strong>{{ translate("新建第一位员工") }}</strong><span>{{ translate("为员工开通企业账号") }}</span></span>
                <icon-chevron-right :size="16" aria-hidden="true" />
              </button>
            </li>
            <li>
              <button type="button" class="setupStep" @click="switchTab('members')">
                <span class="stepIndex" aria-hidden="true">3</span>
                <span class="stepBody"><strong>{{ translate("分配成员配额") }}</strong><span>{{ translate("设置每位成员可用积分上限") }}</span></span>
                <icon-chevron-right :size="16" aria-hidden="true" />
              </button>
            </li>
          </ol>
        </section>

        <section class="kpiGrid" :aria-label="translate('核心经营指标')">
          <article class="kpiCard">
            <header class="kpiHeader"><span class="kpiIcon availableIcon"><icon-wallet :size="18" aria-hidden="true" /></span><span class="kpiLabel">{{ translate("企业池可用积分") }}</span></header>
            <p class="kpiValue">{{ pointsText(overview.poolWallet.available) }}<small>{{ unitName }}</small></p>
            <p class="kpiHint">{{ translate("成员可直接消费的共享积分") }}</p>
          </article>
          <article class="kpiCard">
            <header class="kpiHeader"><span class="kpiIcon reservedIcon"><icon-lock :size="18" aria-hidden="true" /></span><span class="kpiLabel">{{ translate("企业池已预占") }}</span></header>
            <p class="kpiValue">{{ pointsText(overview.poolWallet.reserved) }}<small>{{ unitName }}</small></p>
            <p class="kpiHint">{{ translate("任务进行中的冻结积分") }}</p>
          </article>
          <article class="kpiCard">
            <header class="kpiHeader"><span class="kpiIcon consumedIcon"><icon-chart-bar :size="18" aria-hidden="true" /></span><span class="kpiLabel">{{ t`周期内消耗积分` }}</span></header>
            <p class="kpiValue">{{ pointsText(overview.consumedPoints) }}<small>{{ unitName }}</small></p>
            <p class="kpiHint">{{ periodHint }}</p>
          </article>
          <article class="kpiCard">
            <header class="kpiHeader"><span class="kpiIcon rechargedIcon"><icon-coins :size="18" aria-hidden="true" /></span><span class="kpiLabel">{{ t`周期内充值积分` }}</span></header>
            <p class="kpiValue">{{ pointsText(overview.rechargedPoints) }}<small>{{ unitName }}</small></p>
            <p class="kpiHint">{{ periodHint }}</p>
          </article>
        </section>

        <section class="panel trendPanel" aria-labelledby="orgTrendTitle">
          <header class="panelHeader">
            <div>
              <h2 id="orgTrendTitle">{{ translate("每日消耗趋势") }}</h2>
              <p>{{ trendHint }}</p>
            </div>
            <div class="rangeSwitch" role="group" :aria-label="translate('统计周期')">
              <button v-for="option in rangeOptions" :key="option.value" type="button" class="rangeButton" :class="{ active: days === option.value }" :aria-pressed="days === option.value" :disabled="overviewLoading" @click="changeDays(option.value)">{{ option.label }}</button>
            </div>
          </header>
          <div v-if="trendPoints.length" class="trendChart" :class="{ dense: days === 90 }">
            <div class="trendGrid">
              <div v-for="point in trendPoints" :key="point.date" class="trendDay" tabindex="0" :aria-label="point.aria">
                <div class="dayTooltip" role="tooltip">
                  <span class="tooltipDate">{{ point.date }}</span>
                  <span class="tooltipRow"><span class="legendDot consumedDot" />{{ translate("消耗") }} {{ point.consumedLabel }}</span>
                  <span class="tooltipRow"><span class="legendDot rechargedDot" />{{ translate("充值") }} {{ point.rechargedLabel }}</span>
                </div>
                <div class="bars"><span class="bar consumedBar" :style="{ height: point.height }" /></div>
                <span class="dayLabel">{{ point.label }}</span>
              </div>
            </div>
          </div>
          <p v-else class="emptyText">{{ translate("暂无趋势数据") }}</p>
        </section>

        <div class="rankingGrid">
          <section class="panel rankingPanel" aria-labelledby="orgMemberRankTitle">
            <header class="panelHeader">
              <div>
                <h2 id="orgMemberRankTitle">{{ translate("员工消耗排行") }}</h2>
                <p>{{ periodHint }}</p>
              </div>
            </header>
            <div v-if="overview.memberRanking.length" class="tableScroll">
              <table class="rankingTable">
                <thead><tr><th scope="col">{{ translate("成员") }}</th><th scope="col">{{ translate("角色") }}</th><th scope="col" class="alignEnd">{{ translate("消耗积分") }}</th><th scope="col" class="alignEnd">{{ translate("调用次数") }}</th></tr></thead>
                <tbody>
                  <tr v-for="(member, index) in overview.memberRanking" :key="member.userId">
                    <td class="rankName"><span class="rankIndex">{{ index + 1 }}</span><span class="rankLabel">{{ member.userName }}</span></td>
                    <td class="mutedText">{{ roleLabel(member.role) }}</td>
                    <td class="rankNumber alignEnd">{{ pointsText(member.consumedPoints) }}</td>
                    <td class="rankNumber alignEnd">{{ numberText(member.callCount) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="emptyText">{{ translate("暂无员工消耗数据") }}</p>
          </section>

          <section class="panel rankingPanel" aria-labelledby="orgProjectRankTitle">
            <header class="panelHeader">
              <div>
                <h2 id="orgProjectRankTitle">{{ translate("热门项目消耗排行") }}</h2>
                <p>{{ periodHint }}</p>
              </div>
            </header>
            <div v-if="overview.topProjects.length" class="tableScroll">
              <table class="rankingTable">
                <thead><tr><th scope="col">{{ translate("项目") }}</th><th scope="col" class="alignEnd">{{ translate("消耗积分") }}</th><th scope="col" class="alignEnd">{{ translate("调用次数") }}</th></tr></thead>
                <tbody>
                  <tr v-for="(project, index) in overview.topProjects" :key="`${project.projectName}-${index}`">
                    <td class="rankName"><span class="rankIndex">{{ index + 1 }}</span><span class="rankLabel">{{ project.projectName || translate("未命名项目") }}</span></td>
                    <td class="rankNumber alignEnd">{{ pointsText(project.consumedPoints) }}</td>
                    <td class="rankNumber alignEnd">{{ numberText(project.callCount) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="emptyText">{{ translate("暂无项目消耗数据") }}</p>
          </section>
        </div>
      </template>
      <p v-else class="emptyText">{{ translate("暂无经营数据") }}</p>
    </template>

    <template v-else-if="activeTab === 'members'">
      <p class="memberNotice">{{ translate("新增员工请直接创建企业账号；如需将已有个人账号划入本企业，请联系平台管理员处理。") }}</p>
      <div class="memberToolbar">
        <el-input v-model="memberSearch" class="memberSearch" :prefixIcon="IconSearch" :maxlength="64" autocomplete="off" clearable :placeholder="translate('搜索成员账号')" :aria-label="translate('搜索成员账号')" />
        <div class="toolbarButtons">
          <el-button type="primary" :icon="IconUserPlus" :disabled="membersLoading || orgDisabled" @click="openCreate">{{ translate("新建员工并入企") }}</el-button>
        </div>
      </div>
      <el-alert v-if="membersError" :title="membersError" type="error" :closable="false" showIcon />
      <p v-if="membersData" class="memberSummary">{{ t`共 ${membersData.members.length} 位成员，其中 ${activeMemberCount} 位在本周期内活跃。` }}</p>
      <div v-loading="membersLoading" class="memberList" :aria-busy="membersLoading">
        <el-table :data="visibleMembers" rowKey="userId" :emptyText="memberSearch.trim() ? translate('没有匹配的成员') : translate('暂无企业成员')">
          <el-table-column :label="translate('账号名')" minWidth="160">
            <template #default="{ row }">
              <div class="memberIdentity">
                <strong class="memberName">{{ row.userName }}</strong>
                <el-tag v-if="row.userDisabled" type="info" size="small">{{ translate("已停用") }}</el-tag>
                <el-tag v-if="row.userId === myUserId" type="primary" size="small" effect="plain">{{ translate("本人") }}</el-tag>
              </div>
            </template>
          </el-table-column>
          <el-table-column :label="translate('角色')" width="110">
            <template #default="{ row }"><el-tag :type="roleTagType(row.role)" size="small">{{ roleLabel(row.role) }}</el-tag></template>
          </el-table-column>
          <el-table-column :label="translate('配额与已用')" minWidth="220">
            <template #default="{ row }">
              <div v-if="row.quota === null" class="quotaCell"><span class="unlimitedText">{{ translate("不限额") }}</span><span class="quotaMuted">{{ t`已用 ${pointsText(row.used)} ${unitName}` }}</span></div>
              <div v-else class="quotaCell">
                <div class="quotaTrack" role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="quotaPercent(row as OrgMember)" :aria-valuetext="quotaAriaText(row as OrgMember)">
                  <span class="quotaFill" :style="{ width: `${quotaPercent(row as OrgMember)}%` }" />
                </div>
                <span class="quotaMuted">{{ t`已用 ${pointsText(row.used)} / ${pointsText(row.quota)} ${unitName}` }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column :label="translate('预占中')" minWidth="120" align="right">
            <template #default="{ row }"><span class="numberText">{{ pointsText(row.reserved) }}</span></template>
          </el-table-column>
          <el-table-column :label="translate('操作')" minWidth="260" align="right">
            <template #default="{ row }">
              <div v-if="canManage(row as OrgMember)" class="rowActions">
                <el-button link type="primary" size="small" :disabled="membersLoading || orgDisabled" @click="openEdit(row as OrgMember)">{{ translate("编辑配额/角色") }}</el-button>
                <el-button link type="warning" size="small" :disabled="membersLoading || orgDisabled" @click="openReset(row as OrgMember)">{{ translate("重置密码") }}</el-button>
                <el-tooltip :content="removalHint(row as OrgMember)" :disabled="!removalBlocked(row as OrgMember)" placement="top">
                  <span class="removeWrapper">
                    <el-button link type="danger" size="small" :disabled="membersLoading || orgDisabled || removalBlocked(row as OrgMember)" @click="removeMember(row as OrgMember)">{{ translate("移出企业") }}</el-button>
                  </span>
                </el-tooltip>
              </div>
              <span v-else class="mutedText">—</span>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </template>

    <template v-else-if="activeTab === 'recharge'">
      <section class="poolGrid" :aria-label="translate('企业共享积分池')">
        <article class="poolCard primaryPool">
          <span class="poolLabel">{{ translate("当前可用积分") }}</span>
          <strong class="poolValue">{{ pointsText(poolWallet?.available ?? "0") }}<small>{{ unitName }}</small></strong>
        </article>
        <article class="poolCard">
          <span class="poolLabel">{{ translate("池总积分") }}</span>
          <strong class="poolValue">{{ pointsText(poolWallet?.balance ?? "0") }}<small>{{ unitName }}</small></strong>
        </article>
        <article class="poolCard">
          <span class="poolLabel">{{ translate("已预占积分") }}</span>
          <strong class="poolValue">{{ pointsText(poolWallet?.reserved ?? "0") }}<small>{{ unitName }}</small></strong>
        </article>
      </section>

      <section class="panel redeemPanel" aria-labelledby="orgRedeemTitle">
        <header class="panelHeader">
          <div>
            <h2 id="orgRedeemTitle">{{ translate("积分池充值（CDK 兑换）") }}</h2>
            <p>{{ translate("企业兑换码兑换后积分立即充入共享池，所有成员可共享使用。") }}</p>
          </div>
        </header>
        <div class="redeemRow">
          <el-input v-model="redeemCode" class="redeemInput" :maxlength="64" autocomplete="off" clearable dir="ltr" :placeholder="translate('HJTV-XXXX-XXXX-XXXX')" :disabled="redeemBusy || orgDisabled" @keyup.enter="redeem" />
          <el-button type="primary" class="redeemButton" :loading="redeemBusy" :disabled="redeemBusy || orgDisabled || !redeemCode.trim()" @click="redeem">{{ translate("立即兑换") }}</el-button>
        </div>
        <el-alert v-if="redeemError" :title="redeemError" type="error" :closable="false" showIcon />
        <el-alert v-if="redeemSuccess" :title="redeemSuccess" type="success" :closable="false" showIcon />
        <p class="redeemHint">{{ translate("支持渠道/平台发放的积分兑换码直接充入企业共享积分池；大额对公充值请联系平台客户经理。") }}</p>
      </section>
    </template>

    <template v-else>
      <div class="filterBar">
        <el-form class="filterForm" labelPosition="top" :disabled="ledgerLoading || exporting" @submit.prevent="submitLedger">
          <el-form-item class="selectField" :label="translate('类型')" for="orgLedgerKind">
            <el-select id="orgLedgerKind" v-model="ledgerKind">
              <el-option value="all" :label="translate('全部')" />
              <el-option value="credit" :label="translate('充值')" />
              <el-option value="model" :label="translate('消费')" />
            </el-select>
          </el-form-item>
          <el-form-item class="selectField" :label="translate('成员')" for="orgLedgerMember">
            <el-select id="orgLedgerMember" v-model="ledgerMemberId">
              <el-option value="" :label="translate('全部成员')" />
              <el-option v-for="member in membersData?.members ?? []" :key="member.userId" :value="member.userId" :label="member.userName" />
            </el-select>
          </el-form-item>
          <el-form-item class="searchField" :label="translate('项目名关键词')" for="orgLedgerProject">
            <el-input id="orgLedgerProject" v-model="ledgerProject" :maxlength="64" autocomplete="off" clearable :placeholder="translate('输入项目名称')" />
          </el-form-item>
          <el-form-item class="dateField" :label="translate('起止日期')" for="orgLedgerDateRange">
            <el-date-picker id="orgLedgerDateRange" v-model="ledgerRange" type="daterange" valueFormat="x" :rangeSeparator="translate('至')" :startPlaceholder="translate('开始日期')" :endPlaceholder="translate('结束日期')" unlinkPanels />
          </el-form-item>
          <div class="filterActions">
            <el-button nativeType="submit" :disabled="ledgerLoading || exporting">{{ translate("查询") }}</el-button>
            <el-button :icon="IconDownload" :loading="exporting" :disabled="ledgerLoading || exporting" @click="exportLedger">{{ translate("导出 CSV") }}</el-button>
          </div>
        </el-form>
      </div>

      <el-alert v-if="ledgerError" :title="ledgerError" type="error" :closable="false" showIcon />
      <div v-loading="ledgerLoading" class="ledgerList" :aria-busy="ledgerLoading">
        <el-table :data="ledgerItems" :emptyText="ledgerError ? translate('读取账单失败') : translate('暂无账单流水')">
          <el-table-column :label="translate('时间')" minWidth="160">
            <template #default="{ row }"><span class="timeText">{{ formatTime(row.createdAt) }}</span></template>
          </el-table-column>
          <el-table-column :label="translate('类型')" width="100">
            <template #default="{ row }"><el-tag :type="row.kind === 'credit' ? 'success' : 'info'" size="small">{{ row.kind === "credit" ? translate("充值") : translate("消费") }}</el-tag></template>
          </el-table-column>
          <el-table-column :label="translate('触发员工')" minWidth="130">
            <template #default="{ row }"><span class="memberText">{{ row.memberUserName || translate("—") }}</span></template>
          </el-table-column>
          <el-table-column :label="translate('所属项目')" minWidth="150">
            <template #default="{ row }"><span class="projectText">{{ row.projectName || translate("—") }}</span></template>
          </el-table-column>
          <el-table-column :label="translate('积分变动')" minWidth="160" align="right">
            <template #default="{ row }"><span class="amountText" :class="row.kind === 'credit' ? 'amountCredit' : 'amountDebit'">{{ ledgerAmount(row as PointsTransaction) }}</span></template>
          </el-table-column>
          <el-table-column :label="translate('状态')" width="100">
            <template #default="{ row }"><span class="mutedText">{{ statusLabel(row.status) }}</span></template>
          </el-table-column>
          <el-table-column :label="translate('说明')" minWidth="220">
            <template #default="{ row }"><span class="descriptionText">{{ row.label || row.note || translate("—") }}</span></template>
          </el-table-column>
        </el-table>
      </div>
      <el-pagination v-if="!ledgerError" class="listPagination" :currentPage="ledgerPage" :pageSize="ledgerPageSize" :pageSizes="[10, 20, 50]" :total="ledgerTotal" :disabled="ledgerLoading || exporting" :pagerCount="5" layout="total, sizes, prev, pager, next" @update:currentPage="changeLedgerPage" @update:pageSize="changeLedgerPageSize" />
    </template>

    <el-dialog v-model="createVisible" :title="translate('新建员工并入企')" width="min(480px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!creating" :closeOnPressEscape="!creating" :showClose="!creating" @closed="resetCreateForm">
      <el-form class="dialogForm" labelPosition="top" :disabled="creating || orgDisabled" @submit.prevent="submitCreate">
        <el-form-item :label="translate('员工账号')" for="orgCreateUserName" required>
          <el-input id="orgCreateUserName" v-model="createForm.userName" autocomplete="off" :maxlength="64" />
        </el-form-item>
        <el-form-item :label="translate('初始密码')" for="orgCreatePassword" required>
          <el-input id="orgCreatePassword" v-model="createForm.password" type="password" showPassword autocomplete="new-password" :minlength="8" :maxlength="128" />
        </el-form-item>
        <el-form-item :label="translate('角色')">
          <el-select id="orgCreateRole" v-model="createForm.role">
            <el-option value="member" :label="translate('成员')" />
            <el-option value="admin" :label="translate('企业管理员')" />
          </el-select>
        </el-form-item>
        <el-form-item :label="translate('积分配额')">
          <div class="quotaEditor">
            <el-switch v-model="createForm.limited" :activeText="translate('限额')" :inactiveText="translate('不限额')" inlinePrompt />
            <el-input v-if="createForm.limited" v-model="createForm.quota" inputmode="decimal" :maxlength="18" autocomplete="off" :placeholder="translate('配额数')" />
          </div>
        </el-form-item>
        <el-alert v-if="createError" :title="createError" type="error" :closable="false" showIcon />
        <el-button class="dialogSubmit" type="primary" nativeType="submit" :loading="creating" :disabled="creating || orgDisabled">{{ translate("创建并加入企业") }}</el-button>
      </el-form>
    </el-dialog>

    <el-dialog v-model="memberVisible" :title="translate('编辑成员')" width="min(480px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!memberSaving" :closeOnPressEscape="!memberSaving" :showClose="!memberSaving" @closed="resetMemberForm">
      <el-form class="dialogForm" labelPosition="top" :disabled="memberSaving || orgDisabled" @submit.prevent="submitMember">
        <el-form-item :label="translate('员工账号')" for="orgMemberUserName" required>
          <el-input id="orgMemberUserName" :modelValue="editingMember?.userName ?? ''" disabled />
        </el-form-item>
        <el-form-item :label="translate('角色')" for="orgMemberRole">
          <el-select id="orgMemberRole" v-model="memberForm.role">
            <el-option value="member" :label="translate('成员')" />
            <el-option value="admin" :label="translate('企业管理员')" />
          </el-select>
        </el-form-item>
        <el-form-item :label="translate('积分配额')">
          <div class="quotaEditor">
            <el-switch v-model="memberForm.limited" :activeText="translate('限额')" :inactiveText="translate('不限额')" inlinePrompt />
            <el-input v-if="memberForm.limited" v-model="memberForm.quota" inputmode="decimal" :maxlength="18" autocomplete="off" :placeholder="translate('配额数')" />
          </div>
        </el-form-item>
        <el-alert v-if="memberError" :title="memberError" type="error" :closable="false" showIcon />
        <el-button class="dialogSubmit" type="primary" nativeType="submit" :loading="memberSaving" :disabled="memberSaving || orgDisabled">{{ translate("保存成员设置") }}</el-button>
      </el-form>
    </el-dialog>

    <el-dialog v-model="resetVisible" :title="translate('重置成员密码')" width="min(420px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!resetting" :closeOnPressEscape="!resetting" :showClose="!resetting" @closed="resetPasswordForm">
      <el-form class="dialogForm" labelPosition="top" :disabled="resetting || orgDisabled" @submit.prevent="submitReset">
        <p class="resetTarget">{{ t`为“${resetTarget?.userName ?? ""}”设置新的登录密码。` }}</p>
        <el-form-item :label="translate('新密码')" for="orgResetPassword" required>
          <el-input id="orgResetPassword" v-model="resetForm.password" type="password" showPassword autocomplete="new-password" :minlength="8" :maxlength="128" />
        </el-form-item>
        <el-form-item :label="translate('确认新密码')" for="orgResetPasswordConfirm" required>
          <el-input id="orgResetPasswordConfirm" v-model="resetForm.confirm" type="password" showPassword autocomplete="new-password" :minlength="8" :maxlength="128" />
        </el-form-item>
        <el-alert v-if="resetError" :title="resetError" type="error" :closable="false" showIcon />
        <el-button class="dialogSubmit" type="primary" nativeType="submit" :loading="resetting" :disabled="resetting || orgDisabled">{{ translate("确认重置") }}</el-button>
      </el-form>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { locale, t, translate } from "@toonflow/i18n/vue";
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue";
import { IconBuildingSkyscraper, IconChartBar, IconChevronRight, IconCoins, IconDownload, IconLock, IconRefresh, IconRocket, IconSearch, IconUserPlus, IconWallet } from "@tabler/icons-vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { decimalToMicros, formatPointsDisplay } from "@toonflow/multi-tenant-user-web/points";
import type { PointsTransaction, UserSession } from "@toonflow/multi-tenant-user-web/types";
import http from "@/lib/http";
import { currentUser } from "@/stores/multiTenant";

type OrgRole = "owner" | "admin" | "member";
type OrgIdentity = { id: string; name: string; code: string; disabled: boolean };
type OrgWallet = { currency: string; balance: string; reserved: string; available: string };
type OrgTrendPoint = { date: string; consumedPoints: string; rechargedPoints: string };
type OrgOverview = {
  organization: OrgIdentity;
  poolWallet: OrgWallet;
  memberCount: number;
  activeMemberCount: number;
  periodDays: number;
  consumedPoints: string;
  rechargedPoints: string;
  dailyTrend: OrgTrendPoint[];
  memberRanking: Array<{ userId: string; userName: string; role: OrgRole; consumedPoints: string; callCount: number }>;
  topProjects: Array<{ projectName: string; consumedPoints: string; callCount: number }>;
};
type OrgMember = {
  userId: string;
  userName: string;
  userDisabled?: boolean;
  role: OrgRole;
  quota: string | null;
  used: string;
  reserved: string;
  remainingQuota: string | null;
  createdAt: number;
};
type OrgMembersResponse = { organization: OrgIdentity; poolWallet: OrgWallet; unitName?: string; members: OrgMember[] };
type OrgRedeemResult = { pointsMicros?: number; points: string; unitName: string; batchName?: string; poolWallet: Pick<OrgWallet, "balance" | "reserved" | "available"> };
type OrgLedgerPage = { list: PointsTransaction[]; total: number; page: number; limit: number };
type OrgTab = "overview" | "members" | "recharge" | "ledger";
type LedgerKind = "all" | "credit" | "model";
type MemberForm = { role: "admin" | "member"; limited: boolean; quota: string };
type CreateForm = MemberForm & { userName: string; password: string };

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true });
const myUserId = computed(() => currentUser.value?.id ?? "");
const activeTab = ref<OrgTab>("overview");
const days = ref<7 | 30 | 90>(30);
const overview = ref<OrgOverview | null>(null);
const overviewLoading = ref(false);
const overviewError = ref("");
const overviewLoaded = ref(false);
const membersData = ref<OrgMembersResponse | null>(null);
const membersLoading = ref(false);
const membersError = ref("");
const membersLoaded = ref(false);
const memberSearch = ref("");
const myRole = computed<OrgRole>(() => currentUser.value?.organization?.role
  ?? membersData.value?.members.find(member => member.userId === myUserId.value)?.role
  ?? "member");
const redeemCode = ref("");
const redeemBusy = ref(false);
const redeemError = ref("");
const redeemSuccess = ref("");
const ledgerKind = ref<LedgerKind>("all");
const ledgerMemberId = ref("");
const ledgerProject = ref("");
const ledgerRange = ref<string[]>([]);
const appliedKind = ref<LedgerKind>("all");
const appliedMemberId = ref("");
const appliedProject = ref("");
const appliedRange = ref<string[]>([]);
const ledgerItems = ref<PointsTransaction[]>([]);
const ledgerTotal = ref(0);
const ledgerPage = ref(1);
const ledgerPageSize = ref(20);
const ledgerLoading = ref(false);
const ledgerError = ref("");
const ledgerLoaded = ref(false);
const exporting = ref(false);
const createVisible = ref(false);
const createError = ref("");
const creating = ref(false);
const createForm = reactive<CreateForm>({ userName: "", password: "", role: "member", limited: false, quota: "" });
const memberVisible = ref(false);
const editingMember = ref<OrgMember | null>(null);
const memberError = ref("");
const memberSaving = ref(false);
const memberForm = reactive<MemberForm>({ role: "member", limited: false, quota: "" });
const resetVisible = ref(false);
const resetTarget = ref<OrgMember | null>(null);
const resetError = ref("");
const resetting = ref(false);
const resetForm = reactive({ password: "", confirm: "" });

const tabs = computed<Array<{ value: OrgTab; label: string }>>(() => [
  { value: "overview", label: translate("经营总览") },
  { value: "members", label: translate("成员与配额") },
  { value: "recharge", label: translate("积分池充值") },
  { value: "ledger", label: translate("企业财务对账") },
]);
const rangeOptions = computed<Array<{ value: 7 | 30 | 90; label: string }>>(() => [
  { value: 7, label: t`7天` },
  { value: 30, label: t`30天` },
  { value: 90, label: t`90天` },
]);
const organization = computed(() => overview.value?.organization ?? membersData.value?.organization ?? null);
const orgDisabled = computed(() => organization.value?.disabled === true);
const poolWallet = computed<OrgWallet | null>(() => overview.value?.poolWallet ?? membersData.value?.poolWallet ?? null);
const unitName = computed(() => membersData.value?.unitName?.trim() || translate("积分"));
const periodHint = computed(() => t`近 ${days.value} 天累计`);
const trendHint = computed(() => t`近 ${days.value} 天每日消耗积分`);
const activeMemberCount = computed(() => overview.value?.activeMemberCount ?? 0);
// 新开通企业尚无成员或本周期零消耗时，展示开箱引导，帮助管理员按步骤完成初始化。
const showSetupGuide = computed(() => {
  const data = overview.value;
  if (!data || data.organization.disabled) return false;
  return data.memberCount === 0 || micros(data.consumedPoints) === 0n;
});
const visibleMembers = computed(() => {
  const keyword = memberSearch.value.trim().toLowerCase();
  const members = membersData.value?.members ?? [];
  return keyword ? members.filter(member => member.userName.toLowerCase().includes(keyword)) : members;
});
const trendPoints = computed(() => {
  const points = overview.value?.dailyTrend ?? [];
  let max = 0n;
  for (const point of points) {
    const value = micros(point.consumedPoints);
    if (value > max) max = value;
  }
  return points.map(point => {
    const consumed = micros(point.consumedPoints);
    const consumedLabel = `${pointsText(point.consumedPoints)} ${unitName.value}`;
    const rechargedLabel = `${pointsText(point.rechargedPoints)} ${unitName.value}`;
    return {
      date: point.date,
      label: point.date.length >= 10 ? point.date.slice(5) : point.date,
      consumedLabel,
      rechargedLabel,
      height: max <= 0n ? "0%" : `${Math.max(2, Number(consumed * 1000n / max) / 10)}%`,
      aria: t`${point.date}：消耗 ${consumedLabel}，充值 ${rechargedLabel}`,
    };
  });
});

const lifetime = new AbortController();
let overviewController: AbortController | undefined;
let membersController: AbortController | undefined;
let ledgerController: AbortController | undefined;
let redeemController: AbortController | undefined;
let createController: AbortController | undefined;
let memberController: AbortController | undefined;
let resetController: AbortController | undefined;
let disposed = false;
let confirming = false;

function micros(value: string) {
  try { return decimalToMicros(value || "0"); }
  catch { return 0n; }
}
function pointsText(value: string) {
  try { return formatPointsDisplay(value || "0", 2); }
  catch { return value || "0"; }
}
function numberText(value: number) {
  return Number.isFinite(value) ? new Intl.NumberFormat(locale.value).format(value) : "0";
}
function formatTime(value: number) {
  const date = new Date(value);
  return value > 0 && Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(locale.value, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date)
    : translate("未记录");
}
function roleLabel(role: OrgRole) {
  if (role === "owner") return translate("企业负责人");
  return role === "admin" ? translate("企业管理员") : translate("成员");
}
function roleTagType(role: OrgRole): "warning" | "primary" | "info" {
  if (role === "owner") return "warning";
  return role === "admin" ? "primary" : "info";
}
function statusLabel(status: PointsTransaction["status"]) {
  if (status === "reserved") return translate("待结算");
  return status === "released" ? translate("已释放") : translate("已结算");
}
function ledgerAmount(transaction: PointsTransaction) {
  if (transaction.currency !== "POINTS") {
    const prefix = transaction.kind === "credit" ? "+" : "-";
    return `${prefix}${transaction.amount} ${transaction.currency}`;
  }
  if (transaction.status === "reserved") return t`预占 ${pointsText(transaction.reservedAmount ?? transaction.amount)} ${unitName.value}`;
  if (transaction.status === "released") return `${pointsText("0")} ${unitName.value}`;
  const zero = micros(transaction.amount) === 0n;
  return `${transaction.kind === "credit" ? "+" : zero ? "" : "-"}${pointsText(transaction.amount)} ${unitName.value}`;
}
function quotaPercent(member: OrgMember) {
  if (member.quota === null) return 0;
  const total = micros(member.quota);
  if (total <= 0n) return 0;
  const used = micros(member.used);
  const clamped = used < 0n ? 0n : used > total ? total : used;
  return Number((clamped * 1000n + total / 2n) / total) / 10;
}
function quotaAriaText(member: OrgMember) {
  return t`已用 ${pointsText(member.used)}，总配额 ${pointsText(member.quota ?? "0")} ${unitName.value}`;
}
function canManage(member: OrgMember) {
  if (member.role === "owner" || member.userDisabled) return false;
  if (myRole.value === "owner") return true;
  return myRole.value === "admin" && member.role !== "admin";
}
function removalBlocked(member: OrgMember) {
  return !canManage(member) || member.userId === myUserId.value || micros(member.reserved) > 0n;
}
function removalHint(member: OrgMember) {
  if (member.role === "owner") return translate("企业负责人不可移出");
  if (member.userDisabled) return translate("已停用的成员不可操作");
  if (!canManage(member)) return translate("企业管理员无法管理其他企业管理员");
  if (member.userId === myUserId.value) return translate("不能移出当前登录账号");
  return translate("该成员有在途预占，暂不能移出企业");
}
function showError(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}
function statusOf(cause: unknown) {
  return (cause as { status?: number } | null)?.status;
}
function hasOrgAdminRole(user: UserSession["user"]) {
  return user?.role === "user" && (user.organization?.role === "owner" || user.organization?.role === "admin");
}
function expireSession() {
  if (sessionExpired) return;
  sessionExpired = true;
  currentUser.value = null;
  ElMessage.warning(translate("登录状态已过期，请重新登录"));
  window.setTimeout(() => window.location.reload(), 800);
}
let sessionExpired = false;
let sessionSync: Promise<boolean> | undefined;
// 返回同步后当前账号是否仍有企业管理权限；失去权限时由首页 watch 切回首页。
function syncSession(): Promise<boolean> {
  if (sessionSync) return sessionSync;
  sessionSync = (async () => {
    try {
      const result = await http<UserSession>({ method: "GET", url: "/api/multiTenant/user/session", signal: lifetime.signal });
      if (lifetime.signal.aborted) return true;
      currentUser.value = result.user;
      return hasOrgAdminRole(result.user);
    } catch (cause) {
      if (statusOf(cause) === 401) expireSession();
      return true;
    } finally {
      sessionSync = undefined;
    }
  })();
  return sessionSync;
}
// 401 统一走重新登录；读接口 403 时同步最新会话权限。返回 true 表示已处理，不需要再展示错误。
async function handleSessionFailure(cause: unknown) {
  const status = statusOf(cause);
  if (status === 401) {
    expireSession();
    return true;
  }
  if (status !== 403) return false;
  return !await syncSession();
}

async function loadOverview() {
  if (disposed) return;
  overviewController?.abort();
  const request = new AbortController();
  overviewController = request;
  overviewLoading.value = true;
  overviewError.value = "";
  try {
    const result = await http<OrgOverview>({ method: "GET", url: "/api/multiTenant/org/overview", params: { days: days.value }, signal: request.signal });
    if (disposed || request.signal.aborted || overviewController !== request) return;
    overview.value = result;
    overviewLoaded.value = true;
  } catch (cause) {
    if (disposed || request.signal.aborted || overviewController !== request) return;
    if (await handleSessionFailure(cause)) return;
    overviewError.value = showError(cause, translate("读取经营总览失败，请重试"));
  } finally {
    if (overviewController === request) { overviewController = undefined; overviewLoading.value = false; }
  }
}

async function loadMembers() {
  if (disposed) return;
  membersController?.abort();
  const request = new AbortController();
  membersController = request;
  membersLoading.value = true;
  membersError.value = "";
  try {
    const result = await http<OrgMembersResponse>({ method: "GET", url: "/api/multiTenant/org/members", signal: request.signal });
    if (disposed || request.signal.aborted || membersController !== request) return;
    membersData.value = result;
    membersLoaded.value = true;
  } catch (cause) {
    if (disposed || request.signal.aborted || membersController !== request) return;
    if (await handleSessionFailure(cause)) return;
    membersError.value = showError(cause, translate("读取企业成员失败，请重试"));
  } finally {
    if (membersController === request) { membersController = undefined; membersLoading.value = false; }
  }
}

function rangeParams() {
  const range = appliedRange.value;
  if (!Array.isArray(range) || range.length !== 2) return {};
  const start = Number(range[0]);
  const end = Number(range[1]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0 || end <= 0) return {};
  // 结束日补齐到本地当天 23:59:59.999，避免漏掉结束当天的流水。
  return { startAt: Math.trunc(start), endAt: new Date(end).setHours(23, 59, 59, 999) };
}
function ledgerParams(withPaging: boolean) {
  const params: Record<string, string | number | boolean> = {};
  if (appliedKind.value !== "all") params.kind = appliedKind.value;
  if (appliedMemberId.value) params.memberUserId = appliedMemberId.value;
  if (appliedProject.value) params.projectName = appliedProject.value;
  Object.assign(params, rangeParams());
  if (withPaging) { params.page = ledgerPage.value; params.limit = ledgerPageSize.value; }
  return params;
}

async function loadLedger() {
  if (disposed) return;
  ledgerController?.abort();
  const request = new AbortController();
  ledgerController = request;
  ledgerLoading.value = true;
  ledgerError.value = "";
  try {
    const result = await http<OrgLedgerPage>({ method: "GET", url: "/api/multiTenant/org/ledger", params: ledgerParams(true), signal: request.signal });
    if (disposed || request.signal.aborted || ledgerController !== request) return;
    ledgerItems.value = result.list;
    ledgerTotal.value = result.total;
    ledgerLoaded.value = true;
  } catch (cause) {
    if (disposed || request.signal.aborted || ledgerController !== request) return;
    if (await handleSessionFailure(cause)) return;
    ledgerError.value = showError(cause, translate("读取账单流水失败，请重试"));
  } finally {
    if (ledgerController === request) { ledgerController = undefined; ledgerLoading.value = false; }
  }
}

function refreshCurrent() {
  if (activeTab.value === "overview" || activeTab.value === "recharge") void loadOverview();
  else if (activeTab.value === "members") void loadMembers();
  else { void loadMembers(); void loadLedger(); }
}

function switchTab(tab: OrgTab) {
  if (activeTab.value === tab) return;
  activeTab.value = tab;
  if (tab === "overview" || tab === "recharge") { if (!overviewLoaded.value) void loadOverview(); }
  if (tab === "members") { if (!membersLoaded.value) void loadMembers(); }
  if (tab === "ledger") {
    if (!membersLoaded.value) void loadMembers();
    if (!ledgerLoaded.value) void loadLedger();
  }
}

function changeDays(value: 7 | 30 | 90) {
  if (days.value === value || overviewLoading.value) return;
  days.value = value;
  void loadOverview();
}

function submitLedger() {
  if (ledgerLoading.value || exporting.value) return;
  appliedKind.value = ledgerKind.value;
  appliedMemberId.value = ledgerMemberId.value;
  appliedProject.value = ledgerProject.value.trim();
  appliedRange.value = Array.isArray(ledgerRange.value) ? [...ledgerRange.value] : [];
  ledgerPage.value = 1;
  void loadLedger();
}
function changeLedgerPage(value: number) {
  if (ledgerLoading.value) return;
  ledgerPage.value = value;
  void loadLedger();
}
function changeLedgerPageSize(value: number) {
  if (ledgerLoading.value) return;
  ledgerPageSize.value = value;
  ledgerPage.value = 1;
  void loadLedger();
}

function exportFilename(response: Response) {
  const disposition = response.headers.get("Content-Disposition") || "";
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (utf8?.[1]) { try { return decodeURIComponent(utf8[1]); } catch { return utf8[1]; } }
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return plain?.[1] || `org-ledger-${Date.now()}.csv`;
}
async function exportLedger() {
  if (exporting.value || ledgerLoading.value) return;
  exporting.value = true;
  ledgerError.value = "";
  try {
    const params = new URLSearchParams();
    Object.entries(ledgerParams(false)).forEach(([key, value]) => params.set(key, String(value)));
    const query = params.toString();
    const response = await fetch(`/api/multiTenant/org/export${query ? `?${query}` : ""}`, {
      method: "GET",
      credentials: "include",
      headers: { "x-toonflow-workspace": "1" },
      signal: lifetime.signal,
    });
    if (response.status === 401) { expireSession(); return; }
    if (response.status === 403) {
      const stillAdmin = await syncSession();
      if (stillAdmin && !lifetime.signal.aborted) ledgerError.value = translate("当前账号无权访问企业数据");
      return;
    }
    if (!response.ok) {
      let message = translate("导出 CSV 失败，请重试");
      try {
        const body = await response.json() as { message?: unknown };
        if (typeof body?.message === "string" && body.message) message = body.message;
      } catch { /* 非 JSON 错误响应，使用默认提示 */ }
      throw new Error(message);
    }
    const blob = await response.blob();
    if (lifetime.signal.aborted) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFilename(response);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    ElMessage.success(translate("账单已导出"));
  } catch (cause) {
    if (lifetime.signal.aborted) return;
    ledgerError.value = showError(cause, translate("导出 CSV 失败，请重试"));
  } finally { exporting.value = false; }
}

async function redeem() {
  if (redeemBusy.value || orgDisabled.value) return;
  const code = redeemCode.value.trim().toUpperCase();
  if (!code) { redeemError.value = translate("请输入兑换码"); return; }
  redeemController?.abort();
  const request = new AbortController();
  redeemController = request;
  redeemBusy.value = true;
  redeemError.value = "";
  redeemSuccess.value = "";
  try {
    const result = await http<OrgRedeemResult>({ method: "POST", url: "/api/multiTenant/org/redeemCode", data: { code }, signal: request.signal });
    if (disposed || request.signal.aborted || redeemController !== request) return;
    redeemCode.value = "";
    redeemSuccess.value = t`兑换成功，已充入企业积分池 +${pointsText(result.points)} ${result.unitName || unitName.value}`;
    if (overview.value) overview.value.poolWallet = { ...overview.value.poolWallet, ...result.poolWallet };
    if (membersData.value) membersData.value.poolWallet = { ...membersData.value.poolWallet, ...result.poolWallet };
    window.dispatchEvent(new CustomEvent("toonflow:balance-updated"));
    void loadOverview();
    if (ledgerLoaded.value) { ledgerPage.value = 1; void loadLedger(); }
  } catch (cause) {
    if (disposed || request.signal.aborted || redeemController !== request) return;
    if (statusOf(cause) === 401) { expireSession(); return; }
    redeemError.value = showError(cause, translate("兑换失败，请稍后重试"));
  } finally {
    if (redeemController === request) { redeemController = undefined; redeemBusy.value = false; }
  }
}

function validQuota(limited: boolean, value: string) {
  if (!limited) return { ok: true as const, quota: null as string | null };
  const text = value.trim();
  if (!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,6})?$/.test(text) || micros(text) <= 0n) return { ok: false as const, quota: null };
  return { ok: true as const, quota: text };
}
function validAccount(value: string) {
  const name = value.trim();
  return !!name && name.length <= 64 && !/[\s\u0000-\u001f\u007f]/.test(name);
}

function openCreate() {
  if (orgDisabled.value) return;
  resetCreateForm();
  createVisible.value = true;
}
function resetCreateForm() {
  createController?.abort();
  createController = undefined;
  creating.value = false;
  createError.value = "";
  Object.assign(createForm, { userName: "", password: "", role: "member", limited: false, quota: "" });
}
async function submitCreate() {
  if (creating.value || orgDisabled.value) return;
  createError.value = "";
  if (!validAccount(createForm.userName)) { createError.value = translate("账号长度应为 1 到 64 个字符，且不能包含空白或控制字符"); return; }
  if (createForm.password.length < 8 || createForm.password.length > 128) { createError.value = translate("密码长度应为 8 到 128 个字符"); return; }
  const quota = validQuota(createForm.limited, createForm.quota);
  if (!quota.ok) { createError.value = translate("配额必须为大于 0 的金额"); return; }
  createController?.abort();
  const request = new AbortController();
  createController = request;
  creating.value = true;
  try {
    await http({ method: "POST", url: "/api/multiTenant/org/members/create", data: { userName: createForm.userName.trim(), password: createForm.password, role: createForm.role, quota: quota.quota }, signal: request.signal });
    if (disposed || request.signal.aborted || createController !== request) return;
    ElMessage.success(translate("员工已创建并加入企业"));
    createVisible.value = false;
    void loadMembers();
    void loadOverview();
  } catch (cause) {
    if (disposed || request.signal.aborted || createController !== request) return;
    if (statusOf(cause) === 401) { expireSession(); return; }
    createError.value = showError(cause, translate("创建员工失败，请重试"));
  } finally {
    if (createController === request) { createController = undefined; creating.value = false; }
  }
}

function openEdit(member: OrgMember) {
  if (orgDisabled.value || !canManage(member)) return;
  resetMemberForm();
  editingMember.value = member;
  memberForm.role = member.role === "admin" ? "admin" : "member";
  memberForm.limited = member.quota !== null;
  memberForm.quota = member.quota ?? "";
  memberVisible.value = true;
}
function resetMemberForm() {
  memberController?.abort();
  memberController = undefined;
  memberSaving.value = false;
  memberError.value = "";
  editingMember.value = null;
  Object.assign(memberForm, { role: "member", limited: false, quota: "" });
}
async function submitMember() {
  const editing = editingMember.value;
  if (memberSaving.value || orgDisabled.value || !editing) return;
  memberError.value = "";
  const quota = validQuota(memberForm.limited, memberForm.quota);
  if (!quota.ok) { memberError.value = translate("配额必须为大于 0 的金额"); return; }
  memberController?.abort();
  const request = new AbortController();
  memberController = request;
  memberSaving.value = true;
  try {
    await http({ method: "POST", url: "/api/multiTenant/org/members/save", data: { userId: editing.userId, role: memberForm.role, quota: quota.quota }, signal: request.signal });
    if (disposed || request.signal.aborted || memberController !== request) return;
    ElMessage.success(translate("成员设置已保存"));
    memberVisible.value = false;
    void loadMembers();
    void loadOverview();
  } catch (cause) {
    if (disposed || request.signal.aborted || memberController !== request) return;
    if (statusOf(cause) === 401) { expireSession(); return; }
    memberError.value = showError(cause, translate("保存成员失败，请重试"));
  } finally {
    if (memberController === request) { memberController = undefined; memberSaving.value = false; }
  }
}

async function removeMember(member: OrgMember) {
  if (orgDisabled.value || removalBlocked(member) || membersLoading.value) return;
  confirming = true;
  try {
    await ElMessageBox.confirm(t`确定将“${member.userName}”移出企业？移出后该账号将无法使用企业共享积分池。`, translate("移出企业"), {
      type: "warning",
      confirmButtonText: translate("确认移出"),
      cancelButtonText: translate("取消"),
    });
  } catch {
    return;
  } finally {
    confirming = false;
  }
  if (disposed) return;
  membersLoading.value = true;
  membersError.value = "";
  try {
    await http({ method: "POST", url: "/api/multiTenant/org/members/remove", data: { userId: member.userId }, signal: lifetime.signal });
    if (disposed || lifetime.signal.aborted) return;
    ElMessage.success(translate("成员已移出企业"));
    await loadMembers();
    void loadOverview();
  } catch (cause) {
    if (disposed || lifetime.signal.aborted) return;
    if (statusOf(cause) === 401) { expireSession(); return; }
    membersError.value = showError(cause, translate("移出成员失败，请重试"));
  } finally {
    if (!disposed) membersLoading.value = false;
  }
}

function openReset(member: OrgMember) {
  if (orgDisabled.value || !canManage(member)) return;
  resetPasswordForm();
  resetTarget.value = member;
  resetVisible.value = true;
}
function resetPasswordForm() {
  resetController?.abort();
  resetController = undefined;
  resetting.value = false;
  resetError.value = "";
  resetTarget.value = null;
  Object.assign(resetForm, { password: "", confirm: "" });
}
async function submitReset() {
  if (resetting.value || orgDisabled.value || !resetTarget.value) return;
  resetError.value = "";
  if (resetForm.password.length < 8 || resetForm.password.length > 128) { resetError.value = translate("密码长度应为 8 到 128 个字符"); return; }
  if (resetForm.password !== resetForm.confirm) { resetError.value = translate("两次输入的密码不一致"); return; }
  resetController?.abort();
  const request = new AbortController();
  resetController = request;
  resetting.value = true;
  try {
    await http({ method: "POST", url: "/api/multiTenant/org/members/resetPassword", data: { userId: resetTarget.value.userId, password: resetForm.password }, signal: request.signal });
    if (disposed || request.signal.aborted || resetController !== request) return;
    ElMessage.success(translate("成员密码已重置"));
    resetVisible.value = false;
    resetPasswordForm();
  } catch (cause) {
    if (disposed || request.signal.aborted || resetController !== request) return;
    if (statusOf(cause) === 401) { expireSession(); return; }
    resetError.value = showError(cause, translate("重置密码失败，请重试"));
  } finally {
    if (resetController === request) { resetController = undefined; resetting.value = false; }
  }
}

watch(redeemCode, () => { redeemError.value = ""; });

watch(() => props.active, active => {
  if (!active || disposed) return;
  if (!overviewLoaded.value) void loadOverview();
  if (!membersLoaded.value) void loadMembers();
  if (activeTab.value === "ledger" && !ledgerLoaded.value) void loadLedger();
}, { immediate: true });

onBeforeUnmount(() => {
  disposed = true;
  lifetime.abort();
  overviewController?.abort();
  membersController?.abort();
  ledgerController?.abort();
  redeemController?.abort();
  createController?.abort();
  memberController?.abort();
  resetController?.abort();
  if (confirming) ElMessageBox.close();
});
</script>

<style lang="scss" scoped>
.orgAdminPage {
  display: grid;
  gap: 24px;
  width: 100%;
  max-width: 1280px;
  min-width: 0;
  margin-inline: auto;
  color: var(--el-text-color-primary);

  :deep(.el-button + .el-button) { margin-left: 0; }

  .orgBanner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 16px 24px;
    padding: 24px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: linear-gradient(135deg, color-mix(in srgb, var(--el-color-primary-light-9) 82%, var(--el-bg-color)), var(--el-bg-color));
    box-sizing: border-box;

    &.disabled { background: var(--el-fill-color-light); }

    .bannerIdentity { display: flex; align-items: center; gap: 14px; min-width: 0; }
    .bannerIcon {
      display: inline-grid;
      place-items: center;
      flex-shrink: 0;
      width: 46px;
      height: 46px;
      border-radius: 13px;
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
    }
    .bannerText { display: grid; gap: 6px; min-width: 0; }
    h1 { margin: 0; font-size: 22px; font-weight: 600; line-height: 1.35; letter-spacing: 0; overflow-wrap: anywhere; }
    .bannerMeta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
    .orgCode { color: var(--el-text-color-secondary); font-family: var(--el-font-family-monospace, ui-monospace, monospace); font-size: 12px; letter-spacing: 0.02em; }
    .bannerActions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 10px 16px; min-width: 0; }
    .disabledHint { max-width: 340px; color: var(--el-color-warning-dark-2); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
    .el-button { min-height: 36px; margin: 0; }
  }

  .tabBar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 4px;
    border: 1px solid var(--el-border-color-light);
    border-radius: var(--el-border-radius-round);
    background: var(--el-fill-color-light);
    box-sizing: border-box;

    .tabButton {
      flex: 1 1 auto;
      min-height: 38px;
      padding: 7px 18px;
      border: 0;
      border-radius: var(--el-border-radius-round);
      background: transparent;
      color: var(--el-text-color-regular);
      font: inherit;
      font-size: 14px;
      line-height: 1.5;
      white-space: nowrap;
      cursor: pointer;

      &:hover { color: var(--el-text-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
      &.active { background: var(--el-bg-color); color: var(--el-color-primary); font-weight: 600; box-shadow: var(--el-box-shadow-lighter); }
    }
  }

  .pageSkeleton { padding: 20px 0; }

  .setupGuide {
    display: grid;
    gap: 18px;
    padding: 24px;
    border: 1px solid var(--el-color-primary-light-7);
    border-radius: 16px;
    background: color-mix(in srgb, var(--el-color-primary-light-9) 60%, var(--el-bg-color));
    box-sizing: border-box;

    .setupIntro {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      min-width: 0;

      h2 { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.5; }
      p { margin: 4px 0 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
    }
    .setupIcon {
      display: inline-grid;
      place-items: center;
      flex-shrink: 0;
      width: 38px;
      height: 38px;
      border-radius: 11px;
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
    }
    .setupSteps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 0; padding: 0; list-style: none; }
    .setupStep {
      display: flex;
      align-items: center;
      width: 100%;
      gap: 12px;
      padding: 14px;
      border: 1px solid var(--el-border-color-light);
      border-radius: 10px;
      background: var(--el-bg-color);
      color: var(--el-text-color-primary);
      font: inherit;
      text-align: start;
      cursor: pointer;
      transition: border-color 0.18s, background-color 0.18s;
      box-sizing: border-box;

      &:hover { border-color: var(--el-color-primary-light-5); background: var(--el-bg-color-overlay); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
      > svg { flex-shrink: 0; color: var(--el-text-color-secondary); }
      @media (prefers-reduced-motion: reduce) { transition: none; }
    }
    .stepIndex {
      display: inline-grid;
      place-items: center;
      flex-shrink: 0;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
      font-size: 12px;
      font-weight: 600;
    }
    .stepBody {
      display: grid;
      flex: 1;
      min-width: 0;
      gap: 2px;

      strong { font-size: 13px; font-weight: 600; line-height: 1.5; overflow-wrap: anywhere; }
      span { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
    }
  }

  .kpiGrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; min-width: 0; }
  .kpiCard {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    padding: 22px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;

    .kpiHeader { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .kpiIcon {
      display: inline-grid;
      place-items: center;
      flex-shrink: 0;
      width: 32px;
      height: 32px;
      border-radius: 10px;

      &.availableIcon { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
      &.reservedIcon { background: var(--el-color-info-light-9); color: var(--el-color-info); }
      &.consumedIcon { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
      &.rechargedIcon { background: var(--el-color-success-light-9); color: var(--el-color-success); }
    }
    .kpiLabel { min-width: 0; color: var(--el-text-color-regular); font-size: 13px; font-weight: 500; line-height: 1.5; overflow-wrap: anywhere; }
    .kpiValue {
      font-size: 24px;
      font-weight: 600;
      line-height: 1.3;
      font-variant-numeric: tabular-nums;
      overflow-wrap: anywhere;

      small { margin-inline-start: 6px; color: var(--el-text-color-secondary); font-size: 12px; font-weight: 500; }
    }
    .kpiHint { margin-top: auto; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
  }

  .panel {
    min-width: 0;
    padding: 24px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;
  }
  .panelHeader {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px 20px;
    margin-bottom: 18px;

    h2 { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.5; }
    p { margin: 6px 0 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
  }

  .rangeSwitch {
    display: inline-flex;
    flex-shrink: 0;
    gap: 2px;
    padding: 3px;
    border-radius: var(--el-border-radius-round);
    background: var(--el-fill-color);

    .rangeButton {
      min-height: 30px;
      padding: 4px 12px;
      border: 0;
      border-radius: var(--el-border-radius-round);
      background: transparent;
      color: var(--el-text-color-regular);
      font: inherit;
      font-size: 12px;
      cursor: pointer;

      &:hover:not(:disabled) { color: var(--el-text-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
      &.active { background: var(--el-bg-color); color: var(--el-color-primary); font-weight: 600; box-shadow: var(--el-box-shadow-lighter); }
      &:disabled { cursor: default; opacity: 0.6; }
    }
  }

  .legendDot { display: inline-block; flex-shrink: 0; width: 8px; height: 8px; border-radius: 2px; }
  .consumedDot { background: var(--el-color-primary); }
  .rechargedDot { background: var(--el-color-success); }

  .trendChart {
    min-width: 0;
    padding-top: 0;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-gutter: stable;

    .trendGrid {
      display: flex;
      align-items: stretch;
      gap: 4px;
      min-width: 100%;
      padding-inline: 40px;
      box-sizing: border-box;
      // 三条极淡参考网格线，与柱状区域对齐，便于快速判断量级。
      background-image:
        linear-gradient(to top, transparent calc(25% - 1px), var(--el-border-color-extra-light) calc(25% - 1px), var(--el-border-color-extra-light) 25%, transparent 25%),
        linear-gradient(to top, transparent calc(50% - 1px), var(--el-border-color-extra-light) calc(50% - 1px), var(--el-border-color-extra-light) 50%, transparent 50%),
        linear-gradient(to top, transparent calc(75% - 1px), var(--el-border-color-extra-light) calc(75% - 1px), var(--el-border-color-extra-light) 75%, transparent 75%);
    }
    .trendDay {
      position: relative;
      display: flex;
      flex: 1 0 28px;
      flex-direction: column;
      min-width: 0;
      height: 190px;
      border-radius: 6px;
      outline: none;
      transition: background-color 120ms ease;

      &:hover, &:focus-visible { background: var(--el-fill-color-lighter); }
      &:hover .dayTooltip, &:focus-visible .dayTooltip { visibility: visible; opacity: 1; }
      &:focus-visible .bars { outline: 2px solid var(--el-color-primary); outline-offset: 3px; border-radius: 4px; }
      @media (prefers-reduced-motion: reduce) { transition: none; }
    }
    .bars { display: flex; flex: 1; align-items: flex-end; justify-content: center; min-height: 0; }
    .bar { display: block; width: min(56%, 18px); min-height: 0; border-radius: 3px 3px 0 0; transition: height 160ms ease;
      @media (prefers-reduced-motion: reduce) { transition: none; }
    }
    .consumedBar { background: color-mix(in srgb, var(--el-color-primary) 76%, transparent); }
    .dayLabel { flex-shrink: 0; height: 18px; margin-top: 6px; color: var(--el-text-color-secondary); font-size: 10px; line-height: 18px; text-align: center; white-space: nowrap; }
    .dayTooltip {
      position: absolute;
      top: 0;
      left: 50%;
      z-index: 2;
      display: grid;
      gap: 3px;
      width: max-content;
      max-width: 220px;
      padding: 10px 12px;
      border: 1px solid var(--el-border-color-light);
      border-radius: var(--el-border-radius-base);
      background: var(--el-bg-color-overlay);
      box-shadow: var(--el-box-shadow-light);
      color: var(--el-text-color-primary);
      font-size: 12px;
      line-height: 1.5;
      font-variant-numeric: tabular-nums;
      visibility: hidden;
      opacity: 0;
      transform: translate(-50%, 4px);
      pointer-events: none;
      transition: opacity 120ms ease;

      .tooltipDate { color: var(--el-text-color-regular); font-weight: 600; }
      .tooltipRow { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
    }
    &.dense {
      .trendDay { flex-basis: 16px; }
      .dayLabel { height: 38px; line-height: 1.2; writing-mode: vertical-rl; margin-inline: auto; }
    }
  }

  .rankingGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; min-width: 0; }
  .tableScroll { min-width: 0; overflow-x: auto; }
  .rankingTable {
    width: 100%;
    min-width: 340px;
    border-collapse: collapse;
    font-size: 13px;
    line-height: 1.6;

    th, td { padding: 12px 10px; border-bottom: 1px solid var(--el-border-color-lighter); text-align: start; vertical-align: middle; }
    th { color: var(--el-text-color-secondary); font-size: 12px; font-weight: 500; white-space: nowrap; }
    tr:last-child td { border-bottom: 0; }
    .alignEnd { text-align: end; }
    .rankName { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .rankIndex { display: inline-grid; place-items: center; flex-shrink: 0; width: 20px; height: 20px; border-radius: 6px; background: var(--el-fill-color); color: var(--el-text-color-regular); font-size: 11px; font-weight: 600; }
    .rankLabel { min-width: 0; overflow-wrap: anywhere; }
    .rankNumber { color: var(--el-text-color-regular); white-space: nowrap; font-variant-numeric: tabular-nums; }
  }

  .orgDisabledAlert { align-items: flex-start; :deep(.el-alert__title) { line-height: 1.6; overflow-wrap: anywhere; } }
  .memberNotice { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
  .memberToolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 16px;
    min-width: 0;
    padding: 16px 18px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;

    .memberSearch {
      flex: 1 1 240px;
      min-width: 0;
      max-width: 360px;
      :deep(.el-input__wrapper) { min-height: 36px; }
    }
    .toolbarButtons {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      .el-button { min-height: 36px; margin: 0; }
      .el-button + .el-button { margin-left: 0; }
    }
  }
  .memberSummary { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
  .memberList {
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    :deep(.el-table__cell) { padding: 13px 0; }
  }
  .memberIdentity { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
  .memberName { font-weight: 500; overflow-wrap: anywhere; }
  .quotaCell { display: grid; gap: 6px; min-width: 0; }
  .quotaTrack { height: 6px; border-radius: var(--el-border-radius-round); background: var(--el-fill-color); overflow: hidden; }
  .quotaFill { display: block; height: 100%; border-radius: inherit; background: var(--el-color-primary); transition: width 200ms ease;
    @media (prefers-reduced-motion: reduce) { transition: none; }
  }
  .quotaMuted { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .unlimitedText { color: var(--el-color-success-dark-2); font-size: 12px; font-weight: 600; }
  .numberText { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .mutedText { color: var(--el-text-color-secondary); }
  .rowActions {
    display: inline-flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    .el-button { min-height: 28px; margin: 0; padding: 4px 6px; font-size: 13px; }
    .el-button + .el-button { margin-left: 0; }
  }
  .removeWrapper { display: inline-flex; }

  .poolGrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; min-width: 0; }
  .poolCard {
    display: grid;
    gap: 12px;
    min-width: 0;
    padding: 24px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;

    &.primaryPool { border-color: var(--el-color-primary-light-7); background: color-mix(in srgb, var(--el-color-primary-light-9) 55%, var(--el-bg-color)); }
    .poolLabel { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.5; }
    .poolValue {
      font-size: 28px;
      font-weight: 600;
      line-height: 1.3;
      font-variant-numeric: tabular-nums;
      overflow-wrap: anywhere;

      small { margin-inline-start: 6px; color: var(--el-text-color-secondary); font-size: 12px; font-weight: 500; }
    }
  }
  .redeemPanel { display: grid; gap: 16px; }
  .redeemRow { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .redeemInput {
    flex: 1 1 260px;
    min-width: 0;

    :deep(.el-input__wrapper) { min-height: 36px; }
    :deep(.el-input__inner) { font-family: var(--el-font-family-monospace, ui-monospace, monospace); letter-spacing: 0.06em; text-transform: uppercase; }
  }
  .redeemButton { flex-shrink: 0; min-height: 36px; margin: 0; }
  .redeemHint { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }

  .filterBar {
    padding: 18px 20px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;
  }
  .filterForm {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 12px;

    .el-form-item { margin-bottom: 0; }
    :deep(.el-form-item__label) { height: auto; padding-bottom: 6px; line-height: 1.5; }
    :deep(.el-input__wrapper), :deep(.el-select__wrapper), :deep(.el-range-editor.el-input__wrapper) { min-height: 36px; }
    .selectField { width: 160px; }
    .searchField { flex: 1 1 200px; min-width: 0; }
    .dateField { flex: 0 1 300px; min-width: 220px; }
    .filterActions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      .el-button { min-height: 36px; margin: 0; }
      .el-button + .el-button { margin-left: 0; }
    }
  }
  .ledgerList {
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    :deep(.el-table__cell) { padding: 13px 0; }
  }
  .timeText { color: var(--el-text-color-regular); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .memberText { font-weight: 500; overflow-wrap: anywhere; }
  .projectText { color: var(--el-text-color-regular); overflow-wrap: anywhere; }
  .amountText { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .amountCredit { color: var(--el-color-success); }
  .amountDebit { color: var(--el-color-danger); }
  .descriptionText { color: var(--el-text-color-regular); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
  .listPagination { flex-wrap: wrap; row-gap: 8px; justify-content: flex-end; }

  .emptyText { margin: 0; padding: 10px 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.7; }

  @media (max-width: 960px) {
    .setupGuide .setupSteps { grid-template-columns: minmax(0, 1fr); }
    .kpiGrid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .rankingGrid { grid-template-columns: minmax(0, 1fr); }
    .poolGrid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }

  @media (max-width: 768px) {
    .orgBanner { padding: 20px; }
    .orgBanner .bannerActions { width: 100%; justify-content: flex-start; }
    .tabBar { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-radius: 16px; }
    .tabBar .tabButton { width: 100%; border-radius: 12px; }
    .kpiGrid, .poolGrid { grid-template-columns: minmax(0, 1fr); }
    .filterForm .selectField, .filterForm .searchField, .filterForm .dateField { width: 100%; flex: 1 1 100%; min-width: 0; }
    .filterForm .el-select, .filterForm .dateField :deep(.el-date-editor) { width: 100%; }
    .filterForm .filterActions { width: 100%; .el-button { flex: 1 1 0; } }
    .memberToolbar .memberSearch { max-width: none; }
    .memberToolbar .toolbarButtons { width: 100%; .el-button { flex: 1 1 0; } }
    .redeemButton { width: 100%; }
    .listPagination { justify-content: center; }
  }
}

.dialogForm {
  display: grid;
  gap: 16px;

  :deep(.el-form-item) { margin-bottom: 0; }
  :deep(.el-form-item__label) { height: auto; padding-bottom: 6px; line-height: 1.5; }
  .el-select { width: 100%; }
  .quotaEditor { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; width: 100%; .el-input { flex: 1 1 160px; min-width: 0; } }
  .el-alert { align-items: flex-start; :deep(.el-alert__title) { line-height: 1.5; overflow-wrap: anywhere; } }
  .dialogSubmit { justify-self: end; min-width: 112px; min-height: 36px; margin: 0; }
}

.resetTarget { margin: 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.7; overflow-wrap: anywhere; }
</style>
