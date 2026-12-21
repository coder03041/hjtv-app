import { createHash } from "node:crypto";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { lstat, mkdir, open, readFile, realpath, writeAtomic } from "@toonflow/file";
import { z } from "zod";
import type {
  AdminDatabase as BaseAdminDatabase, DataSourceStatus, QueryBillingLedgerOptions as BaseQueryBillingLedgerOptions,
} from "./schema";

export type QueryBillingLedgerOptions = BaseQueryBillingLedgerOptions & {
  participantUserId?: string;
  projectName?: string;
};

type RedeemCodeAtomicallyParams = Parameters<BaseAdminDatabase["redeemCodeAtomically"]>[0] & {
  walletUserId?: string;
};

export type AdminDatabase = Omit<BaseAdminDatabase, "redeemCodeAtomically" | "queryBillingLedger"> & {
  redeemCodeAtomically(params: RedeemCodeAtomicallyParams): ReturnType<BaseAdminDatabase["redeemCodeAtomically"]>;
  queryBillingLedger(options: QueryBillingLedgerOptions): ReturnType<BaseAdminDatabase["queryBillingLedger"]>;
};

export type {
  AdminRecord, AdminUpdate, UserRecord, UserUpdate, WebSessionRecord, ManagedUser, ListUserOptions,
  SourceMappingRecord, ModelRoutingRecord, SkillExpertsRecord, PointsConfigRecord, WalletRecord, BillingRecord,
  RedemptionCodeStatus, RedemptionCodeRecord, ListRedemptionCodeOptions, RedeemCodeResult, AuditLogRecord,
  ListAuditLogOptions, BillingAnalyticsRows, DataSourceStatus,
  OrganizationRecord, OrgMemberRecord, ListOrganizationOptions, ReserveOrgWalletResult,
  PluginMarketItem, PluginMarketType, PluginMarketState, ListPluginMarketItemsOptions,
  CreatePluginMarketItem, UpdatePluginMarketItem,
} from "./schema";

