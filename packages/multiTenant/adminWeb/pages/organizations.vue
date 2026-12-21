<template>
  <article class="organizationsPage">
    <header class="pageHeading">
      <div>
        <h1>{{ translate("企业组织") }}</h1>
        <p>{{ translate("为 B 端企业开通共享积分池，统一管理员工子账号的角色与配额。") }}</p>
      </div>
    </header>

    <div class="organizationsToolbar">
      <el-form class="searchForm" labelPosition="top" :disabled="mutationBusy" @submit.prevent="submitSearch">
        <el-form-item class="searchField" :label="translate('企业名称或编码')" for="organizationsSearch">
          <el-input id="organizationsSearch" v-model="search" :prefixIcon="IconSearch" :maxlength="64" autocomplete="off" clearable @clear="submitSearch" />
        </el-form-item>
        <el-form-item class="statusField" :label="translate('状态')" for="organizationsStatus">
          <el-select id="organizationsStatus" v-model="status" @change="submitSearch">
            <el-option value="all" :label="translate('全部')" />
            <el-option value="enabled" :label="translate('已启用')" />
            <el-option value="disabled" :label="translate('已停用')" />
          </el-select>
        </el-form-item>
        <div class="searchActions">
          <el-button nativeType="submit" :disabled="listLoading">{{ translate("查询") }}</el-button>
          <el-button :icon="IconRefresh" :loading="listLoading" :disabled="mutationBusy" @click="refresh">{{ translate("刷新") }}</el-button>
        </div>
      </el-form>
      <el-button class="createButton" type="primary" :icon="IconPlus" :disabled="mutationBusy || listLoading" @click="openCreate">{{ translate("新增企业") }}</el-button>
    </div>

    <el-alert v-if="listError" :title="listError" type="error" :closable="false" showIcon />
    <div v-loading="listLoading" class="organizationsList" :aria-busy="listLoading">
      <el-table :data="organizations" rowKey="id" :emptyText="listError ? translate('读取企业列表失败') : translate('暂无企业组织')">
        <el-table-column :label="translate('企业名称与编码')" minWidth="200">
          <template #default="{ row }">
            <div class="organizationIdentity">
              <strong class="organizationName">{{ row.name }}</strong>
              <span class="organizationCode">{{ row.code }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column :label="translate('状态')" width="100">
          <template #default="{ row }"><el-tag :type="row.disabled ? 'info' : 'success'" size="small">{{ row.disabled ? translate("已停用") : translate("已启用") }}</el-tag></template>
        </el-table-column>
        <el-table-column :label="translate('成员数')" width="90" align="right">
          <template #default="{ row }"><span class="numberText">{{ row.memberCount }}</span></template>
        </el-table-column>
        <el-table-column :label="t`共享池可用（${unitName}）`" minWidth="150" align="right">
          <template #default="{ row }"><span class="numberText strongText">{{ pointsText(row.pointsWallet.available) }}</span></template>
        </el-table-column>
        <el-table-column :label="t`预占积分（${unitName}）`" minWidth="130" align="right">
          <template #default="{ row }"><span class="numberText">{{ pointsText(row.pointsWallet.reserved) }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('备注')" minWidth="160">
          <template #default="{ row }"><span class="noteText">{{ row.note || translate("无") }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('创建时间')" minWidth="160">
          <template #default="{ row }"><span class="timeText">{{ formatTime(row.createdAt) }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('操作')" minWidth="230" align="right">
          <template #default="{ row }">
            <div class="rowActions">
              <el-button link type="primary" size="small" :disabled="mutationBusy || listLoading" @click="openWorkbench(row as OrganizationSummary)">{{ translate("企业工作台") }}</el-button>
              <el-button link type="primary" size="small" :disabled="mutationBusy || listLoading" @click="openEdit(row as OrganizationSummary)">{{ translate("编辑") }}</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <el-pagination v-if="!listError" class="organizationsPagination" :currentPage="page" :pageSize="pageSize" :pageSizes="[10, 20, 50]" :total="total" :disabled="listLoading || mutationBusy" :pagerCount="5" layout="total, sizes, prev, pager, next" @update:currentPage="changePage" @update:pageSize="changePageSize" />

    <el-dialog v-model="formVisible" :title="formTarget ? translate('编辑企业') : translate('新增企业')" width="min(480px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!formSaving" :closeOnPressEscape="!formSaving" :showClose="!formSaving" @closed="!formVisible && clearForm()">
      <div class="formContent">
        <el-form id="organizationForm" class="organizationForm" labelPosition="top" :disabled="formSaving" @submit.prevent="saveForm">
          <el-form-item :label="translate('企业名称')" for="organizationName" :error="nameError" required>
            <el-input id="organizationName" ref="nameInput" v-model="formName" autocomplete="off" :maxlength="64" />
          </el-form-item>
          <el-form-item :label="translate('企业编码')" for="organizationCode" :error="codeError" required>
            <el-input v-if="!formTarget" id="organizationCode" ref="codeInput" v-model="formCode" autocomplete="off" :maxlength="32" :placeholder="translate('2 到 32 位字母、数字、下划线或短横线，以字母或数字开头')" />
            <el-input v-else id="organizationCode" :modelValue="formTarget.code" disabled />
          </el-form-item>
          <el-form-item v-if="formTarget" :label="translate('启用状态')">
            <div class="switchRow">
              <el-switch v-model="formDisabled" />
              <span class="switchText">{{ formDisabled ? translate("已停用") : translate("已启用") }}</span>
            </div>
          </el-form-item>
          <el-form-item :label="translate('备注')" for="organizationNote">
            <el-input id="organizationNote" v-model="formNote" type="textarea" :rows="3" :maxlength="256" showWordLimit autocomplete="off" />
          </el-form-item>
        </el-form>
        <el-alert v-if="formError" :title="formError" type="error" :closable="false" showIcon />
      </div>
      <template #footer>
        <div class="dialogActions">
          <el-button :disabled="formSaving" @click="formVisible = false">{{ translate("取消") }}</el-button>
          <el-button type="primary" nativeType="submit" form="organizationForm" :loading="formSaving" :disabled="formSaving">{{ formTarget ? translate("保存") : translate("创建") }}</el-button>
        </div>
      </template>
    </el-dialog>

    <el-dialog v-model="workbenchVisible" :title="translate('企业工作台')" width="min(880px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!workbenchBusy && !pendingPurchase" :closeOnPressEscape="!workbenchBusy && !pendingPurchase" :showClose="!workbenchBusy && !pendingPurchase" @closed="!workbenchVisible && clearWorkbench()">
      <div class="workbenchContent">
        <el-alert v-if="workbenchError" :title="workbenchError" type="error" :closable="false" showIcon />
        <div v-loading="workbenchLoading" class="workbenchBody" :aria-busy="workbenchLoading">
          <template v-if="detail">
            <header class="organizationSummary">
              <div class="summaryHeader">
                <div class="organizationIdentity">
                  <strong class="summaryName">{{ detail.organization.name }}</strong>
                  <span class="organizationCode">{{ detail.organization.code }}</span>
                  <el-tag :type="detail.organization.disabled ? 'info' : 'success'" size="small">{{ detail.organization.disabled ? translate("已停用") : translate("已启用") }}</el-tag>
                </div>
                <el-button :icon="IconRefresh" :loading="workbenchLoading" :disabled="workbenchSaving" @click="loadWorkbench">{{ translate("刷新") }}</el-button>
              </div>
              <dl class="poolStats">
                <div class="primaryStat">
                  <dt>{{ translate("共享池可用积分") }}</dt>
                  <dd>{{ pointsText(detail.organization.pointsWallet.available) }}<span class="pointsUnit">{{ unitName }}</span></dd>
                </div>
                <div>
                  <dt>{{ translate("共享池总积分") }}</dt>
                  <dd>{{ pointsText(detail.organization.pointsWallet.balance) }}<span class="pointsUnit">{{ unitName }}</span></dd>
                </div>
                <div>
                  <dt>{{ translate("已预占积分") }}</dt>
                  <dd>{{ pointsText(detail.organization.pointsWallet.reserved) }}<span class="pointsUnit">{{ unitName }}</span></dd>
                </div>
              </dl>
            </header>

            <div class="workbenchTabs" role="tablist" :aria-label="translate('企业工作台视图')">
              <button type="button" role="tab" class="workbenchTab" :class="{ active: activeTab === 'purchase' }" :aria-selected="activeTab === 'purchase'" @click="activeTab = 'purchase'">{{ translate("共享积分池充值") }}</button>
              <button type="button" role="tab" class="workbenchTab" :class="{ active: activeTab === 'members' }" :aria-selected="activeTab === 'members'" @click="activeTab = 'members'">{{ translate("成员与配额") }}</button>
              <button type="button" role="tab" class="workbenchTab" :class="{ active: activeTab === 'ledger' }" :aria-selected="activeTab === 'ledger'" @click="activeTab = 'ledger'">{{ translate("企业池流水") }}</button>
            </div>

            <section v-if="activeTab === 'purchase'" class="purchaseSection" aria-labelledby="organizationPurchaseTitle">
              <header class="sectionHeader">
                <h3 id="organizationPurchaseTitle">{{ translate("企业共享池充值") }}</h3>
                <span v-if="pointsRateHint" class="pointsRate">{{ pointsRateHint }}</span>
              </header>
              <div v-if="pointsConfigRevision === null" class="rulesUnavailable">
                <el-alert :title="pointsConfigError || translate('积分规则尚未加载，暂时无法充值。')" type="warning" :closable="false" showIcon />
                <el-button :loading="workbenchLoading" :disabled="workbenchSaving" @click="loadWorkbench">{{ translate("重新加载规则") }}</el-button>
              </div>
              <el-alert v-if="pendingPurchase" :title="translate('上次充值结果尚未确认，请先刷新企业池确认未重复入账；重试将沿用原单号。')" type="warning" :closable="false" showIcon />
              <div v-if="enabledPackages.length" class="packageGrid" role="group" :aria-label="translate('充值档位')">
                <button v-for="item in enabledPackages" :key="item.id" type="button" class="packageOption" :class="{ selected: !customMode && selectedPackageId === item.id }" :disabled="purchaseSaving || !!pendingPurchase" @click="selectPackage(item)">
                  <span class="optionName">{{ item.name }}</span>
                  <strong class="optionPayment">{{ paymentText(item.currency, item.amount) }}</strong>
                  <span class="optionTotal">{{ t`${pointsText(addDecimalAmounts(item.basePoints, item.bonusPoints))} ${unitName}` }}</span>
                  <span v-if="decimalMicros(item.bonusPoints) !== null && decimalMicros(item.bonusPoints)! > 0n" class="optionBonus">{{ t`赠 ${pointsText(item.bonusPoints)} ${unitName}` }}</span>
                </button>
              </div>
              <p v-else class="emptyText">{{ translate("暂无可用充值档位，可使用自定义金额。") }}</p>
              <button type="button" class="customToggle" :class="{ active: customMode }" :disabled="purchaseSaving || !!pendingPurchase" @click="selectCustom">{{ translate("自定义金额") }}</button>
              <el-form v-if="customMode" class="purchaseForm" labelPosition="top" :disabled="purchaseSaving || !!pendingPurchase" @submit.prevent="savePurchase">
                <div class="purchaseFields">
                  <el-form-item :label="translate('支付币种')" for="organizationPurchaseCurrency">
                    <el-select id="organizationPurchaseCurrency" v-model="purchaseCurrency"><el-option value="CNY" label="CNY" /><el-option value="USD" label="USD" /></el-select>
                  </el-form-item>
                  <el-form-item :label="translate('实付金额')" for="organizationPurchaseAmount" :error="purchaseAmountError">
                    <el-input id="organizationPurchaseAmount" v-model="purchaseAmount" inputmode="decimal" :maxlength="20" autocomplete="off" />
                  </el-form-item>
                  <el-form-item :label="translate('额外赠送积分')" for="organizationPurchaseBonus" :error="purchaseBonusError">
                    <el-input id="organizationPurchaseBonus" v-model="purchaseBonus" inputmode="decimal" :maxlength="20" autocomplete="off" />
                  </el-form-item>
                </div>
              </el-form>
              <div class="purchasePreview" role="status" aria-live="polite">
                <span class="previewPayment">{{ purchasePreviewPayment }}</span>
                <span class="previewArrow" aria-hidden="true">→</span>
                <span class="previewBreakdown">{{ purchasePreviewBreakdown }}</span>
                <span class="previewEquals" aria-hidden="true">=</span>
                <strong class="previewTotal">{{ purchasePreviewTotal }}</strong>
              </div>
              <el-form class="purchaseNoteForm" labelPosition="top" :disabled="purchaseSaving || !!pendingPurchase" @submit.prevent="savePurchase">
                <el-form-item :label="translate('财务备注')" for="organizationPurchaseNote">
                  <el-input id="organizationPurchaseNote" v-model="purchaseNote" :maxlength="256" :placeholder="translate('合同号或转账流水号（可选）')" autocomplete="off" />
                </el-form-item>
              </el-form>
              <el-alert v-if="purchaseError" :title="purchaseError" type="error" :closable="false" showIcon />
              <div class="purchaseActions">
                <el-button type="primary" :loading="purchaseSaving" :disabled="workbenchLoading || workbenchSaving || !detail || pointsConfigRevision === null" @click="savePurchase">{{ pendingPurchase ? translate("重试本次充值") : translate("确认充值") }}</el-button>
              </div>
            </section>

            <section v-else-if="activeTab === 'members'" class="membersSection" aria-labelledby="organizationMembersTitle">
              <header class="sectionHeader">
                <h3 id="organizationMembersTitle">{{ translate("成员与配额") }}</h3>
                <el-button type="primary" :icon="IconPlus" :disabled="workbenchBusy" @click="openMemberDialog()">{{ translate("添加成员") }}</el-button>
              </header>
              <el-table :data="detail.members" rowKey="userId" :emptyText="translate('暂无企业成员')">
                <el-table-column :label="translate('账号名')" minWidth="140">
                  <template #default="{ row }"><strong class="accountName">{{ row.userName }}</strong></template>
                </el-table-column>
                <el-table-column :label="translate('账号状态')" width="100">
                  <template #default="{ row }"><el-tag :type="row.userDisabled ? 'info' : 'success'" size="small">{{ row.userDisabled ? translate("已禁用") : translate("已启用") }}</el-tag></template>
                </el-table-column>
                <el-table-column :label="translate('企业角色')" width="110">
                  <template #default="{ row }"><el-tag :type="roleTagType(row.role)" size="small" effect="plain">{{ roleLabel(row.role) }}</el-tag></template>
                </el-table-column>
                <el-table-column :label="translate('配额模式')" minWidth="110">
                  <template #default="{ row }">{{ row.quota === null ? translate("不限额") : translate("具体限额") }}</template>
                </el-table-column>
                <el-table-column :label="translate('已消耗积分')" minWidth="120" align="right">
                  <template #default="{ row }"><span class="numberText">{{ pointsText(row.used) }}</span></template>
                </el-table-column>
                <el-table-column :label="translate('预占中积分')" minWidth="120" align="right">
                  <template #default="{ row }"><span class="numberText">{{ pointsText(row.reserved) }}</span></template>
                </el-table-column>
                <el-table-column :label="translate('剩余配额')" minWidth="120" align="right">
                  <template #default="{ row }"><span class="numberText">{{ row.remainingQuota === null ? translate("不限额") : pointsText(row.remainingQuota) }}</span></template>
                </el-table-column>
                <el-table-column :label="translate('操作')" minWidth="190" align="right">
                  <template #default="{ row }">
                    <div class="rowActions">
                      <el-button link type="primary" size="small" :disabled="workbenchBusy" @click="openMemberDialog(row as OrgMemberItem)">{{ translate("调整配额/角色") }}</el-button>
                      <el-button link type="danger" size="small" :loading="memberRemovingId === row.userId" :disabled="workbenchBusy || hasReserved(row as OrgMemberItem)" :title="hasReserved(row as OrgMemberItem) ? translate('存在在途预占，暂不能移出企业') : undefined" @click="removeMember(row as OrgMemberItem)">{{ translate("移出企业") }}</el-button>
                    </div>
                  </template>
                </el-table-column>
              </el-table>
              <el-alert v-if="memberError" :title="memberError" type="error" :closable="false" showIcon />
            </section>

            <section v-else class="transactionsSection" aria-labelledby="organizationTransactionsTitle">
              <header class="sectionHeader">
                <h3 id="organizationTransactionsTitle">{{ translate("企业池最近账目") }}</h3>
              </header>
              <el-table :data="detail.transactions" rowKey="id" :emptyText="translate('暂无企业池账目')">
                <el-table-column :label="translate('时间')" minWidth="160"><template #default="{ row }">{{ formatTime(row.createdAt) }}</template></el-table-column>
                <el-table-column :label="translate('类型')" width="110"><template #default="{ row }">{{ transactionKind(row as PointsTransaction) }}</template></el-table-column>
                <el-table-column :label="translate('触发员工')" minWidth="120">
                  <template #default="{ row }"><span class="memberText">{{ transactionMember(row as PointsTransaction) }}</span></template>
                </el-table-column>
                <el-table-column :label="translate('金额')" minWidth="170" align="right"><template #default="{ row }"><span class="numberText">{{ transactionAmount(row as PointsTransaction) }}</span></template></el-table-column>
                <el-table-column :label="translate('状态')" width="100"><template #default="{ row }">{{ transactionStatus(row.status) }}</template></el-table-column>
                <el-table-column :label="translate('说明')" minWidth="240">
                  <template #default="{ row }">
                    <template v-if="row.purchase">
                      <p class="purchaseText">{{ purchaseDescription(row as PointsTransaction) }}</p>
                      <span v-if="row.note" class="noteText">{{ row.note }}</span>
                    </template>
                    <template v-else>
                      <p class="purchaseText">{{ row.label }}</p>
                      <span v-if="row.note" class="noteText">{{ row.note }}</span>
                    </template>
                  </template>
                </el-table-column>
                <el-table-column :label="translate('操作')" minWidth="120" align="right">
                  <template #default="{ row }">
                    <div class="rowActions">
                      <el-button v-if="row.kind === 'model' && row.status === 'reserved'" class="releaseButton" link type="warning" size="small" :loading="releaseTargetId === row.id" :disabled="workbenchSaving" @click="releaseReservation(row as PointsTransaction)">{{ translate("释放预占") }}</el-button>
                    </div>
                  </template>
                </el-table-column>
              </el-table>
              <el-alert v-if="releaseError" :title="releaseError" type="error" :closable="false" showIcon />
            </section>
          </template>
        </div>
      </div>
      <template #footer>
        <div class="dialogActions">
          <el-button v-if="pendingPurchase" type="warning" :disabled="purchaseSaving" @click="abandonPending">{{ translate("放弃并重填") }}</el-button>
          <el-button :disabled="workbenchBusy || !!pendingPurchase" @click="workbenchVisible = false">{{ translate("关闭") }}</el-button>
        </div>
      </template>
    </el-dialog>

    <el-dialog v-model="memberVisible" :title="memberTarget ? translate('调整配额/角色') : translate('添加成员')" width="min(560px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!memberSaving" :closeOnPressEscape="!memberSaving" :showClose="!memberSaving" @closed="!memberVisible && clearMemberDialog()">
      <div class="memberFormContent">
        <div v-if="memberTarget" class="memberIdentity">
          <span>{{ translate("账号") }}</span>
          <strong>{{ memberTarget.userName }}</strong>
          <p>{{ translate("调整角色或配额后立即生效；重置已用额度会将该成员已消耗积分清零。") }}</p>
        </div>
        <div v-else class="candidateSection">
          <el-form class="candidateSearch" labelPosition="top" :disabled="memberSaving" @submit.prevent="searchCandidates">
            <el-form-item :label="translate('搜索现有账号')" for="organizationMemberSearch">
              <el-input id="organizationMemberSearch" v-model="memberSearch" :prefixIcon="IconSearch" :maxlength="64" autocomplete="off" clearable :placeholder="translate('输入账号名搜索')" @clear="searchCandidates" />
            </el-form-item>
            <el-button nativeType="submit" :loading="candidateLoading" :disabled="memberSaving">{{ translate("搜索") }}</el-button>
          </el-form>
          <el-alert v-if="candidateError" :title="candidateError" type="error" :closable="false" showIcon />
          <div v-loading="candidateLoading" class="candidateList" role="listbox" :aria-label="translate('可选账号')" :aria-busy="candidateLoading">
            <button v-for="item in candidates" :key="item.id" type="button" role="option" class="candidateItem" :class="{ selected: memberUserId === item.id }" :aria-selected="memberUserId === item.id" :disabled="memberSaving" @click="selectCandidate(item)">
              <strong>{{ item.userName }}</strong>
              <span>{{ memberUserId === item.id ? translate("已选择") : translate("选择") }}</span>
            </button>
            <p v-if="!candidateLoading && !candidates.length" class="emptyText">{{ candidateError ? translate("读取账号列表失败") : translate("没有可加入的账号") }}</p>
          </div>
        </div>
        <el-form class="memberFields" labelPosition="top" :disabled="memberSaving" @submit.prevent="saveMember">
          <el-form-item :label="translate('企业角色')" for="organizationMemberRole">
            <el-select id="organizationMemberRole" v-model="memberRole">
              <el-option value="owner" :label="translate('企业所有者')" />
              <el-option value="admin" :label="translate('企业管理员')" />
              <el-option value="member" :label="translate('普通成员')" />
            </el-select>
          </el-form-item>
          <el-form-item :label="translate('配额模式')" for="organizationMemberQuotaMode">
            <el-select id="organizationMemberQuotaMode" v-model="memberQuotaMode">
              <el-option value="unlimited" :label="translate('共享企业池不限额')" />
              <el-option value="custom" :label="translate('设置具体积分上限')" />
            </el-select>
          </el-form-item>
          <el-form-item v-if="memberQuotaMode === 'custom'" :label="translate('积分上限')" for="organizationMemberQuota" :error="memberQuotaError">
            <el-input id="organizationMemberQuota" v-model="memberQuota" inputmode="decimal" :maxlength="20" autocomplete="off" />
          </el-form-item>
          <el-form-item v-if="memberTarget">
            <el-checkbox v-model="memberResetUsed">{{ translate("重置该成员已使用额度") }}</el-checkbox>
          </el-form-item>
        </el-form>
        <el-alert v-if="memberFormError" :title="memberFormError" type="error" :closable="false" showIcon />
      </div>
      <template #footer>
        <div class="dialogActions">
          <el-button :disabled="memberSaving" @click="memberVisible = false">{{ translate("取消") }}</el-button>
          <el-button type="primary" :loading="memberSaving" :disabled="memberSaving" @click="saveMember">{{ translate("保存") }}</el-button>
        </div>
      </template>
    </el-dialog>
  </article>
</template>

<script setup lang="ts">
import { locale, t, translate } from "@toonflow/i18n/vue";
import { computed, h, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { onBeforeRouteLeave } from "vue-router";
import { IconPlus, IconRefresh, IconSearch } from "@tabler/icons-vue";
import { ElAlert, ElButton, ElCheckbox, ElDialog, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElOption, ElPagination, ElSelect, ElSwitch, ElTable, ElTableColumn, ElTag, vLoading, type InputInstance } from "element-plus";
import type { AdminRequest, OrganizationDetail, OrganizationPage, OrganizationStatus, OrganizationSummary, OrgMemberItem, OrgRole } from "../types";
import {
  addDecimalAmounts, convertPaymentToPointsSafe, decimalMicros, decimalPattern, formatAmount,
  formatPointsDisplay, paymentSymbol, type PaymentCurrency, type PointsConfigSnapshot, type PointsTransaction,
} from "../points";
import { convertPointsToFiat } from "@toonflow/multi-tenant-billing/config";
import "element-plus/es/components/alert/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/checkbox/style/css";
import "element-plus/es/components/dialog/style/css";
import "element-plus/es/components/form/style/css";
import "element-plus/es/components/form-item/style/css";
import "element-plus/es/components/input/style/css";
import "element-plus/es/components/loading/style/css";
import "element-plus/es/components/message/style/css";
import "element-plus/es/components/message-box/style/css";
import "element-plus/es/components/option/style/css";
import "element-plus/es/components/pagination/style/css";
import "element-plus/es/components/select/style/css";
import "element-plus/es/components/switch/style/css";
import "element-plus/es/components/table/style/css";
import "element-plus/es/components/table-column/style/css";
import "element-plus/es/components/tag/style/css";

type WorkbenchTab = "purchase" | "members" | "ledger";
type QuotaMode = "unlimited" | "custom";
type UserCandidate = { id: string; userName: string; disabled: boolean };
type PurchaseRequest = {
  orgId: string;
  requestId: string;
  paymentCurrency: PaymentCurrency;
  paymentAmount: string;
  packageId?: string;
  bonusPoints?: string;
  note?: string;
  expectedConfigRevision?: number;
};
const props = defineProps<{ enabled: boolean; saving: boolean; creationUrl: string; request: AdminRequest }>();
const emit = defineEmits<{ changeEnabled: [enabled: boolean]; openCreation: []; sessionExpired: [] }>();
const organizations = ref<OrganizationSummary[]>([]);
const search = ref("");
const status = ref<OrganizationStatus>("all");
const activeSearch = ref("");
const activeStatus = ref<OrganizationStatus>("all");
const page = ref(1);
const pageSize = ref(10);
const total = ref(0);
const listLoading = ref(false);
const listError = ref("");
const formVisible = ref(false);
const formTarget = shallowRef<OrganizationSummary | null>(null);
const formName = ref("");
const formCode = ref("");
const formDisabled = ref(false);
const formNote = ref("");
const formSaving = ref(false);
const nameError = ref("");
const codeError = ref("");
const formError = ref("");
const nameInput = ref<InputInstance>();
const codeInput = ref<InputInstance>();
const workbenchVisible = ref(false);
const workbenchTarget = shallowRef<Pick<OrganizationSummary, "id" | "name" | "code"> | null>(null);
const detail = shallowRef<OrganizationDetail | null>(null);
const workbenchLoading = ref(false);
const workbenchError = ref("");
const activeTab = ref<WorkbenchTab>("purchase");
const pointsSnapshot = shallowRef<PointsConfigSnapshot | null>(null);
const pointsConfigRevision = ref<number | null>(null);
const pointsConfigError = ref("");
const customMode = ref(false);
const selectedPackageId = ref("");
const purchaseCurrency = ref<PaymentCurrency>("CNY");
const purchaseAmount = ref("");
const purchaseBonus = ref("");
const purchaseNote = ref("");
const purchaseRequestId = ref("");
const pendingPurchase = shallowRef<PurchaseRequest | null>(null);
const purchaseSaving = ref(false);
const purchaseError = ref("");
const purchaseAmountError = ref("");
const purchaseBonusError = ref("");
const memberVisible = ref(false);
const memberTarget = shallowRef<OrgMemberItem | null>(null);
const memberUserId = ref("");
const memberSearch = ref("");
const candidates = ref<UserCandidate[]>([]);
const candidateLoading = ref(false);
const candidateError = ref("");
const memberRole = ref<OrgRole>("member");
const memberQuotaMode = ref<QuotaMode>("unlimited");
const memberQuota = ref("");
const memberResetUsed = ref(false);
const memberSaving = ref(false);
const memberError = ref("");
const memberFormError = ref("");
const memberQuotaError = ref("");
const memberRemovingId = ref<string | null>(null);
const releaseTargetId = ref<string | null>(null);
const releaseError = ref("");
const timeFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}));
let listRequest: AbortController | undefined;
let listConfigRequest: AbortController | undefined;
let mutationRequest: AbortController | undefined;
let workbenchRequest: AbortController | undefined;
let purchaseRequest: AbortController | undefined;
let candidateRequest: AbortController | undefined;
let releaseRequest: AbortController | undefined;
let closeReleasePrompt: (() => void) | undefined;
const releaseReasons = new Map<string, string>();
let confirmingRemoval = false;
let disposed = false;

