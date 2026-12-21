<template>
  <article class="usersPage">
    <header class="pageHeading">
      <h1>{{ translate("用户管理") }}</h1>
    </header>
    <div class="usersToolbar">
      <el-form class="searchForm" labelPosition="top" :disabled="mutationBusy" @submit.prevent="submitSearch">
        <el-form-item class="searchField" :label="translate('账号')" for="adminUsersSearch">
          <el-input id="adminUsersSearch" v-model="search" :prefixIcon="IconSearch" :maxlength="64" autocomplete="off" clearable @clear="submitSearch" />
        </el-form-item>
        <el-form-item class="statusField" :label="translate('状态')" for="adminUsersStatus">
          <el-select id="adminUsersStatus" v-model="status" @change="submitSearch">
            <el-option value="all" :label="translate('全部')" />
            <el-option value="enabled" :label="translate('已启用')" />
            <el-option value="disabled" :label="translate('已禁用')" />
          </el-select>
        </el-form-item>
        <div class="searchActions">
          <el-button nativeType="submit" :disabled="listLoading">{{ translate("查询") }}</el-button>
          <el-button :icon="IconRefresh" :loading="listLoading" :disabled="mutationBusy" @click="refresh">{{ translate("刷新") }}</el-button>
        </div>
      </el-form>
      <el-button class="createButton" type="primary" :icon="IconPlus" :disabled="mutationBusy || listLoading" @click="openCreate">{{ translate("新增账号") }}</el-button>
    </div>
    <el-alert v-if="listError" :title="listError" type="error" :closable="false" showIcon />
    <div v-loading="listLoading" class="usersList" :aria-busy="listLoading">
      <el-table :data="users" rowKey="id" :emptyText="listError ? translate('读取用户列表失败') : translate('暂无用户')">
        <el-table-column :label="translate('账号')" minWidth="170">
          <template #default="{ row }"><strong class="accountName">{{ row.userName }}</strong></template>
        </el-table-column>
        <el-table-column :label="translate('状态')" width="100">
          <template #default="{ row }"><el-tag :type="row.disabled ? 'info' : 'success'" size="small">{{ row.disabled ? translate("已禁用") : translate("已启用") }}</el-tag></template>
        </el-table-column>
        <el-table-column :label="translate('创建时间')" minWidth="170">
          <template #default="{ row }"><span class="timeText">{{ formatTime(row.createdAt) }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('最近登录')" minWidth="170">
          <template #default="{ row }"><span class="timeText">{{ formatTime(row.lastLoginAt) }}</span></template>
        </el-table-column>
        <el-table-column :label="translate('操作')" minWidth="230" align="right">
          <template #default="{ row }">
            <div class="rowActions">
              <el-button link type="primary" size="small" :disabled="mutationBusy || listLoading" @click="openBalance(row as UserItem)">{{ translate("余额") }}</el-button>
              <el-button link type="warning" size="small" :disabled="mutationBusy || listLoading" @click="openPassword(row as UserItem)">{{ translate("重置密码") }}</el-button>
              <el-button link size="small" :type="row.disabled ? 'primary' : 'danger'" :loading="stateTargetId === row.id" :disabled="mutationBusy || listLoading" @click="changeState(row as UserItem)">{{ row.disabled ? translate("启用") : translate("禁用") }}</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <el-pagination v-if="!listError" class="usersPagination" :currentPage="page" :pageSize="pageSize" :pageSizes="[10, 20, 50]" :total="total" :disabled="listLoading || mutationBusy" :pagerCount="5" layout="total, sizes, prev, pager, next" @update:currentPage="changePage" @update:pageSize="changePageSize" />

    <el-dialog v-model="formVisible" :title="formTarget ? translate('重置密码') : translate('新增账号')" width="min(480px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!formSaving" :closeOnPressEscape="!formSaving" :showClose="!formSaving" @closed="!formVisible && clearForm()">
      <div class="formContent">
        <div v-if="formTarget" class="targetIdentity">
          <span>{{ translate("账号") }}</span>
          <strong>{{ formTarget.userName }}</strong>
          <p class="resetDescription">{{ translate("重置密码后，该账号需要重新登录。") }}</p>
        </div>
        <el-form id="adminUserForm" class="userForm" labelPosition="top" :disabled="formSaving" @submit.prevent="saveForm">
          <el-form-item v-if="!formTarget" :label="translate('账号')" for="adminNewUserName" :error="userNameError" required>
            <el-input id="adminNewUserName" ref="userNameInput" v-model="formUserName" autocomplete="off" :maxlength="64" />
          </el-form-item>
          <el-form-item :label="translate('密码')" for="adminNewUserPassword" :error="passwordError" required>
            <el-input id="adminNewUserPassword" ref="passwordInput" v-model="formPassword" type="password" showPassword autocomplete="new-password" :minlength="8" :maxlength="128" />
          </el-form-item>
          <el-form-item :label="translate('确认密码')" for="adminNewUserPasswordConfirm" :error="confirmationError" required>
            <el-input id="adminNewUserPasswordConfirm" ref="confirmationInput" v-model="passwordConfirm" type="password" showPassword autocomplete="new-password" :minlength="8" :maxlength="128" />
          </el-form-item>
        </el-form>
        <el-alert v-if="formError" :title="formError" type="error" :closable="false" showIcon />
      </div>
      <template #footer>
        <div class="dialogActions">
          <el-button :disabled="formSaving" @click="formVisible = false">{{ translate("取消") }}</el-button>
          <el-button type="primary" nativeType="submit" form="adminUserForm" :loading="formSaving" :disabled="formSaving">{{ formTarget ? translate("保存") : translate("创建") }}</el-button>
        </div>
      </template>
    </el-dialog>

    <el-dialog v-model="balanceVisible" :title="translate('账户余额与充值')" width="min(860px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="!balanceSaving && !hasPending" :closeOnPressEscape="!balanceSaving && !hasPending" :showClose="!balanceSaving && !hasPending" @closed="!balanceVisible && clearBalance()">
      <div class="balanceContent">
        <header class="balanceHeading">
          <strong>{{ balanceTarget?.userName }}</strong>
          <el-button :icon="IconRefresh" :loading="balanceLoading" :disabled="balanceLoading || balanceSaving" @click="loadBalance">{{ translate("刷新") }}</el-button>
        </header>
        <el-alert v-if="balanceError" :title="balanceError" type="error" :closable="false" showIcon />
        <div v-if="pointsConfigRevision === null" class="rulesUnavailable">
          <el-alert :title="pointsConfigError || translate('积分规则尚未加载，暂时无法购买积分。')" type="warning" :closable="false" showIcon />
          <el-button :loading="balanceLoading" :disabled="balanceSaving" @click="loadBalance">{{ translate("重新加载规则") }}</el-button>
        </div>
        <el-alert v-if="hasPending" :title="translate('上次充值结果尚未确认，请先刷新余额确认未重复入账；重试将沿用原单号。')" type="warning" :closable="false" showIcon />
        <div v-loading="balanceLoading" class="walletOverview" :aria-busy="balanceLoading">
          <template v-if="balanceSnapshot">
            <section v-if="pointsWallet" class="pointsCard" aria-labelledby="adminPointsTitle">
              <header class="pointsHeader">
                <h3 id="adminPointsTitle">{{ translate("积分账户") }}</h3>
                <span v-if="pointsRateHint" class="pointsRate">{{ pointsRateHint }}</span>
              </header>
              <dl class="pointsStats">
                <div class="primaryStat">
                  <dt>{{ translate("可用积分") }}</dt>
                  <dd>{{ pointsText(pointsWallet.available) }}<span class="pointsUnit">{{ unitName }}</span></dd>
                </div>
                <div>
                  <dt>{{ translate("总积分") }}</dt>
                  <dd>{{ pointsText(pointsWallet.balance) }}<span class="pointsUnit">{{ unitName }}</span></dd>
                </div>
                <div>
                  <dt>{{ translate("已预占积分") }}</dt>
                  <dd>{{ pointsText(pointsWallet.reserved) }}<span class="pointsUnit">{{ unitName }}</span></dd>
                </div>
              </dl>
            </section>
            <section v-if="hasLegacyWallets || !pointsWallet" class="legacyWallets" aria-labelledby="adminLegacyWalletTitle">
              <h4 id="adminLegacyWalletTitle">{{ pointsWallet ? translate("历史法币钱包（兼容保留）") : translate("钱包") }}</h4>
              <dl class="walletList">
                <div v-for="wallet in visibleLegacyWallets" :key="wallet.currency" class="walletRow">
                  <dt>{{ wallet.currency }}</dt>
                  <dd><span>{{ translate("余额") }}</span><strong>{{ wallet.balance }}</strong></dd>
                  <dd><span>{{ translate("已预占") }}</span><strong>{{ wallet.reserved }}</strong></dd>
                  <dd><span>{{ translate("可用余额") }}</span><strong>{{ wallet.available }}</strong></dd>
                </div>
              </dl>
            </section>
          </template>
        </div>

        <section class="purchaseSection" aria-labelledby="adminPurchaseTitle">
          <header class="purchaseHeader">
            <h3 id="adminPurchaseTitle">{{ translate("积分充值") }}</h3>
            <div class="purchaseTabs" role="tablist" :aria-label="translate('充值方式')">
              <button type="button" role="tab" :aria-selected="purchaseMode === 'points'" class="purchaseTab" :class="{ active: purchaseMode === 'points' }" :disabled="balanceSaving" @click="purchaseMode = 'points'">{{ translate("金额购买积分") }}</button>
              <button type="button" role="tab" :aria-selected="purchaseMode === 'legacy'" class="purchaseTab secondary" :class="{ active: purchaseMode === 'legacy' }" :disabled="balanceSaving" @click="purchaseMode = 'legacy'">{{ translate("历史法币加款（CNY/USD）") }}</button>
            </div>
          </header>

          <div v-show="purchaseMode === 'points'" class="pointsPurchase">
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
            <el-form v-if="customMode" class="purchaseForm" labelPosition="top" :disabled="purchaseSaving || !!pendingPurchase">
              <div class="purchaseFields">
                <el-form-item :label="translate('支付币种')" for="adminPurchaseCurrency">
                  <el-select id="adminPurchaseCurrency" v-model="purchaseCurrency"><el-option value="CNY" label="CNY" /><el-option value="USD" label="USD" /></el-select>
                </el-form-item>
                <el-form-item :label="translate('实付金额')" for="adminPurchaseAmount" :error="purchaseAmountError">
                  <el-input id="adminPurchaseAmount" v-model="purchaseAmount" inputmode="decimal" :maxlength="20" autocomplete="off" />
                </el-form-item>
                <el-form-item :label="translate('额外赠送积分')" for="adminPurchaseBonus" :error="purchaseBonusError">
                  <el-input id="adminPurchaseBonus" v-model="purchaseBonus" inputmode="decimal" :maxlength="20" autocomplete="off" />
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
            <el-form class="purchaseNoteForm" labelPosition="top" :disabled="purchaseSaving || !!pendingPurchase">
              <el-form-item :label="translate('财务备注')" for="adminPurchaseNote">
                <el-input id="adminPurchaseNote" v-model="purchaseNote" :maxlength="256" :placeholder="translate('合同号或转账流水号（可选）')" autocomplete="off" />
              </el-form-item>
            </el-form>
            <el-alert v-if="purchaseError" :title="purchaseError" type="error" :closable="false" showIcon />
            <div class="purchaseActions">
              <el-button type="primary" :loading="purchaseSaving" :disabled="balanceLoading || balanceSaving || !balanceSnapshot || !pointsWallet || pointsConfigRevision === null" @click="savePurchase">{{ pendingPurchase ? translate("重试购买积分") : translate("确认购买积分") }}</el-button>
            </div>
          </div>

          <div v-show="purchaseMode === 'legacy'" class="legacyCredit">
            <p class="legacyHint">{{ translate("保留原有法币钱包加款能力，用于兼容历史账户。") }}</p>
            <el-form id="adminUserCreditForm" class="creditForm" labelPosition="top" :disabled="balanceLoading || balanceSaving || !!pendingCredit" @submit.prevent="saveCredit">
              <el-form-item class="currencyField" :label="translate('币种')" for="adminCreditCurrency">
                <el-select id="adminCreditCurrency" v-model="creditCurrency"><el-option value="CNY" label="CNY" /><el-option value="USD" label="USD" /></el-select>
              </el-form-item>
              <el-form-item class="amountField" :label="translate('金额')" for="adminCreditAmount" :error="creditAmountError" required>
                <el-input id="adminCreditAmount" ref="creditAmountInput" v-model="creditAmount" inputmode="decimal" autocomplete="off" :maxlength="20" />
              </el-form-item>
              <el-form-item class="noteField" :label="translate('备注')" for="adminCreditNote">
                <el-input id="adminCreditNote" v-model="creditNote" :maxlength="256" autocomplete="off" />
              </el-form-item>
            </el-form>
            <el-alert v-if="creditError" :title="creditError" type="error" :closable="false" showIcon />
            <div class="purchaseActions">
              <el-button type="primary" nativeType="submit" form="adminUserCreditForm" :loading="creditSaving" :disabled="balanceLoading || balanceSaving || !balanceSnapshot">{{ pendingCredit ? translate("重试增加余额") : translate("增加余额") }}</el-button>
            </div>
          </div>
        </section>

        <section v-if="balanceSnapshot" class="transactionsSection" aria-labelledby="adminTransactionsTitle">
          <h3 id="adminTransactionsTitle">{{ translate("最近 20 笔账目") }}</h3>
          <el-table :data="balanceSnapshot.transactions" rowKey="id" :emptyText="translate('暂无账目')">
            <el-table-column :label="translate('时间')" minWidth="160"><template #default="{ row }">{{ formatTime(row.createdAt) }}</template></el-table-column>
            <el-table-column :label="translate('类型')" width="100"><template #default="{ row }">{{ transactionKind(row as PointsTransaction) }}</template></el-table-column>
            <el-table-column :label="translate('金额')" minWidth="170"><template #default="{ row }"><span class="moneyText">{{ transactionAmount(row as PointsTransaction) }}</span></template></el-table-column>
            <el-table-column :label="translate('状态')" width="100"><template #default="{ row }">{{ transactionStatus(row.status) }}</template></el-table-column>
            <el-table-column :label="translate('说明')" minWidth="220">
              <template #default="{ row }">
                <template v-if="row.purchase">
                  <p class="purchaseText">{{ purchaseDescription(row as PointsTransaction) }}</p>
                  <span v-if="row.note" class="noteText">{{ row.note }}</span>
                </template>
                <template v-else>{{ row.note || row.label }}</template>
              </template>
            </el-table-column>
            <el-table-column :label="translate('操作')" minWidth="120" align="right">
              <template #default="{ row }">
                <div class="rowActions">
                  <el-button v-if="row.kind === 'model' && row.status === 'reserved'" class="releaseButton" link type="warning" size="small" :loading="releaseTargetId === row.id" :disabled="mutationBusy" @click="releaseReservation(row as PointsTransaction)">{{ translate("释放预占") }}</el-button>
                </div>
              </template>
            </el-table-column>
          </el-table>
          <el-alert v-if="releaseError" :title="releaseError" type="error" :closable="false" showIcon />
        </section>
      </div>
      <template #footer>
        <div class="dialogActions">
          <el-button v-if="hasPending" type="warning" :disabled="balanceSaving" @click="abandonPending">{{ translate("放弃并重填") }}</el-button>
          <el-button :disabled="balanceSaving || hasPending" @click="balanceVisible = false">{{ translate("关闭") }}</el-button>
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
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElOption, ElPagination, ElSelect, ElTable, ElTableColumn, ElTag, vLoading, type InputInstance } from "element-plus";
import type { AdminRequest } from "../types";
import { billingCreditSchema, convertPointsToFiat, type BillingCredit, type BillingCurrency } from "@toonflow/multi-tenant-billing/config";
import {
  addDecimalAmounts, billingPointsPurchaseSchema, convertPaymentToPointsSafe, decimalMicros, decimalPattern,
  formatAmount, formatPointsDisplay, paymentSymbol,
  type PaymentCurrency, type PointsConfigSnapshot, type PointsSnapshot, type PointsTransaction,
} from "../points";
import "element-plus/es/components/alert/style/css";
import "element-plus/es/components/button/style/css";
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
import "element-plus/es/components/table/style/css";
import "element-plus/es/components/table-column/style/css";
import "element-plus/es/components/tag/style/css";

