import { z } from "zod";
import { modelAmountSchema } from "@toonflow/multi-tenant-models/config";

export const paymentCurrencySchema = z.enum(["CNY", "USD"]);
export const billingCurrencySchema = z.enum(["CNY", "USD", "POINTS"]);
export const rechargePackageIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
export const pointsRateSchema = modelAmountSchema.refine(value => /[1-9]/.test(value), "兑换比例必须大于 0");
export const welcomePointsSchema = z.string().superRefine((value, ctx) => {
  if (!/^(?:0|[1-9]\d*)$/.test(value)) {
    ctx.addIssue({ code: "custom", message: "新用户赠送积分必须为非负整数" });
  } else if (value.length > 10 || Number(value) > 1000000000) {
    ctx.addIssue({ code: "custom", message: "新用户赠送积分不能超过 1000000000" });
  }
});

export const rechargePackageSchema = z.strictObject({
  id: z.string().regex(rechargePackageIdPattern),
  name: z.string().trim().min(1).max(40),
  currency: paymentCurrencySchema,
  amount: modelAmountSchema.refine(value => /[1-9]/.test(value), "充值金额必须大于 0"),
  basePoints: modelAmountSchema.refine(value => /[1-9]/.test(value), "基础积分必须大于 0"),
  bonusPoints: modelAmountSchema,
  enabled: z.boolean(),
  sortOrder: z.number().int().min(0).max(9999),
});

export const pointsConfigSchema = z.strictObject({
  unitName: z.string().trim().min(1).max(16),
  rates: z.strictObject({ CNY: pointsRateSchema, USD: pointsRateSchema }),
  displayDecimals: z.number().int().min(0).max(4),
  welcomePoints: welcomePointsSchema.default("200"),
  packages: z.array(rechargePackageSchema).max(20).superRefine((items, ctx) => {
    if (new Set(items.map(item => item.id)).size !== items.length) {
      ctx.addIssue({ code: "custom", message: "充值档位 ID 不能重复" });
    }
  }),
});
export const pointsConfigRevisionSchema = z.number().int().min(0).max(2147483646);

export const billingCreditSchema = z.strictObject({
  userId: z.uuid(),
  currency: billingCurrencySchema,
  amount: modelAmountSchema.refine(value => /[1-9]/.test(value), "充值金额必须大于 0"),
  requestId: z.uuid(),
  note: z.string().trim().max(256).optional(),
});

export const billingPointsPurchaseSchema = z.strictObject({
  userId: z.uuid(),
  requestId: z.uuid(),
  expectedConfigRevision: pointsConfigRevisionSchema.optional(),
  paymentCurrency: paymentCurrencySchema,
  paymentAmount: modelAmountSchema.refine(value => /[1-9]/.test(value), "支付金额必须大于 0"),
  packageId: z.string().trim().min(1).max(64).optional(),
  bonusPoints: modelAmountSchema.optional(),
  note: z.string().trim().max(256).optional(),
}).superRefine((value, ctx) => {
  if (value.packageId !== undefined && value.bonusPoints !== undefined) {
    ctx.addIssue({ code: "custom", path: ["bonusPoints"], message: "选择充值档位时不能额外传入自定义赠送积分" });
  }
});

export const orgRoleSchema = z.enum(["owner", "admin", "member"]);
export const orgCodeSchema = z.string().trim().min(2).max(32)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,31}$/, "企业编码须为 2–32 位字母、数字、下划线或短横线")
  .transform(value => value.toLowerCase());