const pointsMeta = computed(() => pointsSnapshot.value?.config ?? detail.value?.pointsConfig ?? null);
const unitName = computed(() => pointsMeta.value?.unitName.trim() || translate("积分"));
const pointsDecimals = computed(() => pointsMeta.value?.displayDecimals ?? 2);
const pointsRateHint = computed(() => {
  const rate = pointsMeta.value?.rates.CNY;
  if (!rate) return "";
  try { return t`100 ${unitName.value} ≈ ¥${convertPointsToFiat("100", rate, 2)} CNY`; }
  catch { return ""; }
});
const enabledPackages = computed(() => [...(pointsSnapshot.value?.config.packages ?? [])]
  .filter(item => item.enabled).sort((left, right) => left.sortOrder - right.sortOrder));
const selectedPackage = computed(() => enabledPackages.value.find(item => item.id === selectedPackageId.value) ?? null);
const workbenchSaving = computed(() => purchaseSaving.value || memberSaving.value || memberRemovingId.value !== null || releaseTargetId.value !== null);
const workbenchBusy = computed(() => workbenchSaving.value || workbenchLoading.value);
const mutationBusy = computed(() => props.saving || formSaving.value || workbenchBusy.value);
const purchaseBasePoints = computed(() => {
  if (!customMode.value) return selectedPackage.value?.basePoints ?? "0";
  const amount = purchaseAmount.value.trim();
  if (!decimalPattern.test(amount)) return "0";
  return convertPaymentToPointsSafe(amount, pointsMeta.value?.rates[purchaseCurrency.value] ?? "") || "0";
});
const purchaseBonusPoints = computed(() => {
  if (!customMode.value) return selectedPackage.value?.bonusPoints ?? "0";
  const bonus = purchaseBonus.value.trim();
  return decimalPattern.test(bonus) ? bonus : "0";
});
const purchasePayment = computed(() => {
  if (!customMode.value && selectedPackage.value) return { currency: selectedPackage.value.currency, amount: selectedPackage.value.amount };
  const amount = purchaseAmount.value.trim();
  return { currency: purchaseCurrency.value, amount: decimalPattern.test(amount) ? amount : "0" };
});
const purchasePreviewPayment = computed(() => paymentText(purchasePayment.value.currency, purchasePayment.value.amount));
const purchasePreviewBreakdown = computed(() => {
  const base = `${pointsText(purchaseBasePoints.value)} ${unitName.value}`;
  const bonus = decimalMicros(purchaseBonusPoints.value) ?? 0n;
  return bonus > 0n ? t`${base} + 赠 ${pointsText(purchaseBonusPoints.value)} ${unitName.value}` : base;
});
const purchasePreviewTotal = computed(() => t`总计入账 ${pointsText(addDecimalAmounts(purchaseBasePoints.value, purchaseBonusPoints.value))} ${unitName.value}`);