type UserItem = { id: string; userName: string; disabled: boolean; createdAt: number; lastLoginAt: number };
type UsersPage = { items: UserItem[]; total: number; page: number; pageSize: number };
type UserStatus = "all" | "enabled" | "disabled";
type PurchaseMode = "points" | "legacy";
type PurchaseRequest = {
  userId: string;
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
const users = ref<UserItem[]>([]);
const search = ref("");
const status = ref<UserStatus>("all");
const activeSearch = ref("");
const activeStatus = ref<UserStatus>("all");
const page = ref(1);
const pageSize = ref(10);
const total = ref(0);
const listLoading = ref(false);
const listError = ref("");
const formVisible = ref(false);
const formTarget = shallowRef<Pick<UserItem, "id" | "userName"> | null>(null);
const formUserName = ref("");
const formPassword = ref("");
const passwordConfirm = ref("");
const formSaving = ref(false);
const userNameError = ref("");
const passwordError = ref("");
const confirmationError = ref("");
const formError = ref("");
const stateTargetId = ref<string | null>(null);
const balanceVisible = ref(false);
const balanceTarget = shallowRef<Pick<UserItem, "id" | "userName"> | null>(null);
const balanceSnapshot = shallowRef<PointsSnapshot | null>(null);
const pointsSnapshot = shallowRef<PointsConfigSnapshot | null>(null);
const pointsConfigRevision = ref<number | null>(null);
const balanceLoading = ref(false);
const balanceError = ref("");
const pointsConfigError = ref("");
const creditSaving = ref(false);
const creditCurrency = ref<BillingCurrency>("CNY");
const creditAmount = ref("");
const creditNote = ref("");
const creditRequestId = ref("");
const creditAmountError = ref("");
const creditError = ref("");
const pendingCredit = shallowRef<BillingCredit | null>(null);
const creditAmountInput = ref<InputInstance>();
const releaseTargetId = ref<string | null>(null);
const releaseError = ref("");
const purchaseMode = ref<PurchaseMode>("points");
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
const hasPending = computed(() => pendingPurchase.value !== null || pendingCredit.value !== null);
const balanceSaving = computed(() => creditSaving.value || purchaseSaving.value || releaseTargetId.value !== null);
const mutationBusy = computed(() => props.saving || formSaving.value || stateTargetId.value !== null || balanceSaving.value || balanceLoading.value);
const userNameInput = ref<InputInstance>();
const passwordInput = ref<InputInstance>();
const confirmationInput = ref<InputInstance>();
const timeFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}));
const pointsMeta = computed(() => pointsSnapshot.value?.config ?? balanceSnapshot.value?.pointsConfig ?? null);
const unitName = computed(() => pointsMeta.value?.unitName.trim() || translate("积分"));
const pointsDecimals = computed(() => pointsMeta.value?.displayDecimals ?? 2);
const pointsWallet = computed(() => balanceSnapshot.value?.pointsWallet ?? null);
const enabledPackages = computed(() => [...(pointsSnapshot.value?.config.packages ?? [])]
  .filter(item => item.enabled).sort((left, right) => left.sortOrder - right.sortOrder));
