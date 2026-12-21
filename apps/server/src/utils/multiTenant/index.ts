import { dirname } from "node:path";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Application, Request, Response } from "express";
import { createMultiTenant } from "@toonflow/multi-tenant-auth";
import type { AuthIdentity, ListUserOptions, ManagedUser } from "@toonflow/multi-tenant-auth";
import { createSourceMapping } from "@toonflow/multi-tenant-source-mapping";
import { createSkillExperts } from "@toonflow/multi-tenant-experts";
import type { SkillExpert } from "@toonflow/multi-tenant-experts";
import type { SourceMapping } from "@toonflow/multi-tenant-source-mapping/config";
import { openDatabase, readDataSourceStatus } from "@toonflow/multi-tenant-db";
import conf from "@/utils/conf";
import { assertAppRequest } from "@/utils/mcp/control";
import { isMobileLinkRequest } from "@/utils/mobileLink";
import { changeMultiTenantEnabled, requestIdentity } from "./runtime";
import { creationPort, isEnabled } from "./mode";
import { modelGateway } from "./gateway";
import { billingAccess, multiTenantBilling } from "./billing";
import { assertUserRequest } from "./requestGuard";

export { startMultiTenantRuntime, stopMultiTenantRuntime } from "./runtime";
export { creationPort, isEnabled } from "./mode";
export { requestIdentity } from "./runtime";
export { currentIdentity } from "./context";
export { modelGateway, requireDirectModelAccess } from "./gateway";
export { userSettings } from "./settings";
export {
  getModelRouting, getAvailableModels, saveModelRouting, configureModelCloud, getModelProviders, saveModelProviders,
  inspectModelProvider, getUserBilling, creditUserBalance, releaseUserReservation, readOwnBalance, getPointsConfig,
  savePointsConfig, purchaseUserPoints, createRedemptionCodes, listRedemptionCodes, revokeRedemptionCodes, redeemUserCode,
  getCommercialOverview, getUserProjectCost, queryAdminLedger, exportAdminLedgerCsv, listAudits, listOrganizations, createOrganization,
  updateOrganization, getOrganizationDetail, saveOrgMember, removeOrgMember, purchaseOrgPoints, releaseOrgReservation,
  requireOrgAdmin, getOrgAdminOverview, getOrgMembers, createOrgMember, saveOrgMemberAsAdmin, removeOrgMemberAsAdmin,
  resetOrgMemberPassword, redeemOrgCode, queryOrgLedger, exportOrgLedgerCsv, getUserLedger, leaveOrganization,
} from "./management";

const control = createMultiTenant(dirname(conf.path));
const sourceMapping = createSourceMapping(dirname(conf.path));
const skillExperts = createSkillExperts(dirname(conf.path));
let setupQueue = Promise.resolve();
const hostClients = new WeakMap<Application, { secretHash: string; token: string }>();
const userSessionCookie = "toonflowUserSession";
const legacyUserSessionCookie = "toonflowWebSession";

export function readCreationPublicUrl() {
  const value = process.env.TOONFLOW_CREATION_PUBLIC_URL?.trim() ?? "";
  if (!value || !URL.canParse(value)) return "";
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    return url.origin;
  } catch {
    return "";
  }
}

