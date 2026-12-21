import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { and, asc, count, desc, eq, getTableColumns, inArray, or, sql } from "drizzle-orm";
import { mysqlSchema, varchar } from "drizzle-orm/mysql-core";
import {
  mysqlAdmin, mysqlAuditLog, mysqlBillingLedger, mysqlModelRouting, mysqlOrgMember, mysqlOrganization, mysqlPointsConfig,
  mysqlPluginMarket, mysqlRedemptionCode,
  mysqlSettings, mysqlSourceMapping, mysqlSkillExperts, mysqlUser, mysqlWallet, mysqlWebSession,
} from "./schema";
import type { AdminDatabase, WalletRecord } from "./schema";
import type { DataSource } from "./index";
import { maxWalletMicros, validateWalletAmount, walletBalanceOverflow, walletSettlementExceeded, walletStateConflict } from "./billing";

const informationColumns = mysqlSchema("information_schema").table("COLUMNS", {
  tableSchema: varchar("TABLE_SCHEMA", { length: 64 }).notNull(),
  tableName: varchar("TABLE_NAME", { length: 64 }).notNull(),
  columnName: varchar("COLUMN_NAME", { length: 64 }).notNull(),
  columnType: varchar("COLUMN_TYPE", { length: 255 }).notNull(),
});
const informationTables = mysqlSchema("information_schema").table("TABLES", {
  tableSchema: varchar("TABLE_SCHEMA", { length: 64 }).notNull(),
  tableName: varchar("TABLE_NAME", { length: 64 }).notNull(),
  engine: varchar("ENGINE", { length: 64 }),
});

