import { dirname, resolve } from "node:path";
import { closeCachedDatabases, openDatabase, readDataSourceStatus } from "@toonflow/multi-tenant-db";
import { getAppEnv, getAppEnvLabel, getChannelMode, loadRuntimeEnv } from "@/lib/runtimeEnv";
import { createApp } from "./app";
import config from "../../../electrobun.config";

const startTime = Date.now();
const databasePingTimeout = 2000;
// 源码位于 apps/server/src，生产构建位于 build/server，均从文件位置定位根目录。
const fromSource = import.meta.path.endsWith(".ts");
const appDirectory = resolve(import.meta.dirname, fromSource ? "../../.." : "../..");
const appEnv = loadRuntimeEnv(appDirectory);
const realPort = Number(process.env.TOONFLOW_SERVER_PORT || 3000);
if (!Number.isInteger(realPort) || realPort < 1 || realPort > 65535) throw new Error("TOONFLOW_SERVER_PORT 必须是 1–65535 之间的整数");
const dataDirectory = process.env.TOONFLOW_DATA_DIR ?? resolve(appDirectory, "data");
const app = await createApp({
  webRoot: resolve(appDirectory, "build/web"),
  appVersion: config.app.version,
  dataDirectory,
  toolsRoot: resolve(appDirectory, "build/tools"),
  nodesRoot: resolve(appDirectory, "build/nodes"),
  extRoot: resolve(appDirectory, "build/ext"),
  // ACT: 暂不安装内置团队，随团队打包一同恢复。
  // agentsRoot: resolve(appDirectory, "build/agents"),
  skillsRoot: resolve(appDirectory, fromSource ? "packages/skills" : "build/skills"),
  // ACT: 构建产物按应用版本同步内置插件，补齐旧数据目录缺少的新内置工具；同版本重复构建不会再次同步，需要时改用构建哈希。
  pluginRevision: fromSource ? undefined : config.app.version,
});
const { initializeMcpRuntime } = await import("./utils/mcp/runtime");
const { startAutomations, stopAutomations } = await import("./agent/runtime/automations");
const { startMobileLinkRuntime } = await import("./utils/mobileLink");
const { bootstrapMultiTenantFromEnv, isEnabled, startMultiTenantRuntime, stopMultiTenantRuntime } = await import("./utils/multiTenant");
const conf = (await import("./utils/conf")).default;
await bootstrapMultiTenantFromEnv(app);
await startMultiTenantRuntime(app);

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

async function printOperationsSummary() {
  const dataDirectory = dirname(conf.path);
  const dataSource = await readDataSourceStatus(dataDirectory);
  const mode = isEnabled() ? "多租户已开启，创作入口端口：10888" : "独立模式";
  const source = dataSource.invalid ? "配置损坏"
    : !dataSource.configured ? "未配置"
      : dataSource.provider === "mysql" ? "MySQL（目标已脱敏）" : "SQLite";
  const probe = dataSource.configured && !dataSource.invalid
    ? await pingDatabase(dataDirectory) ? "正常" : "不可用"
    : "未执行";
  const currentEnv = getAppEnv();
  const channelText = getChannelMode() === "remote" ? "远端渠道（HJTV_API_BASE_URL / 正式默认）" : "本机调试模式（不请求未上线公网渠道）";
  console.log(`[运维自检] 运行环境：${currentEnv}（${getAppEnvLabel(currentEnv)}）；渠道模式：${channelText}`);
  console.log(`[运维自检] 运行模式：${mode}`);
  console.log(`[运维自检] 数据源：${source}；探活：${probe}`);
  if (dataSource.provider === "mysql" && !dataSource.secretConfigured) {
    console.warn("[安全告警] MySQL 数据源未配置合法的 TOONFLOW_MULTI_TENANT_SECRET；请执行 openssl rand -base64 32 生成 32 字节 Base64 密钥，并在所有实例中使用同一值。");
  }
}

const server = app.listen(realPort, async (error?: Error) => {
  if (error) throw error;
  await initializeMcpRuntime(app, `http://127.0.0.1:${realPort}`, resolve(appDirectory, fromSource ? "packages/mcp/src/stdio.ts" : "build/mcp/stdio.js"));
  await startMobileLinkRuntime(app).catch(error => console.error("设备互联启动失败：", error));
  startAutomations();
  console.log(`[服务启动成功]: http://localhost:${realPort}（环境：${appEnv}）`);
  console.log(`[启动耗时]: ${(Date.now() - startTime).toFixed(2)}ms`);
  await printOperationsSummary().catch(() => console.warn("[运维自检] 数据源状态读取失败"));
});

let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  const fallback = setTimeout(() => {
    console.error("[优雅停机] 超过 8 秒，强制退出");
    process.exit(0);
  }, 8000);
  fallback.unref();

  await stopMultiTenantRuntime(app).catch(error => console.error("[优雅停机] 停止多租户运行时失败", error));
  await new Promise<void>(resolve => server.close(() => resolve()));
  await stopAutomations().catch(error => console.error("[优雅停机] 停止自动化任务失败", error));
  await closeCachedDatabases().catch(error => console.error("[优雅停机] 关闭数据源连接失败", error));
  clearTimeout(fallback);
  process.exit(0);
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
