import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { openDatabase } from "@toonflow/multi-tenant-db";
import type {
  AdminDatabase, AuditLogRecord, BillingRecord, OrganizationRecord, OrgMemberRecord, QueryBillingLedgerOptions, WalletRecord,
} from "@toonflow/multi-tenant-db";
import { calculateModelPrice } from "@toonflow/multi-tenant-models";
import { modelAmountSchema, modelPriceSchema, modelRouteSchema } from "@toonflow/multi-tenant-models/config";
import type { ModelRoute } from "@toonflow/multi-tenant-models/config";
import {
  addDecimalAmounts, adminLedgerQuerySchema, auditLogQuerySchema, billingCreditSchema, billingCurrencySchema, billingPointsPurchaseSchema,
  billingUsageSchema, createOrganizationSchema, createRedemptionBatchSchema,
  convertPaymentToPoints, convertPointsToFiat, decimalToMicros, getDefaultPointsConfig, normalizePointsConfig, paymentCurrencySchema,
  orgLedgerQuerySchema, pointsConfigRevisionSchema, pointsConfigSchema, pointsRateSchema, rechargePackageIdPattern, redeemCodeInputSchema,
  removeOrgMemberSchema, revokeRedemptionCodeSchema, listOrganizationsSchema, listRedemptionCodesSchema, purchaseOrgPointsSchema,
  saveOrgMemberSchema, updateOrganizationSchema, userLedgerQuerySchema,
} from "./config";
import type {
  AdminBillingLedgerItem, AdminLedgerQuery, AuditLogItem, AuditLogQuery, AuditRecordInput,
  BillingChargeReceipt, BillingCredit, BillingPointsPurchase, BillingPurchaseSummary, BillingReleaseMetadata,
  BillingSettlement, BillingSnapshot, BillingTransaction, BillingUsage, BillingWallet, CommercialOverviewSnapshot, CreateOrganizationInput,
  CreatedRedemptionBatch, ListOrganizationsInput, ListRedemptionCodesInput, OrgAdminAccess, OrgAdminOverview, OrgLedgerQuery,
  OrgManagedMember, OrgMemberItem, OrgRedeemCodeResult, OrganizationDetail, OrganizationSummary,
  PointsConfig, PointsConfigSnapshot, PointsPackage, PurchaseOrgPointsInput, RedeemCodeResult, RedemptionCodeInput, RedemptionCodeItem,
  RemoveOrgMemberInput, RevokeRedemptionCodeInput, SaveOrgMemberInput, UserLedgerQuery, UserOrganizationInfo,
} from "./config";

export {
  addDecimalAmounts, adminLedgerQuerySchema, auditLogQuerySchema, billingCreditSchema, billingCurrencySchema, billingPointsPurchaseSchema,
  billingUsageSchema, createOrganizationSchema, createRedemptionBatchSchema,
  convertPaymentToPoints, convertPointsToFiat, decimalToMicros, formatPointsDisplay, getDefaultPointsConfig, microsToDecimal,
  normalizePointsConfig, orgLedgerQuerySchema, paymentCurrencySchema, pointsConfigRevisionSchema, pointsConfigSchema, pointsRateSchema,
  orgCodeSchema, orgRoleSchema, rechargePackageIdPattern, rechargePackageSchema, redeemCodeInputSchema, redemptionCodeStatusSchema,
  removeOrgMemberSchema, revokeRedemptionCodeSchema, listOrganizationsSchema, listRedemptionCodesSchema, purchaseOrgPointsSchema,
  saveOrgMemberSchema, updateOrganizationSchema, userLedgerQuerySchema,
} from "./config";
export type {
  AdminBillingLedgerItem, AdminLedgerQuery, AuditLogItem, AuditLogQuery, AuditLogSummary, AuditRecordInput,
  BillingChargeReceipt, BillingCredit, BillingCurrency, BillingPointsPurchase, BillingPurchaseSummary,
  BillingReleaseMetadata, BillingSettlement, BillingSnapshot, BillingTransaction, BillingUsage, BillingWallet,
  CommercialOverviewSnapshot, CreateOrganizationInput, CreatedRedemptionBatch, ListOrganizationsInput, ListRedemptionCodesInput,
  OrgAdminAccess, OrgAdminOverview, OrgLedgerQuery, OrgManagedMember, OrgMemberItem, OrgRedeemCodeResult,
  OrganizationDetail, OrganizationSummary, OrgRole, PaymentCurrency, PointsConfig, PointsConfigSnapshot,
  PointsPackage, PublicPointsMeta, PurchaseOrgPointsInput, RechargePackage, RedeemCodeResult, RedemptionCodeInput, RedemptionCodeItem,
  RemoveOrgMemberInput, RevokeRedemptionCodeInput, SaveOrgMemberInput, UserLedgerQuery, UserOrganizationInfo,
} from "./config";

const safeMicrosSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const timeSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const walletOwnerIdSchema = z.union([z.uuid(), z.string().regex(/^org:[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)]);
const walletSchema = z.object({
  userId: walletOwnerIdSchema, currency: billingCurrencySchema, balanceMicros: safeMicrosSchema, reservedMicros: safeMicrosSchema,
}).refine(wallet => wallet.reservedMicros <= wallet.balanceMicros);
const recordSchema = z.object({
  requestId: z.uuid(), userId: walletOwnerIdSchema, currency: billingCurrencySchema,
  kind: z.enum(["credit", "model"]), status: z.enum(["reserved", "settled", "released"]),
  requestHash: z.string().regex(/^[a-f0-9]{64}$/), reservedMicros: safeMicrosSchema, amountMicros: safeMicrosSchema,
  details: z.record(z.string(), z.unknown()), usage: z.record(z.string(), z.unknown()).nullable(),
  createdAt: timeSchema, updatedAt: timeSchema,
}).refine(record => record.kind === "credit"
  ? record.status === "settled" && record.reservedMicros === 0 && record.amountMicros > 0
  : record.status === "settled" ? record.amountMicros <= record.reservedMicros : record.amountMicros === 0);
const chargeDetailsSchema = z.object({
  routeId: z.uuid(), label: z.string().trim().min(1).max(128), type: z.enum(["text", "image", "video", "audio"]),
  revision: z.number().int().min(1).max(2147483647), salePrice: modelPriceSchema, costPrice: modelPriceSchema.nullable(),
});
const orgRecordMarkerSchema = z.object({ orgId: z.uuid(), memberUserId: z.uuid() }).passthrough();
const reserveSchema = z.strictObject({
  userId: z.uuid(), requestId: z.uuid(), requestHash: z.string().regex(/^[a-f0-9]{64}$/),
  route: modelRouteSchema, revision: z.number().int().min(1).max(2147483647), maximumUsage: billingUsageSchema,
  projectName: z.string().trim().min(1).max(64).optional(),
  recoverExisting: z.boolean().optional(),
});
const releaseMetadataSchema = z.strictObject({
  actorId: z.string().trim().min(1).max(64),
  reason: z.string().trim().min(1).max(256),
});
const purchaseSummarySchema = z.strictObject({
  paymentCurrency: paymentCurrencySchema,
  paymentAmount: modelAmountSchema,
  exchangeRate: pointsRateSchema,
  basePoints: modelAmountSchema,
  bonusPoints: modelAmountSchema,
  totalPoints: modelAmountSchema,
  packageId: z.string().regex(rechargePackageIdPattern).optional(),
  packageName: z.string().trim().min(1).max(40).optional(),
});
const redemptionAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const auditRecordSchema = z.strictObject({
  actorId: z.string().trim().min(1).max(64),
  action: z.string().trim().min(1).max(64).regex(/^[a-z][a-zA-Z0-9.]*$/),
  targetType: z.string().trim().min(1).max(32),
  targetId: z.string().trim().min(1).max(64),
  summary: z.string().trim().min(1).max(256),
  details: z.record(z.string(), z.json()).optional(),
});

function fail(message: string, status: number): never { throw Object.assign(new Error(message), { status }); }

function micros(value: string) {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(value)) fail("计费金额无效", 400);
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole!) * 1000000n + BigInt(fraction.padEnd(6, "0"));
}

function safeMicros(value: bigint) {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) fail("计费金额超出可处理范围", 400);
  return Number(value);
}

function amount(value: number | bigint) {
  const units = typeof value === "bigint" ? value : BigInt(value);
  const fraction = (units % 1000000n).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${units / 1000000n}.${fraction}` : (units / 1000000n).toString();
}

function signedAmount(value: bigint) {
  return value < 0n ? `-${amount(-value)}` : amount(value);
}

function normalizeRedemptionCode(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

function redemptionCodeHash(value: string) {
  return createHash("sha256").update(normalizeRedemptionCode(value)).digest("hex");
}

function randomRedemptionCode() {
  const bytes = randomBytes(12);
  let suffix = "";
  for (const byte of bytes) suffix += redemptionAlphabet[byte & 31];
  return `HJTV-${suffix.slice(0, 4)}-${suffix.slice(4, 8)}-${suffix.slice(8, 12)}`;
}

function deterministicUuid(value: string) {
  const hex = createHash("sha256").update(value).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${(8 | (Number.parseInt(hex[16]!, 16) & 3)).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function orgWalletUserId(orgId: string) {
  return `org:${z.uuid().parse(orgId)}`;
}

function maskRedemptionCode(code: string) {
  const groups = code.split("-");
  return `${groups[0]}-****-****-${groups[3]}`;
}

function auditDetailActorName(details: Record<string, unknown>) {
  for (const key of ["actorName", "userName"]) {
    const value = details[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 64);
  }
  return undefined;
}

function storedAudit(record: AuditLogRecord, actorName?: string): AuditLogItem {
  const resolvedActorName = actorName ?? auditDetailActorName(record.details);
  return {
    id: record.id,
    actorId: record.actorId,
    ...(resolvedActorName ? { actorName: resolvedActorName } : {}),
    action: record.action,
    targetType: record.targetType,
    targetId: record.targetId,
    summary: record.summary,
    details: record.details,
    createdAt: record.createdAt,
  };
}

function startOfUtcDay(value: number) {
  const date = new Date(value);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function utcDate(value: number) {
  return new Date(value).toISOString().slice(0, 10);
}

function conversionRateMicros(config: PointsConfig) {
  const source = micros(config.rates.USD);
  const target = micros(config.rates.CNY);
  if (source <= 0n || target <= 0n) return 0n;
  return source;
}

function convertUsdToCnyMicros(value: bigint, config: PointsConfig) {
  const sourceRate = conversionRateMicros(config);
  const targetRate = micros(config.rates.CNY);
  if (sourceRate <= 0n || targetRate <= 0n) return 0n;
  return (value * sourceRate + targetRate / 2n) / targetRate;
}

function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  text = text.replace(/\r\n?/g, "\n");
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll("\"", "\"\"")}"`;
}