function digest(value: string) { return createHash("sha256").update(value).digest("hex"); }
function sameSecret(value: string, hash: string) {
  const actual = Buffer.from(digest(value), "hex");
  const expected = Buffer.from(hash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
function cookie(req: Request, name: string) {
  const values = (req.get("cookie") ?? "").split(";").map(value => value.trim()).filter(value => value.startsWith(`${name}=`));
  return values.length === 1 ? values[0]!.slice(name.length + 1) : "";
}
function cookieOptions(req: Request, path: string) {
  return { httpOnly: true, sameSite: "strict" as const, secure: req.secure || (req.get("origin") ?? req.get("referer"))?.startsWith("https://") === true, path };
}
function setUserSessionCookie(req: Request, res: Response, token: string) {
  res.cookie(userSessionCookie, token, { ...cookieOptions(req, "/"), maxAge: 8 * 60 * 60 * 1000 });
  res.clearCookie(legacyUserSessionCookie, cookieOptions(req, "/"));
}
function assertControlRequest(req: Request) {
  if (req.res?.locals.multiTenantWeb) throw Object.assign(new Error("创作入口不能访问主机管理接口"), { status: 403 });
  assertAppRequest(req);
}

async function accessControl<T>(operation: () => Promise<T>) {
  try { return await operation(); }
  catch (cause) {
    if (cause instanceof z.ZodError) throw cause;
    const failure = (cause && typeof cause === "object" ? cause : {}) as { status?: number; code?: unknown; cause?: { code?: unknown } };
    if (failure.status && failure.status >= 400 && failure.status <= 599) throw cause;
    const code = failure.cause?.code ?? failure.code;
    // ORM 异常可能携带 SQL 参数或连接凭据；只保留诊断码，不向响应及统一错误日志传递原异常。
    throw Object.assign(new Error("多租户数据源访问失败，请检查配置与数据库状态"), {
      status: 503, ...(typeof code === "string" && /^[a-zA-Z0-9_]{1,64}$/.test(code) ? { code } : {}),
    });
  }
}

export function canSetup(req: Request) {
  return !req.res?.locals.multiTenantWeb && !isMobileLinkRequest(req)
    && req.get("x-toonflow-local-client") !== "0"
    && !req.get("forwarded") && !req.get("x-forwarded-for") && !req.get("x-real-ip")
    && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "")
    && ["localhost", "127.0.0.1", "[::1]"].includes(req.hostname);
}

export function registerHostClient(app: Application, secret: string) {
  if (secret.length < 32 || secret.length > 256) throw new Error("主机身份凭据无效");
  hostClients.set(app, { secretHash: digest(secret), token: randomBytes(32).toString("hex") });
}

export function authenticateHost(req: Request) {
  const host = hostClients.get(req.app);
  const token = cookie(req, "toonflowHostSession");
  return !!host && canSetup(req) && /^[a-f0-9]{64}$/.test(token) && sameSecret(token, digest(host.token));
}

export function hostSession(req: Request, res: Response) {
  assertControlRequest(req);
  const host = hostClients.get(req.app);
  const secret = req.get("x-toonflow-host-token") ?? "";
  if (!host || !canSetup(req) || secret.length < 32 || secret.length > 256 || !sameSecret(secret, host.secretHash)) {
    throw Object.assign(new Error("主机身份验证失败"), { status: 403 });
  }
  res.cookie("toonflowHostSession", host.token, cookieOptions(req, "/"));
  return { authenticated: true };
}

export async function status(req: Request) {
  assertControlRequest(req);
  return { configured: await accessControl(() => control.isConfigured()), enabled: isEnabled(), canSetup: canSetup(req) };
}

export function setup(req: Request, userName: string, password: string, enabled: boolean) {
  assertControlRequest(req);
  if (!canSetup(req)) throw Object.assign(new Error("请在宿主本机页面首次设置超级管理员账号和密码"), { status: 403 });
  const saving = setupQueue.then(async () => {
    await accessControl(() => control.setup(userName, password));
    await changeMultiTenantEnabled(req.app, enabled, () => conf.set("settings.multiTenantEnabled", enabled), req.res);
    return { configured: true, enabled: isEnabled() };
  });
  setupQueue = saving.then(() => {}, () => {});
  return saving;
}

export async function login(req: Request, res: Response, userName: string, password: string) {
  assertControlRequest(req);
  const token = await accessControl(() => control.login(userName, password));
  res.cookie("toonflowAdminSession", token, cookieOptions(req, "/api/multiTenant"));
  return { token, enabled: isEnabled() };
}

export async function authorize(req: Request): Promise<AuthIdentity> {
  assertControlRequest(req);
  if (authenticateHost(req)) {
    const identity = await accessControl(() => control.getAdminIdentity());
    if (!identity) throw Object.assign(new Error("请先登录 hjtv"), { status: 401 });
    return identity;
  }
  const value = req.get("authorization") ?? "";
  await accessControl(() => control.authorize(value.startsWith("Bearer ") ? value.slice(7) : cookie(req, "toonflowAdminSession")));
  const identity = await accessControl(() => control.getAdminIdentity());
  if (!identity) throw Object.assign(new Error("请先登录 hjtv"), { status: 401 });
  return identity;
}

export async function logout(req: Request, res: Response) {
  assertControlRequest(req);
  const value = req.get("authorization") ?? "";
  await accessControl(() => control.logout(value.startsWith("Bearer ") ? value.slice(7) : cookie(req, "toonflowAdminSession")));
  const host = hostClients.get(req.app);
  if (authenticateHost(req) && host) host.token = randomBytes(32).toString("hex");
  res.clearCookie("toonflowAdminSession", cookieOptions(req, "/api/multiTenant"));
  res.clearCookie("toonflowHostSession", cookieOptions(req, "/"));
  return { enabled: isEnabled() };
}

export async function authenticateWeb(req: Request): Promise<AuthIdentity | null> {
  if (!isEnabled()) return null;
  const token = cookie(req, userSessionCookie) || cookie(req, legacyUserSessionCookie);
  return accessControl(() => control.authenticateWeb(token));
}

export async function userSession(req: Request) {
  const publicWeb = req.res?.locals.multiTenantWeb === true;
  if (publicWeb) assertUserRequest(req);
  else assertControlRequest(req);
  const host = !publicWeb && authenticateHost(req);
  let user: AuthIdentity | null = null;
  if (publicWeb) user = await authenticateWeb(req);
  else if (host) user = await accessControl(() => control.getAdminIdentity());
  else {
    try {
      await authorize(req);
      user = await accessControl(() => control.getAdminIdentity());
    } catch (error) {
      if ((error as { status?: number }).status !== 401) throw error;
    }
  }
  let sessionUser: (AuthIdentity & {
    organization?: { orgId: string; name: string; code: string; role: "owner" | "admin" | "member"; disabled: boolean } | null;
  }) | null = user;
  if (user?.role === "user") {
    const access = await billingAccess(() => multiTenantBilling.getOrganizationAccess(user.id)).catch(() => null);
    sessionUser = {
      ...user,
      organization: access ? {
        orgId: access.organization.id,
        name: access.organization.name,
        code: access.organization.code,
        role: access.member.role,
        disabled: access.organization.disabled,
      } : null,
    };
  }
  return {
    user: sessionUser, publicWeb, enabled: isEnabled(), host,
    creationPort: creationPort, creationPublicUrl: readCreationPublicUrl(),
    registrationEnabled: await accessControl(() => control.getRegistrationEnabled()),
  };
}

export async function registerUser(req: Request, res: Response, userName: string, password: string) {
  assertUserRequest(req);
  const result = await accessControl(() => control.register(userName, password));
  try {
    await modelGateway.grantWelcomePoints(result.user.id);
  } catch (error) {
    console.warn("新用户体验积分赠送失败", error);
  }
  setUserSessionCookie(req, res, result.token);
  return { user: result.user };
}

export async function loginUser(req: Request, res: Response, userName: string, password: string) {
  assertUserRequest(req);
  const result = await accessControl(() => control.loginWeb(userName, password));
  setUserSessionCookie(req, res, result.token);
  try {
    const user = await findManagedUserByName(result.user.userName);
    if (user?.id === result.user.id && user.createdAt > 0 && user.createdAt >= Date.now() - 24 * 60 * 60 * 1000) {
      await modelGateway.grantWelcomePoints(user.id);
    }
  } catch (error) {
    console.warn("新用户登录积分补偿失败", error);
  }
  return { user: result.user };
}

export async function loginHostWeb(req: Request, res: Response) {
  assertUserRequest(req);
  const host = hostClients.get(req.app);
  const secret = req.get("x-toonflow-host-token") ?? "";
  if (!req.res?.locals.multiTenantWeb || !host || secret.length < 32 || secret.length > 256 || !sameSecret(secret, host.secretHash)) {
    throw Object.assign(new Error("主机身份验证失败"), { status: 403 });
  }
  const result = await accessControl(() => control.loginHostWeb());
  setUserSessionCookie(req, res, result.token);
  return { user: result.user };
}

export async function logoutUser(req: Request, res: Response) {
  assertUserRequest(req);
  const token = cookie(req, userSessionCookie) || cookie(req, legacyUserSessionCookie);
  await accessControl(() => control.logoutWeb(token));
  res.clearCookie(userSessionCookie, cookieOptions(req, "/"));
  res.clearCookie(legacyUserSessionCookie, cookieOptions(req, "/"));
  return { user: null };
}

export async function changeUserPassword(req: Request, res: Response, currentPassword: string, newPassword: string) {
  assertUserRequest(req);
  const user = requestIdentity(req);
  if (!user || user.role !== "user") throw Object.assign(new Error("只有普通账号可以修改密码"), { status: 403 });
  const result = await accessControl(() => control.changeUserPassword(user.id, currentPassword, newPassword));
  setUserSessionCookie(req, res, result.token);
  return { updated: true as const };
}

export async function readUserSettings(userId: string) {
  return accessControl(() => control.readUserSettings(userId));
}

export async function writeUserSettings(userId: string, settings: Record<string, unknown>, expectedRevision: number) {
  return accessControl(() => control.writeUserSettings(userId, settings, expectedRevision));
}

export async function listUsers(req: Request, query: ListUserOptions) {
  await authorize(req);
  return accessControl(() => control.listUsers(query));
}

export async function createUser(req: Request, userName: string, password: string) {
  const actor = await authorize(req);
  const user = await createManagedAccount(userName, password);
  await modelGateway.recordAudit({
    actorId: actor.id, action: "user.create", targetType: "user", targetId: user.id,
    summary: `新增普通账号 ${user.userName}`, details: { userName: user.userName },
  });
  return user;
}

export async function setUserDisabled(req: Request, id: string, disabled: boolean) {
  const actor = await authorize(req);
  await accessControl(() => control.setUserDisabled(id, disabled));
  await modelGateway.recordAudit({
    actorId: actor.id, action: disabled ? "user.disabled" : "user.enabled", targetType: "user", targetId: id,
    summary: disabled ? "禁用普通账号" : "启用普通账号", details: { disabled },
  });
}

export async function resetUserPassword(req: Request, id: string, password: string) {
  const actor = await authorize(req);
  await resetManagedUserPassword(id, password);
  await modelGateway.recordAudit({
    actorId: actor.id, action: "user.resetPassword", targetType: "user", targetId: id,
    summary: "重置普通账号密码", details: {},
  });
}

export function createManagedAccount(userName: string, password: string): Promise<ManagedUser> {
  return accessControl(() => control.createUser(userName, password));
}

export function findManagedUserByName(userName: string): Promise<ManagedUser | undefined> {
  return accessControl(() => control.findManagedUserByName(userName));
}

export function getManagedUser(id: string): Promise<ManagedUser | undefined> {
  return accessControl(() => control.getManagedUser(id));
}

export async function resetManagedUserPassword(id: string, password: string) {
  await accessControl(() => control.resetUserPassword(id, password));
}

export async function bootstrapMultiTenantFromEnv(app: Application) {
  void app;
  const userName = process.env.TOONFLOW_INITIAL_ADMIN_USER?.trim() ?? "";
  const password = process.env.TOONFLOW_INITIAL_ADMIN_PASSWORD ?? "";
  if (!userName || !password) return;
  try {
    if (await accessControl(() => control.isConfigured())) {
      console.info("检测到已存在超级管理员，跳过环境变量初始引导");
      return;
    }
    await accessControl(() => control.setup(userName, password));
    const autoEnable = ["1", "true"].includes((process.env.TOONFLOW_AUTO_ENABLE_MULTI_TENANT ?? "").trim().toLowerCase());
    if (autoEnable && !isEnabled()) conf.set("settings.multiTenantEnabled", true);
    console.info("环境变量初始超级管理员引导完成");
  } catch (error) {
    if ((error as { status?: number }).status === 409 && await accessControl(() => control.isConfigured()).catch(() => false)) {
      console.info("检测到已存在超级管理员，跳过环境变量初始引导");
      return;
    }
    console.warn("环境变量初始超级管理员引导失败，请检查账号格式、密码长度与数据源状态");
  }
}

async function pingDataSource(directory: string) {
  const database = await openDatabase(directory, false);
  if (!database) return false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      database.ping(),
      new Promise<false>(resolve => {
        timeout = setTimeout(() => resolve(false), 2500);
      }),
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

export async function state(req: Request) {
  await authorize(req);
  const directory = dirname(conf.path);
  const ds = await readDataSourceStatus(directory);
  const connected = ds.configured
    ? await accessControl(() => pingDataSource(directory)).catch(() => false)
    : false;
  const value = conf.get("settings", {}).ui;
  const ui = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    enabled: isEnabled(),
    registrationEnabled: await accessControl(() => control.getRegistrationEnabled()),
    user: await accessControl(() => control.getAdminIdentity()),
    creationPort: creationPort,
    creationPublicUrl: readCreationPublicUrl(),
    ui: Object.fromEntries(["theme", "language", "primaryColor", "fontScale", "radius"]
      .filter(key => Object.hasOwn(ui, key)).map(key => [key, ui[key]])),
    dataSource: { ...ds, connected },
  };
}

export async function setEnabled(req: Request, enabled: boolean) {
  const actor = await authorize(req);
  await changeMultiTenantEnabled(req.app, enabled, () => conf.set("settings.multiTenantEnabled", enabled), req.res);
  await modelGateway.recordAudit({
    actorId: actor.id, action: "service.enabled", targetType: "service", targetId: "multiTenant",
    summary: enabled ? "开启多租户服务" : "关闭多租户服务", details: { enabled },
  });
  return { enabled: isEnabled() };
}

export async function setRegistrationEnabled(req: Request, registrationEnabled: boolean) {
  const actor = await authorize(req);
  const result = { registrationEnabled: await accessControl(() => control.setRegistrationEnabled(registrationEnabled)) };
  await modelGateway.recordAudit({
    actorId: actor.id, action: "service.registration", targetType: "service", targetId: "registration",
    summary: registrationEnabled ? "开启创作端注册" : "关闭创作端注册", details: { registrationEnabled },
  });
  return result;
}

export async function readSourceMapping(req: Request) {
  await authorize(req);
  return accessControl(() => sourceMapping.read());
}

export async function saveSourceMapping(req: Request, mappings: SourceMapping, expectedRevision: number) {
  await authorize(req);
  return accessControl(() => sourceMapping.save(mappings, expectedRevision));
}
export async function readSkillExpertsInternal() { return accessControl(() => skillExperts.read()); }
export async function readSkillExperts(req: Request) { await authorize(req); return accessControl(() => skillExperts.read()); }
export async function saveSkillExperts(req: Request, items: SkillExpert[], expectedRevision: number) {
  const actor = await authorize(req);
  const result = await accessControl(() => skillExperts.save(items, expectedRevision));
  await modelGateway.recordAudit({
    actorId: actor.id, action: "experts.save", targetType: "skillExperts", targetId: "global",
    summary: `保存 ${items.length} 个技能专家`, details: { revision: result.revision },
  });
  return result;
}
export async function saveSkillExpertsStandalone(items: SkillExpert[], expectedRevision: number) {
  return accessControl(() => skillExperts.save(items, expectedRevision, { requireAdmin: false }));
}