const selectedPackage = computed(() => enabledPackages.value.find(item => item.id === selectedPackageId.value) ?? null);
const legacyWalletRows = computed(() => (balanceSnapshot.value?.wallets ?? []).filter(item => item.currency === "CNY" || item.currency === "USD"));
const hasLegacyWallets = computed(() => legacyWalletRows.value.some(item => isNonZero(item.balance) || isNonZero(item.reserved)));
const visibleLegacyWallets = computed(() => pointsWallet.value
  ? legacyWalletRows.value.filter(item => isNonZero(item.balance) || isNonZero(item.reserved))
  : balanceSnapshot.value?.wallets ?? []);
const pointsRateHint = computed(() => {
  const rate = pointsMeta.value?.rates.CNY;
  if (!rate) return "";
  try { return t`100 ${unitName.value} ≈ ¥${convertPointsToFiat("100", rate, 2)} CNY`; }
  catch { return ""; }
});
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
let listRequest: AbortController | undefined;
let mutationRequest: AbortController | undefined;
let balanceRequest: AbortController | undefined;
let creditRequest: AbortController | undefined;
let purchaseRequest: AbortController | undefined;
let releaseRequest: AbortController | undefined;
let closeReleasePrompt: (() => void) | undefined;
const releaseReasons = new Map<string, string>();
let confirmingState = false;
let disposed = false;