watch([formName, formCode, formNote], () => {
  nameError.value = "";
  codeError.value = "";
  formError.value = "";
});

watch([customMode, selectedPackageId, purchaseCurrency, purchaseAmount, purchaseBonus, purchaseNote], () => {
  if (pendingPurchase.value) return;
  purchaseRequestId.value = crypto.randomUUID();
  purchaseAmountError.value = "";
  purchaseBonusError.value = "";
  purchaseError.value = "";
});

watch([memberUserId, memberRole, memberQuotaMode, memberQuota, memberResetUsed], () => {
  memberFormError.value = "";
  memberQuotaError.value = "";
});

function pointsText(value: string) {
  try { return formatPointsDisplay(value || "0", pointsDecimals.value); }
  catch { return value; }
}

function paymentText(currency: PaymentCurrency, amount: string) {
  return `${paymentSymbol(currency)}${formatAmount(amount || "0", locale.value)} ${currency}`;
}

function formatTime(value: number) {
  const date = new Date(value);
  return value > 0 && Number.isFinite(date.getTime()) ? timeFormat.value.format(date) : translate("未记录");
}

function errorMessage(cause: unknown, fallback: string) {
  if ((cause as { status?: number } | null)?.status === 401) emit("sessionExpired");
  return cause instanceof Error ? cause.message : fallback;
}