export const createOrganizationSchema = z.strictObject({
  name: z.string().trim().min(1).max(64),
  code: orgCodeSchema,
  note: z.string().trim().max(256).optional(),
});
export const updateOrganizationSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1).max(64),
  disabled: z.boolean(),
  note: z.string().trim().max(256).optional(),
});
export const listOrganizationsSchema = z.strictObject({
  search: z.string().trim().max(64).optional(),
  status: z.enum(["all", "enabled", "disabled"]).optional(),
  page: z.number().int().min(1).max(100000000).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
});
export const saveOrgMemberSchema = z.strictObject({
  orgId: z.uuid(),
  userId: z.uuid(),
  role: orgRoleSchema,
  quota: modelAmountSchema.nullable(),
  resetUsed: z.boolean().optional(),
});
export const removeOrgMemberSchema = z.strictObject({ orgId: z.uuid(), userId: z.uuid() });
export const purchaseOrgPointsSchema = z.strictObject({
  orgId: z.uuid(),
  requestId: z.uuid(),
  expectedConfigRevision: pointsConfigRevisionSchema.optional(),
  paymentCurrency: paymentCurrencySchema,
  paymentAmount: modelAmountSchema.refine(value => /[1-9]/.test(value), "支付金额必须大于 0"),
  packageId: z.string().trim().min(1).max(64).optional(),
  bonusPoints: modelAmountSchema.optional(),
  note: z.string().trim().max(256).optional(),
}).superRefine((value, ctx) => {
  if (value.packageId !== undefined && value.bonusPoints !== undefined) {
    ctx.addIssue({ code: "custom", path: ["bonusPoints"], message: "选择充值档位时不能额外传入自定义赠送积分" });
  }
});