export function connectMysql(config: Extract<DataSource, { provider: "mysql" }>["mysql"]): AdminDatabase {
  const client = mysql.createPool({
    ...config,
    connectionLimit: 10,
    waitForConnections: true,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    connectTimeout: 10000,
    ...(config.ssl ? { ssl: { ...config.ssl, rejectUnauthorized: true } } : {}),
  });
  const db = drizzle(client);
  let accountColumn: boolean | undefined;
  let initialized = false;
  let billingEngine: Promise<void> | undefined;
  let redemptionEngine: Promise<void> | undefined;
  async function columns(tableName = "multiTenantAdmin") {
    return db.select({ columnName: informationColumns.columnName }).from(informationColumns).where(and(
      eq(informationColumns.tableSchema, config.database), eq(informationColumns.tableName, tableName),
    ));
  }
  async function currencyColumnType(tableName: string) {
    const [column] = await db.select({ columnType: informationColumns.columnType }).from(informationColumns).where(and(
      eq(informationColumns.tableSchema, config.database), eq(informationColumns.tableName, tableName),
      eq(informationColumns.columnName, "currency"),
    )).limit(1);
    return column?.columnType ?? "";
  }
  async function columnType(tableName: string, columnName: string) {
    const [column] = await db.select({ columnType: informationColumns.columnType }).from(informationColumns).where(and(
      eq(informationColumns.tableSchema, config.database), eq(informationColumns.tableName, tableName),
      eq(informationColumns.columnName, columnName),
    )).limit(1);
    return column?.columnType ?? "";
  }
  function errorCode(error: unknown) {
    const failure = error as { code?: string; cause?: { code?: string } };
    return failure.cause?.code ?? failure.code;
  }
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
  function requireWallet(wallet: WalletRecord | undefined) {
    if (!wallet || !Number.isSafeInteger(wallet.balanceMicros) || !Number.isSafeInteger(wallet.reservedMicros)
      || wallet.balanceMicros < 0 || wallet.balanceMicros > maxWalletMicros || wallet.reservedMicros < 0
      || wallet.reservedMicros > wallet.balanceMicros) walletStateConflict();
    return wallet;
  }
  async function requireBillingEngine() {
    if (billingEngine) return billingEngine;
    const checking = (async () => {
      const tables = await db.select({ engine: informationTables.engine }).from(informationTables).where(and(
        eq(informationTables.tableSchema, config.database),
        sql`${informationTables.tableName} IN (${"multiTenantWallet"}, ${"multiTenantBillingLedger"})`,
      ));
      if (tables.length !== 2 || tables.some(table => table.engine?.toLowerCase() !== "innodb")) {
        throw Object.assign(new Error("钱包数据表尚未初始化或存储引擎不支持事务"), { code: "walletStorageUnavailable", status: 503 });
      }
    })();
    billingEngine = checking;
    try { await checking; }
    catch (error) {
      if (billingEngine === checking) billingEngine = undefined;
      throw error;
    }
  }
  async function requireRedemptionEngine() {
    if (redemptionEngine) return redemptionEngine;
    const checking = (async () => {
      const [table] = await db.select({ engine: informationTables.engine }).from(informationTables).where(and(
        eq(informationTables.tableSchema, config.database),
        eq(informationTables.tableName, "multiTenantRedemptionCode"),
      )).limit(1);
      if (table?.engine?.toLowerCase() !== "innodb") {
        throw Object.assign(new Error("兑换码数据表尚未初始化或存储引擎不支持事务"), { code: "redemptionStorageUnavailable", status: 503 });
      }
    })();
    redemptionEngine = checking;
    try { await checking; }
    catch (error) {
      if (redemptionEngine === checking) redemptionEngine = undefined;
      throw error;
    }
  }
  const insufficientWallet = new Error("余额不足");
  return {
    async ping() {
      try {
        await client.query("SELECT 1");
        return true;
      } catch {
        return false;
      }
    },
    async close() {
      await client.end();
    },
    async initializeBilling() {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantWallet (
        userId VARCHAR(64) NOT NULL,
        currency ENUM('CNY', 'USD', 'POINTS') NOT NULL,
        balanceMicros BIGINT NOT NULL DEFAULT 0,
        reservedMicros BIGINT NOT NULL DEFAULT 0,
        PRIMARY KEY (userId, currency),
        CHECK (balanceMicros >= 0 AND balanceMicros <= 9007199254740991),
        CHECK (reservedMicros >= 0 AND reservedMicros <= balanceMicros)
      ) ENGINE=InnoDB`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantBillingLedger (
        requestId VARCHAR(36) PRIMARY KEY,
        userId VARCHAR(64) NOT NULL,
        currency ENUM('CNY', 'USD', 'POINTS') NOT NULL,
        kind ENUM('credit', 'model') NOT NULL,
        status ENUM('reserved', 'settled', 'released') NOT NULL,
        requestHash VARCHAR(64) NOT NULL,
        reservedMicros BIGINT NOT NULL DEFAULT 0,
        amountMicros BIGINT NOT NULL DEFAULT 0,
        details JSON NOT NULL,
        \`usage\` JSON,
        createdAt BIGINT NOT NULL,
        updatedAt BIGINT NOT NULL,
        INDEX multiTenantBillingLedgerUserCreatedAt (userId, createdAt),
        CHECK (reservedMicros >= 0 AND reservedMicros <= 9007199254740991),
        CHECK (amountMicros >= 0 AND amountMicros <= 9007199254740991)
      ) ENGINE=InnoDB`);
      if (!(await currencyColumnType("multiTenantWallet")).includes("'POINTS'")) {
        await db.execute(sql`ALTER TABLE multiTenantWallet MODIFY COLUMN currency ENUM('CNY', 'USD', 'POINTS') NOT NULL, ALGORITHM=INPLACE, LOCK=NONE`);
      }
      if (!(await currencyColumnType("multiTenantBillingLedger")).includes("'POINTS'")) {
        await db.execute(sql`ALTER TABLE multiTenantBillingLedger MODIFY COLUMN currency ENUM('CNY', 'USD', 'POINTS') NOT NULL, ALGORITHM=INPLACE, LOCK=NONE`);
      }
      if (!(await columnType("multiTenantWallet", "userId")).includes("64")) {
        await db.execute(sql`ALTER TABLE multiTenantWallet MODIFY COLUMN userId VARCHAR(64) NOT NULL`);
      }
      if (!(await columnType("multiTenantBillingLedger", "userId")).includes("64")) {
        await db.execute(sql`ALTER TABLE multiTenantBillingLedger MODIFY COLUMN userId VARCHAR(64) NOT NULL`);
      }
      await requireBillingEngine();
    },
    async initializeRedemptionCodes() {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantRedemptionCode (
        codeHash VARCHAR(64) PRIMARY KEY,
        codeMasked VARCHAR(32) NOT NULL,
        batchId VARCHAR(36) NOT NULL,
        batchName VARCHAR(64) NOT NULL,
        pointsMicros BIGINT NOT NULL,
        status ENUM('active', 'redeemed', 'revoked') NOT NULL,
        expiresAt BIGINT NOT NULL DEFAULT 0,
        redeemedBy VARCHAR(36),
        redeemedAt BIGINT NOT NULL DEFAULT 0,
        createdBy VARCHAR(64) NOT NULL,
        createdAt BIGINT NOT NULL,
        note VARCHAR(256) NOT NULL DEFAULT '',
        INDEX multiTenantRedemptionCodeBatchCreated (batchId, createdAt),
        INDEX multiTenantRedemptionCodeStatusCreated (status, createdAt),
        CHECK (pointsMicros > 0)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
      await requireRedemptionEngine();
    },
    async createRedemptionCodes(records) {
      if (!records.length) return;
      await db.transaction(async tx => {
        await tx.insert(mysqlRedemptionCode).values(records);
      });
    },
    async listRedemptionCodes(options) {
      try {
        const pattern = `%${(options.search ?? "").replace(/[!%_]/g, "!$&")}%`;
        const condition = and(
          options.status === "all" ? undefined : eq(mysqlRedemptionCode.status, options.status),
          options.batchId === undefined ? undefined : eq(mysqlRedemptionCode.batchId, options.batchId),
          options.search ? sql`(${mysqlRedemptionCode.codeMasked} LIKE ${pattern} ESCAPE '!'
            OR ${mysqlRedemptionCode.batchName} LIKE ${pattern} ESCAPE '!'
            OR ${mysqlRedemptionCode.note} LIKE ${pattern} ESCAPE '!')` : undefined,
        );
        const [total] = await db.select({ value: count() }).from(mysqlRedemptionCode).where(condition);
        const items = await db.select().from(mysqlRedemptionCode).where(condition)
          .orderBy(desc(mysqlRedemptionCode.createdAt), asc(mysqlRedemptionCode.codeHash))
          .limit(options.pageSize).offset((options.page - 1) * options.pageSize);
        return { items, total: total!.value };
      } catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return { items: [], total: 0 };
        throw error;
      }
    },
    async revokeRedemptionCodes(filter) {
      if (!filter.codeHash && !filter.batchId) throw Object.assign(new Error("请指定兑换码或批次"), { status: 400 });
      try {
        const [result] = await db.update(mysqlRedemptionCode).set({ status: "revoked" })
          .where(and(
            eq(mysqlRedemptionCode.status, "active"),
            filter.codeHash === undefined ? undefined : eq(mysqlRedemptionCode.codeHash, filter.codeHash),
            filter.batchId === undefined ? undefined : eq(mysqlRedemptionCode.batchId, filter.batchId),
          ));
        return result.affectedRows;
      } catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return 0;
        throw error;
      }
    },
    async redeemCodeAtomically(params) {
      const walletUserId = (params as typeof params & { walletUserId?: string }).walletUserId ?? params.userId;
      await requireBillingEngine();
      await requireRedemptionEngine();
      return db.transaction(async tx => {
        const [record] = await tx.select().from(mysqlRedemptionCode)
          .where(eq(mysqlRedemptionCode.codeHash, params.codeHash)).limit(1).for("update");
        if (!record) return { status: "not_found" as const };
        if (record.status === "redeemed") return { status: "already_redeemed" as const };
        if (record.status === "revoked") return { status: "revoked" as const };
        if (record.expiresAt > 0 && record.expiresAt <= params.now) return { status: "expired" as const };
        validateWalletAmount(record.pointsMicros);
        if (record.pointsMicros <= 0) walletStateConflict();
        const [changed] = await tx.update(mysqlRedemptionCode).set({
          status: "redeemed", redeemedBy: params.userId, redeemedAt: params.now,
        }).where(and(
          eq(mysqlRedemptionCode.codeHash, params.codeHash),
          eq(mysqlRedemptionCode.status, "active"),
        ));
        if (changed.affectedRows !== 1) return { status: "already_redeemed" as const };
        await tx.insert(mysqlBillingLedger).values({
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
        });
        await tx.insert(mysqlWallet).values({
          userId: walletUserId, currency: "POINTS", balanceMicros: 0, reservedMicros: 0,
        }).onDuplicateKeyUpdate({ set: { userId: walletUserId } });
        const [found] = await tx.select().from(mysqlWallet)
          .where(and(eq(mysqlWallet.userId, walletUserId), eq(mysqlWallet.currency, "POINTS"))).limit(1).for("update");
        const wallet = requireWallet(found);
        if (wallet.balanceMicros > maxWalletMicros - record.pointsMicros) walletBalanceOverflow();
        if (record.pointsMicros > 0) {
          const [credited] = await tx.update(mysqlWallet).set({
            balanceMicros: sql`${mysqlWallet.balanceMicros} + ${record.pointsMicros}`,
          }).where(and(
            eq(mysqlWallet.userId, walletUserId),
            eq(mysqlWallet.currency, "POINTS"),
            sql`${mysqlWallet.balanceMicros} <= ${maxWalletMicros - record.pointsMicros}`,
          ));
          if (credited.affectedRows !== 1) walletStateConflict();
        }
        return {
          status: "redeemed" as const,
          pointsMicros: record.pointsMicros,
          codeMasked: record.codeMasked,
          batchName: record.batchName,
        };
      });
    },
    async initializeAuditLog() {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantAuditLog (
        id VARCHAR(36) PRIMARY KEY,
        actorId VARCHAR(64) NOT NULL,
        action VARCHAR(64) NOT NULL,
        targetType VARCHAR(32) NOT NULL,
        targetId VARCHAR(64) NOT NULL,
        summary VARCHAR(256) NOT NULL,
        details JSON NOT NULL,
        createdAt BIGINT NOT NULL,
        INDEX multiTenantAuditLogCreated (createdAt),
        INDEX multiTenantAuditLogActionCreated (action, createdAt)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    },
    async appendAuditLog(record) {
      await db.insert(mysqlAuditLog).values(record);
    },
    async listAuditLogs(options) {
      try {
        const keywordPattern = options.actorKeyword
          ? `%${options.actorKeyword.toLowerCase().replace(/[!%_]/g, "!$&")}%`
          : undefined;
        const actorIdsCondition = options.actorIds === undefined
          ? undefined
          : options.actorIds.length ? inArray(mysqlAuditLog.actorId, options.actorIds) : sql`0`;
        const actorKeywordCondition = keywordPattern ? sql`(
          LOWER(${mysqlAuditLog.actorId}) LIKE ${keywordPattern} ESCAPE '!'
          OR LOWER(JSON_UNQUOTE(JSON_EXTRACT(${mysqlAuditLog.details}, '$.actorName'))) LIKE ${keywordPattern} ESCAPE '!'
          OR LOWER(JSON_UNQUOTE(JSON_EXTRACT(${mysqlAuditLog.details}, '$.userName'))) LIKE ${keywordPattern} ESCAPE '!'
        )` : undefined;
        const condition = and(
          options.action === undefined ? undefined : eq(mysqlAuditLog.action, options.action),
          options.actorId === undefined ? undefined : eq(mysqlAuditLog.actorId, options.actorId),
          actorIdsCondition || actorKeywordCondition ? or(actorIdsCondition, actorKeywordCondition) : undefined,
          options.startAt === undefined ? undefined : sql`${mysqlAuditLog.createdAt} >= ${options.startAt}`,
          options.endAt === undefined ? undefined : sql`${mysqlAuditLog.createdAt} <= ${options.endAt}`,
        );
        const [total] = await db.select({ value: count() }).from(mysqlAuditLog).where(condition);
        const items = await db.select().from(mysqlAuditLog).where(condition)
          .orderBy(desc(mysqlAuditLog.createdAt), desc(mysqlAuditLog.id))
          .limit(options.pageSize).offset((options.page - 1) * options.pageSize);
        return { items, total: total!.value };
      } catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return { items: [], total: 0 };
        throw error;
      }
    },
    async initializeOrganizations() {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantOrganization (
        id VARCHAR(36) PRIMARY KEY,
        name VARCHAR(64) NOT NULL,
        code VARCHAR(32) NOT NULL UNIQUE,
        walletOwnerId VARCHAR(64) NOT NULL UNIQUE,
        disabled BOOLEAN NOT NULL DEFAULT FALSE,
        note VARCHAR(256) NOT NULL DEFAULT '',
        createdAt BIGINT NOT NULL,
        updatedAt BIGINT NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantOrgMember (
        userId VARCHAR(36) PRIMARY KEY,
        orgId VARCHAR(36) NOT NULL,
        role ENUM('owner', 'admin', 'member') NOT NULL DEFAULT 'member',
        quotaMicros BIGINT NOT NULL DEFAULT -1,
        usedMicros BIGINT NOT NULL DEFAULT 0,
        reservedMicros BIGINT NOT NULL DEFAULT 0,
        createdAt BIGINT NOT NULL,
        updatedAt BIGINT NOT NULL,
        INDEX multiTenantOrgMemberOrgCreated (orgId, createdAt),
        CHECK (quotaMicros >= -1),
        CHECK (usedMicros >= 0),
        CHECK (reservedMicros >= 0)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
      if (!(await columnType("multiTenantOrganization", "walletOwnerId")).includes("64")) {
        await db.execute(sql`ALTER TABLE multiTenantOrganization MODIFY COLUMN walletOwnerId VARCHAR(64) NOT NULL`);
      }
    },
    async createOrganization(record) {
      try {
        await db.transaction(async tx => {
          const [existing] = await tx.select({ id: mysqlOrganization.id }).from(mysqlOrganization)
            .where(eq(mysqlOrganization.code, record.code)).limit(1);
          if (existing) throw Object.assign(new Error("企业编码已存在"), { status: 409 });
          await tx.insert(mysqlOrganization).values(record);
        });
      } catch (error) {
        if (errorCode(error) === "ER_DUP_ENTRY") {
          throw Object.assign(new Error("企业编码已存在"), { status: 409 });
        }
        throw error;
      }
    },
    async updateOrganization(id, values) {
      const [result] = await db.update(mysqlOrganization).set(values).where(eq(mysqlOrganization.id, id));
      return result.affectedRows === 1;
    },
    async getOrganizationById(id) {
      try {
        return (await db.select().from(mysqlOrganization).where(eq(mysqlOrganization.id, id)).limit(1))[0];
      } catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return;
        throw error;
      }
    },
    async listOrganizations(options) {
      try {
        const pattern = `%${options.search.replace(/[!%_]/g, "!$&")}%`;
        const condition = and(
          options.status === "all" ? undefined : eq(mysqlOrganization.disabled, options.status === "disabled"),
          options.search ? sql`(${mysqlOrganization.name} LIKE ${pattern} ESCAPE '!'
            OR ${mysqlOrganization.code} LIKE ${pattern} ESCAPE '!'
            OR ${mysqlOrganization.note} LIKE ${pattern} ESCAPE '!')` : undefined,
        );
        const [total] = await db.select({ value: count() }).from(mysqlOrganization).where(condition);
        const items = await db.select().from(mysqlOrganization).where(condition)
          .orderBy(desc(mysqlOrganization.createdAt), asc(mysqlOrganization.code))
          .limit(options.pageSize).offset((options.page - 1) * options.pageSize);
        return { items, total: total!.value };
      } catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return { items: [], total: 0 };
        throw error;
      }
    },
    async getOrgMemberByUserId(userId) {
      try {
        return (await db.select().from(mysqlOrgMember).where(eq(mysqlOrgMember.userId, userId)).limit(1))[0];
      } catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return;
        throw error;
      }
    },
    async listOrgMembers(orgId) {
      try {
        return await db.select().from(mysqlOrgMember).where(eq(mysqlOrgMember.orgId, orgId))
          .orderBy(asc(mysqlOrgMember.createdAt), asc(mysqlOrgMember.userId));
      } catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return [];
        throw error;
      }
    },
    async countOrgMembers(orgIds) {
      if (!orgIds.length) return {};
      try {
        const rows = await db.select({ orgId: mysqlOrgMember.orgId, value: count() }).from(mysqlOrgMember)
          .where(inArray(mysqlOrgMember.orgId, orgIds)).groupBy(mysqlOrgMember.orgId);
        return Object.fromEntries(rows.map(row => [row.orgId, row.value]));
      } catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return {};
        throw error;
      }
    },
    async upsertOrgMember(record) {
      try {
        await db.transaction(async tx => {
          const [existing] = await tx.select().from(mysqlOrgMember)
            .where(eq(mysqlOrgMember.userId, record.userId)).limit(1).for("update");
          if (existing && existing.orgId !== record.orgId) {
            throw Object.assign(new Error("该账号已归属其他企业，请先从原企业移出"), { status: 409 });
          }
          if (existing) {
            await tx.update(mysqlOrgMember).set({
              role: record.role,
              quotaMicros: record.quotaMicros,
              ...(record.resetUsed ? { usedMicros: 0 } : {}),
              updatedAt: record.updatedAt,
            }).where(and(eq(mysqlOrgMember.userId, record.userId), eq(mysqlOrgMember.orgId, record.orgId)));
            return;
          }
          await tx.insert(mysqlOrgMember).values({
            userId: record.userId,
            orgId: record.orgId,
            role: record.role,
            quotaMicros: record.quotaMicros,
            usedMicros: 0,
            reservedMicros: 0,
            createdAt: record.createdAt,
            updatedAt: record.updatedAt,
          });
        });
      } catch (error) {
        if (errorCode(error) === "ER_DUP_ENTRY") {
          throw Object.assign(new Error("该账号已归属其他企业，请先从原企业移出"), { status: 409 });
        }
        throw error;
      }
    },
    async removeOrgMember(orgId, userId) {
      return db.transaction(async tx => {
        const [member] = await tx.select().from(mysqlOrgMember)
          .where(eq(mysqlOrgMember.userId, userId)).limit(1).for("update");
        if (!member || member.orgId !== orgId) return "not_found" as const;
        if (member.reservedMicros > 0) return "has_reservation" as const;
        const [removed] = await tx.delete(mysqlOrgMember)
          .where(and(eq(mysqlOrgMember.userId, userId), eq(mysqlOrgMember.orgId, orgId),
            eq(mysqlOrgMember.reservedMicros, 0)));
        return removed.affectedRows === 1 ? "removed" as const : "not_found" as const;
      });
    },
    async reserveOrgWallet(params) {
      validateWalletAmount(params.reservedMicros);
      await requireBillingEngine();
      return db.transaction(async tx => {
        const [duplicate] = await tx.select({ requestId: mysqlBillingLedger.requestId }).from(mysqlBillingLedger)
          .where(eq(mysqlBillingLedger.requestId, params.requestId)).limit(1).for("update");
        if (duplicate) return "duplicate" as const;
        const [organization] = await tx.select().from(mysqlOrganization)
          .where(eq(mysqlOrganization.id, params.orgId)).limit(1).for("update");
        if (!organization || organization.walletOwnerId !== params.walletOwnerId) return "not_member" as const;
        if (organization.disabled) return "org_disabled" as const;
        const [member] = await tx.select().from(mysqlOrgMember)
          .where(eq(mysqlOrgMember.userId, params.memberUserId)).limit(1).for("update");
        if (!member || member.orgId !== params.orgId || !validOrgMember(member)) return "not_member" as const;
        const memberTotal = BigInt(member.usedMicros) + BigInt(member.reservedMicros) + BigInt(params.reservedMicros);
        if (member.quotaMicros >= 0 && memberTotal > BigInt(member.quotaMicros)) {
          return "quota_exceeded" as const;
        }
        const [foundWallet] = await tx.select().from(mysqlWallet).where(and(
          eq(mysqlWallet.userId, params.walletOwnerId), eq(mysqlWallet.currency, "POINTS"),
        )).limit(1).for("update");
        if (!foundWallet || !Number.isSafeInteger(foundWallet.balanceMicros)
          || !Number.isSafeInteger(foundWallet.reservedMicros)
          || foundWallet.balanceMicros - foundWallet.reservedMicros < params.reservedMicros) {
          return "insufficient_pool" as const;
        }
        if (params.reservedMicros > 0) {
          const [reservedPool] = await tx.update(mysqlWallet).set({
            reservedMicros: sql`${mysqlWallet.reservedMicros} + ${params.reservedMicros}`,
          }).where(and(
            eq(mysqlWallet.userId, params.walletOwnerId),
            eq(mysqlWallet.currency, "POINTS"),
            sql`${mysqlWallet.balanceMicros} - ${mysqlWallet.reservedMicros} >= ${params.reservedMicros}`,
          ));
          if (reservedPool.affectedRows !== 1) walletStateConflict();
        }
        if (memberTotal > BigInt(maxWalletMicros)) memberStateConflict();
        const [reservedMember] = await tx.update(mysqlOrgMember).set({
          reservedMicros: sql`${mysqlOrgMember.reservedMicros} + ${params.reservedMicros}`,
          updatedAt: params.createdAt,
        }).where(and(
          eq(mysqlOrgMember.userId, params.memberUserId),
          eq(mysqlOrgMember.orgId, params.orgId),
          sql`${mysqlOrgMember.reservedMicros} = ${member.reservedMicros}`,
        ));
        if (reservedMember.affectedRows !== 1) memberStateConflict();
        await tx.insert(mysqlBillingLedger).values({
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
        });
        return "created" as const;
      });
    },
    async settleOrgWallet(params) {
      validateWalletAmount(params.amountMicros);
      await requireBillingEngine();
      return db.transaction(async tx => {
        const [record] = await tx.select().from(mysqlBillingLedger)
          .where(eq(mysqlBillingLedger.requestId, params.requestId)).limit(1).for("update");
        if (!record || record.status !== "reserved" || !orgRecordDetails(record, params)) return false;
        if (!Number.isSafeInteger(record.reservedMicros) || record.reservedMicros < 0
          || record.reservedMicros > maxWalletMicros || record.amountMicros !== 0) walletStateConflict();
        if (params.amountMicros > record.reservedMicros) walletSettlementExceeded();
        const [member] = await tx.select().from(mysqlOrgMember)
          .where(eq(mysqlOrgMember.userId, params.memberUserId)).limit(1).for("update");
        if (!member || member.orgId !== params.orgId || !validOrgMember(member)
          || member.reservedMicros < record.reservedMicros || member.usedMicros > maxWalletMicros - params.amountMicros) {
          memberStateConflict();
        }
        const [wallet] = await tx.select().from(mysqlWallet).where(and(
          eq(mysqlWallet.userId, params.walletOwnerId), eq(mysqlWallet.currency, "POINTS"),
        )).limit(1).for("update");
        if (!wallet || !Number.isSafeInteger(wallet.balanceMicros) || wallet.balanceMicros < params.amountMicros
          || wallet.reservedMicros < record.reservedMicros) walletStateConflict();
        if (record.reservedMicros > 0 || params.amountMicros > 0) {
          const [settledPool] = await tx.update(mysqlWallet).set({
            balanceMicros: sql`${mysqlWallet.balanceMicros} - ${params.amountMicros}`,
            reservedMicros: sql`${mysqlWallet.reservedMicros} - ${record.reservedMicros}`,
          }).where(and(
            eq(mysqlWallet.userId, params.walletOwnerId),
            eq(mysqlWallet.currency, "POINTS"),
            sql`${mysqlWallet.balanceMicros} >= ${params.amountMicros}`,
            sql`${mysqlWallet.reservedMicros} >= ${record.reservedMicros}`,
          ));
          if (settledPool.affectedRows !== 1) walletStateConflict();
        }
        const [settledMember] = await tx.update(mysqlOrgMember).set({
          reservedMicros: sql`${mysqlOrgMember.reservedMicros} - ${record.reservedMicros}`,
          usedMicros: sql`${mysqlOrgMember.usedMicros} + ${params.amountMicros}`,
          updatedAt: params.at,
        }).where(and(
          eq(mysqlOrgMember.userId, params.memberUserId),
          eq(mysqlOrgMember.orgId, params.orgId),
          sql`${mysqlOrgMember.reservedMicros} >= ${record.reservedMicros}`,
          sql`${mysqlOrgMember.usedMicros} <= ${maxWalletMicros - params.amountMicros}`,
        ));
        if (settledMember.affectedRows !== 1) memberStateConflict();
        const [settledRecord] = await tx.update(mysqlBillingLedger).set({
          status: "settled",
          amountMicros: params.amountMicros,
          usage: params.usage,
          updatedAt: params.at,
        }).where(and(
          eq(mysqlBillingLedger.requestId, params.requestId),
          eq(mysqlBillingLedger.status, "reserved"),
        ));
        if (settledRecord.affectedRows !== 1) walletStateConflict();
        return true;
      });
    },
    async releaseOrgWallet(params) {
      await requireBillingEngine();
      return db.transaction(async tx => {
        const [record] = await tx.select().from(mysqlBillingLedger)
          .where(eq(mysqlBillingLedger.requestId, params.requestId)).limit(1).for("update");
        if (!record || record.status !== "reserved" || !orgRecordDetails(record, params)) return false;
        if (!Number.isSafeInteger(record.reservedMicros) || record.reservedMicros < 0
          || record.reservedMicros > maxWalletMicros || record.amountMicros !== 0) walletStateConflict();
        const [member] = await tx.select().from(mysqlOrgMember)
          .where(eq(mysqlOrgMember.userId, params.memberUserId)).limit(1).for("update");
        if (!member || member.orgId !== params.orgId || !validOrgMember(member)
          || member.reservedMicros < record.reservedMicros) memberStateConflict();
        const [wallet] = await tx.select().from(mysqlWallet).where(and(
          eq(mysqlWallet.userId, params.walletOwnerId), eq(mysqlWallet.currency, "POINTS"),
        )).limit(1).for("update");
        if (!wallet || !Number.isSafeInteger(wallet.reservedMicros) || wallet.reservedMicros < record.reservedMicros) {
          walletStateConflict();
        }
        if (record.reservedMicros > 0) {
          const [releasedPool] = await tx.update(mysqlWallet).set({
            reservedMicros: sql`${mysqlWallet.reservedMicros} - ${record.reservedMicros}`,
          }).where(and(
            eq(mysqlWallet.userId, params.walletOwnerId),
            eq(mysqlWallet.currency, "POINTS"),
            sql`${mysqlWallet.reservedMicros} >= ${record.reservedMicros}`,
          ));
          if (releasedPool.affectedRows !== 1) walletStateConflict();
        }
        const [releasedMember] = await tx.update(mysqlOrgMember).set({
          reservedMicros: sql`${mysqlOrgMember.reservedMicros} - ${record.reservedMicros}`,
          updatedAt: params.at,
        }).where(and(
          eq(mysqlOrgMember.userId, params.memberUserId),
          eq(mysqlOrgMember.orgId, params.orgId),
          sql`${mysqlOrgMember.reservedMicros} >= ${record.reservedMicros}`,
        ));
        if (releasedMember.affectedRows !== 1) memberStateConflict();
        const [releasedRecord] = await tx.update(mysqlBillingLedger).set({
          status: "released",
          amountMicros: 0,
          usage: params.usage ?? record.usage,
          updatedAt: params.at,
        }).where(and(
          eq(mysqlBillingLedger.requestId, params.requestId),
          eq(mysqlBillingLedger.status, "reserved"),
        ));
        if (releasedRecord.affectedRows !== 1) walletStateConflict();
        return true;
      });
    },
    async queryBillingLedger(options) {
      try {
        const filters = options as typeof options & { participantUserId?: string; projectName?: string };
        const condition = and(
          options.userId === undefined ? undefined : eq(mysqlBillingLedger.userId, options.userId),
          options.memberUserId === undefined ? undefined
            : sql`JSON_UNQUOTE(JSON_EXTRACT(${mysqlBillingLedger.details}, '$.memberUserId')) = ${options.memberUserId}`,
          filters.participantUserId === undefined ? undefined : or(
            eq(mysqlBillingLedger.userId, filters.participantUserId),
            and(
              eq(mysqlBillingLedger.kind, "model"),
              sql`JSON_UNQUOTE(JSON_EXTRACT(${mysqlBillingLedger.details}, '$.memberUserId')) = ${filters.participantUserId}`,
            ),
          ),
          filters.projectName === undefined ? undefined
            : sql`JSON_UNQUOTE(JSON_EXTRACT(${mysqlBillingLedger.details}, '$.projectName')) = ${filters.projectName}`,
          options.kind === "all" ? undefined : eq(mysqlBillingLedger.kind, options.kind),
          options.status === "all" ? undefined : eq(mysqlBillingLedger.status, options.status),
          options.currency === "all" ? undefined : eq(mysqlBillingLedger.currency, options.currency),
          options.startAt === undefined ? undefined : sql`${mysqlBillingLedger.createdAt} >= ${options.startAt}`,
          options.endAt === undefined ? undefined : sql`${mysqlBillingLedger.createdAt} <= ${options.endAt}`,
        );
        const [total] = await db.select({ value: count() }).from(mysqlBillingLedger).where(condition);
        const items = await db.select().from(mysqlBillingLedger).where(condition)
          .orderBy(desc(mysqlBillingLedger.createdAt), desc(mysqlBillingLedger.requestId))
          .limit(options.pageSize).offset((options.page - 1) * options.pageSize);
        return { items, total: total!.value };
      } catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return { items: [], total: 0 };
        throw error;
      }
    },
    async getBillingAnalyticsRows(sinceAt) {
      try {
        const users = await db.select({
          id: mysqlUser.id, userName: mysqlUser.userName, disabled: mysqlUser.disabled, lastLoginAt: mysqlUser.lastLoginAt,
        }).from(mysqlUser);
        const wallets = await db.select().from(mysqlWallet);
        const ledgerRows = await db.select().from(mysqlBillingLedger)
          .where(sql`${mysqlBillingLedger.createdAt} >= ${sinceAt}`)
          .orderBy(desc(mysqlBillingLedger.createdAt), desc(mysqlBillingLedger.requestId));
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
        if (errorCode(error) === "ER_NO_SUCH_TABLE") {
          return { totalUsers: 0, disabledUsers: 0, activeUsersInRange: 0, wallets: [], ledgerRows: [], userNames: {} };
        }
        throw error;
      }
    },
    async getWallets(userId) {
      try {
        const wallets = await db.select().from(mysqlWallet).where(eq(mysqlWallet.userId, userId)).orderBy(asc(mysqlWallet.currency));
        return wallets.map(requireWallet);
      }
      catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return [];
        throw error;
      }
    },
    async getBillingRecord(requestId) {
      try { return (await db.select().from(mysqlBillingLedger).where(eq(mysqlBillingLedger.requestId, requestId)).limit(1))[0]; }
      catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return;
        throw error;
      }
    },
    async listBillingRecords(userId, limit) {
      try {
        return await db.select().from(mysqlBillingLedger).where(eq(mysqlBillingLedger.userId, userId))
          .orderBy(desc(mysqlBillingLedger.createdAt), desc(mysqlBillingLedger.requestId)).limit(limit);
      } catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return [];
        throw error;
      }
    },
    async creditWallet(record) {
      validateWalletAmount(record.amountMicros);
      await requireBillingEngine();
      return db.transaction(async tx => {
        try {
          await tx.insert(mysqlBillingLedger).values({ ...record, kind: "credit", status: "settled", reservedMicros: 0,
            usage: null, updatedAt: record.createdAt });
        } catch (error) {
          if (errorCode(error) === "ER_DUP_ENTRY") return "duplicate" as const;
          throw error;
        }
        // 所有资金事务先锁请求流水，再锁钱包；不能反向持锁等待其他流水。
        await tx.insert(mysqlWallet).values({ userId: record.userId, currency: record.currency, balanceMicros: 0, reservedMicros: 0 })
          .onDuplicateKeyUpdate({ set: { userId: record.userId } });
        const [found] = await tx.select().from(mysqlWallet)
          .where(and(eq(mysqlWallet.userId, record.userId), eq(mysqlWallet.currency, record.currency))).limit(1).for("update");
        const wallet = requireWallet(found);
        if (wallet.balanceMicros > maxWalletMicros - record.amountMicros) walletBalanceOverflow();
        if (record.amountMicros > 0) {
          const [result] = await tx.update(mysqlWallet).set({ balanceMicros: sql`${mysqlWallet.balanceMicros} + ${record.amountMicros}` })
            .where(and(eq(mysqlWallet.userId, record.userId), eq(mysqlWallet.currency, record.currency),
              sql`${mysqlWallet.balanceMicros} <= ${maxWalletMicros - record.amountMicros}`));
          if (result.affectedRows !== 1) walletStateConflict();
        }
        return "created" as const;
      });
    },
    async reserveWallet(record) {
      validateWalletAmount(record.reservedMicros);
      await requireBillingEngine();
      try {
        return await db.transaction(async tx => {
          try {
            await tx.insert(mysqlBillingLedger).values({ ...record, kind: "model", status: "reserved", amountMicros: 0,
              usage: null, updatedAt: record.createdAt });
          } catch (error) {
            if (errorCode(error) === "ER_DUP_ENTRY") return "duplicate" as const;
            throw error;
          }
          await tx.insert(mysqlWallet).values({ userId: record.userId, currency: record.currency, balanceMicros: 0, reservedMicros: 0 })
            .onDuplicateKeyUpdate({ set: { userId: record.userId } });
          const [found] = await tx.select().from(mysqlWallet)
            .where(and(eq(mysqlWallet.userId, record.userId), eq(mysqlWallet.currency, record.currency))).limit(1).for("update");
          const wallet = requireWallet(found);
          // 抛出仅用于事务回滚；余额不足时，新流水与零钱包都不提交。
          if (wallet.balanceMicros - wallet.reservedMicros < record.reservedMicros) throw insufficientWallet;
          if (record.reservedMicros > 0) {
            const [result] = await tx.update(mysqlWallet).set({ reservedMicros: sql`${mysqlWallet.reservedMicros} + ${record.reservedMicros}` })
              .where(and(eq(mysqlWallet.userId, record.userId), eq(mysqlWallet.currency, record.currency),
                sql`${mysqlWallet.balanceMicros} - ${mysqlWallet.reservedMicros} >= ${record.reservedMicros}`));
            if (result.affectedRows !== 1) walletStateConflict();
          }
          return "created" as const;
        });
      } catch (error) {
        if (error === insufficientWallet) return "insufficient";
        throw error;
      }
    },
    async settleWallet(requestId, userId, amountMicros, usage, at) {
      validateWalletAmount(amountMicros);
      await requireBillingEngine();
      return db.transaction(async tx => {
        const [record] = await tx.select().from(mysqlBillingLedger).where(eq(mysqlBillingLedger.requestId, requestId)).limit(1).for("update");
        if (!record || record.userId !== userId || record.kind !== "model" || record.status !== "reserved") return false;
        if (!Number.isSafeInteger(record.reservedMicros) || record.reservedMicros < 0 || record.reservedMicros > maxWalletMicros
          || record.amountMicros !== 0) walletStateConflict();
        if (amountMicros > record.reservedMicros) walletSettlementExceeded();
        const [found] = await tx.select().from(mysqlWallet)
          .where(and(eq(mysqlWallet.userId, userId), eq(mysqlWallet.currency, record.currency))).limit(1).for("update");
        const wallet = requireWallet(found);
        if (wallet.reservedMicros < record.reservedMicros || wallet.balanceMicros < amountMicros) walletStateConflict();
        if (record.reservedMicros > 0 || amountMicros > 0) {
          const [result] = await tx.update(mysqlWallet).set({ balanceMicros: sql`${mysqlWallet.balanceMicros} - ${amountMicros}`,
            reservedMicros: sql`${mysqlWallet.reservedMicros} - ${record.reservedMicros}` })
            .where(and(eq(mysqlWallet.userId, userId), eq(mysqlWallet.currency, record.currency),
              sql`${mysqlWallet.balanceMicros} >= ${amountMicros}`, sql`${mysqlWallet.reservedMicros} >= ${record.reservedMicros}`));
          if (result.affectedRows !== 1) walletStateConflict();
        }
        const [result] = await tx.update(mysqlBillingLedger).set({ status: "settled", amountMicros, usage, updatedAt: at })
          .where(and(eq(mysqlBillingLedger.requestId, requestId), eq(mysqlBillingLedger.userId, userId), eq(mysqlBillingLedger.status, "reserved")));
        if (result.affectedRows !== 1) walletStateConflict();
        return true;
      });
    },
    async releaseWallet(requestId, userId, at, usage) {
      await requireBillingEngine();
      return db.transaction(async tx => {
        const [record] = await tx.select().from(mysqlBillingLedger).where(eq(mysqlBillingLedger.requestId, requestId)).limit(1).for("update");
        if (!record || record.userId !== userId || record.kind !== "model" || record.status !== "reserved") return false;
        if (!Number.isSafeInteger(record.reservedMicros) || record.reservedMicros < 0 || record.reservedMicros > maxWalletMicros
          || record.amountMicros !== 0) walletStateConflict();
        const [found] = await tx.select().from(mysqlWallet)
          .where(and(eq(mysqlWallet.userId, userId), eq(mysqlWallet.currency, record.currency))).limit(1).for("update");
        const wallet = requireWallet(found);
        if (wallet.reservedMicros < record.reservedMicros) walletStateConflict();
        if (record.reservedMicros > 0) {
          const [result] = await tx.update(mysqlWallet).set({ reservedMicros: sql`${mysqlWallet.reservedMicros} - ${record.reservedMicros}` })
            .where(and(eq(mysqlWallet.userId, userId), eq(mysqlWallet.currency, record.currency),
              sql`${mysqlWallet.reservedMicros} >= ${record.reservedMicros}`));
          if (result.affectedRows !== 1) walletStateConflict();
        }
        const [result] = await tx.update(mysqlBillingLedger).set({ status: "released", amountMicros: 0, usage: usage ?? record.usage, updatedAt: at })
          .where(and(eq(mysqlBillingLedger.requestId, requestId), eq(mysqlBillingLedger.userId, userId), eq(mysqlBillingLedger.status, "reserved")));
        if (result.affectedRows !== 1) walletStateConflict();
        return true;
      });
    },
    async initializeSettings() {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantSettings (
        id INT PRIMARY KEY,
        registrationEnabled BOOLEAN NOT NULL DEFAULT TRUE
      )`);
      await db.insert(mysqlSettings).values({ id: 1, registrationEnabled: true }).onDuplicateKeyUpdate({ set: { id: 1 } });
    },
    async getRegistrationEnabled() {
      try {
        const [settings] = await db.select({ enabled: mysqlSettings.registrationEnabled }).from(mysqlSettings).where(eq(mysqlSettings.id, 1)).limit(1);
        return settings?.enabled ?? true;
      } catch (error) {
        const failure = error as { code?: string; cause?: { code?: string } };
        if ((failure.cause?.code ?? failure.code) === "ER_NO_SUCH_TABLE") return true;
        throw error;
      }
    },
    async setRegistrationEnabled(enabled) {
      await db.insert(mysqlSettings).values({ id: 1, registrationEnabled: enabled }).onDuplicateKeyUpdate({ set: { registrationEnabled: enabled } });
    },
    async getSourceMapping() {
      try {
        const [mapping] = await db.select({ mappings: mysqlSourceMapping.mappings, revision: mysqlSourceMapping.revision })
          .from(mysqlSourceMapping).where(eq(mysqlSourceMapping.id, 1)).limit(1);
        return mapping;
      } catch (error) {
        const failure = error as { code?: string; cause?: { code?: string } };
        if ((failure.cause?.code ?? failure.code) === "ER_NO_SUCH_TABLE") return;
        throw error;
      }
    },
    async initializeSourceMapping() {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantSourceMapping (
        id INT PRIMARY KEY,
        mappings JSON NOT NULL,
        revision INT NOT NULL
      )`);
    },
    async writeSourceMapping(mappings, expectedRevision) {
      if (expectedRevision === 0) {
        try {
          await db.insert(mysqlSourceMapping).values({ id: 1, mappings, revision: 1 });
          return true;
        } catch (error) {
          const failure = error as { code?: string; cause?: { code?: string } };
          if ((failure.cause?.code ?? failure.code) === "ER_DUP_ENTRY") return false;
          throw error;
        }
      }
      const [result] = await db.update(mysqlSourceMapping).set({ mappings, revision: expectedRevision + 1 })
        .where(and(eq(mysqlSourceMapping.id, 1), eq(mysqlSourceMapping.revision, expectedRevision)));
      return result.affectedRows === 1;
    },
    async getSkillExperts() {
      try { const [record] = await db.select({ experts: mysqlSkillExperts.experts, revision: mysqlSkillExperts.revision }).from(mysqlSkillExperts).where(eq(mysqlSkillExperts.id, 1)).limit(1); return record; }
      catch (error) { const failure = error as { code?: string; cause?: { code?: string } }; if ((failure.cause?.code ?? failure.code) === "ER_NO_SUCH_TABLE") return; throw error; }
    },
    async initializeSkillExperts() { await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantSkillExperts (id INT PRIMARY KEY, experts JSON NOT NULL, revision INT NOT NULL)`); },
    async writeSkillExperts(experts, expectedRevision) {
      if (expectedRevision === 0) { try { await db.insert(mysqlSkillExperts).values({ id: 1, experts, revision: 1 }); return true; } catch (error) { const failure = error as { code?: string; cause?: { code?: string } }; if ((failure.cause?.code ?? failure.code) === "ER_DUP_ENTRY") return false; throw error; } }
      const [result] = await db.update(mysqlSkillExperts).set({ experts, revision: expectedRevision + 1 }).where(and(eq(mysqlSkillExperts.id, 1), eq(mysqlSkillExperts.revision, expectedRevision))); return result.affectedRows === 1;
    },
    async initializePluginMarket() {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantPluginMarket (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        type ENUM('skill', 'node', 'tool', 'ext') NOT NULL,
        identifier VARCHAR(128) NOT NULL,
        name VARCHAR(128) NOT NULL,
        version VARCHAR(64) NOT NULL,
        description TEXT NOT NULL,
        supplier VARCHAR(128) NOT NULL,
        tagsJson TEXT NOT NULL,
        fileName VARCHAR(255) NOT NULL,
        cosObjectKey VARCHAR(512) NOT NULL,
        coverObjectKey VARCHAR(512) NOT NULL DEFAULT '',
        demoVideoObjectKey VARCHAR(512) NOT NULL DEFAULT '',
        sha256 CHAR(64) NOT NULL,
        sizeBytes BIGINT NOT NULL,
        state ENUM('published', 'offline') NOT NULL DEFAULT 'published',
        downloadCount INT NOT NULL DEFAULT 0,
        createdBy VARCHAR(128) NOT NULL,
        createdAt BIGINT NOT NULL,
        updatedAt BIGINT NOT NULL,
        UNIQUE KEY multiTenantPluginMarketIdentity (type, identifier, version),
        KEY multiTenantPluginMarketStateTypeUpdated (state, type, updatedAt),
        CHECK (sizeBytes >= 0),
        CHECK (downloadCount >= 0)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC`);
    },
    async listPluginMarketItems(options) {
      const pattern = `%${(options.searchKeyword ?? "").replace(/[!%_]/g, "!$&")}%`;
      const condition = and(
        options.state === "all" ? undefined : eq(mysqlPluginMarket.state, options.state),
        options.type === "all" ? undefined : eq(mysqlPluginMarket.type, options.type),
        options.searchKeyword ? sql`(${mysqlPluginMarket.identifier} LIKE ${pattern} ESCAPE '!'
          OR ${mysqlPluginMarket.name} LIKE ${pattern} ESCAPE '!'
          OR ${mysqlPluginMarket.description} LIKE ${pattern} ESCAPE '!'
          OR ${mysqlPluginMarket.supplier} LIKE ${pattern} ESCAPE '!'
          OR ${mysqlPluginMarket.tagsJson} LIKE ${pattern} ESCAPE '!')` : undefined,
      );
      const [total] = await db.select({ value: count() }).from(mysqlPluginMarket).where(condition);
      const items = await db.select().from(mysqlPluginMarket).where(condition)
        .orderBy(desc(mysqlPluginMarket.updatedAt), desc(mysqlPluginMarket.id))
        .limit(options.limit).offset((options.page - 1) * options.limit);
      return { items, total: total!.value };
    },
    async getPluginMarketItemById(id) {
      return (await db.select().from(mysqlPluginMarket).where(eq(mysqlPluginMarket.id, id)).limit(1))[0];
    },
    async createPluginMarketItem(record) {
      try {
        const [inserted] = await db.insert(mysqlPluginMarket).values(record).$returningId();
        return (await db.select().from(mysqlPluginMarket).where(eq(mysqlPluginMarket.id, inserted!.id)).limit(1))[0]!;
      } catch (error) {
        if (errorCode(error) === "ER_DUP_ENTRY") {
          throw Object.assign(new Error("同一类型、标识和版本的插件已存在"), { status: 409 });
        }
        throw error;
      }
    },
    async updatePluginMarketItem(id, patch) {
      if (Object.keys(patch).length) {
        await db.update(mysqlPluginMarket).set(patch).where(eq(mysqlPluginMarket.id, id));
      }
      return (await db.select().from(mysqlPluginMarket).where(eq(mysqlPluginMarket.id, id)).limit(1))[0];
    },
    async incrementPluginMarketDownloadCount(id) {
      const [result] = await db.update(mysqlPluginMarket).set({
        downloadCount: sql`${mysqlPluginMarket.downloadCount} + 1`,
      }).where(eq(mysqlPluginMarket.id, id));
      return result.affectedRows === 1;
    },
    async getModelRouting() {
      try {
        const [routing] = await db.select({ configuration: mysqlModelRouting.configuration, revision: mysqlModelRouting.revision })
          .from(mysqlModelRouting).where(eq(mysqlModelRouting.id, 1)).limit(1);
        return routing;
      } catch (error) {
        const failure = error as { code?: string; cause?: { code?: string } };
        if ((failure.cause?.code ?? failure.code) === "ER_NO_SUCH_TABLE") return;
        throw error;
      }
    },
    async initializeModelRouting() {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantModelRouting (
        id INT PRIMARY KEY,
        configuration JSON NOT NULL,
        revision INT NOT NULL
      )`);
    },
    async writeModelRouting(configuration, expectedRevision) {
      if (expectedRevision === 0) {
        try {
          await db.insert(mysqlModelRouting).values({ id: 1, configuration, revision: 1 });
          return true;
        } catch (error) {
          const failure = error as { code?: string; cause?: { code?: string } };
          if ((failure.cause?.code ?? failure.code) === "ER_DUP_ENTRY") return false;
          throw error;
        }
      }
      const [result] = await db.update(mysqlModelRouting).set({ configuration, revision: expectedRevision + 1 })
        .where(and(eq(mysqlModelRouting.id, 1), eq(mysqlModelRouting.revision, expectedRevision)));
      return result.affectedRows === 1;
    },
    async getPointsConfig() {
      try {
        const [record] = await db.select({ config: mysqlPointsConfig.config, revision: mysqlPointsConfig.revision })
          .from(mysqlPointsConfig).where(eq(mysqlPointsConfig.id, 1)).limit(1);
        return record;
      } catch (error) {
        if (errorCode(error) === "ER_NO_SUCH_TABLE") return;
        throw error;
      }
    },
    async initializePointsConfig() {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantPointsConfig (
        id INT PRIMARY KEY,
        config JSON NOT NULL,
        revision INT NOT NULL
      )`);
    },
    async writePointsConfig(config, expectedRevision) {
      if (expectedRevision === 0) {
        try {
          await db.insert(mysqlPointsConfig).values({ id: 1, config, revision: 1 });
          return true;
        } catch (error) {
          if (errorCode(error) === "ER_DUP_ENTRY") return false;
          throw error;
        }
      }
      const [result] = await db.update(mysqlPointsConfig).set({ config, revision: expectedRevision + 1 })
        .where(and(eq(mysqlPointsConfig.id, 1), eq(mysqlPointsConfig.revision, expectedRevision)));
      return result.affectedRows === 1;
    },
    async initialize() {
      if (initialized) return;
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantAdmin (
        id INT PRIMARY KEY,
        userName VARCHAR(64) NOT NULL DEFAULT 'admin',
        passwordHash VARCHAR(255) NOT NULL,
        sessionHash VARCHAR(64),
        sessionExpiresAt BIGINT NOT NULL DEFAULT 0,
        failedAttempts INT NOT NULL DEFAULT 0,
        lockedUntil BIGINT NOT NULL DEFAULT 0
      )`);
      if (!(await columns()).some(column => column.columnName === "userName")) {
        try { await db.execute(sql`ALTER TABLE multiTenantAdmin ADD COLUMN userName VARCHAR(64) NOT NULL DEFAULT 'admin'`); }
        catch (error) {
          const failure = error as { code?: string; cause?: { code?: string } };
          if ((failure.cause?.code ?? failure.code) !== "ER_DUP_FIELDNAME") throw error;
          if (!(await columns()).some(column => column.columnName === "userName")) throw error;
        }
      }
      accountColumn = true;
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantUser (
        id VARCHAR(36) PRIMARY KEY,
        userName VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        userNameKey VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
        passwordHash VARCHAR(255) NOT NULL,
        failedAttempts INT NOT NULL DEFAULT 0,
        lockedUntil BIGINT NOT NULL DEFAULT 0,
        settings JSON,
        settingsRevision INT NOT NULL DEFAULT 0,
        disabled BOOLEAN NOT NULL DEFAULT FALSE,
        authVersion INT NOT NULL DEFAULT 0,
        createdAt BIGINT NOT NULL DEFAULT 0,
        lastLoginAt BIGINT NOT NULL DEFAULT 0
      )`);
      const userColumns = await columns("multiTenantUser");
      for (const [name, migration] of [
        ["settings", sql`ALTER TABLE multiTenantUser ADD COLUMN settings JSON`],
        ["settingsRevision", sql`ALTER TABLE multiTenantUser ADD COLUMN settingsRevision INT NOT NULL DEFAULT 0`],
        ["disabled", sql`ALTER TABLE multiTenantUser ADD COLUMN disabled BOOLEAN NOT NULL DEFAULT FALSE`],
        ["authVersion", sql`ALTER TABLE multiTenantUser ADD COLUMN authVersion INT NOT NULL DEFAULT 0`],
        ["createdAt", sql`ALTER TABLE multiTenantUser ADD COLUMN createdAt BIGINT NOT NULL DEFAULT 0`],
        ["lastLoginAt", sql`ALTER TABLE multiTenantUser ADD COLUMN lastLoginAt BIGINT NOT NULL DEFAULT 0`],
      ] as const) {
        if (userColumns.some(column => column.columnName === name)) continue;
        try { await db.execute(migration); }
        catch (error) {
          const failure = error as { code?: string; cause?: { code?: string } };
          if ((failure.cause?.code ?? failure.code) !== "ER_DUP_FIELDNAME"
            || !(await columns("multiTenantUser")).some(column => column.columnName === name)) throw error;
        }
      }
      await db.execute(sql`CREATE TABLE IF NOT EXISTS multiTenantWebSession (
        tokenHash VARCHAR(64) PRIMARY KEY,
        userId VARCHAR(36) NOT NULL,
        role ENUM('admin', 'user') NOT NULL,
        expiresAt BIGINT NOT NULL,
        authVersion INT NOT NULL DEFAULT 0
      )`);
      if (!(await columns("multiTenantWebSession")).some(column => column.columnName === "authVersion")) {
        try { await db.execute(sql`ALTER TABLE multiTenantWebSession ADD COLUMN authVersion INT NOT NULL DEFAULT 0`); }
        catch (error) {
          const failure = error as { code?: string; cause?: { code?: string } };
          if ((failure.cause?.code ?? failure.code) !== "ER_DUP_FIELDNAME"
            || !(await columns("multiTenantWebSession")).some(column => column.columnName === "authVersion")) throw error;
        }
      }
      initialized = true;
    },
    async getAdmin() {
      if (accountColumn === undefined) {
        const current = await columns();
        if (!current.length) return;
        accountColumn = current.some(column => column.columnName === "userName");
      }
      return (await db.select({ ...getTableColumns(mysqlAdmin), userName: accountColumn ? mysqlAdmin.userName : sql<string>`${"admin"}` })
        .from(mysqlAdmin).where(eq(mysqlAdmin.id, 1)).limit(1))[0];
    },
    async createAdmin(userName, passwordHash) {
      await db.insert(mysqlAdmin).values({ id: 1, userName, passwordHash });
    },
    async updateAdmin(values) {
      await db.update(mysqlAdmin).set(values).where(eq(mysqlAdmin.id, 1));
    },
    async getUser(userNameKey) {
      return (await db.select().from(mysqlUser).where(eq(mysqlUser.userNameKey, userNameKey)).limit(1))[0];
    },
    async getUserById(id) {
      return (await db.select().from(mysqlUser).where(eq(mysqlUser.id, id)).limit(1))[0];
    },
    async getUsersByIds(ids) {
      return ids.length
        ? db.select({ id: mysqlUser.id, userName: mysqlUser.userName }).from(mysqlUser).where(inArray(mysqlUser.id, ids))
        : [];
    },
    async createUser(user) {
      await db.insert(mysqlUser).values({ ...user, settings: {}, settingsRevision: 0 });
    },
    async updateUser(id, values, expectedAuthVersion) {
      await db.update(mysqlUser).set(values).where(and(eq(mysqlUser.id, id),
        expectedAuthVersion === undefined ? undefined : eq(mysqlUser.authVersion, expectedAuthVersion)));
    },
    async completeUserLogin(id, expectedAuthVersion, at) {
      const [result] = await db.update(mysqlUser).set({ failedAttempts: 0, lockedUntil: 0, lastLoginAt: at })
        .where(and(eq(mysqlUser.id, id), eq(mysqlUser.disabled, false), eq(mysqlUser.authVersion, expectedAuthVersion)));
      return result.affectedRows === 1;
    },
    async listUsers(options) {
      const pattern = `%${options.search.replace(/[!%_]/g, "!$&")}%`;
      const condition = and(options.search ? sql`${mysqlUser.userNameKey} LIKE ${pattern} ESCAPE '!'` : undefined,
        options.status === "all" ? undefined : eq(mysqlUser.disabled, options.status === "disabled"));
      const [total] = await db.select({ value: count() }).from(mysqlUser).where(condition);
      const items = await db.select({ id: mysqlUser.id, userName: mysqlUser.userName, disabled: mysqlUser.disabled,
        createdAt: mysqlUser.createdAt, lastLoginAt: mysqlUser.lastLoginAt }).from(mysqlUser).where(condition)
        .orderBy(desc(mysqlUser.createdAt), asc(mysqlUser.userNameKey)).limit(options.pageSize).offset((options.page - 1) * options.pageSize);
      return { items, total: total!.value };
    },
    async setUserDisabled(id, disabled) {
      const [result] = await db.update(mysqlUser).set({ disabled, authVersion: sql`${mysqlUser.authVersion} + 1` }).where(eq(mysqlUser.id, id));
      return result.affectedRows === 1;
    },
    async resetUserPassword(id, passwordHash) {
      const [result] = await db.update(mysqlUser).set({ passwordHash, failedAttempts: 0, lockedUntil: 0, authVersion: sql`${mysqlUser.authVersion} + 1` })
        .where(eq(mysqlUser.id, id));
      return result.affectedRows === 1;
    },
    async createWebSession(session) {
      await db.insert(mysqlWebSession).values(session);
    },
    async getWebSession(tokenHash) {
      try { return (await db.select().from(mysqlWebSession).where(eq(mysqlWebSession.tokenHash, tokenHash)).limit(1))[0]; }
      catch (error) {
        const failure = error as { code?: string; cause?: { code?: string } };
        if ((failure.cause?.code ?? failure.code) === "ER_NO_SUCH_TABLE") return;
        throw error;
      }
    },
    async expireWebSession(tokenHash) {
      await db.update(mysqlWebSession).set({ expiresAt: 0 }).where(eq(mysqlWebSession.tokenHash, tokenHash));
    },
    async writeUserSettings(userId, settings, expectedRevision) {
      const [result] = await db.update(mysqlUser).set({ settings, settingsRevision: expectedRevision + 1 })
        .where(and(eq(mysqlUser.id, userId), eq(mysqlUser.settingsRevision, expectedRevision)));
      return result.affectedRows === 1;
    },
  };
}
