import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { and, asc, count, desc, eq, getTableColumns, inArray, or, sql } from "drizzle-orm";
import {
  sqliteAdmin, sqliteAuditLog, sqliteBillingLedger, sqliteModelRouting, sqliteOrgMember, sqliteOrganization, sqlitePointsConfig,
  sqlitePluginMarket, sqliteRedemptionCode,
  sqliteSettings, sqliteSourceMapping, sqliteSkillExperts, sqliteUser, sqliteWallet, sqliteWebSession,
} from "./schema";
import type { AdminDatabase } from "./schema";
import { maxWalletMicros, validateWalletAmount, walletBalanceOverflow, walletSettlementExceeded, walletStateConflict } from "./billing";

export function connectSqlite(file: string): AdminDatabase {
  const client = new Database(file, { create: false, strict: true });
  const db = drizzle(client);
  let accountColumn: boolean | undefined;
  let initialized = false;
  function columns() { return db.all<{ name: string }>(sql`PRAGMA table_info("multiTenantAdmin")`); }
  function missingTable(error: unknown, tableName: string) {
    const failure = error as { message?: string; cause?: { message?: string } };
    return (failure.cause?.message ?? failure.message)?.includes(`no such table: ${tableName}`) === true;
  }
  const insufficientWallet = Symbol("insufficientWallet");
  const organizationCodeConflict = Symbol("organizationCodeConflict");
  function memberStateConflict() {
    throw Object.assign(new Error("企业成员额度状态冲突，请联系管理员"), { status: 503 });
  }
  function validOrgMember(record: { quotaMicros: number; usedMicros: number; reservedMicros: number }) {
    return Number.isSafeInteger(record.quotaMicros) && record.quotaMicros >= -1
      && Number.isSafeInteger(record.usedMicros) && record.usedMicros >= 0
      && Number.isSafeInteger(record.reservedMicros) && record.reservedMicros >= 0;
  }
  function orgRecordDetails(record: { userId: string; currency: string; kind: string; status: string; details: Record<string, unknown> },
    params: { walletOwnerId: string; orgId: string; memberUserId: string }) {
    return record.userId === params.walletOwnerId && record.currency === "POINTS" && record.kind === "model"
      && record.details.orgId === params.orgId && record.details.memberUserId === params.memberUserId;
  }
  function readWallet(userId: string, currency: "CNY" | "USD" | "POINTS") {
    const wallet = db.select().from(sqliteWallet).where(and(eq(sqliteWallet.userId, userId), eq(sqliteWallet.currency, currency))).get();
    if (!wallet || !Number.isSafeInteger(wallet.balanceMicros) || !Number.isSafeInteger(wallet.reservedMicros)
      || wallet.reservedMicros < 0 || wallet.balanceMicros < wallet.reservedMicros || wallet.balanceMicros > maxWalletMicros) walletStateConflict();
    return wallet;
  }
  return {
    async ping() {
      try {
        client.query("SELECT 1").get();
        return true;
      } catch {
        return false;
      }
    },
    async close() {
      client.close();
    },
    async initializeSettings() {
      // 平台策略只在显式初始化或保存时创建；读取旧库不补表，也不覆盖已有关闭状态。
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantSettings" (
        "id" INTEGER PRIMARY KEY,
        "registrationEnabled" INTEGER NOT NULL DEFAULT 1
      )`);
      db.insert(sqliteSettings).values({ id: 1, registrationEnabled: true }).onConflictDoNothing().run();
    },
    async getRegistrationEnabled() {
      try { return db.select({ enabled: sqliteSettings.registrationEnabled }).from(sqliteSettings).where(eq(sqliteSettings.id, 1)).get()?.enabled ?? true; }
      catch (error) {
        const failure = error as { message?: string; cause?: { message?: string } };
        if ((failure.cause?.message ?? failure.message)?.includes("no such table: multiTenantSettings")) return true;
        throw error;
      }
    },
    async setRegistrationEnabled(enabled) {
      db.insert(sqliteSettings).values({ id: 1, registrationEnabled: enabled })
        .onConflictDoUpdate({ target: sqliteSettings.id, set: { registrationEnabled: enabled } }).run();
    },
    async getSourceMapping() {
      try {
        return db.select({ mappings: sqliteSourceMapping.mappings, revision: sqliteSourceMapping.revision })
          .from(sqliteSourceMapping).where(eq(sqliteSourceMapping.id, 1)).get();
      } catch (error) {
        const failure = error as { message?: string; cause?: { message?: string } };
        if ((failure.cause?.message ?? failure.message) === "no such table: multiTenantSourceMapping") return;
        throw error;
      }
    },
    async initializeSourceMapping() {
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantSourceMapping" (
        "id" INTEGER PRIMARY KEY,
        "mappings" TEXT NOT NULL,
        "revision" INTEGER NOT NULL
      )`);
    },
    async writeSourceMapping(mappings, expectedRevision) {
      if (expectedRevision === 0) {
        return db.insert(sqliteSourceMapping).values({ id: 1, mappings, revision: 1 })
          .onConflictDoNothing({ target: sqliteSourceMapping.id }).returning({ id: sqliteSourceMapping.id }).get() !== undefined;
      }
      return db.update(sqliteSourceMapping).set({ mappings, revision: expectedRevision + 1 })
        .where(and(eq(sqliteSourceMapping.id, 1), eq(sqliteSourceMapping.revision, expectedRevision)))
        .returning({ id: sqliteSourceMapping.id }).get() !== undefined;
    },
    async getSkillExperts() {
      try { return db.select({ experts: sqliteSkillExperts.experts, revision: sqliteSkillExperts.revision }).from(sqliteSkillExperts).where(eq(sqliteSkillExperts.id, 1)).get(); }
      catch (error) { if (String((error as Error).message).includes("no such table")) return; throw error; }
    },
    async initializeSkillExperts() { db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantSkillExperts" ("id" INTEGER PRIMARY KEY, "experts" TEXT NOT NULL, "revision" INTEGER NOT NULL)`); },
    async writeSkillExperts(experts, expectedRevision) {
      if (expectedRevision === 0) {
        return db.insert(sqliteSkillExperts).values({ id: 1, experts, revision: 1 })
          .onConflictDoNothing({ target: sqliteSkillExperts.id }).returning({ id: sqliteSkillExperts.id }).get() !== undefined;
      }
      return db.update(sqliteSkillExperts).set({ experts, revision: expectedRevision + 1 })
        .where(and(eq(sqliteSkillExperts.id, 1), eq(sqliteSkillExperts.revision, expectedRevision)))
        .returning({ id: sqliteSkillExperts.id }).get() !== undefined;
    },
    async initializePluginMarket() {
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantPluginMarket" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT,
        "type" TEXT NOT NULL CHECK ("type" IN ('skill', 'node', 'tool', 'ext')),
        "identifier" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "version" TEXT NOT NULL,
        "description" TEXT NOT NULL,
        "supplier" TEXT NOT NULL,
        "tagsJson" TEXT NOT NULL,
        "fileName" TEXT NOT NULL,
        "cosObjectKey" TEXT NOT NULL,
        "coverObjectKey" TEXT NOT NULL DEFAULT '',
        "demoVideoObjectKey" TEXT NOT NULL DEFAULT '',
        "sha256" TEXT NOT NULL,
        "sizeBytes" INTEGER NOT NULL CHECK ("sizeBytes" >= 0),
        "state" TEXT NOT NULL DEFAULT 'published' CHECK ("state" IN ('published', 'offline')),
        "downloadCount" INTEGER NOT NULL DEFAULT 0 CHECK ("downloadCount" >= 0),
        "createdBy" TEXT NOT NULL,
        "createdAt" INTEGER NOT NULL,
        "updatedAt" INTEGER NOT NULL
      )`);
      db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS "multiTenantPluginMarketIdentity"
        ON "multiTenantPluginMarket" ("type", "identifier", "version")`);
      db.run(sql`CREATE INDEX IF NOT EXISTS "multiTenantPluginMarketStateTypeUpdated"
        ON "multiTenantPluginMarket" ("state", "type", "updatedAt")`);
    },
    async listPluginMarketItems(options) {
      const pattern = `%${(options.searchKeyword ?? "").replace(/[!%_]/g, "!$&")}%`;
      const condition = and(
        options.state === "all" ? undefined : eq(sqlitePluginMarket.state, options.state),
        options.type === "all" ? undefined : eq(sqlitePluginMarket.type, options.type),
        options.searchKeyword ? sql`(${sqlitePluginMarket.identifier} LIKE ${pattern} ESCAPE '!'
          OR ${sqlitePluginMarket.name} LIKE ${pattern} ESCAPE '!'
          OR ${sqlitePluginMarket.description} LIKE ${pattern} ESCAPE '!'
          OR ${sqlitePluginMarket.supplier} LIKE ${pattern} ESCAPE '!'
          OR ${sqlitePluginMarket.tagsJson} LIKE ${pattern} ESCAPE '!')` : undefined,
      );
      const total = db.select({ value: count() }).from(sqlitePluginMarket).where(condition).get()!.value;
      const items = db.select().from(sqlitePluginMarket).where(condition)
        .orderBy(desc(sqlitePluginMarket.updatedAt), desc(sqlitePluginMarket.id))
        .limit(options.limit).offset((options.page - 1) * options.limit).all();
      return { items, total };
    },
    async getPluginMarketItemById(id) {
      return db.select().from(sqlitePluginMarket).where(eq(sqlitePluginMarket.id, id)).get();
    },
    async createPluginMarketItem(record) {
      try {
        return db.insert(sqlitePluginMarket).values(record).returning().get()!;
      } catch (error) {
        if (String((error as Error).message).includes("UNIQUE constraint failed: multiTenantPluginMarket")) {
          throw Object.assign(new Error("同一类型、标识和版本的插件已存在"), { status: 409 });
        }
        throw error;
      }
    },
    async updatePluginMarketItem(id, patch) {
      if (!Object.keys(patch).length) {
        return db.select().from(sqlitePluginMarket).where(eq(sqlitePluginMarket.id, id)).get();
      }
      return db.update(sqlitePluginMarket).set(patch).where(eq(sqlitePluginMarket.id, id)).returning().get();
    },
    async incrementPluginMarketDownloadCount(id) {
      return db.update(sqlitePluginMarket).set({
        downloadCount: sql`${sqlitePluginMarket.downloadCount} + 1`,
      }).where(eq(sqlitePluginMarket.id, id)).returning({ id: sqlitePluginMarket.id }).get() !== undefined;
    },
    async getModelRouting() {
      try {
        return db.select({ configuration: sqliteModelRouting.configuration, revision: sqliteModelRouting.revision })
          .from(sqliteModelRouting).where(eq(sqliteModelRouting.id, 1)).get();
      } catch (error) {
        const failure = error as { message?: string; cause?: { message?: string } };
        if ((failure.cause?.message ?? failure.message) === "no such table: multiTenantModelRouting") return;
        throw error;
      }
    },
    async initializeModelRouting() {
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantModelRouting" (
        "id" INTEGER PRIMARY KEY,
        "configuration" TEXT NOT NULL,
        "revision" INTEGER NOT NULL
      )`);
    },
    async writeModelRouting(configuration, expectedRevision) {
      if (expectedRevision === 0) {
        return db.insert(sqliteModelRouting).values({ id: 1, configuration, revision: 1 })
          .onConflictDoNothing({ target: sqliteModelRouting.id }).returning({ id: sqliteModelRouting.id }).get() !== undefined;
      }
      return db.update(sqliteModelRouting).set({ configuration, revision: expectedRevision + 1 })
        .where(and(eq(sqliteModelRouting.id, 1), eq(sqliteModelRouting.revision, expectedRevision)))
        .returning({ id: sqliteModelRouting.id }).get() !== undefined;
    },
    async getPointsConfig() {
      try {
        return db.select({ config: sqlitePointsConfig.config, revision: sqlitePointsConfig.revision })
          .from(sqlitePointsConfig).where(eq(sqlitePointsConfig.id, 1)).get();
      } catch (error) {
        const failure = error as { message?: string; cause?: { message?: string } };
        if ((failure.cause?.message ?? failure.message)?.includes("no such table: multiTenantPointsConfig")) return;
        throw error;
      }
    },
    async initializePointsConfig() {
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantPointsConfig" (
        "id" INTEGER PRIMARY KEY,
        "config" TEXT NOT NULL,
        "revision" INTEGER NOT NULL
      )`);
    },
    async writePointsConfig(config, expectedRevision) {
      if (expectedRevision === 0) {
        return db.insert(sqlitePointsConfig).values({ id: 1, config, revision: 1 })
          .onConflictDoNothing({ target: sqlitePointsConfig.id }).returning({ id: sqlitePointsConfig.id }).get() !== undefined;
      }
      return db.update(sqlitePointsConfig).set({ config, revision: expectedRevision + 1 })
        .where(and(eq(sqlitePointsConfig.id, 1), eq(sqlitePointsConfig.revision, expectedRevision)))
        .returning({ id: sqlitePointsConfig.id }).get() !== undefined;
    },
    async initializeBilling() {
      const tables = db.all<{ name: string; sql: string }>(sql`SELECT "name", "sql" FROM "sqlite_master"
        WHERE "type" = 'table' AND "name" IN ('multiTenantWallet', 'multiTenantBillingLedger')`);
      const wallet = tables.find(table => table.name === "multiTenantWallet");
      const ledger = tables.find(table => table.name === "multiTenantBillingLedger");
      const migrateWallet = !wallet?.sql.includes("'POINTS'");
      const migrateLedger = !ledger?.sql.includes("'POINTS'");
      const requireColumns = (tableName: string, expected: string[]) => {
        const actual = db.all<{ name: string }>(sql.raw(`PRAGMA table_info("${tableName}")`)).map(column => column.name);
        if (actual.length !== expected.length || expected.some(column => !actual.includes(column))) {
          throw Object.assign(new Error(`${tableName} 表结构不受支持，无法安全升级积分计费字段`), { status: 503 });
        }
      };
      if (wallet && migrateWallet) requireColumns("multiTenantWallet", ["userId", "currency", "balanceMicros", "reservedMicros"]);
      if (ledger && migrateLedger) requireColumns("multiTenantBillingLedger", [
        "requestId", "userId", "currency", "kind", "status", "requestHash", "reservedMicros",
        "amountMicros", "details", "usage", "createdAt", "updatedAt",
      ]);
      if (migrateWallet || migrateLedger) {
        client.transaction(() => {
          if (migrateWallet) {
            db.run(sql`CREATE TABLE "multiTenantWallet_v2" (
              "userId" TEXT NOT NULL,
              "currency" TEXT NOT NULL CHECK ("currency" IN ('CNY', 'USD', 'POINTS')),
              "balanceMicros" INTEGER NOT NULL DEFAULT 0 CHECK ("balanceMicros" BETWEEN 0 AND 9007199254740991),
              "reservedMicros" INTEGER NOT NULL DEFAULT 0 CHECK ("reservedMicros" >= 0 AND "reservedMicros" <= "balanceMicros"),
              PRIMARY KEY ("userId", "currency")
            )`);
            if (wallet) db.run(sql`INSERT INTO "multiTenantWallet_v2"
              ("userId", "currency", "balanceMicros", "reservedMicros")
              SELECT "userId", "currency", "balanceMicros", "reservedMicros" FROM "multiTenantWallet"`);
            if (wallet) db.run(sql`DROP TABLE "multiTenantWallet"`);
            db.run(sql`ALTER TABLE "multiTenantWallet_v2" RENAME TO "multiTenantWallet"`);
          }
          if (migrateLedger) {
            db.run(sql`CREATE TABLE "multiTenantBillingLedger_v2" (
              "requestId" TEXT PRIMARY KEY NOT NULL,
              "userId" TEXT NOT NULL,
              "currency" TEXT NOT NULL CHECK ("currency" IN ('CNY', 'USD', 'POINTS')),
              "kind" TEXT NOT NULL CHECK ("kind" IN ('credit', 'model')),
              "status" TEXT NOT NULL CHECK ("status" IN ('reserved', 'settled', 'released')),
              "requestHash" TEXT NOT NULL,
              "reservedMicros" INTEGER NOT NULL DEFAULT 0 CHECK ("reservedMicros" BETWEEN 0 AND 9007199254740991),
              "amountMicros" INTEGER NOT NULL DEFAULT 0 CHECK ("amountMicros" BETWEEN 0 AND 9007199254740991),
              "details" TEXT NOT NULL,
              "usage" TEXT,
              "createdAt" INTEGER NOT NULL,
              "updatedAt" INTEGER NOT NULL
            )`);
            if (ledger) db.run(sql`INSERT INTO "multiTenantBillingLedger_v2"
              ("requestId", "userId", "currency", "kind", "status", "requestHash", "reservedMicros", "amountMicros", "details", "usage", "createdAt", "updatedAt")
              SELECT "requestId", "userId", "currency", "kind", "status", "requestHash", "reservedMicros", "amountMicros", "details", "usage", "createdAt", "updatedAt"
              FROM "multiTenantBillingLedger"`);
            if (ledger) db.run(sql`DROP TABLE "multiTenantBillingLedger"`);
            db.run(sql`ALTER TABLE "multiTenantBillingLedger_v2" RENAME TO "multiTenantBillingLedger"`);
          }
        }).immediate();
      }
      db.run(sql`CREATE INDEX IF NOT EXISTS "multiTenantBillingLedgerUserCreatedAt"
        ON "multiTenantBillingLedger" ("userId", "createdAt")`);
    },
    async initializeRedemptionCodes() {
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantRedemptionCode" (
        "codeHash" TEXT PRIMARY KEY NOT NULL,
        "codeMasked" TEXT NOT NULL,
        "batchId" TEXT NOT NULL,
        "batchName" TEXT NOT NULL,
        "pointsMicros" INTEGER NOT NULL CHECK ("pointsMicros" > 0),
        "status" TEXT NOT NULL CHECK ("status" IN ('active', 'redeemed', 'revoked')),
        "expiresAt" INTEGER NOT NULL DEFAULT 0,
        "redeemedBy" TEXT,
        "redeemedAt" INTEGER NOT NULL DEFAULT 0,
        "createdBy" TEXT NOT NULL,
        "createdAt" INTEGER NOT NULL,
        "note" TEXT NOT NULL DEFAULT ''
      )`);
      db.run(sql`CREATE INDEX IF NOT EXISTS "multiTenantRedemptionCodeBatchCreated"
        ON "multiTenantRedemptionCode" ("batchId", "createdAt")`);
      db.run(sql`CREATE INDEX IF NOT EXISTS "multiTenantRedemptionCodeStatusCreated"
        ON "multiTenantRedemptionCode" ("status", "createdAt")`);
    },
    async createRedemptionCodes(records) {
      if (!records.length) return;
      client.transaction(() => {
        db.insert(sqliteRedemptionCode).values(records).run();
      }).immediate();
    },
    async listRedemptionCodes(options) {
      try {
        const pattern = `%${(options.search ?? "").replace(/[!%_]/g, "!$&")}%`;
        const condition = and(
          options.status === "all" ? undefined : eq(sqliteRedemptionCode.status, options.status),
          options.batchId === undefined ? undefined : eq(sqliteRedemptionCode.batchId, options.batchId),
          options.search ? sql`(${sqliteRedemptionCode.codeMasked} LIKE ${pattern} ESCAPE '!'
            OR ${sqliteRedemptionCode.batchName} LIKE ${pattern} ESCAPE '!'
            OR ${sqliteRedemptionCode.note} LIKE ${pattern} ESCAPE '!')` : undefined,
        );
        const total = db.select({ value: count() }).from(sqliteRedemptionCode).where(condition).get()!.value;
        const items = db.select().from(sqliteRedemptionCode).where(condition)
          .orderBy(desc(sqliteRedemptionCode.createdAt), asc(sqliteRedemptionCode.codeHash))
          .limit(options.pageSize).offset((options.page - 1) * options.pageSize).all();
        return { items, total };
      } catch (error) {
        if (missingTable(error, "multiTenantRedemptionCode")) return { items: [], total: 0 };
        throw error;
      }
    },
    async revokeRedemptionCodes(filter) {
      if (!filter.codeHash && !filter.batchId) throw Object.assign(new Error("请指定兑换码或批次"), { status: 400 });
      try {
        const revoked = db.update(sqliteRedemptionCode).set({ status: "revoked" })
          .where(and(
            eq(sqliteRedemptionCode.status, "active"),
            filter.codeHash === undefined ? undefined : eq(sqliteRedemptionCode.codeHash, filter.codeHash),
            filter.batchId === undefined ? undefined : eq(sqliteRedemptionCode.batchId, filter.batchId),
          )).returning({ codeHash: sqliteRedemptionCode.codeHash }).all();
        return revoked.length;
      } catch (error) {
        if (missingTable(error, "multiTenantRedemptionCode")) return 0;
        throw error;
      }
    },
    async redeemCodeAtomically(params) {
      const walletUserId = (params as typeof params & { walletUserId?: string }).walletUserId ?? params.userId;
      return client.transaction(() => {
        const record = db.select().from(sqliteRedemptionCode)
          .where(eq(sqliteRedemptionCode.codeHash, params.codeHash)).get();
        if (!record) return { status: "not_found" as const };
        if (record.status === "redeemed") return { status: "already_redeemed" as const };
        if (record.status === "revoked") return { status: "revoked" as const };
        if (record.expiresAt > 0 && record.expiresAt <= params.now) return { status: "expired" as const };
        validateWalletAmount(record.pointsMicros);
        if (record.pointsMicros <= 0) walletStateConflict();
        const changed = db.update(sqliteRedemptionCode).set({
          status: "redeemed", redeemedBy: params.userId, redeemedAt: params.now,
        }).where(and(
          eq(sqliteRedemptionCode.codeHash, params.codeHash),
          eq(sqliteRedemptionCode.status, "active"),
        )).returning({ codeHash: sqliteRedemptionCode.codeHash }).get();
        if (!changed) return { status: "already_redeemed" as const };
        db.insert(sqliteBillingLedger).values({
          requestId: params.requestId,
          userId: walletUserId,
          currency: "POINTS",
          kind: "credit",
          status: "settled",
          requestHash: params.requestHash,
          reservedMicros: 0,
          amountMicros: record.pointsMicros,
          details: params.details,
          usage: null,
          createdAt: params.now,
          updatedAt: params.now,
        }).run();
        db.insert(sqliteWallet).values({
          userId: walletUserId, currency: "POINTS", balanceMicros: 0, reservedMicros: 0,
        }).onConflictDoNothing().run();
        const wallet = readWallet(walletUserId, "POINTS");
        if (wallet.balanceMicros > maxWalletMicros - record.pointsMicros) walletBalanceOverflow();
        const credited = db.update(sqliteWallet).set({
          balanceMicros: sql`${sqliteWallet.balanceMicros} + ${record.pointsMicros}`,
        }).where(and(
          eq(sqliteWallet.userId, walletUserId),
          eq(sqliteWallet.currency, "POINTS"),
          sql`${sqliteWallet.balanceMicros} <= ${maxWalletMicros - record.pointsMicros}`,
        )).returning({ userId: sqliteWallet.userId }).get();
        if (!credited) walletStateConflict();
        return {
          status: "redeemed" as const,
          pointsMicros: record.pointsMicros,
          codeMasked: record.codeMasked,
          batchName: record.batchName,
        };
      }).immediate();
    },
    async initializeAuditLog() {
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantAuditLog" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "actorId" TEXT NOT NULL,
        "action" TEXT NOT NULL,
        "targetType" TEXT NOT NULL,
        "targetId" TEXT NOT NULL,
        "summary" TEXT NOT NULL,
        "details" TEXT NOT NULL,
        "createdAt" INTEGER NOT NULL
      )`);
      db.run(sql`CREATE INDEX IF NOT EXISTS "multiTenantAuditLogCreated" ON "multiTenantAuditLog" ("createdAt")`);
      db.run(sql`CREATE INDEX IF NOT EXISTS "multiTenantAuditLogActionCreated"
        ON "multiTenantAuditLog" ("action", "createdAt")`);
    },
    async appendAuditLog(record) {
      db.insert(sqliteAuditLog).values(record).run();
    },
    async listAuditLogs(options) {
      try {
        const keywordPattern = options.actorKeyword
          ? `%${options.actorKeyword.toLowerCase().replace(/[!%_]/g, "!$&")}%`
          : undefined;
        const actorIdsCondition = options.actorIds === undefined
          ? undefined
          : options.actorIds.length ? inArray(sqliteAuditLog.actorId, options.actorIds) : sql`0`;
        const actorKeywordCondition = keywordPattern ? sql`(
          lower(${sqliteAuditLog.actorId}) LIKE ${keywordPattern} ESCAPE '!'
          OR lower(json_extract(${sqliteAuditLog.details}, '$.actorName')) LIKE ${keywordPattern} ESCAPE '!'
          OR lower(json_extract(${sqliteAuditLog.details}, '$.userName')) LIKE ${keywordPattern} ESCAPE '!'
        )` : undefined;
        const condition = and(
          options.action === undefined ? undefined : eq(sqliteAuditLog.action, options.action),
          options.actorId === undefined ? undefined : eq(sqliteAuditLog.actorId, options.actorId),
          actorIdsCondition || actorKeywordCondition ? or(actorIdsCondition, actorKeywordCondition) : undefined,
          options.startAt === undefined ? undefined : sql`${sqliteAuditLog.createdAt} >= ${options.startAt}`,
          options.endAt === undefined ? undefined : sql`${sqliteAuditLog.createdAt} <= ${options.endAt}`,
        );
        const total = db.select({ value: count() }).from(sqliteAuditLog).where(condition).get()!.value;
        const items = db.select().from(sqliteAuditLog).where(condition)
          .orderBy(desc(sqliteAuditLog.createdAt), desc(sqliteAuditLog.id))
          .limit(options.pageSize).offset((options.page - 1) * options.pageSize).all();
        return { items, total };
      } catch (error) {
        if (missingTable(error, "multiTenantAuditLog")) return { items: [], total: 0 };
        throw error;
      }
    },
    async initializeOrganizations() {
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantOrganization" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "name" TEXT NOT NULL,
        "code" TEXT NOT NULL UNIQUE,
        "walletOwnerId" TEXT NOT NULL UNIQUE,
        "disabled" INTEGER NOT NULL DEFAULT 0 CHECK ("disabled" IN (0, 1)),
        "note" TEXT NOT NULL DEFAULT '',
        "createdAt" INTEGER NOT NULL,
        "updatedAt" INTEGER NOT NULL
      )`);
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantOrgMember" (
        "userId" TEXT PRIMARY KEY NOT NULL,
        "orgId" TEXT NOT NULL,
        "role" TEXT NOT NULL DEFAULT 'member' CHECK ("role" IN ('owner', 'admin', 'member')),
        "quotaMicros" INTEGER NOT NULL DEFAULT -1 CHECK ("quotaMicros" >= -1),
        "usedMicros" INTEGER NOT NULL DEFAULT 0 CHECK ("usedMicros" >= 0),
        "reservedMicros" INTEGER NOT NULL DEFAULT 0 CHECK ("reservedMicros" >= 0),
        "createdAt" INTEGER NOT NULL,
        "updatedAt" INTEGER NOT NULL
      )`);
      db.run(sql`CREATE INDEX IF NOT EXISTS "multiTenantOrgMemberOrgCreated"
        ON "multiTenantOrgMember" ("orgId", "createdAt")`);
    },
    async createOrganization(record) {
      try {
        client.transaction(() => {
          if (db.select({ id: sqliteOrganization.id }).from(sqliteOrganization)
            .where(eq(sqliteOrganization.code, record.code)).get()) throw organizationCodeConflict;
          db.insert(sqliteOrganization).values(record).run();
        }).immediate();
      } catch (error) {
        if (error === organizationCodeConflict
          || String((error as Error).message).includes("UNIQUE constraint failed: multiTenantOrganization.code")) {
          throw Object.assign(new Error("企业编码已存在"), { status: 409 });
        }
        throw error;
      }
    },
    async updateOrganization(id, values) {
      return db.update(sqliteOrganization).set(values).where(eq(sqliteOrganization.id, id))
        .returning({ id: sqliteOrganization.id }).get() !== undefined;
    },
    async getOrganizationById(id) {
      try { return db.select().from(sqliteOrganization).where(eq(sqliteOrganization.id, id)).get(); }
      catch (error) {
        if (missingTable(error, "multiTenantOrganization")) return;
        throw error;
      }
    },
    async listOrganizations(options) {
      try {
        const pattern = `%${options.search.replace(/[!%_]/g, "!$&")}%`;
        const condition = and(
          options.status === "all" ? undefined : eq(sqliteOrganization.disabled, options.status === "disabled"),
          options.search ? sql`(${sqliteOrganization.name} LIKE ${pattern} ESCAPE '!'
            OR ${sqliteOrganization.code} LIKE ${pattern} ESCAPE '!'
            OR ${sqliteOrganization.note} LIKE ${pattern} ESCAPE '!')` : undefined,
        );
        const total = db.select({ value: count() }).from(sqliteOrganization).where(condition).get()!.value;
        const items = db.select().from(sqliteOrganization).where(condition)
          .orderBy(desc(sqliteOrganization.createdAt), asc(sqliteOrganization.code))
          .limit(options.pageSize).offset((options.page - 1) * options.pageSize).all();
        return { items, total };
      } catch (error) {
        if (missingTable(error, "multiTenantOrganization")) return { items: [], total: 0 };
        throw error;
      }
    },
    async getOrgMemberByUserId(userId) {
      try { return db.select().from(sqliteOrgMember).where(eq(sqliteOrgMember.userId, userId)).get(); }
      catch (error) {
        if (missingTable(error, "multiTenantOrgMember")) return;
        throw error;
      }
    },
    async listOrgMembers(orgId) {
      try {
        return db.select().from(sqliteOrgMember).where(eq(sqliteOrgMember.orgId, orgId))
          .orderBy(asc(sqliteOrgMember.createdAt), asc(sqliteOrgMember.userId)).all();
      } catch (error) {
        if (missingTable(error, "multiTenantOrgMember")) return [];
        throw error;
      }
    },
    async countOrgMembers(orgIds) {
      if (!orgIds.length) return {};
      try {
        const rows = db.select({ orgId: sqliteOrgMember.orgId, value: count() }).from(sqliteOrgMember)
          .where(inArray(sqliteOrgMember.orgId, orgIds)).groupBy(sqliteOrgMember.orgId).all();
        return Object.fromEntries(rows.map(row => [row.orgId, row.value]));
      } catch (error) {
        if (missingTable(error, "multiTenantOrgMember")) return {};
        throw error;
      }
    },
    async upsertOrgMember(record) {
      client.transaction(() => {
        const existing = db.select().from(sqliteOrgMember).where(eq(sqliteOrgMember.userId, record.userId)).get();
        if (existing && existing.orgId !== record.orgId) {
          throw Object.assign(new Error("该账号已归属其他企业，请先从原企业移出"), { status: 409 });
        }
        if (existing) {
          db.update(sqliteOrgMember).set({
            role: record.role,
            quotaMicros: record.quotaMicros,
            ...(record.resetUsed ? { usedMicros: 0 } : {}),
            updatedAt: record.updatedAt,
          }).where(and(eq(sqliteOrgMember.userId, record.userId), eq(sqliteOrgMember.orgId, record.orgId))).run();
          return;
        }
        db.insert(sqliteOrgMember).values({
          userId: record.userId,
          orgId: record.orgId,
          role: record.role,
          quotaMicros: record.quotaMicros,
          usedMicros: 0,
          reservedMicros: 0,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
        }).run();
      }).immediate();
    },
    async removeOrgMember(orgId, userId) {
      return client.transaction(() => {
        const member = db.select().from(sqliteOrgMember).where(eq(sqliteOrgMember.userId, userId)).get();
        if (!member || member.orgId !== orgId) return "not_found" as const;
        if (member.reservedMicros > 0) return "has_reservation" as const;
        const removed = db.delete(sqliteOrgMember)
          .where(and(eq(sqliteOrgMember.userId, userId), eq(sqliteOrgMember.orgId, orgId),
            eq(sqliteOrgMember.reservedMicros, 0)))
          .returning({ userId: sqliteOrgMember.userId }).get();
        return removed ? "removed" as const : "not_found" as const;
      }).immediate();
    },
    async reserveOrgWallet(params) {
      validateWalletAmount(params.reservedMicros);
      return client.transaction(() => {
        if (db.select({ requestId: sqliteBillingLedger.requestId }).from(sqliteBillingLedger)
          .where(eq(sqliteBillingLedger.requestId, params.requestId)).get()) return "duplicate" as const;
        const organization = db.select().from(sqliteOrganization)
          .where(eq(sqliteOrganization.id, params.orgId)).get();
        if (!organization || organization.walletOwnerId !== params.walletOwnerId) return "not_member" as const;
        if (organization.disabled) return "org_disabled" as const;
        const member = db.select().from(sqliteOrgMember).where(eq(sqliteOrgMember.userId, params.memberUserId)).get();
        if (!member || member.orgId !== params.orgId || !validOrgMember(member)) return "not_member" as const;
        const memberTotal = BigInt(member.usedMicros) + BigInt(member.reservedMicros) + BigInt(params.reservedMicros);
        if (member.quotaMicros >= 0 && memberTotal > BigInt(member.quotaMicros)) {
          return "quota_exceeded" as const;
        }
        const wallet = db.select().from(sqliteWallet).where(and(
          eq(sqliteWallet.userId, params.walletOwnerId), eq(sqliteWallet.currency, "POINTS"),
        )).get();
        if (!wallet || !Number.isSafeInteger(wallet.balanceMicros) || !Number.isSafeInteger(wallet.reservedMicros)
          || wallet.balanceMicros - wallet.reservedMicros < params.reservedMicros) return "insufficient_pool" as const;
        const reservedPool = db.update(sqliteWallet).set({
          reservedMicros: sql`${sqliteWallet.reservedMicros} + ${params.reservedMicros}`,
        }).where(and(
          eq(sqliteWallet.userId, params.walletOwnerId),
          eq(sqliteWallet.currency, "POINTS"),
          sql`${sqliteWallet.balanceMicros} - ${sqliteWallet.reservedMicros} >= ${params.reservedMicros}`,
        )).returning({ userId: sqliteWallet.userId }).get();
        if (!reservedPool) walletStateConflict();
        if (memberTotal > BigInt(maxWalletMicros)) memberStateConflict();
        const reservedMember = db.update(sqliteOrgMember).set({
          reservedMicros: sql`${sqliteOrgMember.reservedMicros} + ${params.reservedMicros}`,
          updatedAt: params.createdAt,
        }).where(and(
          eq(sqliteOrgMember.userId, params.memberUserId),
          eq(sqliteOrgMember.orgId, params.orgId),
          sql`${sqliteOrgMember.reservedMicros} = ${member.reservedMicros}`,
        )).returning({ userId: sqliteOrgMember.userId }).get();
        if (!reservedMember) memberStateConflict();
        db.insert(sqliteBillingLedger).values({
          requestId: params.requestId,
          userId: params.walletOwnerId,
          currency: "POINTS",
          kind: "model",
          status: "reserved",
          requestHash: params.requestHash,
          reservedMicros: params.reservedMicros,
          amountMicros: 0,
          details: params.details,
          usage: null,
          createdAt: params.createdAt,
          updatedAt: params.createdAt,
        }).run();
        return "created" as const;
      }).immediate();
    },
    async settleOrgWallet(params) {
      validateWalletAmount(params.amountMicros);
      return client.transaction(() => {
        const record = db.select().from(sqliteBillingLedger)
          .where(eq(sqliteBillingLedger.requestId, params.requestId)).get();
        if (!record || record.status !== "reserved" || !orgRecordDetails(record, params)) return false;
        if (!Number.isSafeInteger(record.reservedMicros) || record.reservedMicros < 0
          || record.reservedMicros > maxWalletMicros || record.amountMicros !== 0) walletStateConflict();
        if (params.amountMicros > record.reservedMicros) walletSettlementExceeded();
        const member = db.select().from(sqliteOrgMember).where(eq(sqliteOrgMember.userId, params.memberUserId)).get();
        if (!member || member.orgId !== params.orgId || !validOrgMember(member)
          || member.reservedMicros < record.reservedMicros || member.usedMicros > maxWalletMicros - params.amountMicros) {
          memberStateConflict();
        }
        const wallet = db.select().from(sqliteWallet).where(and(
          eq(sqliteWallet.userId, params.walletOwnerId), eq(sqliteWallet.currency, "POINTS"),
        )).get();
        if (!wallet || !Number.isSafeInteger(wallet.balanceMicros) || wallet.balanceMicros < params.amountMicros
          || wallet.reservedMicros < record.reservedMicros) walletStateConflict();
        const settledPool = db.update(sqliteWallet).set({
          balanceMicros: sql`${sqliteWallet.balanceMicros} - ${params.amountMicros}`,
          reservedMicros: sql`${sqliteWallet.reservedMicros} - ${record.reservedMicros}`,
        }).where(and(
          eq(sqliteWallet.userId, params.walletOwnerId),
          eq(sqliteWallet.currency, "POINTS"),
          sql`${sqliteWallet.balanceMicros} >= ${params.amountMicros}`,
          sql`${sqliteWallet.reservedMicros} >= ${record.reservedMicros}`,
        )).returning({ userId: sqliteWallet.userId }).get();
        if (!settledPool) walletStateConflict();
        const settledMember = db.update(sqliteOrgMember).set({
          reservedMicros: sql`${sqliteOrgMember.reservedMicros} - ${record.reservedMicros}`,
          usedMicros: sql`${sqliteOrgMember.usedMicros} + ${params.amountMicros}`,
          updatedAt: params.at,
        }).where(and(
          eq(sqliteOrgMember.userId, params.memberUserId),
          eq(sqliteOrgMember.orgId, params.orgId),
          sql`${sqliteOrgMember.reservedMicros} >= ${record.reservedMicros}`,
          sql`${sqliteOrgMember.usedMicros} <= ${maxWalletMicros - params.amountMicros}`,
        )).returning({ userId: sqliteOrgMember.userId }).get();
        if (!settledMember) memberStateConflict();
        const settledRecord = db.update(sqliteBillingLedger).set({
          status: "settled",
          amountMicros: params.amountMicros,
          usage: params.usage,
          updatedAt: params.at,
        }).where(and(
          eq(sqliteBillingLedger.requestId, params.requestId),
          eq(sqliteBillingLedger.status, "reserved"),
        )).returning({ requestId: sqliteBillingLedger.requestId }).get();
        if (!settledRecord) walletStateConflict();
        return true;
      }).immediate();
    },
    async releaseOrgWallet(params) {
      return client.transaction(() => {
        const record = db.select().from(sqliteBillingLedger)
          .where(eq(sqliteBillingLedger.requestId, params.requestId)).get();
        if (!record || record.status !== "reserved" || !orgRecordDetails(record, params)) return false;
        if (!Number.isSafeInteger(record.reservedMicros) || record.reservedMicros < 0
          || record.reservedMicros > maxWalletMicros || record.amountMicros !== 0) walletStateConflict();
        const member = db.select().from(sqliteOrgMember).where(eq(sqliteOrgMember.userId, params.memberUserId)).get();
        if (!member || member.orgId !== params.orgId || !validOrgMember(member)
          || member.reservedMicros < record.reservedMicros) memberStateConflict();
        const wallet = db.select().from(sqliteWallet).where(and(
          eq(sqliteWallet.userId, params.walletOwnerId), eq(sqliteWallet.currency, "POINTS"),
        )).get();
        if (!wallet || !Number.isSafeInteger(wallet.reservedMicros) || wallet.reservedMicros < record.reservedMicros) {
          walletStateConflict();
        }
        const releasedPool = db.update(sqliteWallet).set({
          reservedMicros: sql`${sqliteWallet.reservedMicros} - ${record.reservedMicros}`,
        }).where(and(
          eq(sqliteWallet.userId, params.walletOwnerId),
          eq(sqliteWallet.currency, "POINTS"),
          sql`${sqliteWallet.reservedMicros} >= ${record.reservedMicros}`,
        )).returning({ userId: sqliteWallet.userId }).get();
        if (!releasedPool) walletStateConflict();
        const releasedMember = db.update(sqliteOrgMember).set({
          reservedMicros: sql`${sqliteOrgMember.reservedMicros} - ${record.reservedMicros}`,
          updatedAt: params.at,
        }).where(and(
          eq(sqliteOrgMember.userId, params.memberUserId),
          eq(sqliteOrgMember.orgId, params.orgId),
          sql`${sqliteOrgMember.reservedMicros} >= ${record.reservedMicros}`,
        )).returning({ userId: sqliteOrgMember.userId }).get();
        if (!releasedMember) memberStateConflict();
        const releasedRecord = db.update(sqliteBillingLedger).set({
          status: "released",
          amountMicros: 0,
          usage: params.usage ?? record.usage,
          updatedAt: params.at,
        }).where(and(
          eq(sqliteBillingLedger.requestId, params.requestId),
          eq(sqliteBillingLedger.status, "reserved"),
        )).returning({ requestId: sqliteBillingLedger.requestId }).get();
        if (!releasedRecord) walletStateConflict();
        return true;
      }).immediate();
    },
    async queryBillingLedger(options) {
      try {
        const filters = options as typeof options & { participantUserId?: string; projectName?: string };
        const condition = and(
          options.userId === undefined ? undefined : eq(sqliteBillingLedger.userId, options.userId),
          options.memberUserId === undefined ? undefined
            : sql`json_extract(${sqliteBillingLedger.details}, '$.memberUserId') = ${options.memberUserId}`,
          filters.participantUserId === undefined ? undefined : or(
            eq(sqliteBillingLedger.userId, filters.participantUserId),
            and(
              eq(sqliteBillingLedger.kind, "model"),
              sql`json_extract(${sqliteBillingLedger.details}, '$.memberUserId') = ${filters.participantUserId}`,
            ),
          ),
          filters.projectName === undefined ? undefined
            : sql`json_extract(${sqliteBillingLedger.details}, '$.projectName') = ${filters.projectName}`,
          options.kind === "all" ? undefined : eq(sqliteBillingLedger.kind, options.kind),
          options.status === "all" ? undefined : eq(sqliteBillingLedger.status, options.status),
          options.currency === "all" ? undefined : eq(sqliteBillingLedger.currency, options.currency),
          options.startAt === undefined ? undefined : sql`${sqliteBillingLedger.createdAt} >= ${options.startAt}`,
          options.endAt === undefined ? undefined : sql`${sqliteBillingLedger.createdAt} <= ${options.endAt}`,
        );
        const total = db.select({ value: count() }).from(sqliteBillingLedger).where(condition).get()!.value;
        const items = db.select().from(sqliteBillingLedger).where(condition)
          .orderBy(desc(sqliteBillingLedger.createdAt), desc(sqliteBillingLedger.requestId))
          .limit(options.pageSize).offset((options.page - 1) * options.pageSize).all();
        return { items, total };
      } catch (error) {
        if (missingTable(error, "multiTenantBillingLedger")) return { items: [], total: 0 };
        throw error;
      }
    },
    async getBillingAnalyticsRows(sinceAt) {
      try {
        const users = db.select({
          id: sqliteUser.id, userName: sqliteUser.userName, disabled: sqliteUser.disabled, lastLoginAt: sqliteUser.lastLoginAt,
        }).from(sqliteUser).all();
        const wallets = db.select().from(sqliteWallet).all();
        const ledgerRows = db.select().from(sqliteBillingLedger)
          .where(sql`${sqliteBillingLedger.createdAt} >= ${sinceAt}`)
          .orderBy(desc(sqliteBillingLedger.createdAt), desc(sqliteBillingLedger.requestId)).all();
        const activeUsers = new Set<string>();
        for (const record of ledgerRows) {
          if (record.kind !== "model") continue;
          const memberUserId = record.details.memberUserId;
          activeUsers.add(typeof memberUserId === "string" ? memberUserId : record.userId);
        }
        for (const user of users) if (user.lastLoginAt >= sinceAt) activeUsers.add(user.id);
        return {
          totalUsers: users.length,
          disabledUsers: users.filter(user => user.disabled).length,
          activeUsersInRange: activeUsers.size,
          wallets,
          ledgerRows,
          userNames: Object.fromEntries(users.map(user => [user.id, user.userName])),
        };
      } catch (error) {
        if (missingTable(error, "multiTenantBillingLedger") || missingTable(error, "multiTenantWallet")
          || missingTable(error, "multiTenantUser")) {
          return { totalUsers: 0, disabledUsers: 0, activeUsersInRange: 0, wallets: [], ledgerRows: [], userNames: {} };
        }
        throw error;
      }
    },
    async getWallets(userId) {
      try { return db.select().from(sqliteWallet).where(eq(sqliteWallet.userId, userId)).all(); }
      catch (error) {
        const failure = error as { message?: string; cause?: { message?: string } };
        if ((failure.cause?.message ?? failure.message) === "no such table: multiTenantWallet") return [];
        throw error;
      }
    },
    async getBillingRecord(requestId) {
      try { return db.select().from(sqliteBillingLedger).where(eq(sqliteBillingLedger.requestId, requestId)).get(); }
      catch (error) {
        const failure = error as { message?: string; cause?: { message?: string } };
        if ((failure.cause?.message ?? failure.message) === "no such table: multiTenantBillingLedger") return;
        throw error;
      }
    },
    async listBillingRecords(userId, limit) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw Object.assign(new Error("账单数量必须为 1 到 100"), { status: 400 });
      try {
        return db.select().from(sqliteBillingLedger).where(eq(sqliteBillingLedger.userId, userId))
          .orderBy(desc(sqliteBillingLedger.createdAt), desc(sqliteBillingLedger.requestId)).limit(limit).all();
      } catch (error) {
        const failure = error as { message?: string; cause?: { message?: string } };
        if ((failure.cause?.message ?? failure.message) === "no such table: multiTenantBillingLedger") return [];
        throw error;
      }
    },
    async creditWallet(record) {
      validateWalletAmount(record.amountMicros);
      return client.transaction(() => {
        const inserted = db.insert(sqliteBillingLedger).values({ ...record, kind: "credit", status: "settled", reservedMicros: 0,
          usage: null, updatedAt: record.createdAt }).onConflictDoNothing({ target: sqliteBillingLedger.requestId })
          .returning({ requestId: sqliteBillingLedger.requestId }).get();
        if (!inserted) return "duplicate" as const;
        db.insert(sqliteWallet).values({ userId: record.userId, currency: record.currency, balanceMicros: 0, reservedMicros: 0 }).onConflictDoNothing().run();
        const wallet = readWallet(record.userId, record.currency);
        if (wallet.balanceMicros > maxWalletMicros - record.amountMicros) walletBalanceOverflow();
        const changed = db.update(sqliteWallet).set({ balanceMicros: sql`${sqliteWallet.balanceMicros} + ${record.amountMicros}` })
          .where(and(eq(sqliteWallet.userId, record.userId), eq(sqliteWallet.currency, record.currency),
            sql`${sqliteWallet.balanceMicros} <= ${maxWalletMicros - record.amountMicros}`))
          .returning({ userId: sqliteWallet.userId }).get();
        if (!changed) walletStateConflict();
        return "created" as const;
      }).immediate();
    },
    async reserveWallet(record) {
      validateWalletAmount(record.reservedMicros);
      try {
        return client.transaction(() => {
          const inserted = db.insert(sqliteBillingLedger).values({ ...record, kind: "model", status: "reserved", amountMicros: 0,
            usage: null, updatedAt: record.createdAt }).onConflictDoNothing({ target: sqliteBillingLedger.requestId })
            .returning({ requestId: sqliteBillingLedger.requestId }).get();
          if (!inserted) return "duplicate" as const;
          db.insert(sqliteWallet).values({ userId: record.userId, currency: record.currency, balanceMicros: 0, reservedMicros: 0 }).onConflictDoNothing().run();
          const wallet = readWallet(record.userId, record.currency);
          if (wallet.balanceMicros - wallet.reservedMicros < record.reservedMicros) throw insufficientWallet;
          const changed = db.update(sqliteWallet).set({ reservedMicros: sql`${sqliteWallet.reservedMicros} + ${record.reservedMicros}` })
            .where(and(eq(sqliteWallet.userId, record.userId), eq(sqliteWallet.currency, record.currency),
              sql`${sqliteWallet.balanceMicros} - ${sqliteWallet.reservedMicros} >= ${record.reservedMicros}`))
            .returning({ userId: sqliteWallet.userId }).get();
          if (!changed) walletStateConflict();
          return "created" as const;
        }).immediate();
      } catch (error) {
        if (error === insufficientWallet) return "insufficient";
        throw error;
      }
    },
    async settleWallet(requestId, userId, amountMicros, usage, at) {
      validateWalletAmount(amountMicros);
      return client.transaction(() => {
        const record = db.select().from(sqliteBillingLedger).where(eq(sqliteBillingLedger.requestId, requestId)).get();
        if (!record || record.userId !== userId || record.status !== "reserved" || record.kind !== "model") return false;
        if (!Number.isSafeInteger(record.reservedMicros) || record.reservedMicros < 0 || record.reservedMicros > maxWalletMicros
          || record.amountMicros !== 0) walletStateConflict();
        if (amountMicros > record.reservedMicros) walletSettlementExceeded();
        const wallet = readWallet(userId, record.currency);
        if (wallet.reservedMicros < record.reservedMicros || wallet.balanceMicros < amountMicros) walletStateConflict();
        const changed = db.update(sqliteWallet).set({ balanceMicros: sql`${sqliteWallet.balanceMicros} - ${amountMicros}`,
          reservedMicros: sql`${sqliteWallet.reservedMicros} - ${record.reservedMicros}` })
          .where(and(eq(sqliteWallet.userId, userId), eq(sqliteWallet.currency, record.currency),
            sql`${sqliteWallet.balanceMicros} >= ${amountMicros}`, sql`${sqliteWallet.reservedMicros} >= ${record.reservedMicros}`))
          .returning({ userId: sqliteWallet.userId }).get();
        if (!changed) walletStateConflict();
        const settled = db.update(sqliteBillingLedger).set({ status: "settled", amountMicros, usage, updatedAt: at })
          .where(and(eq(sqliteBillingLedger.requestId, requestId), eq(sqliteBillingLedger.userId, userId), eq(sqliteBillingLedger.status, "reserved")))
          .returning({ requestId: sqliteBillingLedger.requestId }).get();
        if (!settled) walletStateConflict();
        return true;
      }).immediate();
    },
    async releaseWallet(requestId, userId, at, usage) {
      return client.transaction(() => {
        const record = db.select().from(sqliteBillingLedger).where(eq(sqliteBillingLedger.requestId, requestId)).get();
        if (!record || record.userId !== userId || record.status !== "reserved" || record.kind !== "model") return false;
        if (!Number.isSafeInteger(record.reservedMicros) || record.reservedMicros < 0 || record.reservedMicros > maxWalletMicros
          || record.amountMicros !== 0) walletStateConflict();
        const wallet = readWallet(userId, record.currency);
        if (wallet.reservedMicros < record.reservedMicros) walletStateConflict();
        const changed = db.update(sqliteWallet).set({ reservedMicros: sql`${sqliteWallet.reservedMicros} - ${record.reservedMicros}` })
          .where(and(eq(sqliteWallet.userId, userId), eq(sqliteWallet.currency, record.currency), sql`${sqliteWallet.reservedMicros} >= ${record.reservedMicros}`))
          .returning({ userId: sqliteWallet.userId }).get();
        if (!changed) walletStateConflict();
        const released = db.update(sqliteBillingLedger).set({ status: "released", amountMicros: 0, usage: usage ?? record.usage, updatedAt: at })
          .where(and(eq(sqliteBillingLedger.requestId, requestId), eq(sqliteBillingLedger.userId, userId), eq(sqliteBillingLedger.status, "reserved")))
          .returning({ requestId: sqliteBillingLedger.requestId }).get();
        if (!released) walletStateConflict();
        return true;
      }).immediate();
    },
    async initialize() {
      if (initialized) return;
      // ACT: 配置、鉴权及管理首次使用时只幂等建表、补列；旧超管账号使用 admin，保留原密码、会话和设置。
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantAdmin" (
        "id" INTEGER PRIMARY KEY,
        "userName" TEXT NOT NULL DEFAULT 'admin',
        "passwordHash" TEXT NOT NULL,
        "sessionHash" TEXT,
        "sessionExpiresAt" INTEGER NOT NULL DEFAULT 0,
        "failedAttempts" INTEGER NOT NULL DEFAULT 0,
        "lockedUntil" INTEGER NOT NULL DEFAULT 0
      )`);
      if (!columns().some(column => column.name === "userName")) {
        client.transaction(() => {
          if (!columns().some(column => column.name === "userName")) {
            db.run(sql`ALTER TABLE "multiTenantAdmin" ADD COLUMN "userName" TEXT NOT NULL DEFAULT 'admin'`);
          }
        }).immediate();
      }
      accountColumn = true;
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantUser" (
        "id" TEXT PRIMARY KEY,
        "userName" TEXT NOT NULL,
        "userNameKey" TEXT NOT NULL UNIQUE,
        "passwordHash" TEXT NOT NULL,
        "failedAttempts" INTEGER NOT NULL DEFAULT 0,
        "lockedUntil" INTEGER NOT NULL DEFAULT 0,
        "settings" TEXT,
        "settingsRevision" INTEGER NOT NULL DEFAULT 0,
        "disabled" INTEGER NOT NULL DEFAULT 0,
        "authVersion" INTEGER NOT NULL DEFAULT 0,
        "createdAt" INTEGER NOT NULL DEFAULT 0,
        "lastLoginAt" INTEGER NOT NULL DEFAULT 0
      )`);
      client.transaction(() => {
        const current = db.all<{ name: string }>(sql`PRAGMA table_info("multiTenantUser")`);
        // ACT: 历史时间未知时保留 0；只补列，不把升级时刻伪装为用户创建或登录时间。
        for (const [name, migration] of [
          ["settings", sql`ALTER TABLE "multiTenantUser" ADD COLUMN "settings" TEXT`],
          ["settingsRevision", sql`ALTER TABLE "multiTenantUser" ADD COLUMN "settingsRevision" INTEGER NOT NULL DEFAULT 0`],
          ["disabled", sql`ALTER TABLE "multiTenantUser" ADD COLUMN "disabled" INTEGER NOT NULL DEFAULT 0`],
          ["authVersion", sql`ALTER TABLE "multiTenantUser" ADD COLUMN "authVersion" INTEGER NOT NULL DEFAULT 0`],
          ["createdAt", sql`ALTER TABLE "multiTenantUser" ADD COLUMN "createdAt" INTEGER NOT NULL DEFAULT 0`],
          ["lastLoginAt", sql`ALTER TABLE "multiTenantUser" ADD COLUMN "lastLoginAt" INTEGER NOT NULL DEFAULT 0`],
        ] as const) {
          if (!current.some(column => column.name === name)) db.run(migration);
        }
      }).immediate();
      db.run(sql`CREATE TABLE IF NOT EXISTS "multiTenantWebSession" (
        "tokenHash" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL,
        "role" TEXT NOT NULL CHECK ("role" IN ('admin', 'user')),
        "expiresAt" INTEGER NOT NULL,
        "authVersion" INTEGER NOT NULL DEFAULT 0
      )`);
      client.transaction(() => {
        if (!db.all<{ name: string }>(sql`PRAGMA table_info("multiTenantWebSession")`).some(column => column.name === "authVersion")) {
          db.run(sql`ALTER TABLE "multiTenantWebSession" ADD COLUMN "authVersion" INTEGER NOT NULL DEFAULT 0`);
        }
      }).immediate();
      initialized = true;
    },
    async getAdmin() {
      if (accountColumn === undefined) {
        const current = columns();
        if (!current.length) return;
        accountColumn = current.some(column => column.name === "userName");
      }
      return db.select({ ...getTableColumns(sqliteAdmin), userName: accountColumn ? sqliteAdmin.userName : sql<string>`${"admin"}` })
        .from(sqliteAdmin).where(eq(sqliteAdmin.id, 1)).get();
    },
    async createAdmin(userName, passwordHash) {
      db.insert(sqliteAdmin).values({ id: 1, userName, passwordHash }).run();
    },
    async updateAdmin(values) {
      db.update(sqliteAdmin).set(values).where(eq(sqliteAdmin.id, 1)).run();
    },
    async getUser(userNameKey) {
      return db.select().from(sqliteUser).where(eq(sqliteUser.userNameKey, userNameKey)).get();
    },
    async getUserById(id) {
      return db.select().from(sqliteUser).where(eq(sqliteUser.id, id)).get();
    },
    async getUsersByIds(ids) {
      return ids.length
        ? db.select({ id: sqliteUser.id, userName: sqliteUser.userName }).from(sqliteUser).where(inArray(sqliteUser.id, ids)).all()
        : [];
    },
    async createUser(user) {
      db.insert(sqliteUser).values({ ...user, settings: {}, settingsRevision: 0 }).run();
    },
    async updateUser(id, values, expectedAuthVersion) {
      db.update(sqliteUser).set(values).where(and(eq(sqliteUser.id, id),
        expectedAuthVersion === undefined ? undefined : eq(sqliteUser.authVersion, expectedAuthVersion))).run();
    },
    async completeUserLogin(id, expectedAuthVersion, at) {
      return db.update(sqliteUser).set({ failedAttempts: 0, lockedUntil: 0, lastLoginAt: at })
        .where(and(eq(sqliteUser.id, id), eq(sqliteUser.disabled, false), eq(sqliteUser.authVersion, expectedAuthVersion)))
        .returning({ id: sqliteUser.id }).get() !== undefined;
    },
    async listUsers(options) {
      const pattern = `%${options.search.replace(/[!%_]/g, "!$&")}%`;
      const condition = and(options.search ? sql`${sqliteUser.userNameKey} LIKE ${pattern} ESCAPE '!'` : undefined,
        options.status === "all" ? undefined : eq(sqliteUser.disabled, options.status === "disabled"));
      const total = db.select({ value: count() }).from(sqliteUser).where(condition).get()!.value;
      // ACT: 包含搜索由 SQL LIKE 扫描；用户量增长后可增加专用搜索索引，分页始终由数据库执行。
      const items = db.select({ id: sqliteUser.id, userName: sqliteUser.userName, disabled: sqliteUser.disabled,
        createdAt: sqliteUser.createdAt, lastLoginAt: sqliteUser.lastLoginAt }).from(sqliteUser).where(condition)
        .orderBy(desc(sqliteUser.createdAt), asc(sqliteUser.userNameKey)).limit(options.pageSize).offset((options.page - 1) * options.pageSize).all();
      return { items, total };
    },
    async setUserDisabled(id, disabled) {
      return db.update(sqliteUser).set({ disabled, authVersion: sql`${sqliteUser.authVersion} + 1` }).where(eq(sqliteUser.id, id))
        .returning({ id: sqliteUser.id }).get() !== undefined;
    },
    async resetUserPassword(id, passwordHash) {
      return db.update(sqliteUser).set({ passwordHash, failedAttempts: 0, lockedUntil: 0, authVersion: sql`${sqliteUser.authVersion} + 1` })
        .where(eq(sqliteUser.id, id)).returning({ id: sqliteUser.id }).get() !== undefined;
    },
    async createWebSession(session) {
      db.insert(sqliteWebSession).values(session).run();
    },
    async getWebSession(tokenHash) {
      try { return db.select().from(sqliteWebSession).where(eq(sqliteWebSession.tokenHash, tokenHash)).get(); }
      catch (error) {
        const failure = error as { message?: string; cause?: { message?: string } };
        if ((failure.cause?.message ?? failure.message)?.includes("no such table: multiTenantWebSession")) return;
        throw error;
      }
    },
    async expireWebSession(tokenHash) {
      db.update(sqliteWebSession).set({ expiresAt: 0 }).where(eq(sqliteWebSession.tokenHash, tokenHash)).run();
    },
    async writeUserSettings(userId, settings, expectedRevision) {
      return db.update(sqliteUser).set({ settings, settingsRevision: expectedRevision + 1 })
        .where(and(eq(sqliteUser.id, userId), eq(sqliteUser.settingsRevision, expectedRevision))).returning({ id: sqliteUser.id }).get() !== undefined;
    },
  };
}
