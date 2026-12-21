import {
  bigint, boolean, index as mysqlIndex, int, json, mysqlEnum, mysqlTable, primaryKey as mysqlPrimaryKey,
  text as mysqlText, uniqueIndex as mysqlUniqueIndex, varchar,
} from "drizzle-orm/mysql-core";
import {
  index as sqliteIndex, integer, primaryKey as sqlitePrimaryKey, sqliteTable, text,
  uniqueIndex as sqliteUniqueIndex,
} from "drizzle-orm/sqlite-core";

export const sqliteAdmin = sqliteTable("multiTenantAdmin", {
  id: integer("id").primaryKey(),
  userName: text("userName").notNull().default("admin"),
  passwordHash: text("passwordHash").notNull(),
  sessionHash: text("sessionHash"),
  sessionExpiresAt: integer("sessionExpiresAt").notNull().default(0),
  failedAttempts: integer("failedAttempts").notNull().default(0),
  lockedUntil: integer("lockedUntil").notNull().default(0),
});

export const mysqlAdmin = mysqlTable("multiTenantAdmin", {
  id: int("id").primaryKey(),
  userName: varchar("userName", { length: 64 }).notNull().default("admin"),
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  sessionHash: varchar("sessionHash", { length: 64 }),
  sessionExpiresAt: bigint("sessionExpiresAt", { mode: "number" }).notNull().default(0),
  failedAttempts: int("failedAttempts").notNull().default(0),
  lockedUntil: bigint("lockedUntil", { mode: "number" }).notNull().default(0),
});

export const sqliteUser = sqliteTable("multiTenantUser", {
  id: text("id").primaryKey(),
  userName: text("userName").notNull(),
  userNameKey: text("userNameKey").notNull().unique(),
  passwordHash: text("passwordHash").notNull(),
  failedAttempts: integer("failedAttempts").notNull().default(0),
  lockedUntil: integer("lockedUntil").notNull().default(0),
  settings: text("settings", { mode: "json" }).$type<Record<string, unknown>>(),
  settingsRevision: integer("settingsRevision").notNull().default(0),
  disabled: integer("disabled", { mode: "boolean" }).notNull().default(false),
  authVersion: integer("authVersion").notNull().default(0),
  createdAt: integer("createdAt").notNull().default(0),
  lastLoginAt: integer("lastLoginAt").notNull().default(0),
});

export const mysqlUser = mysqlTable("multiTenantUser", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userName: varchar("userName", { length: 64 }).notNull(),
  userNameKey: varchar("userNameKey", { length: 64 }).notNull().unique(),
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  failedAttempts: int("failedAttempts").notNull().default(0),
  lockedUntil: bigint("lockedUntil", { mode: "number" }).notNull().default(0),
  settings: json("settings").$type<Record<string, unknown>>(),
  settingsRevision: int("settingsRevision").notNull().default(0),
  disabled: boolean("disabled").notNull().default(false),
  authVersion: int("authVersion").notNull().default(0),
  createdAt: bigint("createdAt", { mode: "number" }).notNull().default(0),
  lastLoginAt: bigint("lastLoginAt", { mode: "number" }).notNull().default(0),
});

export const sqliteWebSession = sqliteTable("multiTenantWebSession", {
  tokenHash: text("tokenHash").primaryKey(),
  userId: text("userId").notNull(),
  role: text("role", { enum: ["admin", "user"] }).notNull(),
  expiresAt: integer("expiresAt").notNull(),
  authVersion: integer("authVersion").notNull().default(0),
});

export const mysqlWebSession = mysqlTable("multiTenantWebSession", {
  tokenHash: varchar("tokenHash", { length: 64 }).primaryKey(),
  userId: varchar("userId", { length: 36 }).notNull(),
  role: mysqlEnum("role", ["admin", "user"]).notNull(),
  expiresAt: bigint("expiresAt", { mode: "number" }).notNull(),
  authVersion: int("authVersion").notNull().default(0),
});

export const sqliteSettings = sqliteTable("multiTenantSettings", {
  id: integer("id").primaryKey(),
  registrationEnabled: integer("registrationEnabled", { mode: "boolean" }).notNull().default(true),
});