export const dataSourceSchema = z.discriminatedUnion("provider", [
  z.strictObject({ provider: z.literal("sqlite"), sqlite: z.strictObject({ file: z.string().min(1).max(255).regex(/^[^\\/:*?"<>|\u0000-\u001f]+$/) }) }),
  z.strictObject({ provider: z.literal("mysql"), mysql: z.strictObject({
    host: z.string().min(1).max(255), port: z.number().int().min(1).max(65535).default(3306),
    database: z.string().min(1).max(255), user: z.string().min(1).max(255), password: z.string().max(4096),
    ssl: z.strictObject({ ca: z.string().min(1).max(65536).optional() }).optional(),
  }) }),
]);
export type DataSource = z.infer<typeof dataSourceSchema>;

type DatabaseCacheEntry = {
  cacheKey: string;
  opening: Promise<AdminDatabase | undefined>;
  database?: AdminDatabase;
};

const databaseCache = new Map<string, DatabaseCacheEntry>();
const databaseQueues = new Map<string, Promise<void>>();

function unconfiguredStatus(invalid = false): DataSourceStatus {
  return { configured: false, provider: null, target: "", secretRequired: false, secretConfigured: false, ...(invalid ? { invalid: true } : {}) };
}

function isValidBase64Secret(value: string | undefined) {
  const secret = value?.trim();
  if (!secret || !/^[A-Za-z0-9+/]{43}=$/.test(secret)) return false;
  const key = Buffer.from(secret, "base64");
  return key.length === 32 && key.toString("base64") === secret;
}

async function readConfig(directory: string, configPath: string, create: boolean) {
  if (create) await mkdir(directory, { recursive: true, mode: 0o700 });
  const directoryInfo = await lstat(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!directoryInfo) return;
  if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink()) throw new Error("多租户数据目录必须是普通目录");
  if (create) {
    try {
      await writeAtomic(configPath, JSON.stringify({ provider: "sqlite", sqlite: { file: "multiTenant.sqlite" } }, null, 2), { exclusive: true, mode: 0o600 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  const info = await lstat(configPath).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!info) return;
  if (!info.isFile() || info.isSymbolicLink() || info.size > 65536) throw new Error("多租户数据源配置文件无效");
  let configText: string;
  try {
    configText = await readFile(configPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  try {
    return {
      config: dataSourceSchema.parse(JSON.parse(configText)),
      cacheKey: createHash("sha256").update(configText).digest("hex"),
    };
  } catch {
    throw new Error("多租户数据源配置无效，请检查配置文件");
  }
}

async function connect(directory: string, config: DataSource, create: boolean) {
  if (config.provider === "mysql") {
    const { connectMysql } = await import("./mysql");
    return connectMysql(config.mysql);
  }
  const file = resolve(directory, config.sqlite.file);
  const path = relative(directory, file);
  if (!path || isAbsolute(config.sqlite.file) || path === ".." || path.startsWith("../") || path.startsWith("..\\") || isAbsolute(path)) {
    throw new Error("SQLite 数据库必须位于多租户数据目录内");
  }
  if (await realpath(dirname(file)) !== await realpath(directory)) throw new Error("SQLite 数据库必须位于多租户数据目录内");
  if (create) {
    try { await (await open(file, "wx", 0o600)).close(); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  }
  const fileInfo = await lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!fileInfo) return;
  if (!fileInfo.isFile() || fileInfo.isSymbolicLink()) throw new Error("SQLite 数据库必须是普通文件");
  const { connectSqlite } = await import("./sqlite");
  return connectSqlite(file);
}

async function closeDatabase(entry: DatabaseCacheEntry | undefined) {
  if (!entry) return;
  const database = entry.database ?? await entry.opening.catch(() => undefined);
  if (!database) return;
  await database.close().catch(() => {});
}

async function closeCachedDatabase(configPath: string) {
  const current = databaseCache.get(configPath);
  if (!current) return;
  databaseCache.delete(configPath);
  await closeDatabase(current);
}

export async function closeCachedDatabases(): Promise<void> {
  await Promise.allSettled([...databaseQueues.values()]);
  const entries = [...databaseCache.values()];
  databaseCache.clear();
  await Promise.allSettled(entries.map(closeDatabase));
}

export async function openDatabase(dataDirectory: string, create = false): Promise<AdminDatabase | undefined> {
  const directory = resolve(dataDirectory, "multiTenant");
  const configPath = resolve(directory, "dataSource.json");
  const initial = await readConfig(directory, configPath, create);
  if (initial) {
    const cached = databaseCache.get(configPath);
    if (cached?.cacheKey === initial.cacheKey) return cached.opening;
  }

  const previous = databaseQueues.get(configPath) ?? Promise.resolve();
  const turn = Promise.withResolvers<void>();
  const tail = previous.then(() => turn.promise);
  databaseQueues.set(configPath, tail);
  await previous;
  try {
    const snapshot = await readConfig(directory, configPath, create);
    if (!snapshot) {
      await closeCachedDatabase(configPath);
      return;
    }
    const { config, cacheKey } = snapshot;
    const current = databaseCache.get(configPath);
    if (current?.cacheKey === cacheKey) return current.opening;
    await closeCachedDatabase(configPath);
    const opening = connect(directory, config, create);
    const entry: DatabaseCacheEntry = { cacheKey, opening };
    databaseCache.set(configPath, entry);
    try {
      const database = await opening;
      if (!database) {
        if (databaseCache.get(configPath) === entry) databaseCache.delete(configPath);
        return;
      }
      entry.database = database;
      return database;
    } catch (error) {
      if (databaseCache.get(configPath) === entry) databaseCache.delete(configPath);
      throw error;
    }
  } finally {
    turn.resolve();
    if (databaseQueues.get(configPath) === tail) databaseQueues.delete(configPath);
  }
}

export async function readDataSourceStatus(dataDirectory: string): Promise<DataSourceStatus> {
  const directory = resolve(dataDirectory, "multiTenant");
  const configPath = resolve(directory, "dataSource.json");
  let configText: string;
  try {
    const info = await lstat(configPath);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 65536) return unconfiguredStatus(true);
    configText = await readFile(configPath, "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? unconfiguredStatus() : unconfiguredStatus(true);
  }
  let config: DataSource;
  try {
    config = dataSourceSchema.parse(JSON.parse(configText));
  } catch {
    return unconfiguredStatus(true);
  }
  if (config.provider === "sqlite") {
    return { configured: true, provider: "sqlite", target: config.sqlite.file, secretRequired: false, secretConfigured: true };
  }
  return {
    configured: true,
    provider: "mysql",
    target: `${config.mysql.host}:${config.mysql.port} / ${config.mysql.database}`,
    secretRequired: true,
    secretConfigured: isValidBase64Secret(process.env.TOONFLOW_MULTI_TENANT_SECRET),
  };
}