function storedRecord(record: BillingRecord) {
  const parsed = recordSchema.safeParse(record);
  if (!parsed.success) fail("计费记录无效，请联系管理员", 503);
  return parsed.data;
}

function storedWallet(wallet: WalletRecord) {
  const parsed = walletSchema.safeParse(wallet);
  if (!parsed.success) fail("余额记录无效，请联系管理员", 503);
  return parsed.data;
}

function pointsSnapshot(config: unknown, revision: number): PointsConfigSnapshot {
  const parsed = pointsConfigSchema.safeParse(config);
  if (!parsed.success) fail("积分配置无效，请联系管理员", 503);
  return { config: normalizePointsConfig(parsed.data), revision };
}

function publicPointsMeta(config: PointsConfig) {
  return {
    unitName: config.unitName,
    displayDecimals: config.displayDecimals,
    rates: { ...config.rates },
    welcomePoints: config.welcomePoints,
  };
}

function publicPointsPackages(config: PointsConfig): PointsPackage[] {
  return config.packages.filter(item => item.enabled).sort((left, right) => left.sortOrder - right.sortOrder)
    .map(item => ({
      id: item.id,
      name: item.name,
      fiatCurrency: item.currency,
      fiatAmount: item.amount,
      basePoints: item.basePoints,
      bonusPoints: item.bonusPoints,
      totalPoints: addDecimalAmounts(item.basePoints, item.bonusPoints),
    }));
}

function settlement(record: BillingRecord): BillingSettlement {
  if (record.status === "reserved") fail("计费记录尚未结算", 409);
  return { amount: amount(record.amountMicros), currency: record.currency, capped: record.usage?.capped === true, status: record.status };
}

function walletView(wallet: WalletRecord | undefined, currency: BillingWallet["currency"]): BillingWallet {
  if (wallet && (wallet.currency !== currency || wallet.reservedMicros > wallet.balanceMicros)) {
    fail("余额记录无效，请联系管理员", 503);
  }
  const balance = BigInt(wallet?.balanceMicros ?? 0);
  const reserved = BigInt(wallet?.reservedMicros ?? 0);
  return { currency, balance: amount(balance), reserved: amount(reserved), available: amount(balance - reserved) };
}

function orgQuota(quotaMicros: number) {
  return quotaMicros < 0 ? null : amount(quotaMicros);
}

function orgRemainingQuota(member: OrgMemberRecord) {
  if (member.quotaMicros < 0) return null;
  const remaining = BigInt(member.quotaMicros) - BigInt(member.usedMicros) - BigInt(member.reservedMicros);
  return amount(remaining > 0n ? remaining : 0n);
}

function orgLedgerName(details: Record<string, unknown>) {
  const orgName = typeof details.orgName === "string" ? details.orgName.slice(0, 64) : "";
  const memberUserName = typeof details.memberUserName === "string" ? details.memberUserName.slice(0, 64) : "";
  if (!orgName) return "";
  return memberUserName ? `${orgName} (${memberUserName})` : `${orgName}（企业池）`;
}

type UserProjectCostSnapshot = {
  projectName: string;
  requests: number;
  pointsConsumed: string;
  reservedPoints: string;
  unitName: string;
  displayDecimals: number;
};

function recordBelongsToUser(record: BillingRecord, userId: string) {
  if (record.userId === userId && record.kind === "model") return true;
  const marker = orgRecordMarkerSchema.safeParse(record.details);
  return marker.success && marker.data.memberUserId === userId;
}

function transactionView(record: BillingRecord): BillingTransaction {
  const purchase = purchaseSummarySchema.safeParse(record.details.purchase);
  const memberUserId = z.uuid().safeParse(record.details.memberUserId);
  const memberUserName = typeof record.details.memberUserName === "string"
    ? record.details.memberUserName.trim().slice(0, 64)
    : "";
  const projectName = typeof record.details.projectName === "string"
    ? record.details.projectName.trim().slice(0, 64)
    : "";
  return {
    id: record.requestId,
    kind: record.kind,
    status: record.status,
    amount: amount(record.status === "reserved" ? record.reservedMicros : record.amountMicros),
    currency: record.currency,
    createdAt: record.createdAt,
    label: typeof record.details.label === "string" ? record.details.label.slice(0, 128) : "",
    note: typeof record.details.note === "string" ? record.details.note.slice(0, 256)
      : typeof record.usage?.releaseReason === "string" ? record.usage.releaseReason.slice(0, 256) : "",
    ...(purchase.success ? { purchase: purchase.data } : {}),
    ...(record.status === "reserved" ? { reservedAmount: amount(record.reservedMicros) } : {}),
    ...(memberUserId.success ? { memberUserId: memberUserId.data } : {}),
    ...(memberUserName ? { memberUserName } : {}),
    ...(projectName ? { projectName } : {}),
  };
}