watch([formUserName, formPassword, passwordConfirm], () => {
  userNameError.value = "";
  passwordError.value = "";
  confirmationError.value = "";
  formError.value = "";
});

watch([creditCurrency, creditAmount, creditNote], () => {
  if (pendingCredit.value) return;
  creditRequestId.value = crypto.randomUUID();
  creditAmountError.value = "";
  creditError.value = "";
});

watch([purchaseMode, customMode, selectedPackageId, purchaseCurrency, purchaseAmount, purchaseBonus, purchaseNote], () => {
  if (pendingPurchase.value) return;
  purchaseRequestId.value = crypto.randomUUID();
  purchaseAmountError.value = "";
  purchaseBonusError.value = "";
  purchaseError.value = "";
});

function isNonZero(value: string) { return (decimalMicros(value) ?? 0n) > 0n; }
function pointsText(value: string) { return formatPointsDisplay(value || "0", pointsDecimals.value); }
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

function transactionStatus(value: PointsTransaction["status"]) {
  if (value === "reserved") return translate("待结算");
  return value === "settled" ? translate("已结算") : translate("已释放");
}

function transactionKind(row: PointsTransaction) {
  return row.kind === "credit" ? translate("充值") : translate("模型扣费");
}

function transactionAmount(row: PointsTransaction) {
  if (row.currency !== "POINTS") {
    const prefix = row.kind === "credit" ? "+" : row.status === "settled" && !/^0(?:\.0+)?$/.test(row.amount) ? "-" : "";
    return `${prefix}${row.amount} ${row.currency}`;
  }
  if (row.status === "reserved") return t`预占 ${pointsText(row.reservedAmount ?? row.amount)} ${unitName.value}`;
  if (row.status === "released") return `${pointsText("0")} ${unitName.value}`;
  const zero = !isNonZero(row.amount);
  return `${row.kind === "credit" ? "+" : zero ? "" : "-"}${pointsText(row.amount)} ${unitName.value}`;
}

function purchaseDescription(row: PointsTransaction) {
  const purchase = row.purchase!;
  const packageName = purchase.packageName || translate("自定义金额");
  const bonus = isNonZero(purchase.bonusPoints) ? t` + 赠 ${formatAmount(purchase.bonusPoints, locale.value)}` : "";
  return t`${packageName} · 实付 ${paymentText(purchase.paymentCurrency, purchase.paymentAmount)}（基础 ${formatAmount(purchase.basePoints, locale.value)}${bonus}）`;
}