function roleLabel(role: OrgRole) {
  if (role === "owner") return translate("企业所有者");
  return role === "admin" ? translate("企业管理员") : translate("普通成员");
}

function roleTagType(role: OrgRole) {
  if (role === "owner") return "warning";
  return role === "admin" ? "primary" : "info";
}

function hasReserved(member: OrgMemberItem) {
  return (decimalMicros(member.reserved) ?? 0n) > 0n;
}

function transactionStatus(value: PointsTransaction["status"]) {
  if (value === "reserved") return translate("待结算");
  return value === "settled" ? translate("已结算") : translate("已释放");
}

function transactionKind(row: PointsTransaction) {
  return row.kind === "credit" ? translate("充值") : translate("模型扣费");
}

function transactionMember(row: PointsTransaction) {
  return row.kind === "model" ? row.memberUserName || "—" : "—";
}

function transactionAmount(row: PointsTransaction) {
  if (row.currency !== "POINTS") {
    const prefix = row.kind === "credit" ? "+" : row.status === "settled" && !/^0(?:\.0+)?$/.test(row.amount) ? "-" : "";
    return `${prefix}${row.amount} ${row.currency}`;
  }
  if (row.status === "reserved") return t`预占 ${pointsText(row.reservedAmount ?? row.amount)} ${unitName.value}`;
  if (row.status === "released") return `${pointsText("0")} ${unitName.value}`;
  const zero = (decimalMicros(row.amount) ?? 0n) === 0n;
  return `${row.kind === "credit" ? "+" : zero ? "" : "-"}${pointsText(row.amount)} ${unitName.value}`;
}

