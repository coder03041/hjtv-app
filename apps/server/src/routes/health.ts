import { dirname } from "node:path";
import { Router } from "express";
import { openDatabase, readDataSourceStatus } from "@toonflow/multi-tenant-db";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { getAppEnv, getChannelMode } from "@/lib/runtimeEnv";

const router = Router();
const databasePingTimeout = 2000;
const healthCacheTtlMs = 3000;

type DatabaseHealth = "ok" | "unconfigured" | "unavailable";
type CachedProbe = { dataDirectory: string; expiresAt: number; database: DatabaseHealth; secretReady: boolean };
let cachedProbe: CachedProbe | undefined;

async function pingDatabase(dataDirectory: string) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const database = await openDatabase(dataDirectory, false);
    if (!database) return false;
    return await Promise.race([
      database.ping().catch(() => false),
      new Promise<false>(resolve => {
        timeout = setTimeout(() => resolve(false), databasePingTimeout);
      }),
    ]);
  } catch {
    return false;
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

export default router.get("/", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  const dataDirectory = dirname(u.conf.path);
  const now = Date.now();
  let database: DatabaseHealth;
  let secretReady: boolean;
  // ACT: 对匿名健康探活做 3 秒进程内缓存，防止高频 LB 探针压垮远端数据库。
  if (cachedProbe && cachedProbe.dataDirectory === dataDirectory && cachedProbe.expiresAt > now) {
    database = cachedProbe.database;
    secretReady = cachedProbe.secretReady;
  } else {
    const dataSource = await readDataSourceStatus(dataDirectory);
    if (dataSource.invalid) database = "unavailable";
    else if (!dataSource.configured) database = "unconfigured";
    else database = await pingDatabase(dataDirectory) ? "ok" : "unavailable";
    secretReady = !dataSource.secretRequired || dataSource.secretConfigured;
    cachedProbe = { dataDirectory, expiresAt: now + healthCacheTtlMs, database, secretReady };
  }

  const payload = {
    status: database === "unavailable" ? "degraded" as const : "ok" as const,
    uptimeSec: Math.floor(process.uptime()),
    appEnv: getAppEnv(),
    channelMode: getChannelMode(),
    multiTenantEnabled: u.multiTenant.isEnabled(),
    database,
    secretReady,
  };
  if (database === "unavailable") return res.status(503).json(error("数据源不可用", payload, 503));
  res.status(200).json(success(payload));
});