function clearBalance() {
  balanceRequest?.abort();
  balanceRequest = undefined;
  balanceTarget.value = null;
  balanceSnapshot.value = null;
  pointsSnapshot.value = null;
  pointsConfigRevision.value = null;
  balanceLoading.value = false;
  balanceError.value = "";
  pointsConfigError.value = "";
  creditCurrency.value = "CNY";
  creditAmount.value = "";
  creditNote.value = "";
  creditRequestId.value = "";
  creditAmountError.value = "";
  creditError.value = "";
  pendingCredit.value = null;
  releaseError.value = "";
  releaseReasons.clear();
  purchaseMode.value = "points";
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
}

function openBalance(user: UserItem) {
  if (mutationBusy.value || listLoading.value || formVisible.value) return;
  clearBalance();
  balanceTarget.value = { id: user.id, userName: user.userName };
  creditRequestId.value = crypto.randomUUID();
  purchaseRequestId.value = crypto.randomUUID();
  balanceVisible.value = true;
  void loadBalance();
}

async function loadBalance() {
  if (!balanceVisible.value || !balanceTarget.value || balanceSaving.value) return;
  const targetId = balanceTarget.value.id;
  balanceRequest?.abort();
  const request = new AbortController();
  balanceRequest = request;
  balanceLoading.value = true;
  balanceError.value = "";
  pointsConfigError.value = "";
  try {
    const [snapshot, points] = await Promise.allSettled([
      props.request<PointsSnapshot>({
        method: "GET", url: "/api/multiTenant/billing/user", params: { userId: targetId }, signal: request.signal,
      }),
      props.request<PointsConfigSnapshot>({
        method: "GET", url: "/api/multiTenant/billing/pointsConfig/get", signal: request.signal,
      }),
    ]);
    if (disposed || request.signal.aborted || balanceRequest !== request || balanceTarget.value?.id !== targetId) return;
    if (snapshot.status === "fulfilled") balanceSnapshot.value = snapshot.value;
    else balanceError.value = errorMessage(snapshot.reason, translate("读取余额失败，请重试"));
    if (points.status === "fulfilled") {
      pointsSnapshot.value = points.value;
      pointsConfigRevision.value = points.value.revision;
      pointsConfigError.value = "";
    } else {
      pointsSnapshot.value = null;
      pointsConfigRevision.value = null;
      if ((points.reason as { status?: number } | null)?.status === 401) emit("sessionExpired");
      pointsConfigError.value = translate("积分规则读取失败，充值预览暂用默认汇率。");
    }
  } finally {
    if (balanceRequest === request) balanceLoading.value = false;
  }
}

async function saveCredit() {
  if (!balanceVisible.value || !balanceTarget.value || !balanceSnapshot.value || mutationBusy.value) return;
  // ACT: 未确认的提交逐字沿用冻结快照，失败重试不能从表单重新拼装或复用新单号。
  let body = pendingCredit.value;
  if (!body) {
    const parsed = billingCreditSchema.safeParse({
      userId: balanceTarget.value.id, currency: creditCurrency.value, amount: creditAmount.value.trim(),
      requestId: creditRequestId.value, note: creditNote.value.trim() || undefined,
    });
    if (!parsed.success) {
      creditAmountError.value = translate("金额须大于 0，最多 6 位小数且不超过 1000000000");
      creditAmountInput.value?.focus();
      return;
    }
    body = parsed.data;
  }
  pendingCredit.value = body;
  const request = new AbortController();
  creditRequest = request;
  creditSaving.value = true;
  creditError.value = "";
  try {
    const result = await props.request<PointsSnapshot>({
      method: "POST", url: "/api/multiTenant/billing/credit", data: body, signal: request.signal,
    });
    if (disposed || request.signal.aborted) return;
    balanceSnapshot.value = result;
    pendingCredit.value = null;
    creditAmount.value = "";
    creditNote.value = "";
    creditRequestId.value = crypto.randomUUID();
    ElMessage.success(translate("余额已增加"));
  } catch (cause) {
    if (!disposed && !request.signal.aborted) creditError.value = errorMessage(cause, translate("增加余额失败，请重试"));
  } finally { if (creditRequest === request) { creditRequest = undefined; creditSaving.value = false; } }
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
  if (!balanceVisible.value || !balanceTarget.value || !balanceSnapshot.value || mutationBusy.value) return;
  const targetId = balanceTarget.value.id;
  // ACT: 未确认的提交逐字沿用冻结快照（含原单号与规则版本），重试绝不从实时表单重新拼装。
  let body = pendingPurchase.value;
  if (!body) {
    const configRevision = pointsConfigRevision.value;
    if (configRevision === null) {
      purchaseError.value = translate("积分规则尚未加载，暂时无法购买积分，请重新加载规则。");
      return;
    }
    if (!customMode.value) {
      const item = selectedPackage.value;
      if (!item) {
        purchaseError.value = translate("请选择充值档位或自定义金额");
        return;
      }
      body = {
        userId: targetId, requestId: purchaseRequestId.value, paymentCurrency: item.currency,
        paymentAmount: item.amount, packageId: item.id, note: purchaseNote.value.trim() || undefined,
        expectedConfigRevision: configRevision,
      };
    } else {
      const amount = purchaseAmount.value.trim();
      const bonus = purchaseBonus.value.trim();
      if (!decimalPattern.test(amount) || (decimalMicros(amount) ?? 0n) <= 0n) {
        purchaseAmountError.value = translate("实付金额须大于 0，最多 6 位小数");
        return;
      }
      if (bonus && !decimalPattern.test(bonus)) {
        purchaseBonusError.value = translate("赠送积分须为不小于 0 的金额，最多 6 位小数");
        return;
      }
      body = {
        userId: targetId, requestId: purchaseRequestId.value, paymentCurrency: purchaseCurrency.value,
        paymentAmount: amount, bonusPoints: bonus || undefined, note: purchaseNote.value.trim() || undefined,
        expectedConfigRevision: configRevision,
      };
    }
    const parsed = billingPointsPurchaseSchema.safeParse(body);
    if (!parsed.success) {
      purchaseError.value = parsed.error.issues.map(issue => translate(issue.message)).join("；");
      return;
    }
    body = parsed.data;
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
    const result = await props.request<PointsSnapshot>({
      method: "POST", url: "/api/multiTenant/billing/purchasePoints", data: body, signal: request.signal,
    });
    if (disposed || request.signal.aborted) return;
    balanceSnapshot.value = result;
    pendingPurchase.value = null;
    selectedPackageId.value = "";
    customMode.value = false;
    purchaseAmount.value = "";
    purchaseBonus.value = "";
    purchaseNote.value = "";
    purchaseRequestId.value = crypto.randomUUID();
    ElMessage.success(translate("积分已到账"));
  } catch (cause) {
    if (!disposed && !request.signal.aborted) {
      if ((cause as { status?: number } | null)?.status === 409) {
        // ACT: 规则版本冲突时本次请求确定未入账，清空冻结单号并刷新最新规则后重新确认。
        rulesChanged = true;
        pendingPurchase.value = null;
        purchaseRequestId.value = crypto.randomUUID();
        purchaseError.value = translate("积分规则已更新，请核对最新档位与汇率后重新确认。");
      } else {
        purchaseError.value = errorMessage(cause, translate("购买积分失败，请重试"));
      }
    }
  } finally {
    if (purchaseRequest === request) { purchaseRequest = undefined; purchaseSaving.value = false; }
    if (rulesChanged && !disposed) void loadBalance();
  }
}