export const mysqlSettings = mysqlTable("multiTenantSettings", {
  id: int("id").primaryKey(),
  registrationEnabled: boolean("registrationEnabled").notNull().default(true),
});

export const sqliteSourceMapping = sqliteTable("multiTenantSourceMapping", {
  id: integer("id").primaryKey(),
  mappings: text("mappings", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  revision: integer("revision").notNull(),
});

export const mysqlSourceMapping = mysqlTable("multiTenantSourceMapping", {
  id: int("id").primaryKey(),
  mappings: json("mappings").$type<Record<string, unknown>>().notNull(),
  revision: int("revision").notNull(),
});

export const sqliteModelRouting = sqliteTable("multiTenantModelRouting", {
  id: integer("id").primaryKey(),
  configuration: text("configuration", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  revision: integer("revision").notNull(),
});

export const mysqlModelRouting = mysqlTable("multiTenantModelRouting", {
  id: int("id").primaryKey(),
  configuration: json("configuration").$type<Record<string, unknown>>().notNull(),
  revision: int("revision").notNull(),
});
export const sqliteSkillExperts = sqliteTable("multiTenantSkillExperts", { id: integer("id").primaryKey(), experts: text("experts", { mode: "json" }).$type<unknown[]>().notNull(), revision: integer("revision").notNull() });
export const mysqlSkillExperts = mysqlTable("multiTenantSkillExperts", { id: int("id").primaryKey(), experts: json("experts").$type<unknown[]>().notNull(), revision: int("revision").notNull() });

export const sqlitePluginMarket = sqliteTable("multiTenantPluginMarket", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  type: text("type", { enum: ["skill", "node", "tool", "ext"] }).notNull(),
  identifier: text("identifier").notNull(),
  name: text("name").notNull(),
  version: text("version").notNull(),
  description: text("description").notNull(),
  supplier: text("supplier").notNull(),
  tagsJson: text("tagsJson").notNull(),
  fileName: text("fileName").notNull(),
  cosObjectKey: text("cosObjectKey").notNull(),
  coverObjectKey: text("coverObjectKey").notNull().default(""),
  demoVideoObjectKey: text("demoVideoObjectKey").notNull().default(""),
  sha256: text("sha256").notNull(),
  sizeBytes: integer("sizeBytes").notNull(),
  state: text("state", { enum: ["published", "offline"] }).notNull().default("published"),
  downloadCount: integer("downloadCount").notNull().default(0),
  createdBy: text("createdBy").notNull(),
  createdAt: integer("createdAt").notNull(),
  updatedAt: integer("updatedAt").notNull(),
}, table => [
  sqliteUniqueIndex("multiTenantPluginMarketIdentity").on(table.type, table.identifier, table.version),
  sqliteIndex("multiTenantPluginMarketStateTypeUpdated").on(table.state, table.type, table.updatedAt),
]);

export const mysqlPluginMarket = mysqlTable("multiTenantPluginMarket", {
  id: int("id").primaryKey().autoincrement(),
  type: mysqlEnum("type", ["skill", "node", "tool", "ext"]).notNull(),
  identifier: varchar("identifier", { length: 128 }).notNull(),
  name: varchar("name", { length: 128 }).notNull(),
  version: varchar("version", { length: 64 }).notNull(),
  description: mysqlText("description").notNull(),
  supplier: varchar("supplier", { length: 128 }).notNull(),
  tagsJson: mysqlText("tagsJson").notNull(),
  fileName: varchar("fileName", { length: 255 }).notNull(),
  cosObjectKey: varchar("cosObjectKey", { length: 512 }).notNull(),
  coverObjectKey: varchar("coverObjectKey", { length: 512 }).notNull().default(""),
  demoVideoObjectKey: varchar("demoVideoObjectKey", { length: 512 }).notNull().default(""),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  sizeBytes: bigint("sizeBytes", { mode: "number" }).notNull(),
  state: mysqlEnum("state", ["published", "offline"]).notNull().default("published"),
  downloadCount: int("downloadCount").notNull().default(0),
  createdBy: varchar("createdBy", { length: 128 }).notNull(),
  createdAt: bigint("createdAt", { mode: "number" }).notNull(),
  updatedAt: bigint("updatedAt", { mode: "number" }).notNull(),
}, table => [
  mysqlUniqueIndex("multiTenantPluginMarketIdentity").on(table.type, table.identifier, table.version),
  mysqlIndex("multiTenantPluginMarketStateTypeUpdated").on(table.state, table.type, table.updatedAt),
]);

export const sqlitePointsConfig = sqliteTable("multiTenantPointsConfig", {
  id: integer("id").primaryKey(),
  config: text("config", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  revision: integer("revision").notNull(),
});

export const mysqlPointsConfig = mysqlTable("multiTenantPointsConfig", {
  id: int("id").primaryKey(),
  config: json("config").$type<Record<string, unknown>>().notNull(),
  revision: int("revision").notNull(),
});

export const sqliteWallet = sqliteTable("multiTenantWallet", {
  userId: text("userId").notNull(),
  currency: text("currency", { enum: ["CNY", "USD", "POINTS"] }).notNull(),
  balanceMicros: integer("balanceMicros").notNull().default(0),
  reservedMicros: integer("reservedMicros").notNull().default(0),
}, table => [sqlitePrimaryKey({ columns: [table.userId, table.currency] })]);

export const mysqlWallet = mysqlTable("multiTenantWallet", {
  userId: varchar("userId", { length: 36 }).notNull(),
  currency: mysqlEnum("currency", ["CNY", "USD", "POINTS"]).notNull(),
  balanceMicros: bigint("balanceMicros", { mode: "number" }).notNull().default(0),
  reservedMicros: bigint("reservedMicros", { mode: "number" }).notNull().default(0),
}, table => [mysqlPrimaryKey({ columns: [table.userId, table.currency] })]);

export const sqliteBillingLedger = sqliteTable("multiTenantBillingLedger", {
  requestId: text("requestId").primaryKey(),
  userId: text("userId").notNull(),
  currency: text("currency", { enum: ["CNY", "USD", "POINTS"] }).notNull(),
  kind: text("kind", { enum: ["credit", "model"] }).notNull(),
  status: text("status", { enum: ["reserved", "settled", "released"] }).notNull(),
  requestHash: text("requestHash").notNull(),
  reservedMicros: integer("reservedMicros").notNull().default(0),
  amountMicros: integer("amountMicros").notNull().default(0),
  details: text("details", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  usage: text("usage", { mode: "json" }).$type<Record<string, unknown>>(),
  createdAt: integer("createdAt").notNull(),
  updatedAt: integer("updatedAt").notNull(),
}, table => [sqliteIndex("multiTenantBillingLedgerUserCreatedAt").on(table.userId, table.createdAt)]);

export const mysqlBillingLedger = mysqlTable("multiTenantBillingLedger", {
  requestId: varchar("requestId", { length: 36 }).primaryKey(),
  userId: varchar("userId", { length: 36 }).notNull(),
  currency: mysqlEnum("currency", ["CNY", "USD", "POINTS"]).notNull(),
  kind: mysqlEnum("kind", ["credit", "model"]).notNull(),
  status: mysqlEnum("status", ["reserved", "settled", "released"]).notNull(),
  requestHash: varchar("requestHash", { length: 64 }).notNull(),
  reservedMicros: bigint("reservedMicros", { mode: "number" }).notNull().default(0),
  amountMicros: bigint("amountMicros", { mode: "number" }).notNull().default(0),
  details: json("details").$type<Record<string, unknown>>().notNull(),
  usage: json("usage").$type<Record<string, unknown>>(),
  createdAt: bigint("createdAt", { mode: "number" }).notNull(),
  updatedAt: bigint("updatedAt", { mode: "number" }).notNull(),
}, table => [mysqlIndex("multiTenantBillingLedgerUserCreatedAt").on(table.userId, table.createdAt)]);

export const sqliteRedemptionCode = sqliteTable("multiTenantRedemptionCode", {
  codeHash: text("codeHash").primaryKey(),
  codeMasked: text("codeMasked").notNull(),
  batchId: text("batchId").notNull(),
  batchName: text("batchName").notNull(),
  pointsMicros: integer("pointsMicros").notNull(),
  status: text("status", { enum: ["active", "redeemed", "revoked"] }).notNull(),
  expiresAt: integer("expiresAt").notNull().default(0),
  redeemedBy: text("redeemedBy"),
  redeemedAt: integer("redeemedAt").notNull().default(0),
  createdBy: text("createdBy").notNull(),
  createdAt: integer("createdAt").notNull(),
  note: text("note").notNull().default(""),
}, table => [
  sqliteIndex("multiTenantRedemptionCodeBatchCreated").on(table.batchId, table.createdAt),
  sqliteIndex("multiTenantRedemptionCodeStatusCreated").on(table.status, table.createdAt),
]);

export const mysqlRedemptionCode = mysqlTable("multiTenantRedemptionCode", {
  codeHash: varchar("codeHash", { length: 64 }).primaryKey(),
  codeMasked: varchar("codeMasked", { length: 32 }).notNull(),
  batchId: varchar("batchId", { length: 36 }).notNull(),
  batchName: varchar("batchName", { length: 64 }).notNull(),
  pointsMicros: bigint("pointsMicros", { mode: "number" }).notNull(),
  status: mysqlEnum("status", ["active", "redeemed", "revoked"]).notNull(),
  expiresAt: bigint("expiresAt", { mode: "number" }).notNull().default(0),
  redeemedBy: varchar("redeemedBy", { length: 36 }),
  redeemedAt: bigint("redeemedAt", { mode: "number" }).notNull().default(0),
  createdBy: varchar("createdBy", { length: 64 }).notNull(),
  createdAt: bigint("createdAt", { mode: "number" }).notNull(),
  note: varchar("note", { length: 256 }).notNull().default(""),
}, table => [
  mysqlIndex("multiTenantRedemptionCodeBatchCreated").on(table.batchId, table.createdAt),
  mysqlIndex("multiTenantRedemptionCodeStatusCreated").on(table.status, table.createdAt),
]);

export const sqliteAuditLog = sqliteTable("multiTenantAuditLog", {
  id: text("id").primaryKey(),
  actorId: text("actorId").notNull(),
  action: text("action").notNull(),
  targetType: text("targetType").notNull(),
  targetId: text("targetId").notNull(),
  summary: text("summary").notNull(),
  details: text("details", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  createdAt: integer("createdAt").notNull(),
}, table => [
  sqliteIndex("multiTenantAuditLogCreated").on(table.createdAt),
  sqliteIndex("multiTenantAuditLogActionCreated").on(table.action, table.createdAt),
]);

export const mysqlAuditLog = mysqlTable("multiTenantAuditLog", {
  id: varchar("id", { length: 36 }).primaryKey(),
  actorId: varchar("actorId", { length: 64 }).notNull(),
  action: varchar("action", { length: 64 }).notNull(),
  targetType: varchar("targetType", { length: 32 }).notNull(),
  targetId: varchar("targetId", { length: 64 }).notNull(),
  summary: varchar("summary", { length: 256 }).notNull(),
  details: json("details").$type<Record<string, unknown>>().notNull(),
  createdAt: bigint("createdAt", { mode: "number" }).notNull(),
}, table => [
  mysqlIndex("multiTenantAuditLogCreated").on(table.createdAt),
  mysqlIndex("multiTenantAuditLogActionCreated").on(table.action, table.createdAt),
]);

export const sqliteOrganization = sqliteTable("multiTenantOrganization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull().unique(),
  walletOwnerId: text("walletOwnerId").notNull().unique(),
  disabled: integer("disabled", { mode: "boolean" }).notNull().default(false),
  note: text("note").notNull().default(""),
  createdAt: integer("createdAt").notNull(),
  updatedAt: integer("updatedAt").notNull(),
});

export const mysqlOrganization = mysqlTable("multiTenantOrganization", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 64 }).notNull(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  walletOwnerId: varchar("walletOwnerId", { length: 36 }).notNull().unique(),
  disabled: boolean("disabled").notNull().default(false),
  note: varchar("note", { length: 256 }).notNull().default(""),
  createdAt: bigint("createdAt", { mode: "number" }).notNull(),
  updatedAt: bigint("updatedAt", { mode: "number" }).notNull(),
});

export const sqliteOrgMember = sqliteTable("multiTenantOrgMember", {
  userId: text("userId").primaryKey(),
  orgId: text("orgId").notNull(),
  role: text("role", { enum: ["owner", "admin", "member"] }).notNull().default("member"),
  quotaMicros: integer("quotaMicros").notNull().default(-1),
  usedMicros: integer("usedMicros").notNull().default(0),
  reservedMicros: integer("reservedMicros").notNull().default(0),
  createdAt: integer("createdAt").notNull(),
  updatedAt: integer("updatedAt").notNull(),
}, table => [sqliteIndex("multiTenantOrgMemberOrgCreated").on(table.orgId, table.createdAt)]);

export const mysqlOrgMember = mysqlTable("multiTenantOrgMember", {
  userId: varchar("userId", { length: 36 }).primaryKey(),
  orgId: varchar("orgId", { length: 36 }).notNull(),
  role: mysqlEnum("role", ["owner", "admin", "member"]).notNull().default("member"),
  quotaMicros: bigint("quotaMicros", { mode: "number" }).notNull().default(-1),
  usedMicros: bigint("usedMicros", { mode: "number" }).notNull().default(0),
  reservedMicros: bigint("reservedMicros", { mode: "number" }).notNull().default(0),
  createdAt: bigint("createdAt", { mode: "number" }).notNull(),
  updatedAt: bigint("updatedAt", { mode: "number" }).notNull(),
}, table => [mysqlIndex("multiTenantOrgMemberOrgCreated").on(table.orgId, table.createdAt)]);

export type AdminRecord = typeof sqliteAdmin.$inferSelect;
export type AdminUpdate = Partial<Omit<AdminRecord, "id" | "userName" | "passwordHash">>;
export type UserRecord = typeof sqliteUser.$inferSelect;
export type UserUpdate = Pick<UserRecord, "failedAttempts" | "lockedUntil">;
export type WebSessionRecord = typeof sqliteWebSession.$inferSelect;
export type ManagedUser = Pick<UserRecord, "id" | "userName" | "disabled" | "createdAt" | "lastLoginAt">;
export type ListUserOptions = { search: string; page: number; pageSize: number; status: "all" | "enabled" | "disabled" };
export type SourceMappingRecord = { mappings: unknown; revision: number };
export type ModelRoutingRecord = { configuration: unknown; revision: number };
export type SkillExpertsRecord = { experts: unknown; revision: number };
export type PluginMarketItem = typeof sqlitePluginMarket.$inferSelect;
export type PluginMarketType = PluginMarketItem["type"];
export type PluginMarketState = PluginMarketItem["state"];
export type ListPluginMarketItemsOptions = {
  state: "all" | PluginMarketState;
  type: "all" | PluginMarketType;
  searchKeyword?: string;
  page: number;
  limit: number;
};
export type CreatePluginMarketItem = Omit<PluginMarketItem, "id" | "downloadCount"> & { downloadCount?: number };
export type UpdatePluginMarketItem = Partial<Pick<PluginMarketItem,
  "state" | "name" | "description" | "supplier" | "tagsJson" | "updatedAt"
>>;
export type PointsConfigRecord = { config: unknown; revision: number };
export type WalletRecord = typeof sqliteWallet.$inferSelect;
export type BillingRecord = typeof sqliteBillingLedger.$inferSelect;
export type RedemptionCodeStatus = "active" | "redeemed" | "revoked";
export type RedemptionCodeRecord = typeof sqliteRedemptionCode.$inferSelect;
export type ListRedemptionCodeOptions = {
  status: "all" | RedemptionCodeStatus;
  batchId?: string;
  search?: string;
  page: number;
  pageSize: number;
};
export type RedeemCodeResult =
  | { status: "redeemed"; pointsMicros: number; codeMasked: string; batchName: string }
  | { status: "not_found" | "already_redeemed" | "revoked" | "expired" };
export type AuditLogRecord = typeof sqliteAuditLog.$inferSelect;
export type OrganizationRecord = typeof sqliteOrganization.$inferSelect;
export type OrgMemberRecord = typeof sqliteOrgMember.$inferSelect;
export type ListOrganizationOptions = {
  search: string;
  status: "all" | "enabled" | "disabled";
  page: number;
  pageSize: number;
};
export type ReserveOrgWalletResult =
  | "created"
  | "duplicate"
  | "insufficient_pool"
  | "quota_exceeded"
  | "org_disabled"
  | "not_member";
export type ListAuditLogOptions = {
  action?: string;
  actorId?: string;
  actorIds?: string[];
  actorKeyword?: string;
  startAt?: number;
  endAt?: number;
  page: number;
  pageSize: number;
};
export type QueryBillingLedgerOptions = {
  userId?: string;
  memberUserId?: string;
  kind: "all" | BillingRecord["kind"];
  status: "all" | BillingRecord["status"];
  currency: "all" | BillingRecord["currency"];
  startAt?: number;
  endAt?: number;
  page: number;
  pageSize: number;
};
export type BillingAnalyticsRows = {
  totalUsers: number;
  disabledUsers: number;
  activeUsersInRange: number;
  wallets: WalletRecord[];
  ledgerRows: BillingRecord[];
  userNames: Record<string, string>;
};
export type DataSourceStatus = {
  configured: boolean;
  provider: "sqlite" | "mysql" | null;
  target: string;
  secretRequired: boolean;
  secretConfigured: boolean;
  invalid?: boolean;
};
export type AdminDatabase = {
  ping(): Promise<boolean>;
  close(): Promise<void>;
  initialize(): Promise<void>;
  initializeSettings(): Promise<void>;
  getRegistrationEnabled(): Promise<boolean>;
  setRegistrationEnabled(enabled: boolean): Promise<void>;
  getSourceMapping(): Promise<SourceMappingRecord | undefined>;
  initializeSourceMapping(): Promise<void>;
  writeSourceMapping(mappings: Record<string, unknown>, expectedRevision: number): Promise<boolean>;
  getModelRouting(): Promise<ModelRoutingRecord | undefined>;
  initializeModelRouting(): Promise<void>;
  writeModelRouting(configuration: Record<string, unknown>, expectedRevision: number): Promise<boolean>;
  getSkillExperts(): Promise<SkillExpertsRecord | undefined>;
  initializeSkillExperts(): Promise<void>;
  writeSkillExperts(experts: unknown[], expectedRevision: number): Promise<boolean>;
  initializePluginMarket(): Promise<void>;
  listPluginMarketItems(options: ListPluginMarketItemsOptions): Promise<{ items: PluginMarketItem[]; total: number }>;
  getPluginMarketItemById(id: number): Promise<PluginMarketItem | undefined>;
  createPluginMarketItem(record: CreatePluginMarketItem): Promise<PluginMarketItem>;
  updatePluginMarketItem(id: number, patch: UpdatePluginMarketItem): Promise<PluginMarketItem | undefined>;
  incrementPluginMarketDownloadCount(id: number): Promise<boolean>;
  getPointsConfig(): Promise<PointsConfigRecord | undefined>;
  initializePointsConfig(): Promise<void>;
  writePointsConfig(config: Record<string, unknown>, expectedRevision: number): Promise<boolean>;
  initializeBilling(): Promise<void>;
  initializeRedemptionCodes(): Promise<void>;
  createRedemptionCodes(records: RedemptionCodeRecord[]): Promise<void>;
  listRedemptionCodes(options: ListRedemptionCodeOptions): Promise<{ items: RedemptionCodeRecord[]; total: number }>;
  revokeRedemptionCodes(filter: { codeHash?: string; batchId?: string }): Promise<number>;
  redeemCodeAtomically(params: {
    codeHash: string;
    userId: string;
    requestId: string;
    requestHash: string;
    now: number;
    details: Record<string, unknown>;
  }): Promise<RedeemCodeResult>;
  initializeAuditLog(): Promise<void>;
  appendAuditLog(record: AuditLogRecord): Promise<void>;
  listAuditLogs(options: ListAuditLogOptions): Promise<{ items: AuditLogRecord[]; total: number }>;
  initializeOrganizations(): Promise<void>;
  createOrganization(record: OrganizationRecord): Promise<void>;
  updateOrganization(id: string, values: Pick<OrganizationRecord, "name" | "disabled" | "note" | "updatedAt">): Promise<boolean>;
  getOrganizationById(id: string): Promise<OrganizationRecord | undefined>;
  listOrganizations(options: ListOrganizationOptions): Promise<{ items: OrganizationRecord[]; total: number }>;
  getOrgMemberByUserId(userId: string): Promise<OrgMemberRecord | undefined>;
  listOrgMembers(orgId: string): Promise<OrgMemberRecord[]>;
  countOrgMembers(orgIds: string[]): Promise<Record<string, number>>;
  upsertOrgMember(record: Pick<OrgMemberRecord, "userId" | "orgId" | "role" | "quotaMicros" | "createdAt" | "updatedAt"> & { resetUsed?: boolean }): Promise<void>;
  removeOrgMember(orgId: string, userId: string): Promise<"removed" | "not_found" | "has_reservation">;
  reserveOrgWallet(params: {
    orgId: string;
    walletOwnerId: string;
    memberUserId: string;
    requestId: string;
    currency: "POINTS";
    reservedMicros: number;
    requestHash: string;
    details: Record<string, unknown>;
    createdAt: number;
  }): Promise<ReserveOrgWalletResult>;
  settleOrgWallet(params: {
    requestId: string;
    walletOwnerId: string;
    orgId: string;
    memberUserId: string;
    amountMicros: number;
    usage: Record<string, unknown>;
    at: number;
  }): Promise<boolean>;
  releaseOrgWallet(params: {
    requestId: string;
    walletOwnerId: string;
    orgId: string;
    memberUserId: string;
    at: number;
    usage?: Record<string, unknown>;
  }): Promise<boolean>;
  queryBillingLedger(options: QueryBillingLedgerOptions): Promise<{ items: BillingRecord[]; total: number }>;
  getBillingAnalyticsRows(sinceAt: number): Promise<BillingAnalyticsRows>;
  getWallets(userId: string): Promise<WalletRecord[]>;
  getBillingRecord(requestId: string): Promise<BillingRecord | undefined>;
  listBillingRecords(userId: string, limit: number): Promise<BillingRecord[]>;
  creditWallet(record: Pick<BillingRecord, "requestId" | "userId" | "currency" | "amountMicros" | "requestHash" | "details" | "createdAt">): Promise<"created" | "duplicate">;
  reserveWallet(record: Pick<BillingRecord, "requestId" | "userId" | "currency" | "reservedMicros" | "requestHash" | "details" | "createdAt">): Promise<"created" | "duplicate" | "insufficient">;
  settleWallet(requestId: string, userId: string, amountMicros: number, usage: Record<string, unknown>, at: number): Promise<boolean>;
  releaseWallet(requestId: string, userId: string, at: number, usage?: Record<string, unknown>): Promise<boolean>;
  getAdmin(): Promise<AdminRecord | undefined>;
  createAdmin(userName: string, passwordHash: string): Promise<void>;
  updateAdmin(values: AdminUpdate): Promise<void>;
  getUser(userNameKey: string): Promise<UserRecord | undefined>;
  getUserById(id: string): Promise<UserRecord | undefined>;
  getUsersByIds(ids: string[]): Promise<Pick<UserRecord, "id" | "userName">[]>;
  createUser(user: Pick<UserRecord, "id" | "userName" | "userNameKey" | "passwordHash" | "createdAt">): Promise<void>;
  updateUser(id: string, values: UserUpdate, expectedAuthVersion?: number): Promise<void>;
  completeUserLogin(id: string, expectedAuthVersion: number, at: number): Promise<boolean>;
  listUsers(options: ListUserOptions): Promise<{ items: ManagedUser[]; total: number }>;
  setUserDisabled(id: string, disabled: boolean): Promise<boolean>;
  resetUserPassword(id: string, passwordHash: string): Promise<boolean>;
  createWebSession(session: WebSessionRecord): Promise<void>;
  getWebSession(tokenHash: string): Promise<WebSessionRecord | undefined>;
  expireWebSession(tokenHash: string): Promise<void>;
  writeUserSettings(userId: string, settings: Record<string, unknown>, expectedRevision: number): Promise<boolean>;
};