function purchaseDescription(row: PointsTransaction) {
  const purchase = row.purchase!;
  const packageName = purchase.packageName || translate("自定义金额");
  const bonus = (decimalMicros(purchase.bonusPoints) ?? 0n) > 0n ? t` + 赠 ${formatAmount(purchase.bonusPoints, locale.value)}` : "";
  return t`${packageName} · 实付 ${paymentText(purchase.paymentCurrency, purchase.paymentAmount)}（基础 ${formatAmount(purchase.basePoints, locale.value)}${bonus}）`;
}

async function loadOrganizations(): Promise<void> {
  listRequest?.abort();
  const request = new AbortController();
  listRequest = request;
  listLoading.value = true;
  listError.value = "";
  organizations.value = [];
  try {
    const result = await props.request<OrganizationPage>({
      method: "GET", url: "/api/multiTenant/organizations/list", signal: request.signal,
      params: { search: activeSearch.value, status: activeStatus.value, page: page.value, pageSize: pageSize.value },
    });
    if (disposed || request.signal.aborted || listRequest !== request) return;
    total.value = result.total;
    const lastPage = Math.max(1, Math.ceil(result.total / pageSize.value));
    if (page.value > lastPage) {
      page.value = lastPage;
      await loadOrganizations();
      return;
    }
    organizations.value = result.items;
  } catch (cause) {
    if (!disposed && !request.signal.aborted && listRequest === request) listError.value = errorMessage(cause, translate("读取企业列表失败"));
  } finally { if (listRequest === request) listLoading.value = false; }
}

async function loadPointsConfig() {
  listConfigRequest?.abort();
  const request = new AbortController();
  listConfigRequest = request;
  try {
    const result = await props.request<PointsConfigSnapshot>({
      method: "GET", url: "/api/multiTenant/billing/pointsConfig/get", signal: request.signal,
    });
    if (disposed || request.signal.aborted || listConfigRequest !== request) return;
    pointsSnapshot.value = result;
    pointsConfigRevision.value = result.revision;
  } catch {
    // 积分规则是展示增强，读取失败时沿用企业详情中的公共元信息，不打断列表。
  } finally { if (listConfigRequest === request) listConfigRequest = undefined; }
}

function submitSearch() {
  if (mutationBusy.value) return;
  activeSearch.value = search.value.trim();
  activeStatus.value = status.value;
  page.value = 1;
  void loadOrganizations();
}

function refresh() {
  if (!mutationBusy.value) void loadOrganizations();
}

function changePage(value: number) {
  if (mutationBusy.value || value === page.value) return;
  page.value = value;
  void loadOrganizations();
}

function changePageSize(value: number) {
  if (mutationBusy.value || value === pageSize.value) return;
  pageSize.value = value;
  page.value = 1;
  void loadOrganizations();
}

function clearForm() {
  formTarget.value = null;
  formName.value = "";
  formCode.value = "";
  formDisabled.value = false;
  formNote.value = "";
  nameError.value = "";
  codeError.value = "";
  formError.value = "";
}

function openCreate() {
  if (mutationBusy.value || listLoading.value || workbenchVisible.value) return;
  clearForm();
  formVisible.value = true;
}

function openEdit(organization: OrganizationSummary) {
  if (mutationBusy.value || listLoading.value || workbenchVisible.value) return;
  clearForm();
  formTarget.value = organization;
  formName.value = organization.name;
  formCode.value = organization.code;
  formDisabled.value = organization.disabled;
  formNote.value = organization.note ?? "";
  formVisible.value = true;
}

async function saveForm() {
  if (!formVisible.value || formSaving.value) return;
  const target = formTarget.value;
  const name = formName.value.trim().normalize("NFKC");
  if (!name || name.length > 64) {
    nameError.value = translate("企业名称长度应为 1 到 64 个字符");
    nameInput.value?.focus();
    return;
  }
  const code = formCode.value.trim();
  if (!target && !/^[A-Za-z0-9][A-Za-z0-9_-]{1,31}$/.test(code)) {
    codeError.value = translate("企业编码须为 2 到 32 位字母、数字、下划线或短横线，且以字母或数字开头");
    codeInput.value?.focus();
    return;
  }
  const note = formNote.value.trim();
  if (note.length > 256) {
    formError.value = translate("备注最多 256 个字符");
    return;
  }
  const request = new AbortController();
  mutationRequest = request;
  formSaving.value = true;
  formError.value = "";
  try {
    await props.request({
      method: target ? "PUT" : "POST",
      url: target ? "/api/multiTenant/organizations/update" : "/api/multiTenant/organizations/create",
      data: target ? { id: target.id, name, disabled: formDisabled.value, note } : { name, code, note },
      signal: request.signal,
    });
    if (disposed || request.signal.aborted) return;
    ElMessage.success(target ? translate("企业资料已更新") : translate("企业已创建"));
    formVisible.value = false;
    if (!target) {
      search.value = "";
      activeSearch.value = "";
      status.value = "all";
      activeStatus.value = "all";
      page.value = 1;
    }
    await loadOrganizations();
  } catch (cause) {
    if (!disposed && !request.signal.aborted) formError.value = errorMessage(cause, translate("企业操作失败，请重试"));
  } finally {
    if (mutationRequest === request) { mutationRequest = undefined; formSaving.value = false; }
  }
}

function clearWorkbench() {
  workbenchRequest?.abort();
  workbenchRequest = undefined;
  purchaseRequest?.abort();
  purchaseRequest = undefined;
  candidateRequest?.abort();
  candidateRequest = undefined;
  workbenchTarget.value = null;
  detail.value = null;
  workbenchLoading.value = false;
  workbenchError.value = "";
  activeTab.value = "purchase";
  pointsConfigRevision.value = null;
  pointsConfigError.value = "";
  customMode.value = false;
  selectedPackageId.value = "";
  purchaseCurrency.value = "CNY";
  purchaseAmount.value = "";
  purchaseBonus.value = "";
  purchaseNote.value = "";
  purchaseRequestId.value = "";
  pendingPurchase.value = null;
  purchaseSaving.value = false;
  purchaseError.value = "";
  purchaseAmountError.value = "";
  purchaseBonusError.value = "";
  memberError.value = "";
  memberRemovingId.value = null;
  releaseTargetId.value = null;
  releaseError.value = "";
  releaseReasons.clear();
  memberVisible.value = false;
  clearMemberDialog();
}

function openWorkbench(organization: OrganizationSummary) {
  if (mutationBusy.value || listLoading.value || formVisible.value) return;
  clearWorkbench();
  workbenchTarget.value = { id: organization.id, name: organization.name, code: organization.code };
  purchaseRequestId.value = crypto.randomUUID();
  workbenchVisible.value = true;
  void loadWorkbench();
}

async function loadWorkbench() {
  if (!workbenchVisible.value || !workbenchTarget.value || workbenchSaving.value) return;
  const orgId = workbenchTarget.value.id;
  workbenchRequest?.abort();
  const request = new AbortController();
  workbenchRequest = request;
  workbenchLoading.value = true;
  workbenchError.value = "";
  pointsConfigError.value = "";
  try {
    const [result, config] = await Promise.allSettled([
      props.request<OrganizationDetail>({
        method: "GET", url: "/api/multiTenant/organizations/detail", params: { id: orgId }, signal: request.signal,
      }),
      props.request<PointsConfigSnapshot>({
        method: "GET", url: "/api/multiTenant/billing/pointsConfig/get", signal: request.signal,
      }),
    ]);
    if (disposed || request.signal.aborted || workbenchRequest !== request || workbenchTarget.value?.id !== orgId) return;
    if (result.status === "fulfilled") detail.value = result.value;
    else workbenchError.value = errorMessage(result.reason, translate("读取企业详情失败，请重试"));
    if (config.status === "fulfilled") {
      pointsSnapshot.value = config.value;
      pointsConfigRevision.value = config.value.revision;
      pointsConfigError.value = "";
    } else {
      pointsSnapshot.value = null;
      pointsConfigRevision.value = null;
      if ((config.reason as { status?: number } | null)?.status === 401) emit("sessionExpired");
      pointsConfigError.value = translate("积分规则读取失败，充值预览暂用企业详情中的汇率。");
    }
  } finally {
    if (workbenchRequest === request) workbenchLoading.value = false;
  }
}