async function abandonPending() {
  if (!hasPending.value || balanceSaving.value) return;
  try {
    await ElMessageBox.confirm(({ close }) => {
      closeReleasePrompt = close;
      return h("span", translate("上次充值结果尚未确认，放弃将生成新单号，请先刷新确认未重复入账。"));
    }, translate("放弃未确认的提交"), {
      type: "warning", confirmButtonText: translate("放弃并重填"), cancelButtonText: translate("继续等待确认"), closeOnClickModal: false,
    });
  } catch { return; }
  finally { closeReleasePrompt = undefined; }
  pendingPurchase.value = null;
  pendingCredit.value = null;
  purchaseRequestId.value = crypto.randomUUID();
  creditRequestId.value = crypto.randomUUID();
  purchaseError.value = "";
  creditError.value = "";
}

async function releaseReservation(transaction: PointsTransaction) {  if (!balanceVisible.value || !balanceTarget.value || mutationBusy.value || transaction.kind !== "model" || transaction.status !== "reserved") return;
  const userId = balanceTarget.value.id;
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
    const result = await props.request<{ released: boolean; snapshot: PointsSnapshot }>({
      method: "POST", url: "/api/multiTenant/billing/release", data: { userId, requestId, reason }, signal: request.signal,
    });
    if (disposed || request.signal.aborted || balanceTarget.value?.id !== userId) return;
    balanceSnapshot.value = result.snapshot;
    releaseReasons.delete(requestId);
    ElMessage.success(result.released ? translate("预占已释放") : translate("该预占已结束，请查看最新账目"));
  } catch (cause) {
    if (!disposed && !request.signal.aborted && cause !== "cancel" && cause !== "close") releaseError.value = errorMessage(cause, translate("释放预占失败，请重试"));
  } finally {
    closeReleasePrompt = undefined;
    if (releaseRequest === request) { releaseRequest = undefined; releaseTargetId.value = null; }
  }
}

async function loadUsers(): Promise<void> {
  listRequest?.abort();
  const request = new AbortController();
  listRequest = request;
  listLoading.value = true;
  listError.value = "";
  users.value = [];
  try {
    const result = await props.request<UsersPage>({
      method: "GET", url: "/api/multiTenant/users/list", signal: request.signal,
      params: { search: activeSearch.value, status: activeStatus.value, page: page.value, pageSize: pageSize.value },
    });
    if (disposed || request.signal.aborted || listRequest !== request) return;
    total.value = result.total;
    const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
    if (result.page > lastPage) {
      page.value = lastPage;
      await loadUsers();
      return;
    }
    users.value = result.items;
    page.value = result.page;
    pageSize.value = result.pageSize;
  } catch (cause) {
    if (!disposed && !request.signal.aborted && listRequest === request) listError.value = errorMessage(cause, translate("读取用户列表失败"));
  } finally { if (listRequest === request) listLoading.value = false; }
}

function submitSearch() {
  if (mutationBusy.value) return;
  activeSearch.value = search.value.trim();
  activeStatus.value = status.value;
  page.value = 1;
  void loadUsers();
}

function refresh() {
  if (!mutationBusy.value) void loadUsers();
}

function changePage(value: number) {
  if (mutationBusy.value || value === page.value) return;
  page.value = value;
  void loadUsers();
}

function changePageSize(value: number) {
  if (mutationBusy.value || value === pageSize.value) return;
  pageSize.value = value;
  page.value = 1;
  void loadUsers();
}

function clearForm() {
  formTarget.value = null;
  formUserName.value = "";
  formPassword.value = "";
  passwordConfirm.value = "";
  userNameError.value = "";
  passwordError.value = "";
  confirmationError.value = "";
  formError.value = "";
}

function openCreate() {
  if (mutationBusy.value || listLoading.value || balanceVisible.value) return;
  clearForm();
  formVisible.value = true;
}

function openPassword(user: UserItem) {
  if (mutationBusy.value || listLoading.value || balanceVisible.value) return;
  clearForm();
  formTarget.value = { id: user.id, userName: user.userName };
  formVisible.value = true;
}