export const redemptionCodeStatusSchema = z.enum(["active", "redeemed", "revoked"]);
export const createRedemptionBatchSchema = z.strictObject({
  batchName: z.string().trim().min(1).max(64),
  count: z.number().int().min(1).max(200),
  points: modelAmountSchema.refine(value => /[1-9]/.test(value), "兑换积分必须大于 0"),
  expiresAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  note: z.string().trim().max(256).optional(),
});
export const listRedemptionCodesSchema = z.strictObject({
  status: z.union([z.literal("all"), redemptionCodeStatusSchema]).optional(),
  batchId: z.uuid().optional(),
  search: z.string().trim().max(64).optional(),
  page: z.number().int().min(1).max(100000000).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
});
export const revokeRedemptionCodeSchema = z.strictObject({
  codeHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  batchId: z.uuid().optional(),
}).refine(value => !!value.codeHash !== !!value.batchId, "兑换码哈希与批次 ID 必须且只能提供一个");
export const redeemCodeInputSchema = z.strictObject({ code: z.string().trim().min(6).max(64) });
export const adminLedgerQuerySchema = z.strictObject({
  userId: z.union([
    z.uuid(),
    z.string().regex(/^org:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
  ]).optional(),
  kind: z.union([z.literal("all"), z.enum(["credit", "model"])]).optional(),
  status: z.union([z.literal("all"), z.enum(["reserved", "settled", "released"])]).optional(),
  currency: z.union([z.literal("all"), billingCurrencySchema]).optional(),
  startAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  endAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  page: z.number().int().min(1).max(100000000).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
}).refine(value => value.startAt === undefined || value.endAt === undefined || value.startAt <= value.endAt, "开始时间不能晚于结束时间");
export const userLedgerQuerySchema = z.strictObject({
  page: z.number().int().min(1).max(100000000).optional(),
  limit: z.number().int().min(1).max(50).optional(),
  kind: z.enum(["all", "credit", "model"]).optional(),
});
export const orgLedgerQuerySchema = z.strictObject({
  kind: z.enum(["all", "credit", "model"]).optional(),
  memberUserId: z.uuid().optional(),
  projectName: z.string().trim().min(1).max(64).optional(),
  startAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  endAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  page: z.number().int().min(1).max(100000000).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}).refine(value => value.startAt === undefined || value.endAt === undefined || value.startAt <= value.endAt, "开始时间不能晚于结束时间");
export const auditLogQuerySchema = z.strictObject({
  action: z.string().trim().min(1).max(64).optional(),
  actorId: z.string().trim().min(1).max(64).optional(),
  actorKeyword: z.string().trim().min(1).max(64).optional(),
  startAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  endAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  page: z.number().int().min(1).max(100000000).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
}).refine(value => value.startAt === undefined || value.endAt === undefined || value.startAt <= value.endAt, "开始时间不能晚于结束时间")
  .refine(value => !value.actorId || !value.actorKeyword, "操作人 ID 与关键词只能提供一个");

const tokenCount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const billingUsageSchema = z.strictObject({
  input: tokenCount.optional(),
  output: tokenCount.optional(),
  cacheRead: tokenCount.optional(),
  cacheWrite: tokenCount.optional(),
  requests: tokenCount.optional(),
  seconds: z.number().finite().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
});

export type PaymentCurrency = z.infer<typeof paymentCurrencySchema>;
export type RechargePackage = z.infer<typeof rechargePackageSchema>;
export type PointsConfig = z.infer<typeof pointsConfigSchema>;
export type PointsConfigSnapshot = { config: PointsConfig; revision: number };
export type PublicPointsMeta = {
  unitName: string;
  displayDecimals: number;
  rates: { CNY: string; USD: string };
  welcomePoints?: string;
};
export type BillingPointsPurchase = z.infer<typeof billingPointsPurchaseSchema>;
export type OrgRole = z.infer<typeof orgRoleSchema>;
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
export type ListOrganizationsInput = z.infer<typeof listOrganizationsSchema>;
export type SaveOrgMemberInput = z.infer<typeof saveOrgMemberSchema>;
export type RemoveOrgMemberInput = z.infer<typeof removeOrgMemberSchema>;
export type PurchaseOrgPointsInput = z.infer<typeof purchaseOrgPointsSchema>;
export type BillingPurchaseSummary = {
  paymentCurrency: PaymentCurrency;
  paymentAmount: string;
  exchangeRate: string;
  basePoints: string;
  bonusPoints: string;
  totalPoints: string;
  packageId?: string;
  packageName?: string;
};
export type BillingCurrency = z.infer<typeof billingCurrencySchema>;
export type BillingCredit = z.infer<typeof billingCreditSchema>;
export type BillingUsage = z.infer<typeof billingUsageSchema>;
export type BillingWallet = { currency: BillingCurrency; balance: string; reserved: string; available: string };
export type PointsPackage = {
  id: string;
  name: string;
  fiatCurrency: PaymentCurrency;
  fiatAmount: string;
  basePoints: string;
  bonusPoints: string;
  totalPoints: string;
  tag?: string;
};
export type BillingTransaction = {
  id: string;
  kind: "credit" | "model";
  status: "reserved" | "settled" | "released";
  amount: string;
  currency: BillingCurrency;
  createdAt: number;
  label: string;
  note: string;
  purchase?: BillingPurchaseSummary;
  reservedAmount?: string;
  memberUserId?: string;
  memberUserName?: string;
  projectName?: string;
};
export type BillingSnapshot = {
  wallets: BillingWallet[];
  pointsWallet: BillingWallet;
  pointsConfig: PublicPointsMeta;
  packages: PointsPackage[];
  transactions: BillingTransaction[];
  organization?: UserOrganizationInfo | null;
};
export type OrganizationSummary = {
  id: string;
  name: string;
  code: string;
  disabled: boolean;
  note: string;
  memberCount: number;
  pointsWallet: BillingWallet;
  createdAt: number;
  updatedAt: number;
};
export type OrgMemberItem = {
  userId: string;
  userName: string;
  userDisabled: boolean;
  role: OrgRole;
  quota: string | null;
  used: string;
  reserved: string;
  remainingQuota: string | null;
  createdAt: number;
  updatedAt: number;
};
export type OrganizationDetail = {
  organization: OrganizationSummary;
  members: OrgMemberItem[];
  transactions: BillingTransaction[];
  pointsConfig: PublicPointsMeta;
};
export type UserOrganizationInfo = {
  id: string;
  name: string;
  code: string;
  role: OrgRole;
  disabled: boolean;
  poolWallet: BillingWallet;
  quota: string | null;
  used: string;
  reserved: string;
  remainingQuota: string | null;
};
export type BillingChargeReceipt = { status: "reserved" | "settled" | "released"; amount: string; currency: BillingCurrency };
export type BillingReleaseMetadata = { actorId: string; reason: string };
export type BillingSettlement = { amount: string; currency: BillingCurrency; capped: boolean; status: "settled" | "released" };
export type RedemptionCodeInput = z.infer<typeof createRedemptionBatchSchema>;
export type ListRedemptionCodesInput = z.infer<typeof listRedemptionCodesSchema>;
export type RevokeRedemptionCodeInput = z.infer<typeof revokeRedemptionCodeSchema>;
export type RedemptionCodeItem = {
  codeHash: string;
  codeMasked: string;
  batchId: string;
  batchName: string;
  points: string;
  status: "active" | "redeemed" | "revoked";
  expiresAt: number;
  redeemedBy: string | null;
  redeemedByName?: string;
  redeemedAt: number;
  createdBy: string;
  createdAt: number;
  note: string;
};
export type CreatedRedemptionBatch = {
  batchId: string;
  batchName: string;
  points: string;
  expiresAt: number;
  codes: string[];
};
export type RedeemCodeResult = {
  points: string;
  codeMasked: string;
  batchName: string;
  snapshot: BillingSnapshot;
};
export type AdminLedgerQuery = z.infer<typeof adminLedgerQuerySchema>;
export type UserLedgerQuery = z.infer<typeof userLedgerQuerySchema>;
export type OrgLedgerQuery = z.infer<typeof orgLedgerQuerySchema>;
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;
export type AdminBillingLedgerItem = {
  id: string;
  userId: string;
  userName: string;
  kind: BillingTransaction["kind"];
  status: BillingTransaction["status"];
  currency: BillingCurrency;
  amount: string;
  reservedAmount: string;
  createdAt: number;
  label: string;
  note: string;
  purchase?: BillingPurchaseSummary;
  projectName?: string;
  summary: string;
};
export type CommercialOverviewSnapshot = {
  days: 7 | 30 | 90;
  generatedAt: number;
  pointsConfig: PublicPointsMeta;
  summary: {
    totalUsers: number;
    activeUsers: number;
    disabledUsers: number;
    totalAvailablePoints: string;
    totalReservedPoints: string;
    cashRevenueCny: string;
    cashRevenueUsd: string;
    pointsSold: string;
    pointsBonus: string;
    pointsRedeemed: string;
    pointsConsumed: string;
    estimatedCostCny: string;
    estimatedCostUsd: string;
    estimatedGrossProfitCny: string;
  };
  dailyTrend: Array<{ date: string; pointsConsumed: string; pointsPurchased: string; requests: number }>;
  topModels: Array<{ label: string; type: string; requests: number; pointsConsumed: string; currency: BillingCurrency }>;
  topUsers: Array<{ userId: string; userName: string; requests: number; pointsConsumed: string }>;
  topProjects: Array<{ projectName: string; requests: number; pointsConsumed: string }>;
  recentAudits: AuditLogSummary[];
  estimatedCostConfigured: boolean;
  note: string;
};
export type OrgAdminOverview = {
  organization: OrganizationSummary;
  poolWallet: BillingWallet;
  memberCount: number;
  activeMemberCount: number;
  periodDays: 7 | 30 | 90;
  consumedPoints: string;
  rechargedPoints: string;
  dailyTrend: Array<{ date: string; consumedPoints: string; rechargedPoints: string }>;
  memberRanking: Array<{
    userId: string;
    userName: string;
    role: OrgRole;
    consumedPoints: string;
    callCount: number;
  }>;
  topProjects: Array<{ projectName: string; consumedPoints: string; callCount: number }>;
};
export type OrgManagedMember = {
  id: string;
  userName: string;
  disabled: boolean;
  createdAt: number;
  lastLoginAt: number;
};
export type OrgAdminAccess = {
  organization: {
    id: string;
    name: string;
    code: string;
    walletOwnerId: string;
    disabled: boolean;
    note: string;
    createdAt: number;
    updatedAt: number;
  };
  member: {
    userId: string;
    orgId: string;
    role: OrgRole;
    quotaMicros: number;
    usedMicros: number;
    reservedMicros: number;
    createdAt: number;
    updatedAt: number;
  };
};
export type OrgRedeemCodeResult = {
  pointsMicros: number;
  points: string;
  unitName: string;
  batchName: string;
  poolWallet: BillingWallet;
};
export type AuditLogSummary = {
  id: string;
  actorId: string;
  actorName?: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: number;
};
export type AuditLogItem = AuditLogSummary & { details: Record<string, unknown> };
export type AuditRecordInput = {
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  details?: Record<string, unknown>;
};

export function getDefaultPointsConfig(): PointsConfig {
  return {
    unitName: "积分",
    rates: { CNY: "100", USD: "720" },
    displayDecimals: 2,
    welcomePoints: "200",
    packages: [
      { id: "starter100", name: "基础充值包", currency: "CNY", amount: "100", basePoints: "10000", bonusPoints: "0", enabled: true, sortOrder: 0 },
      { id: "growth500", name: "企业成长包", currency: "CNY", amount: "500", basePoints: "50000", bonusPoints: "5000", enabled: true, sortOrder: 1 },
      { id: "enterprise1000", name: "企业旗舰包", currency: "CNY", amount: "1000", basePoints: "100000", bonusPoints: "20000", enabled: true, sortOrder: 2 },
    ],
  };
}

export function normalizePointsConfig(config: PointsConfig): PointsConfig {
  return {
    ...config,
    rates: { ...config.rates },
    packages: config.packages.map(item => ({ ...item }))
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((item, index) => ({ ...item, sortOrder: index })),
  };
}

export function decimalToMicros(value: string): bigint {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(value)) throw new Error("金额格式无效");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole!) * 1000000n + BigInt(fraction.padEnd(6, "0"));
}