function selectPackage(item: { id: string }) {
  if (purchaseSaving.value || pendingPurchase.value) return;
  customMode.value = false;
  selectedPackageId.value = item.id;
}

function selectCustom() {
  if (purchaseSaving.value || pendingPurchase.value) return;
  customMode.value = true;
  selectedPackageId.value = "";
}

async function savePurchase() {
  if (!workbenchVisible.value || !workbenchTarget.value || !detail.value || workbenchSaving.value) return;
  const orgId = workbenchTarget.value.id;
  // ACT: 未确认的提交逐字沿用冻结快照（含原单号与规则版本），重试绝不从实时表单重新拼装。
  let body = pendingPurchase.value;
  if (!body) {
    const configRevision = pointsConfigRevision.value;
    if (configRevision === null) {
      purchaseError.value = translate("积分规则尚未加载，暂时无法充值，请重新加载规则。");
      return;
    }
    if (!customMode.value) {
      const item = selectedPackage.value;
      if (!item) {
        purchaseError.value = translate("请选择充值档位或自定义金额");
        return;
      }
      body = {
        orgId, requestId: purchaseRequestId.value, paymentCurrency: item.currency,
        paymentAmount: item.amount, packageId: item.id, note: purchaseNote.value.trim() || undefined,
        expectedConfigRevision: configRevision,
      };
    } else {
      const amount = purchaseAmount.value.trim();
      const bonus = purchaseBonus.value.trim();
      const amountMicros = decimalMicros(amount);
      if (amountMicros === null || amountMicros <= 0n || amountMicros > 1_000_000_000_000_000n) {
        purchaseAmountError.value = translate("实付金额须大于 0，最多 6 位小数且不超过 1000000000");
        return;
      }
      const bonusMicros = decimalMicros(bonus || "0");
      if (bonus && (bonusMicros === null || bonusMicros > 1_000_000_000_000_000n)) {
        purchaseBonusError.value = translate("赠送积分须为不小于 0 的金额，最多 6 位小数且不超过 1000000000");
        return;
      }
      body = {
        orgId, requestId: purchaseRequestId.value, paymentCurrency: purchaseCurrency.value,
        paymentAmount: amount, bonusPoints: bonus || undefined, note: purchaseNote.value.trim() || undefined,
        expectedConfigRevision: configRevision,
      };
    }
  }
  pendingPurchase.value = body;
  let rulesChanged = false;
  const request = new AbortController();
  purchaseRequest = request;
  purchaseSaving.value = true;
  purchaseError.value = "";
  purchaseAmountError.value = "";
  purchaseBonusError.value = "";
  try {
    const result = await props.request<OrganizationDetail>({
      method: "POST", url: "/api/multiTenant/organizations/purchasePoints", data: body, signal: request.signal,
    });
    if (disposed || request.signal.aborted) return;
    detail.value = result;
    pendingPurchase.value = null;
    selectedPackageId.value = "";
    customMode.value = false;
    purchaseAmount.value = "";
    purchaseBonus.value = "";
    purchaseNote.value = "";
    purchaseRequestId.value = crypto.randomUUID();
    ElMessage.success(translate("企业共享池积分已到账"));
    void loadOrganizations();
  } catch (cause) {
    if (!disposed && !request.signal.aborted) {
      if ((cause as { status?: number } | null)?.status === 409) {
        // ACT: 规则版本冲突时本次请求确定未入账，清空冻结单号并刷新最新规则后重新确认。
        rulesChanged = true;
        pendingPurchase.value = null;
        purchaseRequestId.value = crypto.randomUUID();
        purchaseError.value = translate("积分规则已更新，请核对最新档位与汇率后重新确认。");
      } else {
        purchaseError.value = errorMessage(cause, translate("企业充值失败，请重试"));
      }
    }
  } finally {
    if (purchaseRequest === request) { purchaseRequest = undefined; purchaseSaving.value = false; }
    if (rulesChanged && !disposed) void loadWorkbench();
  }
}

async function abandonPending() {
  if (!pendingPurchase.value || purchaseSaving.value) return;
  try {
    await ElMessageBox.confirm(({ close }) => {
      closeReleasePrompt = close;
      return h("span", translate("上次充值结果尚未确认，放弃将生成新单号，请先刷新企业池确认未重复入账。"));
    }, translate("放弃未确认的提交"), {
      type: "warning", confirmButtonText: translate("放弃并重填"), cancelButtonText: translate("继续等待确认"), closeOnClickModal: false,
    });
  } catch { return; }
  finally { closeReleasePrompt = undefined; }
  pendingPurchase.value = null;
  purchaseRequestId.value = crypto.randomUUID();
  purchaseError.value = "";
}

function clearMemberDialog() {
  candidateRequest?.abort();
  candidateRequest = undefined;
  memberTarget.value = null;
  memberUserId.value = "";
  memberSearch.value = "";
  candidates.value = [];
  candidateLoading.value = false;
  candidateError.value = "";
  memberRole.value = "member";
  memberQuotaMode.value = "unlimited";
  memberQuota.value = "";
  memberResetUsed.value = false;
  memberSaving.value = false;
  memberFormError.value = "";
  memberQuotaError.value = "";
}

function openMemberDialog(member?: OrgMemberItem) {
  if (workbenchSaving.value || !detail.value || memberVisible.value) return;
  clearMemberDialog();
  memberError.value = "";
  memberTarget.value = member ?? null;
  memberRole.value = member?.role ?? "member";
  memberQuotaMode.value = member && member.quota !== null ? "custom" : "unlimited";
  memberQuota.value = member?.quota ?? "";
  memberUserId.value = member?.userId ?? "";
  memberVisible.value = true;
  if (!member) void searchCandidates();
}

async function searchCandidates() {
  if (!memberVisible.value || memberTarget.value) return;
  candidateRequest?.abort();
  const request = new AbortController();
  candidateRequest = request;
  candidateLoading.value = true;
  candidateError.value = "";
  try {
    const result = await props.request<{ items: UserCandidate[]; total: number }>({
      method: "GET", url: "/api/multiTenant/users/list", signal: request.signal,
      params: { search: memberSearch.value.trim(), status: "enabled", page: 1, pageSize: 20 },
    });
    if (disposed || request.signal.aborted || candidateRequest !== request || !memberVisible.value || memberTarget.value) return;
    const memberIds = new Set((detail.value?.members ?? []).map(item => item.userId));
    candidates.value = result.items.filter(item => !memberIds.has(item.id));
  } catch (cause) {
    if (!disposed && !request.signal.aborted && candidateRequest === request) candidateError.value = errorMessage(cause, translate("读取账号列表失败"));
  } finally {
    if (candidateRequest === request) candidateLoading.value = false;
  }
}

function selectCandidate(item: UserCandidate) {
  if (memberSaving.value) return;
  memberUserId.value = memberUserId.value === item.id ? "" : item.id;
  memberFormError.value = "";
}

async function saveMember() {
  if (!memberVisible.value || !workbenchVisible.value || !workbenchTarget.value || memberSaving.value) return;
  const target = memberTarget.value;
  const userId = target?.userId ?? memberUserId.value;
  if (!userId) {
    memberFormError.value = translate("请选择要加入企业的账号");
    return;
  }
  let quota: string | null = null;
  if (memberQuotaMode.value === "custom") {
    const value = memberQuota.value.trim();
    const micros = decimalMicros(value);
    if (micros === null || micros > 1_000_000_000_000_000n) {
      memberQuotaError.value = translate("配额须为不小于 0 的金额，最多 6 位小数且不超过 1000000000");
      return;
    }
    quota = value;
  }
  const data = {
    orgId: workbenchTarget.value.id,
    userId,
    role: memberRole.value,
    quota,
    ...(target && memberResetUsed.value ? { resetUsed: true } : {}),
  };
  const request = new AbortController();
  mutationRequest = request;
  memberSaving.value = true;
  memberFormError.value = "";
  memberQuotaError.value = "";
  try {
    const result = await props.request<OrganizationDetail>({
      method: "POST", url: "/api/multiTenant/organizations/members/save", data, signal: request.signal,
    });
    if (disposed || request.signal.aborted) return;
    detail.value = result;
    memberVisible.value = false;
    ElMessage.success(target ? translate("成员配额已更新") : translate("成员已加入企业"));
    void loadOrganizations();
  } catch (cause) {
    if (!disposed && !request.signal.aborted) memberFormError.value = errorMessage(cause, translate("保存成员失败，请重试"));
  } finally {
    if (mutationRequest === request) { mutationRequest = undefined; memberSaving.value = false; }
  }
}