async function saveForm() {
  if (!formVisible.value || mutationBusy.value) return;
  const target = formTarget.value ? { ...formTarget.value } : null;
  const name = formUserName.value.trim().normalize("NFKC");
  if (!target && (!name || name.length > 64 || name.toLowerCase().length > 64)) {
    userNameError.value = translate("账号长度应为 1 到 64 个字符");
    userNameInput.value?.focus();
    return;
  }
  if (!target && /[\s\u0000-\u001f\u007f]/.test(name)) {
    userNameError.value = translate("账号不能包含空白或控制字符");
    userNameInput.value?.focus();
    return;
  }
  if (formPassword.value.length < 8 || formPassword.value.length > 128) {
    passwordError.value = translate("密码长度应为 8 到 128 个字符");
    passwordInput.value?.focus();
    return;
  }
  if (formPassword.value !== passwordConfirm.value) {
    confirmationError.value = translate("两次输入的密码不一致");
    confirmationInput.value?.focus();
    return;
  }
  const request = new AbortController();
  mutationRequest = request;
  formSaving.value = true;
  formError.value = "";
  try {
    await props.request({
      method: target ? "PUT" : "POST", url: target ? "/api/multiTenant/users/password" : "/api/multiTenant/users/create",
      data: target ? { id: target.id, password: formPassword.value } : { userName: name, password: formPassword.value }, signal: request.signal,
    });
    if (disposed || request.signal.aborted) return;
    ElMessage.success(target ? translate("密码已重置") : translate("账号已创建"));
    formVisible.value = false;
    formPassword.value = "";
    passwordConfirm.value = "";
    if (!target) {
      search.value = "";
      activeSearch.value = "";
      status.value = "all";
      activeStatus.value = "all";
      page.value = 1;
    }
    await loadUsers();
  } catch (cause) {
    if (!disposed && !request.signal.aborted) formError.value = errorMessage(cause, translate("账号操作失败，请重试"));
  } finally {
    if (mutationRequest === request) { mutationRequest = undefined; formSaving.value = false; }
  }
}

async function changeState(user: UserItem) {
  if (mutationBusy.value || listLoading.value || balanceVisible.value) return;
  const target = { id: user.id, userName: user.userName, disabled: !user.disabled };
  const request = new AbortController();
  mutationRequest = request;
  stateTargetId.value = target.id;
  confirmingState = true;
  listError.value = "";
  try {
    await ElMessageBox.confirm(target.disabled ? t`确定禁用账号“${target.userName}”？` : t`确定启用账号“${target.userName}”？`, target.disabled ? translate("禁用") : translate("启用"), {
      type: "warning", confirmButtonText: translate("确认"), cancelButtonText: translate("取消"), closeOnClickModal: false,
    });
    confirmingState = false;
    if (disposed || request.signal.aborted) return;
    await props.request({ method: "PUT", url: "/api/multiTenant/users/state", data: { id: target.id, disabled: target.disabled }, signal: request.signal });
    if (disposed || request.signal.aborted) return;
    ElMessage.success(target.disabled ? translate("账号已禁用") : translate("账号已启用"));
    await loadUsers();
  } catch (cause) {
    if (!disposed && !request.signal.aborted && cause !== "cancel" && cause !== "close") listError.value = errorMessage(cause, translate("账号操作失败，请重试"));
  } finally {
    confirmingState = false;
    if (mutationRequest === request) { mutationRequest = undefined; stateTargetId.value = null; }
  }
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}

watch(hasPending, value => {
  if (value) window.addEventListener("beforeunload", handleBeforeUnload);
  else window.removeEventListener("beforeunload", handleBeforeUnload);
}, { immediate: true });

onBeforeRouteLeave(async () => {
  if (!hasPending.value) return true;
  try {
    await ElMessageBox.confirm(
      translate("存在尚未确认的充值或加款结果，离开后可能丢失原单号并产生重复入账。确认离开用户管理？"),
      translate("离开用户管理"),
      { type: "warning", confirmButtonText: translate("确认离开"), cancelButtonText: translate("留在此页"), closeOnClickModal: false },
    );
    return true;
  } catch { return false; }
});

onMounted(() => { void loadUsers(); });
onBeforeUnmount(() => {
  disposed = true;
  window.removeEventListener("beforeunload", handleBeforeUnload);
  listRequest?.abort();
  mutationRequest?.abort();
  balanceRequest?.abort();
  creditRequest?.abort();
  purchaseRequest?.abort();
  releaseRequest?.abort();
  closeReleasePrompt?.();
  if (confirmingState) ElMessageBox.close();
  formPassword.value = "";
  passwordConfirm.value = "";
});
</script>