export function createBilling(dataDirectory: string) {
  let database: Promise<AdminDatabase | undefined> | undefined;
  const projectCostCache = new Map<string, { expiresAt: number; value: UserProjectCostSnapshot }>();
  function clearProjectCostCache(userId?: string) {
    if (!userId) {
      projectCostCache.clear();
      return;
    }
    const prefix = `${userId}\0`;
    for (const key of projectCostCache.keys()) {
      if (key.startsWith(prefix)) projectCostCache.delete(key);
    }
  }
  function readProjectCostCache(key: string) {
    const cached = projectCostCache.get(key);
    if (!cached) return undefined;
    if (cached.expiresAt <= Date.now()) {
      projectCostCache.delete(key);
      return undefined;
    }
    projectCostCache.delete(key);
    projectCostCache.set(key, cached);
    return cached.value;
  }
  function writeProjectCostCache(key: string, value: UserProjectCostSnapshot) {
    projectCostCache.delete(key);
    projectCostCache.set(key, { expiresAt: Date.now() + 5000, value });
    while (projectCostCache.size > 200) {
      const oldest = projectCostCache.keys().next().value;
      if (oldest === undefined) break;
      projectCostCache.delete(oldest);
    }
  }
  async function getDatabase() {
    if (database) return database;
    const opening = openDatabase(dataDirectory, false);
    database = opening;
    try {
      const current = await opening;
      if (!current && database === opening) database = undefined;
      return current;
    } catch (error) {
      if (database === opening) database = undefined;
      throw error;
    }
  }
  async function requireDatabase() {
    const db = await getDatabase();
    if (!db) fail("计费数据源尚未初始化，请联系管理员", 503);
    return db;
  }
  async function initialize() {
    const db = await requireDatabase();
    if (!await db.getAdmin()) fail("请先设置超级管理员账号", 409);
    await db.initialize();
    await db.initializeBilling();
    await db.initializeOrganizations();
    return db;
  }
  async function readPointsConfig(): Promise<PointsConfigSnapshot> {
    const db = await getDatabase();
    const record = db ? await db.getPointsConfig() : undefined;
    return record
      ? pointsSnapshot(record.config, record.revision)
      : { config: getDefaultPointsConfig(), revision: 0 };
  }
  async function savePointsConfig(config: PointsConfig, expectedRevision: number): Promise<PointsConfigSnapshot> {
    const value = normalizePointsConfig(pointsConfigSchema.parse(config));
    const revision = pointsConfigRevisionSchema.parse(expectedRevision);
    const db = await requireDatabase();
    if (!await db.getAdmin()) fail("请先设置超级管理员账号", 409);
    await db.initializePointsConfig();
    if (!await db.writePointsConfig(value, revision)) fail("积分配置已被更新，请重新加载后再保存", 409);
    clearProjectCostCache();
    return { config: value, revision: revision + 1 };
  }
  async function organizationSummary(db: AdminDatabase, organization: OrganizationRecord): Promise<OrganizationSummary> {
    const [counts, wallets] = await Promise.all([
      db.countOrgMembers([organization.id]),
      db.getWallets(organization.walletOwnerId),
    ]);
    const wallet = wallets.find(item => item.currency === "POINTS");
    return {
      id: organization.id,
      name: organization.name,
      code: organization.code,
      disabled: organization.disabled,
      note: organization.note,
      memberCount: counts[organization.id] ?? 0,
      pointsWallet: walletView(wallet ? storedWallet(wallet) : undefined, "POINTS"),
      createdAt: organization.createdAt,
      updatedAt: organization.updatedAt,
    };
  }
  async function queryAllOrgLedger(
    db: AdminDatabase,
    organization: OrganizationRecord,
    filter: Omit<OrgLedgerQuery, "page" | "limit">,
  ) {
    const pageSize = 5000;
    const filters = {
      userId: organization.walletOwnerId,
      memberUserId: filter.memberUserId,
      projectName: filter.projectName,
      kind: filter.kind ?? "all",
      status: "all" as const,
      currency: "all" as const,
      startAt: filter.startAt,
      endAt: filter.endAt,
    };
    const first = await db.queryBillingLedger({ ...filters, page: 1, pageSize });
    const records = [...first.items];
    for (let page = 2; page <= Math.ceil(first.total / pageSize); page++) {
      records.push(...(await db.queryBillingLedger({ ...filters, page, pageSize })).items);
    }
    return records.map(storedRecord);
  }
  async function organizationDetail(db: AdminDatabase, organization: OrganizationRecord): Promise<OrganizationDetail> {
    const [members, config, ledger] = await Promise.all([
      db.listOrgMembers(organization.id),
      readPointsConfig(),
      db.queryBillingLedger({
        userId: organization.walletOwnerId,
        kind: "all",
        status: "all",
        currency: "all",
        page: 1,
        pageSize: 100,
      }),
    ]);
    const memberItems: OrgMemberItem[] = await Promise.all(members.map(async member => {
      const user = await db.getUserById(member.userId);
      return {
        userId: member.userId,
        userName: user?.userName ?? "",
        userDisabled: user?.disabled ?? false,
        role: member.role,
        quota: orgQuota(member.quotaMicros),
        used: amount(member.usedMicros),
        reserved: amount(member.reservedMicros),
        remainingQuota: orgRemainingQuota(member),
        createdAt: member.createdAt,
        updatedAt: member.updatedAt,
      };
    }));
    return {
      organization: await organizationSummary(db, organization),
      members: memberItems,
      transactions: ledger.items.map(storedRecord).map(transactionView),
      pointsConfig: publicPointsMeta(config.config),
    };
  }
  async function listOrganizations(input: ListOrganizationsInput) {
    const value = listOrganizationsSchema.parse(input);
    const page = value.page ?? 1;
    const pageSize = value.pageSize ?? 20;
    const db = await getDatabase();
    if (!db) return { items: [] as OrganizationSummary[], total: 0, page, pageSize };
    const result = await db.listOrganizations({
      search: value.search ?? "",
      status: value.status ?? "all",
      page,
      pageSize,
    });
    return {
      items: await Promise.all(result.items.map(organization => organizationSummary(db, organization))),
      total: result.total,
      page,
      pageSize,
    };
  }
  async function createOrganization(input: CreateOrganizationInput, actorId: string) {
    const value = createOrganizationSchema.parse(input);
    z.string().trim().min(1).max(64).parse(actorId);
    const db = await initialize();
    const now = Date.now();
    const id = randomUUID();
    const organization: OrganizationRecord = {
      id,
      name: value.name,
      code: value.code,
      walletOwnerId: orgWalletUserId(id),
      disabled: false,
      note: value.note ?? "",
      createdAt: now,
      updatedAt: now,
    };
    await db.createOrganization(organization);
    return organizationDetail(db, organization);
  }
  async function updateOrganization(input: z.infer<typeof updateOrganizationSchema>) {
    const value = updateOrganizationSchema.parse(input);
    const db = await initialize();
    const existing = await db.getOrganizationById(value.id);
    if (!existing) fail("企业不存在", 404);
    const now = Date.now();
    if (!await db.updateOrganization(value.id, {
      name: value.name,
      disabled: value.disabled,
      note: value.note ?? existing.note,
      updatedAt: now,
    })) fail("企业不存在", 404);
    const organization = await db.getOrganizationById(value.id);
    if (!organization) fail("企业不存在", 404);
    return organizationDetail(db, organization);
  }
  async function getOrganizationDetail(orgId: string) {
    const id = z.uuid().parse(orgId);
    const db = await requireDatabase();
    const organization = await db.getOrganizationById(id);
    if (!organization) fail("企业不存在", 404);
    return organizationDetail(db, organization);
  }
  async function getOrganizationAccess(userId: string): Promise<OrgAdminAccess | null> {
    const id = z.uuid().parse(userId);
    const db = await requireDatabase();
    await db.initializeOrganizations();
    const member = await db.getOrgMemberByUserId(id);
    if (!member) return null;
    const organization = await db.getOrganizationById(member.orgId);
    if (!organization) return null;
    return { organization, member };
  }
  async function getUserLedger(userId: string, input: UserLedgerQuery) {
    const id = z.uuid().parse(userId);
    const value = userLedgerQuerySchema.parse(input);
    const page = value.page ?? 1;
    const limit = value.limit ?? 20;
    const db = await requireDatabase();
    const result = await db.queryBillingLedger({
      participantUserId: id,
      kind: value.kind ?? "all",
      status: "all",
      currency: "all",
      page,
      pageSize: limit,
    });
    return {
      list: result.items.map(storedRecord).map(transactionView),
      total: result.total,
      page,
      limit,
    };
  }
  async function getOrgAdminOverview(orgId: string, days: 7 | 30 | 90): Promise<OrgAdminOverview> {
    const id = z.uuid().parse(orgId);
    const periodDays = z.union([z.literal(7), z.literal(30), z.literal(90)]).parse(days);
    const db = await requireDatabase();
    await db.initializeOrganizations();
    const organization = await db.getOrganizationById(id);
    if (!organization) fail("企业不存在", 404);
    const today = startOfUtcDay(Date.now());
    const sinceAt = Number(BigInt(today) - BigInt(periodDays - 1) * 86400000n);
    const members = await db.listOrgMembers(id);
    const [summary, records] = await Promise.all([
      organizationSummary(db, organization),
      queryAllOrgLedger(db, organization, { startAt: sinceAt }),
    ]);
    const daily = new Map<string, { consumedPoints: bigint; rechargedPoints: bigint }>();
    for (let index = 0; index < periodDays; index++) {
      daily.set(utcDate(sinceAt + index * 86400000), { consumedPoints: 0n, rechargedPoints: 0n });
    }
    const memberConsumption = new Map<string, { consumedPoints: bigint; callCount: number }>();
    const projectConsumption = new Map<string, { consumedPoints: bigint; callCount: number }>();
    const memberIds = new Set(members.map(member => member.userId));
    let consumedPoints = 0n;
    let rechargedPoints = 0n;
    const activeMembers = new Set<string>();
    for (const record of records) {
      const date = daily.get(utcDate(record.createdAt));
      if (record.kind === "credit" && record.status === "settled" && record.currency === "POINTS") {
        rechargedPoints += BigInt(record.amountMicros);
        if (date) date.rechargedPoints += BigInt(record.amountMicros);
        continue;
      }
      if (record.kind !== "model" || record.status !== "settled" || record.currency !== "POINTS") continue;
      const charged = BigInt(record.amountMicros);
      const requestsValue = record.usage?.requests;
      const calls = Number.isSafeInteger(requestsValue) && Number(requestsValue) > 0 ? Number(requestsValue) : 1;
      const memberUserId = typeof record.details.memberUserId === "string" ? record.details.memberUserId : "";
      if (!memberUserId) continue;
      consumedPoints += charged;
      if (date) date.consumedPoints += charged;
      if (memberIds.has(memberUserId)) activeMembers.add(memberUserId);
      const member = memberConsumption.get(memberUserId) ?? { consumedPoints: 0n, callCount: 0 };
      member.consumedPoints += charged;
      member.callCount += calls;
      memberConsumption.set(memberUserId, member);
      const projectName = typeof record.details.projectName === "string"
        ? record.details.projectName.trim().slice(0, 64)
        : "";
      if (projectName) {
        const project = projectConsumption.get(projectName) ?? { consumedPoints: 0n, callCount: 0 };
        project.consumedPoints += charged;
        project.callCount += calls;
        projectConsumption.set(projectName, project);
      }
    }
    const memberRows = await Promise.all(members.map(async member => ({
      member,
      user: await db.getUserById(member.userId),
    })));
    for (const row of memberRows) if ((row.user?.lastLoginAt ?? 0) >= sinceAt) activeMembers.add(row.member.userId);
    return {
      organization: summary,
      poolWallet: summary.pointsWallet,
      memberCount: members.length,
      activeMemberCount: activeMembers.size,
      periodDays,
      consumedPoints: amount(consumedPoints),
      rechargedPoints: amount(rechargedPoints),
      dailyTrend: [...daily.entries()].map(([date, value]) => ({
        date,
        consumedPoints: amount(value.consumedPoints),
        rechargedPoints: amount(value.rechargedPoints),
      })),
      memberRanking: memberRows.map(({ member, user }) => {
        const usage = memberConsumption.get(member.userId) ?? { consumedPoints: 0n, callCount: 0 };
        return {
          userId: member.userId,
          userName: user?.userName ?? "",
          role: member.role,
          consumedPoints: amount(usage.consumedPoints),
          callCount: usage.callCount,
        };
      }).sort((left, right) => BigInt(micros(left.consumedPoints)) === BigInt(micros(right.consumedPoints))
        ? right.callCount - left.callCount
        : BigInt(micros(left.consumedPoints)) > BigInt(micros(right.consumedPoints)) ? -1 : 1),
      topProjects: [...projectConsumption.entries()]
        .sort(([, left], [, right]) => left.consumedPoints === right.consumedPoints
          ? right.callCount - left.callCount : left.consumedPoints > right.consumedPoints ? -1 : 1)
        .slice(0, 10)
        .map(([projectName, value]) => ({
          projectName,
          consumedPoints: amount(value.consumedPoints),
          callCount: value.callCount,
        })),
    };
  }
  async function queryOrgLedger(orgId: string, input: OrgLedgerQuery) {
    const id = z.uuid().parse(orgId);
    const value = orgLedgerQuerySchema.parse(input);
    const page = value.page ?? 1;
    const limit = value.limit ?? 20;
    const db = await requireDatabase();
    const organization = await db.getOrganizationById(id);
    if (!organization) fail("企业不存在", 404);
    const result = await db.queryBillingLedger({
      userId: organization.walletOwnerId,
      memberUserId: value.memberUserId,
      projectName: value.projectName,
      kind: value.kind ?? "all",
      status: "all",
      currency: "all",
      startAt: value.startAt,
      endAt: value.endAt,
      page,
      pageSize: limit,
    });
    return {
      list: result.items.map(storedRecord).map(transactionView),
      total: result.total,
      page,
      limit,
    };
  }
  async function exportOrgLedgerCsv(orgId: string, input: OrgLedgerQuery) {
    const id = z.uuid().parse(orgId);
    const value = orgLedgerQuerySchema.parse(input);
    const db = await requireDatabase();
    const organization = await db.getOrganizationById(id);
    if (!organization) fail("企业不存在", 404);
    const exportLimit = 20000;
    const filters = {
      userId: organization.walletOwnerId,
      memberUserId: value.memberUserId,
      projectName: value.projectName,
      kind: value.kind ?? "all",
      status: "all" as const,
      currency: "all" as const,
      startAt: value.startAt,
      endAt: value.endAt,
    };
    const first = await db.queryBillingLedger({ ...filters, page: 1, pageSize: 5000 });
    if (first.total > exportLimit) fail("单次最多导出 20000 条记录，请缩小日期或筛选范围后重试", 400);
    const records = new Map<string, BillingRecord>();
    for (const record of first.items) records.set(record.requestId, record);
    for (let page = 2; page <= Math.ceil(first.total / 5000); page++) {
      const result = await db.queryBillingLedger({ ...filters, page, pageSize: 5000 });
      for (const record of result.items) records.set(record.requestId, record);
    }
    if (records.size > exportLimit) fail("单次最多导出 20000 条记录，请缩小日期或筛选范围后重试", 400);
    if (records.size !== first.total) fail("账单在导出期间发生变化，请稍后重试", 409);
    const items = [...records.values()].map(storedRecord).map(transactionView);
    const header = ["时间", "流水ID", "触发员工ID", "触发员工", "所属项目", "类型", "状态", "币种", "金额", "预占金额", "摘要", "备注"];
    const rows = items.map(item => [
      new Date(item.createdAt).toISOString(),
      item.id,
      item.memberUserId ?? "",
      item.memberUserName ?? "",
      item.projectName ?? "",
      item.kind,
      item.status,
      item.currency,
      item.amount,
      item.reservedAmount ?? "",
      item.label || (item.kind === "credit" ? "积分入账" : "模型消费"),
      item.note,
    ].map(csvCell).join(","));
    return `\uFEFF${[header.map(csvCell).join(","), ...rows].join("\r\n")}\r\n`;
  }
  async function saveOrgMember(input: SaveOrgMemberInput) {
    const value = saveOrgMemberSchema.parse(input);
    const db = await initialize();
    const organization = await db.getOrganizationById(value.orgId);
    if (!organization) fail("企业不存在", 404);
    const user = await db.getUserById(value.userId);
    if (!user) fail("账号不存在", 404);
    const now = Date.now();
    await db.upsertOrgMember({
      userId: value.userId,
      orgId: value.orgId,
      role: value.role,
      quotaMicros: value.quota === null ? -1 : safeMicros(decimalToMicros(value.quota)),
      resetUsed: value.resetUsed,
      createdAt: now,
      updatedAt: now,
    });
    clearProjectCostCache(value.userId);
    return organizationDetail(db, organization);
  }
  async function removeOrgMember(input: RemoveOrgMemberInput) {
    const value = removeOrgMemberSchema.parse(input);
    const db = await initialize();
    const organization = await db.getOrganizationById(value.orgId);
    if (!organization) fail("企业不存在", 404);
    const result = await db.removeOrgMember(value.orgId, value.userId);
    if (result === "not_found") fail("企业成员不存在", 404);
    if (result === "has_reservation") fail("该成员仍有在途积分预占，暂不能移出企业", 409);
    clearProjectCostCache(value.userId);
    return organizationDetail(db, organization);
  }
  async function purchasePointsForWallet(
    db: AdminDatabase,
    value: Pick<BillingPointsPurchase, "requestId" | "expectedConfigRevision" | "paymentCurrency" | "paymentAmount" | "packageId" | "bonusPoints" | "note">,
    walletOwnerId: string,
    actorId: string,
    organization?: OrganizationRecord,
  ) {
    const note = value.note ?? "";
    // 幂等摘要只绑定原始购买意图，不能包含随规则修订变化的派生积分。
    const requestHash = createHash("sha256").update(JSON.stringify({
      kind: "purchasePoints", userId: walletOwnerId, orgId: organization?.id,
      paymentCurrency: value.paymentCurrency, paymentAmount: value.paymentAmount,
      packageId: value.packageId ?? null, bonusPoints: value.bonusPoints ?? null, note,
    })).digest("hex");
    const previous = await db.getBillingRecord(value.requestId);
    if (previous) {
      const record = storedRecord(previous);
      if (record.kind !== "credit" || record.userId !== walletOwnerId || record.currency !== "POINTS"
        || record.requestHash !== requestHash) {
        fail("请求标识已被其他操作使用", 409);
      }
      return;
    }
    if (organization?.disabled) fail("该企业已停用，请先启用后再充值", 409);
    const current = await readPointsConfig();
    if (value.expectedConfigRevision !== undefined && current.revision !== value.expectedConfigRevision) {
      fail("积分充值规则已被更新，请刷新后再确认充值", 409);
    }
    const selected = value.packageId === undefined
      ? undefined
      : current.config.packages.find(item => item.id === value.packageId);
    if (value.packageId !== undefined && (!selected || !selected.enabled)) fail("充值档位不存在或已停用", 400);
    if (selected && (selected.currency !== value.paymentCurrency || selected.amount !== value.paymentAmount)) {
      fail("支付币种或金额与充值档位不一致", 400);
    }
    const paymentCurrency = selected?.currency ?? value.paymentCurrency;
    const paymentAmount = selected?.amount ?? value.paymentAmount;
    const exchangeRate = current.config.rates[paymentCurrency];
    const basePoints = selected?.basePoints ?? convertPaymentToPoints(paymentAmount, exchangeRate);
    const bonusPoints = selected?.bonusPoints ?? value.bonusPoints ?? "0";
    const totalPoints = addDecimalAmounts(basePoints, bonusPoints);
    if (!modelAmountSchema.safeParse(totalPoints).success) fail("积分金额超出可处理上限", 400);
    const amountMicros = safeMicros(decimalToMicros(totalPoints));
    if (amountMicros <= 0) fail("购买积分必须大于 0", 400);
    const purchase: BillingPurchaseSummary = {
      paymentCurrency, paymentAmount, exchangeRate, basePoints, bonusPoints, totalPoints,
      ...(selected ? { packageId: selected.id, packageName: selected.name } : {}),
    };
    const result = await db.creditWallet({
      requestId: value.requestId, userId: walletOwnerId, currency: "POINTS", amountMicros,
      requestHash,
      details: {
        actorId, label: selected?.name ?? "金额购买积分", note, purchase,
        ...(organization ? { orgId: organization.id, orgName: organization.name } : {}),
      },
      createdAt: Date.now(),
    });
    if (result === "duplicate") {
      const duplicate = await db.getBillingRecord(value.requestId);
      if (!duplicate || duplicate.kind !== "credit" || duplicate.userId !== walletOwnerId
        || duplicate.requestHash !== requestHash) {
        fail("请求标识已被其他操作使用", 409);
      }
      storedRecord(duplicate);
    }
  }
  async function purchaseOrgPoints(input: PurchaseOrgPointsInput, actorId: string) {
    const value = purchaseOrgPointsSchema.parse(input);
    const actor = z.string().trim().min(1).max(64).parse(actorId);
    const db = await initialize();
    const organization = await db.getOrganizationById(value.orgId);
    if (!organization) fail("企业不存在", 404);
    await purchasePointsForWallet(db, value, organization.walletOwnerId, actor, organization);
    clearProjectCostCache();
    return organizationDetail(db, organization);
  }
  async function releaseOrgReservation(orgId: string, requestId: string, metadata: BillingReleaseMetadata) {
    const id = z.uuid().parse(orgId);
    const chargeId = z.uuid().parse(requestId);
    const audit = releaseMetadataSchema.parse(metadata);
    const db = await initialize();
    const organization = await db.getOrganizationById(id);
    if (!organization) fail("企业不存在", 404);
    const raw = await db.getBillingRecord(chargeId);
    if (!raw) fail("计费记录不存在", 404);
    const record = storedRecord(raw);
    if (record.kind !== "model") fail("仅支持释放预占中的模型计费记录", 400);
    const marker = orgRecordMarkerSchema.safeParse(record.details);
    if (record.userId !== organization.walletOwnerId || !marker.success || marker.data.orgId !== organization.id) {
      fail("该流水不属于当前企业", 403);
    }
    if (record.status !== "reserved") {
      clearProjectCostCache(marker.data.memberUserId);
      return { released: false, detail: await organizationDetail(db, organization) };
    }
    if (!await db.releaseOrgWallet({
      requestId: chargeId,
      walletOwnerId: organization.walletOwnerId,
      orgId: organization.id,
      memberUserId: marker.data.memberUserId,
      at: Date.now(),
      usage: { releasedBy: audit.actorId, releaseReason: audit.reason },
    })) fail("计费状态发生冲突，请联系管理员", 409);
    clearProjectCostCache(marker.data.memberUserId);
    return { released: true, detail: await organizationDetail(db, organization) };
  }
  async function createRedemptionBatch(input: RedemptionCodeInput, actorId: string): Promise<CreatedRedemptionBatch> {
    const value = createRedemptionBatchSchema.parse(input);
    const actor = z.string().trim().min(1).max(64).parse(actorId);
    const db = await initialize();
    await db.initializeRedemptionCodes();
    const batchId = randomUUID();
    const createdAt = Date.now();
    const expiresAt = value.expiresAt ?? 0;
    const pointsMicros = safeMicros(micros(value.points));
    if (pointsMicros <= 0) fail("兑换积分必须大于 0", 400);
    const codes: string[] = [];
    const seen = new Set<string>();
    while (codes.length < value.count) {
      const code = randomRedemptionCode();
      if (seen.has(code)) continue;
      seen.add(code);
      codes.push(code);
    }
    await db.createRedemptionCodes(codes.map(code => ({
      codeHash: redemptionCodeHash(code),
      codeMasked: maskRedemptionCode(code),
      batchId,
      batchName: value.batchName,
      pointsMicros,
      status: "active",
      expiresAt,
      redeemedBy: null,
      redeemedAt: 0,
      createdBy: actor,
      createdAt,
      note: value.note ?? "",
    })));
    return { batchId, batchName: value.batchName, points: value.points, expiresAt, codes };
  }
  async function listRedemptionCodes(input: ListRedemptionCodesInput) {
    const value = listRedemptionCodesSchema.parse(input);
    const db = await getDatabase();
    if (!db) return { items: [] as RedemptionCodeItem[], total: 0, page: value.page ?? 1, pageSize: value.pageSize ?? 20 };
    const page = value.page ?? 1;
    const pageSize = value.pageSize ?? 20;
    const result = await db.listRedemptionCodes({
      status: value.status ?? "all",
      batchId: value.batchId,
      search: value.search,
      page,
      pageSize,
    });
    const userNames = new Map<string, string>();
    await Promise.all([...new Set(result.items.flatMap(item => item.redeemedBy ? [item.redeemedBy] : []))]
      .map(async id => {
        const user = await db.getUserById(id);
        if (user) userNames.set(id, user.userName);
      }));
    return {
      items: result.items.map(item => ({
        codeHash: item.codeHash,
        codeMasked: maskRedemptionCode(item.codeMasked),
        batchId: item.batchId,
        batchName: item.batchName,
        points: amount(item.pointsMicros),
        status: item.status,
        expiresAt: item.expiresAt,
        redeemedBy: item.redeemedBy,
        ...(item.redeemedBy && userNames.has(item.redeemedBy) ? { redeemedByName: userNames.get(item.redeemedBy) } : {}),
        redeemedAt: item.redeemedAt,
        createdBy: item.createdBy,
        createdAt: item.createdAt,
        note: item.note,
      } satisfies RedemptionCodeItem)),
      total: result.total,
      page,
      pageSize,
    };
  }
  async function revokeRedemptionCodes(input: RevokeRedemptionCodeInput) {
    const value = revokeRedemptionCodeSchema.parse(input);
    const db = await requireDatabase();
    await db.initializeRedemptionCodes();
    return db.revokeRedemptionCodes({ codeHash: value.codeHash, batchId: value.batchId });
  }
  async function redeemCode(userId: string, input: string): Promise<RedeemCodeResult> {
    z.uuid().parse(userId);
    const value = redeemCodeInputSchema.parse({ code: input });
    const code = normalizeRedemptionCode(value.code);
    if (!/^HJTV-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code)) fail("兑换码格式无效", 400);
    const db = await initialize();
    await db.initializeRedemptionCodes();
    const user = await db.getUserById(userId);
    if (!user) fail("账号不存在", 404);
    if (user.disabled) fail("账号已禁用", 403);
    const codeHash = redemptionCodeHash(code);
    const now = Date.now();
    const requestId = randomUUID();
    const requestHash = createHash("sha256").update(JSON.stringify({
      kind: "redemptionCode", codeHash, userId, requestId,
    })).digest("hex");
    const result = await db.redeemCodeAtomically({
      codeHash,
      userId,
      requestId,
      requestHash,
      now,
      details: {
        actorId: "redemptionCode",
        label: "兑换码充值",
        note: maskRedemptionCode(code),
        redemption: { codeMasked: maskRedemptionCode(code) },
      },
    });
    if (result.status === "not_found") fail("兑换码不存在", 404);
    if (result.status === "already_redeemed") fail("兑换码已被使用", 409);
    if (result.status === "revoked") fail("兑换码已作废", 409);
    if (result.status === "expired") fail("兑换码已过期", 400);
    if (result.status !== "redeemed") fail("兑换码无效", 400);
    clearProjectCostCache(userId);
    return {
      points: amount(result.pointsMicros),
      codeMasked: maskRedemptionCode(result.codeMasked),
      batchName: result.batchName,
      snapshot: await read(userId),
    };
  }
  async function redeemOrgCode(
    orgId: string,
    actorUserId: string,
    actorUserName: string,
    input: string,
  ): Promise<OrgRedeemCodeResult> {
    const id = z.uuid().parse(orgId);
    const actorId = z.uuid().parse(actorUserId);
    const actorName = z.string().trim().min(1).max(64).parse(actorUserName);
    const value = redeemCodeInputSchema.parse({ code: input });
    const code = normalizeRedemptionCode(value.code);
    if (!/^HJTV-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code)) fail("兑换码格式无效", 400);
    const db = await initialize();
    await db.initializeRedemptionCodes();
    const organization = await db.getOrganizationById(id);
    if (!organization) fail("企业不存在", 404);
    if (organization.disabled) fail("当前企业已停用，请联系平台管理员", 403);
    const config = (await readPointsConfig()).config;
    const codeHash = redemptionCodeHash(code);
    const maskedCode = maskRedemptionCode(code);
    const now = Date.now();
    const requestId = randomUUID();
    const requestHash = createHash("sha256").update(JSON.stringify({
      kind: "organizationRedemptionCode", codeHash, orgId: id,
      walletUserId: organization.walletOwnerId, actorUserId: actorId, requestId,
    })).digest("hex");
    const params = {
      codeHash,
      userId: actorId,
      walletUserId: organization.walletOwnerId,
      requestId,
      requestHash,
      now,
      details: {
        actorId,
        actorUserName: actorName,
        orgId: organization.id,
        orgName: organization.name,
        label: "企业兑换码充值",
        note: maskedCode,
        redemption: { codeMasked: maskedCode },
      },
    };
    const result = await db.redeemCodeAtomically(params);
    if (result.status === "not_found") fail("兑换码不存在", 404);
    if (result.status === "already_redeemed") fail("兑换码已被使用", 409);
    if (result.status === "revoked") fail("兑换码已作废", 409);
    if (result.status === "expired") fail("兑换码已过期", 400);
    if (result.status !== "redeemed") fail("兑换码无效", 400);
    const points = amount(result.pointsMicros);
    const wallet = (await db.getWallets(organization.walletOwnerId)).find(item => item.currency === "POINTS");
    const poolWallet = walletView(wallet ? storedWallet(wallet) : undefined, "POINTS");
    await recordAudit({
      actorId,
      action: "org.redeemCode",
      targetType: "organization",
      targetId: organization.id,
      summary: `${actorName} 为企业兑换 ${points} ${config.unitName}`,
      details: {
        orgId: organization.id,
        actorUserName: actorName,
        codeMasked: maskRedemptionCode(result.codeMasked),
        points,
      },
    });
    clearProjectCostCache();
    return {
      pointsMicros: result.pointsMicros,
      points,
      unitName: config.unitName,
      batchName: result.batchName,
      poolWallet,
    };
  }
  async function adminLedgerItems(db: AdminDatabase, records: BillingRecord[]) {
    const parsedRecords = records.map(storedRecord);
    const names = new Map<string, string>();
    await Promise.all([...new Set(parsedRecords.map(record => record.userId))].map(async userId => {
      const user = await db.getUserById(userId);
      names.set(userId, user?.userName ?? "");
    }));
    return parsedRecords.map(record => {
      const purchase = purchaseSummarySchema.safeParse(record.details.purchase);
      const label = typeof record.details.label === "string" ? record.details.label.slice(0, 128) : "";
      const note = typeof record.details.note === "string" ? record.details.note.slice(0, 256) : "";
      const projectName = typeof record.details.projectName === "string"
        ? record.details.projectName.trim().slice(0, 64)
        : "";
      const itemAmount = record.status === "reserved" ? record.reservedMicros : record.amountMicros;
      const summary = record.kind === "credit"
        ? purchase.success ? `购买积分 ${purchase.data.totalPoints}` : label || "积分入账"
        : `${label || "模型消费"} · ${record.status}`;
      return {
        id: record.requestId,
        userId: record.userId,
        userName: orgLedgerName(record.details) || names.get(record.userId) || "",
        kind: record.kind,
        status: record.status,
        currency: record.currency,
        amount: amount(itemAmount),
        reservedAmount: amount(record.reservedMicros),
        createdAt: record.createdAt,
        label,
        note,
        ...(purchase.success ? { purchase: purchase.data } : {}),
        ...(projectName ? { projectName } : {}),
        summary,
      } satisfies AdminBillingLedgerItem;
    });
  }
  async function queryAdminLedger(input: AdminLedgerQuery) {
    const value = adminLedgerQuerySchema.parse(input);
    const page = value.page ?? 1;
    const pageSize = value.pageSize ?? 20;
    const db = await requireDatabase();
    const result = await db.queryBillingLedger({
      userId: value.userId,
      kind: value.kind ?? "all",
      status: value.status ?? "all",
      currency: value.currency ?? "all",
      startAt: value.startAt,
      endAt: value.endAt,
      page,
      pageSize,
    });
    return { items: await adminLedgerItems(db, result.items), total: result.total, page, pageSize };
  }
  async function exportAdminLedgerCsv(input: AdminLedgerQuery) {
    const value = adminLedgerQuerySchema.parse(input);
    const db = await requireDatabase();
    const exportPageSize = 5000;
    const exportLimit = 20000;
    const filter: Omit<QueryBillingLedgerOptions, "page" | "pageSize"> = {
      userId: value.userId,
      kind: value.kind ?? "all",
      status: value.status ?? "all",
      currency: value.currency ?? "all",
      startAt: value.startAt,
      endAt: value.endAt,
    };
    const firstPage = await db.queryBillingLedger({ ...filter, page: 1, pageSize: exportPageSize });
    if (firstPage.total > exportLimit) {
      fail("单次最多导出 20000 条记录，请缩小日期或筛选范围后重试", 400);
    }
    const records = [...firstPage.items];
    const pageCount = Math.ceil(firstPage.total / exportPageSize);
    for (let page = 2; page <= pageCount; page++) {
      const result = await db.queryBillingLedger({ ...filter, page, pageSize: exportPageSize });
      records.push(...result.items);
    }
    if (records.length !== firstPage.total || new Set(records.map(record => record.requestId)).size !== records.length) {
      fail("账单在导出期间发生变化，请稍后重试", 409);
    }
    const items = await adminLedgerItems(db, records);
    const header = ["时间", "流水ID", "用户ID", "用户名", "所属项目", "类型", "状态", "币种", "金额", "预占金额", "摘要", "备注"];
    const rows = items.map(item => [
      new Date(item.createdAt).toISOString(),
      item.id,
      item.userId,
      item.userName,
      item.projectName ?? "",
      item.kind,
      item.status,
      item.currency,
      item.amount,
      item.reservedAmount,
      item.summary,
      item.note,
    ].map(csvCell).join(","));
    return `\uFEFF${[header.map(csvCell).join(","), ...rows].join("\r\n")}\r\n`;
  }
  async function recordAudit(input: AuditRecordInput) {
    try {
      const value = auditRecordSchema.parse(input);
      const db = await getDatabase();
      if (!db) {
        console.warn("多租户审计日志未写入：数据源尚未初始化");
        return;
      }
      await db.initializeAuditLog();
      await db.appendAuditLog({
        id: randomUUID(),
        actorId: value.actorId,
        action: value.action,
        targetType: value.targetType,
        targetId: value.targetId,
        summary: value.summary,
        details: value.details ?? {},
        createdAt: Date.now(),
      });
    } catch {
      console.warn("多租户审计日志写入失败");
    }
  }
  async function listAudits(input: AuditLogQuery) {
    const value = auditLogQuerySchema.parse(input);
    const page = value.page ?? 1;
    const pageSize = value.pageSize ?? 20;
    const db = await getDatabase();
    if (!db) return { items: [] as AuditLogItem[], total: 0, page, pageSize };
    let actorIds: string[] | undefined;
    if (value.actorKeyword) {
      const keyword = value.actorKeyword.toLowerCase();
      const [admin, users] = await Promise.all([
        db.getAdmin(),
        db.listUsers({ search: keyword, status: "all", page: 1, pageSize: 100 }),
      ]);
      actorIds = users.items.map(user => user.id);
      if (admin?.userName.toLowerCase().includes(keyword)) actorIds.unshift("admin");
    }
    const result = await db.listAuditLogs({
      action: value.action,
      actorId: value.actorId,
      actorIds,
      actorKeyword: value.actorKeyword?.toLowerCase(),
      startAt: value.startAt,
      endAt: value.endAt,
      page,
      pageSize,
    });
    const unresolved = [...new Set(result.items
      .filter(record => !auditDetailActorName(record.details))
      .map(record => record.actorId))];
    const userIds = unresolved.filter(id => id !== "admin");
    const [admin, users] = await Promise.all([
      unresolved.includes("admin") ? db.getAdmin() : undefined,
      db.getUsersByIds(userIds),
    ]);
    const actorNames = new Map(users.map(user => [user.id, user.userName]));
    if (unresolved.includes("admin") && admin) actorNames.set("admin", admin.userName || "超级管理员");
    return {
      items: result.items.map(record => storedAudit(record, actorNames.get(record.actorId))),
      total: result.total,
      page,
      pageSize,
    };
  }
  async function getCommercialOverview(days: 7 | 30 | 90): Promise<CommercialOverviewSnapshot> {
    const range = z.union([z.literal(7), z.literal(30), z.literal(90)]).parse(days);
    const now = Date.now();
    const today = startOfUtcDay(now);
    const sinceAt = BigInt(today) - BigInt(range - 1) * 86400000n;
    const db = await requireDatabase();
    const rows = await db.getBillingAnalyticsRows(Number(sinceAt));
    const configSnapshot = await readPointsConfig();
    const config = configSnapshot.config;
    let totalAvailablePoints = 0n;
    let totalReservedPoints = 0n;
    for (const rawWallet of rows.wallets) {
      const wallet = storedWallet(rawWallet);
      if (wallet.currency !== "POINTS") continue;
      const balance = BigInt(wallet.balanceMicros);
      const reserved = BigInt(wallet.reservedMicros);
      totalAvailablePoints += balance - reserved;
      totalReservedPoints += reserved;
    }
    const daily = new Map<string, { pointsConsumed: bigint; pointsPurchased: bigint; requests: number }>();
    for (let index = 0; index < range; index++) {
      daily.set(utcDate(Number(sinceAt) + index * 86400000), { pointsConsumed: 0n, pointsPurchased: 0n, requests: 0 });
    }
    let cashRevenueCny = 0n;
    let cashRevenueUsd = 0n;
    let pointsSold = 0n;
    let pointsBonus = 0n;
    let pointsRedeemed = 0n;
    let pointsConsumed = 0n;
    let estimatedCostCny = 0n;
    let estimatedCostUsd = 0n;
    let estimatedCostConfigured = false;
    const modelGroups = new Map<string, { label: string; type: string; requests: number; pointsConsumed: bigint; currency: BillingRecord["currency"] }>();
    const userGroups = new Map<string, { userName: string; requests: number; pointsConsumed: bigint }>();
    const projectGroups = new Map<string, { requests: number; pointsConsumed: bigint }>();
    for (const rawRecord of rows.ledgerRows) {
      const record = storedRecord(rawRecord);
      const date = daily.get(utcDate(record.createdAt));
      if (record.kind === "credit" && record.status === "settled") {
        const purchase = purchaseSummarySchema.safeParse(record.details.purchase);
        if (purchase.success) {
          const base = micros(purchase.data.basePoints);
          const bonus = micros(purchase.data.bonusPoints);
          pointsSold += base;
          pointsBonus += bonus;
          if (date) date.pointsPurchased += base + bonus;
          const payment = micros(purchase.data.paymentAmount);
          if (purchase.data.paymentCurrency === "CNY") cashRevenueCny += payment;
          else cashRevenueUsd += payment;
        } else if (record.details.redemption && typeof record.details.redemption === "object") {
          pointsRedeemed += BigInt(record.amountMicros);
        }
        continue;
      }
      if (record.kind !== "model" || record.status !== "settled") continue;
      const requestsValue = record.usage?.requests;
      const requests = Number.isSafeInteger(requestsValue) && Number(requestsValue) > 0 ? Number(requestsValue) : 1;
      const charged = BigInt(record.amountMicros);
      if (record.currency === "POINTS") pointsConsumed += charged;
      if (date) {
        date.requests += requests;
        if (record.currency === "POINTS") date.pointsConsumed += charged;
      }
      const projectName = typeof record.details.projectName === "string"
        ? record.details.projectName.trim().slice(0, 64)
        : "";
      if (projectName) {
        const project = projectGroups.get(projectName) ?? { requests: 0, pointsConsumed: 0n };
        project.requests += requests;
        if (record.currency === "POINTS") project.pointsConsumed += charged;
        projectGroups.set(projectName, project);
      }
      const type = typeof record.details.type === "string" ? record.details.type : "unknown";
      const label = typeof record.details.label === "string" ? record.details.label : "未命名模型";
      const routeId = typeof record.details.routeId === "string" ? record.details.routeId : label;
      const modelKey = JSON.stringify([routeId, record.currency]);
      const model = modelGroups.get(modelKey) ?? { label, type, requests: 0, pointsConsumed: 0n, currency: record.currency };
      model.requests += requests;
      model.pointsConsumed += charged;
      modelGroups.set(modelKey, model);
      const memberUserId = typeof record.details.memberUserId === "string" ? record.details.memberUserId : record.userId;
      const user = userGroups.get(memberUserId) ?? {
        userName: orgLedgerName(record.details) || rows.userNames[memberUserId] || "",
        requests: 0,
        pointsConsumed: 0n,
      };
      user.requests += requests;
      if (record.currency === "POINTS") user.pointsConsumed += charged;
      userGroups.set(memberUserId, user);
      const costAmount = record.usage?.costAmount;
      const costCurrency = record.usage?.costCurrency;
      if (typeof costAmount === "string" && (costCurrency === "CNY" || costCurrency === "USD")) {
        estimatedCostConfigured = true;
        const cost = micros(costAmount);
        if (costCurrency === "CNY") estimatedCostCny += cost;
        else estimatedCostUsd += cost;
      }
    }
    const topModels = [...modelGroups.values()]
      .sort((left, right) => left.pointsConsumed === right.pointsConsumed
        ? right.requests - left.requests : left.pointsConsumed > right.pointsConsumed ? -1 : 1)
      .slice(0, 10)
      .map(item => ({ ...item, pointsConsumed: amount(item.pointsConsumed) }));
    const topUsers = [...userGroups.entries()]
      .sort(([, left], [, right]) => left.pointsConsumed === right.pointsConsumed
        ? right.requests - left.requests : left.pointsConsumed > right.pointsConsumed ? -1 : 1)
      .slice(0, 10)
      .map(([userId, item]) => ({
        userId,
        userName: item.userName,
        requests: item.requests,
        pointsConsumed: amount(item.pointsConsumed),
      }));
    const topProjects = [...projectGroups.entries()]
      .sort(([, left], [, right]) => left.pointsConsumed === right.pointsConsumed
        ? right.requests - left.requests : left.pointsConsumed > right.pointsConsumed ? -1 : 1)
      .slice(0, 10)
      .map(([projectName, item]) => ({
        projectName,
        requests: item.requests,
        pointsConsumed: amount(item.pointsConsumed),
      }));
    const revenueCny = cashRevenueCny + convertUsdToCnyMicros(cashRevenueUsd, config);
    const costCny = estimatedCostCny + convertUsdToCnyMicros(estimatedCostUsd, config);
    const audits = await listAudits({ page: 1, pageSize: 10 });
    return {
      days: range,
      generatedAt: now,
      pointsConfig: publicPointsMeta(config),
      summary: {
        totalUsers: rows.totalUsers,
        activeUsers: rows.activeUsersInRange,
        disabledUsers: rows.disabledUsers,
        totalAvailablePoints: amount(totalAvailablePoints),
        totalReservedPoints: amount(totalReservedPoints),
        cashRevenueCny: amount(cashRevenueCny),
        cashRevenueUsd: amount(cashRevenueUsd),
        pointsSold: amount(pointsSold),
        pointsBonus: amount(pointsBonus),
        pointsRedeemed: amount(pointsRedeemed),
        pointsConsumed: amount(pointsConsumed),
        estimatedCostCny: amount(estimatedCostCny),
        estimatedCostUsd: amount(estimatedCostUsd),
        estimatedGrossProfitCny: signedAmount(revenueCny - costCny),
      },
      dailyTrend: [...daily.entries()].map(([date, item]) => ({
        date,
        pointsConsumed: amount(item.pointsConsumed),
        pointsPurchased: amount(item.pointsPurchased),
        requests: item.requests,
      })),
      topModels,
      topUsers,
      topProjects,
      recentAudits: audits.items.map(({ details: _details, ...item }) => item),
      estimatedCostConfigured,
      note: estimatedCostConfigured ? "成本按已结算模型流水的上游成本快照聚合。" : "当前时间窗内没有可用的上游成本快照，估算成本按 0 展示。",
    };
  }
  async function getUserProjectCost(userId: string, projectName: string) {
    const value = z.strictObject({
      userId: z.uuid(),
      projectName: z.string().trim().min(1).max(64),
    }).parse({ userId, projectName });
    const cacheKey = `${value.userId}\0${value.projectName}`;
    const cached = readProjectCostCache(cacheKey);
    if (cached) return cached;
    const db = await requireDatabase();
    const queryRecords = async (participant: { userId?: string; memberUserId?: string }) => {
      const pageSize = 5000;
      const first = await db.queryBillingLedger({
        ...participant,
        kind: "model",
        status: "all",
        currency: "all",
        page: 1,
        pageSize,
      });
      const records = [...first.items];
      for (let page = 2; page <= Math.ceil(first.total / pageSize); page++) {
        records.push(...(await db.queryBillingLedger({
          ...participant,
          kind: "model",
          status: "all",
          currency: "all",
          page,
          pageSize,
        })).items);
      }
      return records;
    };
    const [ownRecords, organizationRecords] = await Promise.all([
      queryRecords({ userId: value.userId }),
      queryRecords({ memberUserId: value.userId }),
    ]);
    const records = new Map<string, BillingRecord>();
    for (const rawRecord of [...ownRecords, ...organizationRecords]) records.set(rawRecord.requestId, storedRecord(rawRecord));
    let requests = 0;
    let pointsConsumed = 0n;
    let reservedPoints = 0n;
    for (const record of records.values()) {
      if (record.details.projectName !== value.projectName || record.status === "released") continue;
      const requestsValue = record.usage?.requests;
      requests += Number.isSafeInteger(requestsValue) && Number(requestsValue) > 0 ? Number(requestsValue) : 1;
      if (record.currency !== "POINTS") continue;
      if (record.status === "settled") pointsConsumed += BigInt(record.amountMicros);
      if (record.status === "reserved") reservedPoints += BigInt(record.reservedMicros);
    }
    const config = (await readPointsConfig()).config;
    const result = {
      projectName: value.projectName,
      requests,
      pointsConsumed: amount(pointsConsumed),
      reservedPoints: amount(reservedPoints),
      unitName: config.unitName,
      displayDecimals: config.displayDecimals,
    };
    writeProjectCostCache(cacheKey, result);
    return result;
  }
  async function read(userId: string): Promise<BillingSnapshot> {
    z.uuid().parse(userId);
    const db = await getDatabase();
    const wallets = db ? (await db.getWallets(userId)).map(storedWallet) : [];
    const records = db ? (await db.listBillingRecords(userId, 20)).map(storedRecord) : [];
    const configSnapshot = await readPointsConfig();
    if (wallets.some(wallet => wallet.userId !== userId) || records.some(record => record.userId !== userId)) {
      fail("计费记录归属不一致，请联系管理员", 503);
    }
    let organization: UserOrganizationInfo | null = null;
    const member = db ? await db.getOrgMemberByUserId(userId) : undefined;
    if (db && member) {
      const current = await db.getOrganizationById(member.orgId);
      if (current) {
        const pool = (await db.getWallets(current.walletOwnerId)).find(wallet => wallet.currency === "POINTS");
        organization = {
          id: current.id,
          name: current.name,
          code: current.code,
          role: member.role,
          disabled: current.disabled,
          poolWallet: walletView(pool ? storedWallet(pool) : undefined, "POINTS"),
          quota: orgQuota(member.quotaMicros),
          used: amount(member.usedMicros),
          reserved: amount(member.reservedMicros),
          remainingQuota: orgRemainingQuota(member),
        };
      }
    }
    return {
      wallets: (["CNY", "USD"] as const).map(currency => walletView(
        wallets.find(item => item.currency === currency), currency,
      )),
      pointsWallet: walletView(wallets.find(item => item.currency === "POINTS"), "POINTS"),
      pointsConfig: publicPointsMeta(configSnapshot.config),
      packages: publicPointsPackages(configSnapshot.config),
      // ACT: 账号页仅展示最近 20 笔；完整账目始终保留在 SQL，不通过裁剪结果清理历史。
      transactions: records.map(transactionView),
      organization,
    };
  }
  async function ownedRecord(db: AdminDatabase, requestId: string, userId: string) {
    z.uuid().parse(requestId);
    if (userId !== "admin") z.uuid().parse(userId);
    const raw = await db.getBillingRecord(requestId);
    if (!raw) fail("计费记录不存在", 404);
    const record = storedRecord(raw);
    if (record.kind !== "model") fail("无权操作此计费记录", 403);
    const marker = orgRecordMarkerSchema.safeParse(record.details);
    const allowed = record.userId === userId || marker.success && (marker.data.memberUserId === userId || userId === "admin");
    if (!allowed) fail("无权操作此计费记录", 403);
    return record;
  }
  async function grantWelcomePoints(userId: string): Promise<{ granted: boolean; points: string }> {
    const id = z.uuid().parse(userId);
    const db = await requireDatabase();
    await db.initializeBilling();
    const welcomePoints = (await readPointsConfig()).config.welcomePoints;
    const amountMicros = safeMicros(decimalToMicros(welcomePoints));
    if (amountMicros === 0) return { granted: false, points: "0" };
    const requestId = deterministicUuid(`welcome:${id}`);
    const requestHash = createHash("sha256").update(JSON.stringify({
      kind: "welcomePoints",
      userId: id,
    })).digest("hex");
    const result = await db.creditWallet({
      requestId,
      userId: id,
      currency: "POINTS",
      amountMicros,
      requestHash,
      details: {
        label: "新用户注册赠送",
        note: "注册体验积分",
        welcomeGrant: true,
      },
      createdAt: Date.now(),
    });
    clearProjectCostCache(id);
    return result === "duplicate"
      ? { granted: false, points: "0" }
      : { granted: true, points: welcomePoints };
  }
  return {
    async initialize() { await initialize(); },
    grantWelcomePoints,
    read,
    listOrganizations,
    createOrganization,
    updateOrganization,
    getOrganizationDetail,
    getOrganizationAccess,
    saveOrgMember,
    removeOrgMember,
    purchaseOrgPoints,
    releaseOrgReservation,
    getOrgAdminOverview,
    redeemOrgCode,
    queryOrgLedger,
    exportOrgLedgerCsv,
    readPointsConfig,
    savePointsConfig,
    createRedemptionBatch,
    listRedemptionCodes,
    revokeRedemptionCodes,
    redeemCode,
    getUserLedger,
    getCommercialOverview,
    getUserProjectCost,
    queryAdminLedger,
    exportAdminLedgerCsv,
    recordAudit,
    listAudits,
    async getCharge(requestId: string, userId: string): Promise<BillingChargeReceipt> {
      const record = await ownedRecord(await requireDatabase(), requestId, userId);
      return {
        status: record.status, currency: record.currency,
        amount: amount(record.status === "reserved" ? record.reservedMicros : record.amountMicros),
      };
    },
    async credit(input: BillingCredit): Promise<BillingSnapshot> {
      const value = billingCreditSchema.parse(input);
      const db = await initialize();
      if (!await db.getUserById(value.userId)) fail("账号不存在", 404);
      const amountMicros = safeMicros(micros(value.amount));
      const note = value.note ?? "";
      const requestHash = createHash("sha256").update(JSON.stringify({
        kind: "credit", userId: value.userId, currency: value.currency, amountMicros, note,
      })).digest("hex");
      const result = await db.creditWallet({
        requestId: value.requestId, userId: value.userId, currency: value.currency, amountMicros,
        requestHash, details: { note }, createdAt: Date.now(),
      });
      if (result === "duplicate") {
        const previous = await db.getBillingRecord(value.requestId);
        if (!previous || previous.kind !== "credit" || previous.userId !== value.userId || previous.requestHash !== requestHash) {
          fail("请求标识已被其他操作使用", 409);
        }
        storedRecord(previous);
      }
      clearProjectCostCache(value.userId);
      return read(value.userId);
    },
    async purchasePoints(input: BillingPointsPurchase): Promise<BillingSnapshot> {
      const value = billingPointsPurchaseSchema.parse(input);
      const db = await initialize();
      if (!await db.getUserById(value.userId)) fail("账号不存在", 404);
      await purchasePointsForWallet(db, value, value.userId, "admin");
      clearProjectCostCache(value.userId);
      return read(value.userId);
    },
    async reserve(input: {
      userId: string;
      requestId: string;
      requestHash: string;
      route: ModelRoute;
      revision: number;
      maximumUsage: BillingUsage;
      projectName?: string;
      recoverExisting?: boolean;
    }) {
      const value = reserveSchema.parse(input);
      if (!value.route.enabled) fail("模型路由已停用", 403);
      const quote = calculateModelPrice(value.route.salePrice, value.maximumUsage);
      if (!quote) fail("无法确定本次请求的计费用量", 400);
      const reservedMicros = safeMicros(micros(quote.amount));
      const db = await requireDatabase();
      const user = await db.getUserById(value.userId);
      if (!user) fail("账号不存在", 404);
      if (user.disabled) fail("账号已禁用", 403);
      const member = quote.currency === "POINTS" ? await db.getOrgMemberByUserId(value.userId) : undefined;
      const organization = member ? await db.getOrganizationById(member.orgId) : undefined;
      const useOrganization = !!organization && !organization.disabled;
      const details: Record<string, unknown> = {
        routeId: value.route.id, label: value.route.label, type: value.route.type, revision: value.revision,
        salePrice: value.route.salePrice, costPrice: value.route.costPrice,
        ...(value.projectName ? { projectName: value.projectName } : {}),
        ...(useOrganization ? {
          orgId: organization.id,
          orgName: organization.name,
          memberUserId: value.userId,
          memberUserName: user.userName,
        } : {}),
      };
      const result = useOrganization
        ? await db.reserveOrgWallet({
          orgId: organization.id,
          walletOwnerId: organization.walletOwnerId,
          memberUserId: value.userId,
          requestId: value.requestId,
          currency: "POINTS",
          reservedMicros,
          requestHash: value.requestHash,
          details,
          createdAt: Date.now(),
        })
        : await db.reserveWallet({
          requestId: value.requestId, userId: value.userId, currency: quote.currency, reservedMicros,
          requestHash: value.requestHash, details, createdAt: Date.now(),
        });
      if (result === "insufficient") {
        const unitName = quote.currency === "POINTS" ? (await readPointsConfig()).config.unitName : "";
        throw Object.assign(new Error(quote.currency === "POINTS"
          ? `账号${unitName}余额不足，请联系管理员充值`
          : "余额不足，请联系管理员充值"), {
          status: 402,
          ...(quote.currency === "POINTS" ? { code: "INSUFFICIENT_PERSONAL_POINTS" } : {}),
        });
      }
      if (result === "insufficient_pool") {
        const unitName = (await readPointsConfig()).config.unitName;
        throw Object.assign(new Error(`企业共享${unitName}余额不足，请联系企业管理员充值`), {
          status: 402,
          code: "INSUFFICIENT_ORG_POOL",
        });
      }
      if (result === "quota_exceeded") {
        const unitName = (await readPointsConfig()).config.unitName;
        throw Object.assign(new Error(`您的企业${unitName}额度已用尽，请联系管理员调整配额`), {
          status: 402,
          code: "ORG_QUOTA_EXCEEDED",
        });
      }
      if (result === "org_disabled") fail("企业已停用，请联系平台管理员", 403);
      if (result === "not_member") fail("当前账号已不属于该企业，请重新登录后重试", 409);
      if (result === "duplicate") {
        const previous = await db.getBillingRecord(value.requestId);
        if (!previous || previous.kind !== "model" || !recordBelongsToUser(previous, value.userId)
          || previous.requestHash !== value.requestHash) {
          fail("请求标识已被其他操作使用", 409);
        }
        storedRecord(previous);
        if (value.recoverExisting && previous.status === "reserved") {
          const previousDetails = chargeDetailsSchema.safeParse(previous.details);
          if (!previousDetails.success || previousDetails.data.routeId !== value.route.id || previousDetails.data.revision !== value.revision
            || previous.currency !== quote.currency || previous.reservedMicros !== reservedMicros
            || JSON.stringify(previousDetails.data.salePrice) !== JSON.stringify(value.route.salePrice)
            || JSON.stringify(previousDetails.data.costPrice) !== JSON.stringify(value.route.costPrice)) {
            fail("计费请求与原预占记录不一致", 409);
          }
          return { id: previous.requestId, amount: amount(previous.reservedMicros), currency: previous.currency, reused: true };
        }
        fail("请求已处理，请勿重复提交", 409);
      }
      return { id: value.requestId, amount: quote.amount, currency: quote.currency, reused: false };
    },
    async settle(requestId: string, userId: string, usage: BillingUsage): Promise<BillingSettlement> {
      const db = await requireDatabase();
      let record = await ownedRecord(db, requestId, userId);
      const marker = orgRecordMarkerSchema.safeParse(record.details);
      if (record.status !== "reserved") {
        clearProjectCostCache(userId);
        clearProjectCostCache(record.userId);
        if (marker.success) clearProjectCostCache(marker.data.memberUserId);
        return settlement(record);
      }
      const details = chargeDetailsSchema.safeParse(record.details);
      if (!details.success || details.data.salePrice.currency !== record.currency) fail("计费记录无效，请联系管理员", 503);
      const counts = billingUsageSchema.parse(usage);
      const quote = calculateModelPrice(details.data.salePrice, counts);
      if (!quote) fail("无法确定本次请求的实际计费用量", 400);
      const actual = micros(quote.amount);
      const held = BigInt(record.reservedMicros);
      const capped = actual > held;
      const charged = capped ? held : actual;
      const cost = details.data.costPrice ? calculateModelPrice(details.data.costPrice, counts) : null;
      const recordedUsage: Record<string, unknown> = {
        ...counts, capped, calculatedAmount: quote.amount,
        costAmount: cost?.amount ?? null, costCurrency: cost?.currency ?? null,
      };
      const settled = marker.success
        ? await db.settleOrgWallet({
          requestId,
          walletOwnerId: record.userId,
          orgId: marker.data.orgId,
          memberUserId: marker.data.memberUserId,
          amountMicros: safeMicros(charged),
          usage: recordedUsage,
          at: Date.now(),
        })
        : await db.settleWallet(requestId, record.userId, safeMicros(charged), recordedUsage, Date.now());
      if (settled) {
        clearProjectCostCache(userId);
        clearProjectCostCache(record.userId);
        if (marker.success) clearProjectCostCache(marker.data.memberUserId);
        return { amount: amount(charged), currency: record.currency, capped, status: "settled" };
      }
      record = await ownedRecord(db, requestId, userId);
      if (record.status === "reserved") fail("计费状态发生冲突，请联系管理员", 409);
      clearProjectCostCache(userId);
      clearProjectCostCache(record.userId);
      if (marker.success) clearProjectCostCache(marker.data.memberUserId);
      return settlement(record);
    },
    async release(requestId: string, userId: string, metadata?: BillingReleaseMetadata) {
      const audit = metadata === undefined ? undefined : releaseMetadataSchema.parse(metadata);
      const db = await requireDatabase();
      const record = await ownedRecord(db, requestId, userId);
      const marker = orgRecordMarkerSchema.safeParse(record.details);
      if (record.status !== "reserved") {
        clearProjectCostCache(userId);
        clearProjectCostCache(record.userId);
        if (marker.success) clearProjectCostCache(marker.data.memberUserId);
        return;
      }
      const usage = audit ? { releasedBy: audit.actorId, releaseReason: audit.reason } : undefined;
      const released = marker.success
        ? await db.releaseOrgWallet({
          requestId,
          walletOwnerId: record.userId,
          orgId: marker.data.orgId,
          memberUserId: marker.data.memberUserId,
          at: Date.now(),
          usage,
        })
        : await db.releaseWallet(requestId, record.userId, Date.now(), usage);
      if (released) {
        clearProjectCostCache(userId);
        clearProjectCostCache(record.userId);
        if (marker.success) clearProjectCostCache(marker.data.memberUserId);
        return;
      }
      const current = await ownedRecord(db, requestId, userId);
      if (current.status === "reserved") fail("计费状态发生冲突，请联系管理员", 409);
      clearProjectCostCache(userId);
      clearProjectCostCache(current.userId);
      if (marker.success) clearProjectCostCache(marker.data.memberUserId);
    },
  };
}