async function removeMember(member: OrgMemberItem) {
  if (!workbenchVisible.value || !workbenchTarget.value || workbenchSaving.value || hasReserved(member)) return;
  const orgId = workbenchTarget.value.id;
  const request = new AbortController();
  mutationRequest = request;
  confirmingRemoval = true;
  memberError.value = "";
  try {
    await ElMessageBox.confirm(({ close }) => {
      closeReleasePrompt = close;
      return h("span", t`确定将账号“${member.userName}”移出企业？该操作不会删除账号本身。`);
    }, translate("移出企业"), {
      type: "warning", confirmButtonText: translate("确认移出"), cancelButtonText: translate("取消"), closeOnClickModal: false,
    });
    closeReleasePrompt = undefined;
    confirmingRemoval = false;
    if (disposed || request.signal.aborted) return;
    memberRemovingId.value = member.userId;
    const result = await props.request<OrganizationDetail>({
      method: "POST", url: "/api/multiTenant/organizations/members/remove", data: { orgId, userId: member.userId }, signal: request.signal,
    });
    if (disposed || request.signal.aborted) return;
    detail.value = result;
    ElMessage.success(translate("成员已移出企业"));
    void loadOrganizations();
  } catch (cause) {
    if (!disposed && !request.signal.aborted && cause !== "cancel" && cause !== "close") memberError.value = errorMessage(cause, translate("移出成员失败，请重试"));
  } finally {
    closeReleasePrompt = undefined;
    confirmingRemoval = false;
    if (mutationRequest === request) { mutationRequest = undefined; memberRemovingId.value = null; }
  }
}

async function releaseReservation(transaction: PointsTransaction) {
  if (!workbenchVisible.value || !workbenchTarget.value || workbenchSaving.value || transaction.kind !== "model" || transaction.status !== "reserved") return;
  const orgId = workbenchTarget.value.id;
  const requestId = transaction.id;
  const request = new AbortController();
  releaseRequest = request;
  releaseTargetId.value = requestId;
  releaseError.value = "";
  try {
    const { value } = await ElMessageBox.prompt(({ close }) => {
      closeReleasePrompt = close;
      return h("span", translate("释放后本次请求不再扣费，仍在进行的上游调用费用由平台承担。"));
    }, translate("释放预占"), {
      type: "warning", confirmButtonText: translate("释放预占"), cancelButtonText: translate("取消"), closeOnClickModal: false,
      inputValue: releaseReasons.get(requestId) ?? "", inputPlaceholder: translate("释放原因"),
      inputValidator: value => !!value?.trim() && value.trim().length <= 256 || translate("请输入 1 到 256 个字符的释放原因"),
    });
    closeReleasePrompt = undefined;
    if (disposed || request.signal.aborted) return;
    const reason = value.trim();
    releaseReasons.set(requestId, reason);
    const result = await props.request<{ released: boolean; detail: OrganizationDetail }>({
      method: "POST", url: "/api/multiTenant/organizations/release", data: { orgId, requestId, reason }, signal: request.signal,
    });
    if (disposed || request.signal.aborted || workbenchTarget.value?.id !== orgId) return;
    detail.value = result.detail;
    releaseReasons.delete(requestId);
    ElMessage.success(result.released ? translate("预占已释放") : translate("该预占已结束，请查看最新账目"));
  } catch (cause) {
    if (!disposed && !request.signal.aborted && cause !== "cancel" && cause !== "close") releaseError.value = errorMessage(cause, translate("释放预占失败，请重试"));
  } finally {
    closeReleasePrompt = undefined;
    if (releaseRequest === request) { releaseRequest = undefined; releaseTargetId.value = null; }
  }
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}

watch(pendingPurchase, value => {
  if (value) window.addEventListener("beforeunload", handleBeforeUnload);
  else window.removeEventListener("beforeunload", handleBeforeUnload);
}, { immediate: true });

onBeforeRouteLeave(async () => {
  if (!pendingPurchase.value) return true;
  try {
    await ElMessageBox.confirm(
      translate("存在尚未确认的充值结果，离开后可能丢失原单号并产生重复入账。确认离开企业工作台？"),
      translate("离开企业工作台"),
      { type: "warning", confirmButtonText: translate("确认离开"), cancelButtonText: translate("留在此页"), closeOnClickModal: false },
    );
    return true;
  } catch { return false; }
});

onMounted(() => {
  void loadOrganizations();
  void loadPointsConfig();
});
onBeforeUnmount(() => {
  disposed = true;
  window.removeEventListener("beforeunload", handleBeforeUnload);
  listRequest?.abort();
  listConfigRequest?.abort();
  mutationRequest?.abort();
  workbenchRequest?.abort();
  purchaseRequest?.abort();
  candidateRequest?.abort();
  releaseRequest?.abort();
  closeReleasePrompt?.();
  if (confirmingRemoval) ElMessageBox.close();
});
</script>