<style lang="scss" scoped>
.usersPage {
  display: grid;
  gap: 24px;
  width: 100%;
  min-width: 0;
  color: var(--el-text-color-primary);

  :deep(.el-button + .el-button) { margin-left: 0; }

  .pageHeading {
    h1 { margin: 0; font-size: 26px; font-weight: 600; line-height: 1.4; letter-spacing: 0; }
  }
  .usersToolbar {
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
      .searchField { width: 220px; max-width: 100%; }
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
  .usersList {
    min-width: 0;
    min-height: 160px;
    overflow: hidden;
    border: 1px solid var(--el-border-color-light);
    border-radius: 16px;
    background: var(--el-bg-color);

    :deep(.el-table__cell) { padding: 13px 0; }
    .accountName { color: var(--el-text-color-primary); font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
    .timeText { font-size: 13px; font-variant-numeric: tabular-nums; }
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
  .usersPagination {
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 12px;

    :deep(.btn-prev), :deep(.btn-next), :deep(.el-pager li) { min-width: 36px; height: 36px; }
    :deep(.el-pagination__sizes) { margin: 0; }
  }
  @media (max-width: 600px) {
    .pageHeading { h1 { font-size: 24px; } }
    .usersToolbar {
      .searchForm { width: 100%; .searchField, .statusField { width: 100%; } }
      .createButton { width: 100%; }
    }
    .usersPagination {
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

  .targetIdentity {
    display: grid;
    gap: 6px;

    span { color: var(--el-text-color-regular); font-size: 13px; }
    strong { font-size: 14px; overflow-wrap: anywhere; }
    .resetDescription { margin: 2px 0 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
  }
  .userForm {
    :deep(.el-form-item) { margin-bottom: 18px; }
    :deep(.el-input__wrapper) { min-height: 44px; }
    :deep(.el-form-item__error) { position: static; padding-top: 6px; line-height: 1.5; overflow-wrap: anywhere; }
  }
}
.balanceContent {
  display: grid;
  gap: 18px;
  max-height: calc(100dvh - 220px);
  overflow-y: auto;
  min-width: 0;

  :deep(.el-button + .el-button) { margin-left: 0; }

  .balanceHeading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;

    strong { min-width: 0; font-size: 15px; overflow-wrap: anywhere; }
    .el-button { min-height: 36px; margin: 0; }
  }
  .walletOverview {
    display: grid;
    gap: 20px;
    min-height: 100px;
  }
  .rulesUnavailable {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;

    .el-alert { flex: 1 1 260px; }
    .el-button { min-height: 36px; margin: 0; }
  }
  .pointsCard {
    padding: 22px;
    border: 1px solid var(--el-color-primary-light-7);
    border-radius: 16px;
    background: var(--el-color-primary-light-9);

    .pointsHeader {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 16px;

      h3 { margin: 0; font-size: 15px; font-weight: 600; }
      .pointsRate { color: var(--el-text-color-regular); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
    }
    .pointsStats {
      display: grid;
      grid-template-columns: 1.4fr 1fr 1fr;
      gap: 16px;
      margin: 16px 0 0;

      > div { display: grid; gap: 6px; min-width: 0; }
      dt { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.5; }
      dd { margin: 0; font-size: 20px; font-weight: 600; line-height: 1.4; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
      .primaryStat dd { color: var(--el-color-primary); font-size: 32px; }
      .pointsUnit { margin-inline-start: 6px; color: var(--el-text-color-regular); font-size: 13px; font-weight: 500; }
    }
  }
  .legacyWallets {
    min-width: 0;

    h4 { margin: 0 0 8px; color: var(--el-text-color-regular); font-size: 13px; font-weight: 600; }
    .walletList {
      margin: 0;

      .walletRow {
        display: grid;
        grid-template-columns: 54px repeat(3, minmax(0, 1fr));
        align-items: start;
        gap: 16px;
        padding: 16px 0;
        border-bottom: 1px solid var(--el-border-color-lighter);

        dt { font-size: 14px; font-weight: 600; line-height: 1.6; }
        dd {
          display: grid;
          gap: 6px;
          min-width: 0;
          margin: 0;

          span { color: var(--el-text-color-regular); font-size: 13px; }
          strong { font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
        }
      }
    }
  }
  .purchaseSection {
    display: grid;
    gap: 16px;
    min-width: 0;
    padding-top: 20px;
    border-top: 1px solid var(--el-border-color-light);

    .purchaseHeader {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;

      h3 { margin: 0; font-size: 15px; font-weight: 600; }
    }
    .purchaseTabs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;

      .purchaseTab {
        min-height: 36px;
        padding: 0 14px;
        border: 1px solid var(--el-color-primary-light-7);
        border-radius: var(--el-border-radius-base);
        background: var(--el-color-primary-light-9);
        color: var(--el-color-primary);
        font-size: 13px;
        cursor: pointer;

        &.secondary { border-color: transparent; background: var(--el-fill-color-light); color: var(--el-text-color-regular); font-size: 12px; }
        &.active { border-color: var(--el-color-primary); }
        &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
        &:disabled { opacity: 0.6; cursor: default; }
      }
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
    .legacyCredit {
      display: grid;
      gap: 16px;

      .legacyHint { margin: 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; }
      .creditForm {
        display: grid;
        grid-template-columns: 140px minmax(0, 1fr);
        gap: 0 16px;

        .noteField { grid-column: 1 / -1; }
        .el-select { width: 100%; }
        :deep(.el-form-item) { margin-bottom: 20px; }
        :deep(.el-input__wrapper), :deep(.el-select__wrapper) { min-height: 44px; }
        :deep(.el-form-item__error) { position: static; padding-top: 6px; line-height: 1.5; overflow-wrap: anywhere; }
      }
    }
  }
  .transactionsSection {
    min-width: 0;

    :deep(.el-table__cell) { padding: 13px 0; }
    h3 { margin: 0 0 16px; font-size: 15px; font-weight: 600; }
    .rowActions {
      display: inline-flex;
      flex-wrap: nowrap;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      .el-button { min-height: 28px; margin: 0; padding: 4px 6px; font-size: 13px; }
      .el-button + .el-button { margin-left: 0; }
    }
    .moneyText { font-variant-numeric: tabular-nums; white-space: nowrap; }
    .purchaseText { margin: 0; line-height: 1.6; overflow-wrap: anywhere; }
    .noteText { display: block; margin-top: 3px; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
    .releaseButton { min-height: 28px; margin: 0; padding: 4px 6px; font-size: 13px; }
    .el-alert { margin-top: 16px; }
  }
  @media (max-width: 600px) {
    .pointsCard .pointsStats { grid-template-columns: minmax(0, 1fr); }
    .legacyWallets .walletList .walletRow {
      grid-template-columns: repeat(2, minmax(0, 1fr));

      dt { grid-column: 1 / -1; }
    }
    .purchaseSection {
      .packageGrid { grid-template-columns: minmax(0, 1fr); }
      .purchaseForm .purchaseFields { grid-template-columns: minmax(0, 1fr); }
      .legacyCredit .creditForm { grid-template-columns: minmax(0, 1fr); }
      .purchaseTabs .purchaseTab { flex: 1 1 100%; }
      .purchaseActions .el-button { width: 100%; }
    }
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