export function microsToDecimal(value: bigint): string {
  if (value < 0n) throw new Error("金额不能为负");
  const whole = value / 1000000n;
  const fraction = (value % 1000000n).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function convertPaymentToPoints(paymentAmount: string, rate: string): string {
  const amountMicros = decimalToMicros(paymentAmount);
  const rateMicros = decimalToMicros(rate);
  const pointsMicros = (amountMicros * rateMicros + 500000n) / 1000000n;
  if (pointsMicros <= 0n || pointsMicros > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw Object.assign(new Error("积分金额超出可处理上限"), { status: 400 });
  }
  return microsToDecimal(pointsMicros);
}

export function addDecimalAmounts(left: string, right: string): string {
  const result = decimalToMicros(left) + decimalToMicros(right);
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw Object.assign(new Error("积分金额超出可处理上限"), { status: 400 });
  }
  return microsToDecimal(result);
}

export function convertPointsToFiat(pointsAmount: string, rate: string, decimals = 2): string {
  const pointsMicros = decimalToMicros(pointsAmount);
  const rateMicros = decimalToMicros(rate);
  if (rateMicros <= 0n) throw Object.assign(new Error("兑换比例必须大于 0"), { status: 400 });
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 6) {
    throw Object.assign(new Error("换算精度必须为 0 到 6"), { status: 400 });
  }
  if (pointsMicros === 0n) return "0";
  const scale = 10n ** BigInt(decimals);
  const rounded = (pointsMicros * scale + rateMicros / 2n) / rateMicros;
  if (rounded === 0n) return decimals === 0 ? "<1" : `<0.${"0".repeat(decimals - 1)}1`;
  const whole = rounded / scale;
  const fraction = decimals === 0 ? "" : (rounded % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function formatPointsDisplay(value: string, decimals = 2): string {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 6) throw new Error("展示精度必须为 0 到 6");
  const micros = decimalToMicros(value);
  const unit = 10n ** BigInt(6 - decimals);
  const rounded = (micros + unit / 2n) / unit;
  if (micros > 0n && rounded === 0n) return `<${microsToDecimal(unit)}`;
  const whole = rounded / (10n ** BigInt(decimals));
  const fraction = decimals === 0 ? "" : (rounded % (10n ** BigInt(decimals))).toString().padStart(decimals, "0").replace(/0+$/, "");
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${grouped}.${fraction}` : grouped;
}