<style lang="scss" scoped>
.organizationsPage {
  display: grid;
  gap: 24px;
  width: 100%;
  min-width: 0;
  color: var(--el-text-color-primary);

  :deep(.el-button + .el-button) { margin-left: 0; }

  .pageHeading {
    h1 { margin: 0; font-size: 26px; font-weight: 600; line-height: 1.4; }
    p { margin: 6px 0 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
  }
  .organizationsToolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    padding: 16px 18px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);
    box-sizing: border-box;

    .searchForm {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: 12px;
      max-width: 100%;

      :deep(.el-form-item) { margin: 0; }
      .searchField { width: 240px; max-width: 100%; }
      .statusField { width: 140px; max-width: 100%; .el-select { width: 100%; } }
      .searchActions {
        display: flex;
        gap: 10px;
        .el-button { min-height: 36px; margin: 0; }
        .el-button + .el-button { margin-left: 0; }
      }
      :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 36px; }
    }
    .createButton { min-height: 36px; margin: 0; }
  }
  .organizationsList {
    min-width: 0;
    min-height: 160px;
    overflow: hidden;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);

    :deep(.el-table__cell) { padding: 13px 0; }
    .organizationIdentity { display: grid; gap: 3px; min-width: 0; }
    .organizationName { font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
    .organizationCode { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
    .numberText { font-size: 13px; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .strongText { color: var(--el-color-primary); font-weight: 600; }
    .noteText { display: block; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
    .timeText { font-size: 13px; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .rowActions {
      display: inline-flex;
      flex-wrap: nowrap;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      .el-button { min-height: 28px; margin: 0; padding: 4px 6px; font-size: 13px; }
      .el-button + .el-button { margin-left: 0; }
    }
  }
  .organizationsPagination {
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 12px;

    :deep(.btn-prev), :deep(.btn-next), :deep(.el-pager li) { min-width: 36px; height: 36px; }
    :deep(.el-pagination__sizes) { margin: 0; }
  }
  @media (max-width: 600px) {
    .pageHeading { h1 { font-size: 24px; } }
    .organizationsToolbar {
      .searchForm { width: 100%; .searchField, .statusField { width: 100%; } }
      .createButton { width: 100%; }
    }
    .organizationsPagination {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));

      :deep(.el-pagination__total) { grid-column: 1 / 4; grid-row: 1; margin: 0; }
      :deep(.el-pagination__sizes) { grid-column: 4 / -1; grid-row: 1; width: 100%; }
      :deep(.el-pagination__sizes .el-select) { width: 100%; }
      :deep(.btn-prev) { grid-column: 1 / 3; grid-row: 2; justify-self: start; }
      :deep(.el-pager) { grid-column: 3 / 5; grid-row: 2; justify-self: center; }
      :deep(.btn-next) { grid-column: 5 / -1; grid-row: 2; justify-self: end; }
      :deep(.el-pager li:not(.is-active)) { display: none; }
    }
  }
}
.formContent {
  display: grid;
  gap: 18px;
  max-height: calc(100dvh - 220px);
  overflow-y: auto;

  .organizationForm {
    :deep(.el-form-item) { margin-bottom: 18px; }
    :deep(.el-input__wrapper) { min-height: 44px; }
    :deep(.el-textarea__inner) { min-height: 84px; line-height: 1.6; }
    :deep(.el-form-item__error) { position: static; padding-top: 6px; line-height: 1.5; overflow-wrap: anywhere; }
    .switchRow { display: flex; align-items: center; gap: 10px; }
    .switchText { color: var(--el-text-color-regular); font-size: 13px; }
  }
}
.workbenchContent {
  display: grid;
  gap: 18px;
  max-height: calc(100dvh - 220px);
  overflow-y: auto;
  min-width: 0;

  :deep(.el-button + .el-button) { margin-left: 0; }
  :deep(.el-table__cell) { padding: 13px 0; }
  .rowActions {
    display: inline-flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    .el-button { min-height: 28px; margin: 0; padding: 4px 6px; font-size: 13px; }
    .el-button + .el-button { margin-left: 0; }
  }

  .workbenchBody { display: grid; gap: 20px; min-width: 0; min-height: 120px; }
  .organizationSummary {
    display: grid;
    gap: 16px;
    padding: 22px;
    border: 1px solid var(--el-color-primary-light-7);
    border-radius: 16px;
    background: var(--el-color-primary-light-9);

    .summaryHeader {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px 16px;

      .el-button { min-height: 36px; margin: 0; }
    }
    .organizationIdentity { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0; .summaryName { font-size: 16px; font-weight: 600; overflow-wrap: anywhere; } }
    .organizationCode { color: var(--el-text-color-secondary); font-size: 12px; overflow-wrap: anywhere; }
    .poolStats {
      display: grid;
      grid-template-columns: 1.4fr 1fr 1fr;
      gap: 16px;
      margin: 0;

      > div { display: grid; gap: 6px; min-width: 0; }
      dt { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.5; }
      dd { margin: 0; font-size: 20px; font-weight: 600; line-height: 1.4; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
      .primaryStat dd { color: var(--el-color-primary); font-size: 30px; }
      .pointsUnit { margin-inline-start: 6px; color: var(--el-text-color-regular); font-size: 13px; font-weight: 500; }
    }
  }
  .workbenchTabs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;

    .workbenchTab {
      min-height: 36px;
      padding: 0 14px;
      border: 1px solid var(--el-border-color);
      border-radius: var(--el-border-radius-base);
      background: var(--el-bg-color);
      color: var(--el-text-color-regular);
      font-size: 13px;
      cursor: pointer;

      &.active { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-weight: 500; }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    }
  }
  .sectionHeader {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 16px;

    h3 { margin: 0; font-size: 15px; font-weight: 600; }
    .el-button { min-height: 36px; margin: 0; }
  }
  .purchaseSection, .membersSection, .transactionsSection {
    display: grid;
    gap: 18px;
    min-width: 0;
    padding-top: 20px;
    border-top: 1px solid var(--el-border-color-light);
  }
  .pointsRate { color: var(--el-text-color-regular); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
  .rulesUnavailable {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;

    .el-alert { flex: 1 1 260px; }
    .el-button { min-height: 36px; margin: 0; }
  }
  .packageGrid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 12px;
  }
  .packageOption {
    display: grid;
    gap: 8px;
    min-width: 0;
    padding: 16px;
    border: 1px solid var(--el-border-color);
    border-radius: 10px;
    background: var(--el-bg-color);
    text-align: start;
    cursor: pointer;

    &.selected { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); box-shadow: inset 0 0 0 1px var(--el-color-primary); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    &:disabled { opacity: 0.7; cursor: default; }
    .optionName { color: var(--el-text-color-primary); font-size: 13px; font-weight: 600; line-height: 1.5; overflow-wrap: anywhere; }
    .optionPayment { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.5; font-variant-numeric: tabular-nums; }
    .optionTotal { color: var(--el-color-primary); font-size: 15px; font-weight: 600; line-height: 1.5; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
    .optionBonus { color: var(--el-color-success); font-size: 12px; line-height: 1.5; }
  }
  .emptyText { margin: 0; color: var(--el-text-color-regular); font-size: 14px; line-height: 1.7; }
  .customToggle {
    justify-self: start;
    min-height: 36px;
    padding: 0 14px;
    border: 1px dashed var(--el-border-color);
    border-radius: var(--el-border-radius-base);
    background: transparent;
    color: var(--el-text-color-regular);
    font-size: 13px;
    cursor: pointer;

    &.active { border-color: var(--el-color-primary); color: var(--el-color-primary); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    &:disabled { opacity: 0.6; cursor: default; }
  }
  .purchaseForm {
    .purchaseFields { display: grid; grid-template-columns: 120px minmax(0, 1fr) minmax(0, 1fr); gap: 0 16px; }
    .el-select { width: 100%; }
    :deep(.el-form-item) { margin-bottom: 8px; }
    :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 44px; }
    :deep(.el-form-item__label) { height: auto; padding-bottom: 8px; line-height: 1.5; }
    :deep(.el-form-item__error) { position: static; padding-top: 6px; line-height: 1.5; overflow-wrap: anywhere; }
  }
  .purchaseNoteForm {
    :deep(.el-form-item) { margin-bottom: 0; }
    :deep(.el-input__wrapper) { min-height: 44px; }
    :deep(.el-form-item__label) { height: auto; padding-bottom: 8px; line-height: 1.5; }
  }
  .purchasePreview {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 14px 16px;
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-light);
    font-size: 13px;
    line-height: 1.6;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;

    .previewArrow, .previewEquals { color: var(--el-text-color-secondary); }
    .previewTotal { color: var(--el-color-primary); font-size: 15px; font-weight: 600; }
  }
  .purchaseActions {
    display: flex;
    justify-content: flex-end;
    .el-button { min-height: 36px; margin: 0; }
    .el-button + .el-button { margin-left: 0; }
  }
  .accountName { font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
  .numberText { font-size: 13px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .memberText { font-size: 13px; overflow-wrap: anywhere; }
  .purchaseText { margin: 0; line-height: 1.6; overflow-wrap: anywhere; }
  .noteText { display: block; margin-top: 3px; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
  .releaseButton { min-height: 28px; margin: 0; padding: 4px 6px; font-size: 13px; }
  .el-alert { align-items: flex-start; :deep(.el-alert__title) { line-height: 1.5; overflow-wrap: anywhere; } }

  @media (max-width: 600px) {
    .organizationSummary .poolStats { grid-template-columns: minmax(0, 1fr); }
    .workbenchTabs .workbenchTab { flex: 1 1 100%; }
    .packageGrid { grid-template-columns: minmax(0, 1fr); }
    .purchaseForm .purchaseFields { grid-template-columns: minmax(0, 1fr); }
    .purchaseActions .el-button { width: 100%; }
  }
}
.memberFormContent {
  display: grid;
  gap: 18px;
  max-height: calc(100dvh - 240px);
  overflow-y: auto;

  .memberIdentity {
    display: grid;
    gap: 6px;

    span { color: var(--el-text-color-regular); font-size: 13px; }
    strong { font-size: 14px; overflow-wrap: anywhere; }
    p { margin: 2px 0 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
  }
  .candidateSection { display: grid; gap: 12px; }
  .candidateSearch {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 10px;

    :deep(.el-form-item) { flex: 1 1 220px; margin: 0; min-width: 0; }
    :deep(.el-input__wrapper) { min-height: 36px; }
    .el-button { min-height: 36px; margin: 0; }
  }
  .candidateList {
    display: grid;
    gap: 8px;
    max-height: 220px;
    min-height: 56px;
    padding: 8px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
    overflow-y: auto;

    .candidateItem {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 44px;
      padding: 8px 12px;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: var(--el-border-radius-base);
      background: var(--el-bg-color);
      color: var(--el-text-color-primary);
      font-size: 13px;
      text-align: start;
      cursor: pointer;

      strong { min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
      span { flex-shrink: 0; color: var(--el-text-color-secondary); font-size: 12px; }
      &.selected { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
      &:disabled { opacity: 0.6; cursor: default; }
    }
  }
  .memberFields {
    display: grid;
    gap: 0 16px;

    :deep(.el-form-item) { margin-bottom: 18px; }
    :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 44px; }
    :deep(.el-form-item__label) { height: auto; padding-bottom: 6px; line-height: 1.5; }
    :deep(.el-form-item__error) { position: static; padding-top: 6px; line-height: 1.5; overflow-wrap: anywhere; }
    .el-select { width: 100%; }
  }
}

.dialogActions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;

  .el-button { min-height: 36px; margin: 0; }
  .el-button + .el-button { margin-left: 0; }
}
</style>
