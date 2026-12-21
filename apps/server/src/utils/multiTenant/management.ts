import type { Request } from "express";
import { z } from "zod";
import { passwordSchema } from "@toonflow/multi-tenant-auth";
import type { ModelProvider, ModelRoute } from "@toonflow/multi-tenant-models/config";
import { modelAmountSchema } from "@toonflow/multi-tenant-models/config";
import type {
  AdminLedgerQuery, AuditLogQuery, BillingCredit, BillingPointsPurchase, ListRedemptionCodesInput, PointsConfig,
  CreateOrganizationInput, ListOrganizationsInput, PurchaseOrgPointsInput, RedemptionCodeInput, RemoveOrgMemberInput,
  RevokeRedemptionCodeInput, SaveOrgMemberInput, UpdateOrganizationInput,
} from "@toonflow/multi-tenant-billing/config";
import {
  addDecimalAmounts, orgLedgerQuerySchema, redeemCodeInputSchema, userLedgerQuerySchema,
} from "@toonflow/multi-tenant-billing/config";
import {
  createManagedAccount, resetManagedUserPassword, authorize,
} from "./index";
import { requestIdentity } from "./runtime";
import { modelGateway } from "./gateway";
import { billingAccess, multiTenantBilling } from "./billing";
import { assertAppRequest } from "@/utils/mcp/control";
import { assertUserRequest } from "./requestGuard";

const orgRoleSchema = z.enum(["admin", "member"]);
const quotaSchema = modelAmountSchema.nullable().optional();
export const orgMemberCreateSchema = z.strictObject({
  userName: z.string().trim().min(1).max(64),
  password: passwordSchema,
  role: orgRoleSchema.optional(),
  quota: quotaSchema,
});
export const orgMemberSaveSchema = z.strictObject({
  userId: z.uuid(),
  role: orgRoleSchema,
  quota: quotaSchema,
});
export const orgMemberRemoveSchema = z.strictObject({ userId: z.uuid() });
export const orgMemberResetPasswordSchema = z.strictObject({ userId: z.uuid(), password: passwordSchema });
export const orgRedeemCodeSchema = redeemCodeInputSchema;
export const orgOverviewQuerySchema = z.strictObject({
  days: z.enum(["7", "30", "90"]).optional(),
});
export const userLedgerRouteQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000000).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  kind: z.enum(["all", "credit", "model"]).optional(),
});
const orgLedgerRouteFields = {
  kind: z.enum(["all", "credit", "model"]).optional(),
  memberUserId: z.uuid().optional(),
  projectName: z.string().trim().min(1).max(64).optional(),
  startAt: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  endAt: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  page: z.coerce.number().int().min(1).max(100000000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
};
export const orgLedgerRouteQuerySchema = z.strictObject(orgLedgerRouteFields)
  .refine(value => value.startAt === undefined || value.endAt === undefined || value.startAt <= value.endAt, "开始时间不能晚于结束时间");
export const orgExportQuerySchema = z.strictObject({
  kind: orgLedgerRouteFields.kind,
  memberUserId: orgLedgerRouteFields.memberUserId,
  projectName: orgLedgerRouteFields.projectName,
  startAt: orgLedgerRouteFields.startAt,
  endAt: orgLedgerRouteFields.endAt,
}).refine(value => value.startAt === undefined || value.endAt === undefined || value.startAt <= value.endAt, "开始时间不能晚于结束时间");

type OrgAccess = NonNullable<Awaited<ReturnType<typeof multiTenantBilling.getOrganizationAccess>>>;

function forbidden(message: string): never {
  throw Object.assign(new Error(message), { status: 403 });
}

function assertCanManageMember(actorRole: "owner" | "admin" | "member", targetRole: "owner" | "admin" | "member", nextRole?: "admin" | "member") {
  if (targetRole === "owner") forbidden("企业所有者账号不可执行此操作");
  if (actorRole === "admin" && (targetRole === "admin" || nextRole === "admin")) {
    forbidden("企业管理员无权管理其他管理员账号");
  }
}

export async function requireOrgAdmin(req: Request, options: { allowDisabled?: boolean } = {}): Promise<OrgAccess & {
  identity: NonNullable<ReturnType<typeof requestIdentity>>;
}> {
  const identity = requestIdentity(req);
  if (!identity || identity.role !== "user") forbidden("只有普通登录账号可以访问企业管理功能");
  const access = await billingAccess(() => multiTenantBilling.getOrganizationAccess(identity.id));
  if (!access || !["owner", "admin"].includes(access.member.role)) forbidden("当前账号不是企业管理员");
  if (options.allowDisabled !== true && access.organization.disabled) {
    forbidden("当前企业已停用，请联系平台管理员");
  }
  return { ...access, identity };
}

async function organizationMember(orgId: string, userId: string) {
  const detail = await billingAccess(() => multiTenantBilling.getOrganizationDetail(orgId));
  return detail.members.find(member => member.userId === userId);
}

function memberView(detail: Awaited<ReturnType<typeof multiTenantBilling.getOrganizationDetail>>) {
  return {
    organization: detail.organization,
    members: detail.members,
    poolWallet: detail.organization.pointsWallet,
    unitName: detail.pointsConfig.unitName,
  };
}

export async function getModelRouting(req: Request) {
  await authorize(req);
  return modelGateway.read();
}

export async function getAvailableModels(req: Request) {
  await authorize(req);
  return modelGateway.available();
}

export async function saveModelRouting(req: Request, input: ModelRoute[], expectedRevision: number) {
  const actor = await authorize(req);
  const result = await modelGateway.save(input, expectedRevision);
  await modelGateway.recordAudit({
    actorId: actor.id, action: "models.save", targetType: "modelRouting", targetId: "global",
    summary: `保存 ${input.length} 条模型路由`, details: { revision: result.revision },
  });
  return result;
}

export async function configureModelCloud(req: Request, token: string | undefined, expectedRevision: number, signal: AbortSignal) {
  const actor = await authorize(req);
  const result = await modelGateway.configureCloud(token, expectedRevision, signal);
  await modelGateway.recordAudit({
    actorId: actor.id, action: "models.save", targetType: "modelCloud", targetId: "global",
    summary: "保存平台云端模型凭据", details: { revision: result.revision },
  });
  return result;
}

export async function getModelProviders(req: Request) {
  await authorize(req);
  return modelGateway.getProviders();
}

export async function saveModelProviders(req: Request, providers: ModelProvider[], expectedRevision: number) {
  const actor = await authorize(req);
  const result = await modelGateway.saveProviders(providers, expectedRevision);
  await modelGateway.recordAudit({
    actorId: actor.id, action: "models.save", targetType: "modelProviders", targetId: "global",
    summary: `保存 ${providers.length} 个模型供应商`, details: { revision: result.revision },
  });
  return result;
}

export async function inspectModelProvider(req: Request, kind: ModelProvider["kind"], source: string, config: ModelProvider["config"], models?: unknown) {
  await authorize(req);
  return modelGateway.inspectProvider(kind, source, config, models);
}

export async function getUserBilling(req: Request, userId: string) {
  await authorize(req);
  return modelGateway.readBalance(userId);
}

export async function creditUserBalance(req: Request, input: BillingCredit) {
  const actor = await authorize(req);
  const result = await modelGateway.credit(input);
  await modelGateway.recordAudit({
    actorId: actor.id, action: "billing.credit", targetType: "user", targetId: input.userId,
    summary: `增加 ${input.currency} ${input.amount}`, details: { requestId: input.requestId, currency: input.currency, amount: input.amount },
  });
  return result;
}

export async function releaseUserReservation(req: Request, userId: string, requestId: string, reason: string) {
  const actor = await authorize(req);
  const result = await modelGateway.releaseReservation(userId, requestId, { actorId: actor.id, reason });
  await modelGateway.recordAudit({
    actorId: actor.id, action: "billing.release", targetType: "billingRecord", targetId: requestId,
    summary: `释放预占 ${userId}`, details: { userId, reason, released: result.released },
  });
  return result;
}

export async function getPointsConfig(req: Request) {
  await authorize(req);
  return modelGateway.readPointsConfig();
}

export async function savePointsConfig(req: Request, config: PointsConfig, expectedRevision: number) {
  const actor = await authorize(req);
  const result = await modelGateway.savePointsConfig(config, expectedRevision);
  await modelGateway.recordAudit({
    actorId: actor.id, action: "pointsConfig.save", targetType: "pointsConfig", targetId: "global",
    summary: `保存积分规则，版本 ${result.revision}`, details: { revision: result.revision },
  });
  return result;
}

export async function purchaseUserPoints(req: Request, input: BillingPointsPurchase) {
  const actor = await authorize(req);
  const result = await modelGateway.purchasePoints(input);
  await modelGateway.recordAudit({
    actorId: actor.id, action: "billing.purchasePoints", targetType: "user", targetId: input.userId,
    summary: `购买积分，${input.paymentCurrency} ${input.paymentAmount}`,
    details: { requestId: input.requestId, packageId: input.packageId },
  });
  return result;
}

export async function listOrganizations(req: Request, input: ListOrganizationsInput) {
  await authorize(req);
  return modelGateway.listOrganizations(input);
}

export async function createOrganization(req: Request, input: CreateOrganizationInput) {
  const actor = await authorize(req);
  const result = await modelGateway.createOrganization(input, actor.id);
  await modelGateway.recordAudit({
    actorId: actor.id,
    action: "org.create",
    targetType: "organization",
    targetId: result.organization.id,
    summary: `创建企业 ${result.organization.name}`,
    details: { code: result.organization.code },
  });
  return result;
}

export async function updateOrganization(req: Request, input: UpdateOrganizationInput) {
  const actor = await authorize(req);
  const result = await modelGateway.updateOrganization(input);
  await modelGateway.recordAudit({
    actorId: actor.id,
    action: "org.update",
    targetType: "organization",
    targetId: result.organization.id,
    summary: `更新企业 ${result.organization.name}`,
    details: { disabled: result.organization.disabled },
  });
  return result;
}

export async function getOrganizationDetail(req: Request, orgId: string) {
  await authorize(req);
  return modelGateway.getOrganizationDetail(orgId);
}

export async function saveOrgMember(req: Request, input: SaveOrgMemberInput) {
  const actor = await authorize(req);
  const result = await modelGateway.saveOrgMember(input);
  const member = result.members.find(item => item.userId === input.userId);
  await modelGateway.recordAudit({
    actorId: actor.id,
    action: "org.memberSave",
    targetType: "orgMember",
    targetId: input.userId,
    summary: `保存企业成员 ${member?.userName || input.userId}`,
    details: { orgId: input.orgId, role: input.role, quota: member?.quota ?? null, resetUsed: input.resetUsed === true },
  });
  return result;
}

export async function removeOrgMember(req: Request, input: RemoveOrgMemberInput) {
  const actor = await authorize(req);
  const organization = await modelGateway.getOrganizationDetail(input.orgId);
  const member = organization.members.find(item => item.userId === input.userId);
  if (!member) throw Object.assign(new Error("企业成员不存在"), { status: 404 });
  const result = await modelGateway.removeOrgMember(input);
  await modelGateway.recordAudit({
    actorId: actor.id,
    action: "org.memberRemove",
    targetType: "orgMember",
    targetId: input.userId,
    summary: `移出企业成员 ${input.userId}`,
    details: { orgId: input.orgId, quota: member.quota, used: member.used, reserved: member.reserved },
  });
  return result;
}

export async function purchaseOrgPoints(req: Request, input: PurchaseOrgPointsInput) {
  const actor = await authorize(req);
  const result = await modelGateway.purchaseOrgPoints(input, actor.id);
  await modelGateway.recordAudit({
    actorId: actor.id,
    action: "org.purchasePoints",
    targetType: "organization",
    targetId: input.orgId,
    summary: `企业购买积分，${input.paymentCurrency} ${input.paymentAmount}`,
    details: { requestId: input.requestId, packageId: input.packageId },
  });
  return result;
}

export async function releaseOrgReservation(req: Request, orgId: string, requestId: string, reason: string) {
  const actor = await authorize(req);
  const result = await modelGateway.releaseOrgReservation(orgId, requestId, { actorId: actor.id, reason });
  await modelGateway.recordAudit({
    actorId: actor.id,
    action: "org.release",
    targetType: "billingRecord",
    targetId: requestId,
    summary: `释放企业积分预占 ${reason}`,
    details: { orgId, released: result.released },
  });
  return result;
}

export async function getUserLedger(req: Request, input: unknown) {
  assertAppRequest(req);
  const user = requestIdentity(req);
  if (!user || user.role !== "user") forbidden("只有普通账号可以查看本人账单");
  const value = userLedgerQuerySchema.parse(input);
  return billingAccess(() => multiTenantBilling.getUserLedger(user.id, value));
}

export async function getOrgAdminOverview(req: Request, days: 7 | 30 | 90) {
  const access = await requireOrgAdmin(req, { allowDisabled: true });
  return billingAccess(() => multiTenantBilling.getOrgAdminOverview(access.organization.id, days));
}

export async function getOrgMembers(req: Request) {
  const access = await requireOrgAdmin(req, { allowDisabled: true });
  const detail = await billingAccess(() => multiTenantBilling.getOrganizationDetail(access.organization.id));
  return memberView(detail);
}

export async function createOrgMember(req: Request, input: unknown) {
  assertUserRequest(req);
  const value = orgMemberCreateSchema.parse(input);
  const access = await requireOrgAdmin(req);
  const role = value.role ?? "member";
  assertCanManageMember(access.member.role, "member", role);
  const user = await createManagedAccount(value.userName, value.password);
  const detail = await billingAccess(() => multiTenantBilling.saveOrgMember({
    orgId: access.organization.id,
    userId: user.id,
    role,
    quota: value.quota ?? null,
  }));
  await modelGateway.recordAudit({
    actorId: access.identity.id,
    action: "org.memberCreate",
    targetType: "orgMember",
    targetId: user.id,
    summary: `创建企业员工 ${user.userName}`,
    details: { orgId: access.organization.id, role, quota: value.quota ?? null },
  });
  return { ...memberView(detail), user };
}

export async function saveOrgMemberAsAdmin(req: Request, input: unknown) {
  assertUserRequest(req);
  const value = orgMemberSaveSchema.parse(input);
  const access = await requireOrgAdmin(req);
  const targetMember = await organizationMember(access.organization.id, value.userId);
  if (!targetMember) throw Object.assign(new Error("该成员不在当前企业中"), { status: 404 });
  if (targetMember.userDisabled) forbidden("账号已禁用");
  assertCanManageMember(access.member.role, targetMember.role, value.role);
  const detail = await billingAccess(() => multiTenantBilling.saveOrgMember({
    orgId: access.organization.id,
    userId: value.userId,
    role: value.role,
    quota: value.quota === undefined
      ? targetMember.quota
      : value.quota,
  }));
  await modelGateway.recordAudit({
    actorId: access.identity.id,
    action: "org.memberUpdate",
    targetType: "orgMember",
    targetId: value.userId,
    summary: `更新企业员工 ${targetMember.userName}`,
    details: { orgId: access.organization.id, role: value.role, quota: value.quota ?? null },
  });
  return memberView(detail);
}

export async function removeOrgMemberAsAdmin(req: Request, input: unknown) {
  assertUserRequest(req);
  const value = orgMemberRemoveSchema.parse(input);
  const access = await requireOrgAdmin(req);
  if (value.userId === access.identity.id) throw Object.assign(new Error("不能将当前账号移出企业"), { status: 400 });
  const target = await organizationMember(access.organization.id, value.userId);
  if (!target) throw Object.assign(new Error("企业成员不存在"), { status: 404 });
  assertCanManageMember(access.member.role, target.role);
  if (target.reserved !== "0") {
    throw Object.assign(new Error("该成员仍有在途积分预占，暂不能移出企业"), { status: 409 });
  }
  const detail = await billingAccess(() => multiTenantBilling.removeOrgMember({
    orgId: access.organization.id,
    userId: value.userId,
  }));
  await modelGateway.recordAudit({
    actorId: access.identity.id,
    action: "org.memberRemove",
    targetType: "orgMember",
    targetId: value.userId,
    summary: `移出企业员工 ${target.userName || value.userId}`,
    details: { orgId: access.organization.id, role: target.role },
  });
  return memberView(detail);
}

export async function resetOrgMemberPassword(req: Request, input: unknown) {
  assertUserRequest(req);
  const value = orgMemberResetPasswordSchema.parse(input);
  const access = await requireOrgAdmin(req);
  const target = await organizationMember(access.organization.id, value.userId);
  if (!target) throw Object.assign(new Error("企业成员不存在"), { status: 404 });
  assertCanManageMember(access.member.role, target.role);
  await resetManagedUserPassword(value.userId, value.password);
  await modelGateway.recordAudit({
    actorId: access.identity.id,
    action: "org.memberResetPassword",
    targetType: "orgMember",
    targetId: value.userId,
    summary: `重置企业员工密码 ${target.userName || value.userId}`,
    details: { orgId: access.organization.id },
  });
  return { updated: true as const };
}

export async function redeemOrgCode(req: Request, input: unknown) {
  assertUserRequest(req);
  const value = orgRedeemCodeSchema.parse(input);
  const access = await requireOrgAdmin(req);
  return billingAccess(() => multiTenantBilling.redeemOrgCode(
    access.organization.id,
    access.identity.id,
    access.identity.userName,
    value.code,
  ));
}

export async function leaveOrganization(req: Request) {
  assertUserRequest(req);
  const user = requestIdentity(req);
  if (!user || user.role !== "user") forbidden("只有普通账号可以退出企业");
  const access = await billingAccess(() => multiTenantBilling.getOrganizationAccess(user.id));
  if (!access) throw Object.assign(new Error("当前账号尚未加入企业"), { status: 400 });
  if (access.member.role === "owner") {
    throw Object.assign(new Error("企业负责人不能直接退出企业，请联系平台管理员变更负责人"), { status: 400 });
  }
  if (access.member.reservedMicros > 0) {
    throw Object.assign(new Error("当前有进行中的扣费任务，请完成后再退出"), { status: 409 });
  }
  await billingAccess(() => multiTenantBilling.removeOrgMember({
    orgId: access.organization.id,
    userId: user.id,
  }));
  await modelGateway.recordAudit({
    actorId: user.id,
    action: "org.memberLeave",
    targetType: "orgMember",
    targetId: user.id,
    summary: `退出企业 ${access.organization.name}`,
    details: { orgId: access.organization.id, role: access.member.role },
  });
  return { left: true as const };
}

export async function queryOrgLedger(req: Request, input: unknown) {
  const access = await requireOrgAdmin(req, { allowDisabled: true });
  const value = orgLedgerQuerySchema.parse(input);
  return billingAccess(() => multiTenantBilling.queryOrgLedger(access.organization.id, value));
}

export async function exportOrgLedgerCsv(req: Request, input: unknown) {
  const access = await requireOrgAdmin(req, { allowDisabled: true });
  const value = orgLedgerQuerySchema.parse(input);
  return billingAccess(() => multiTenantBilling.exportOrgLedgerCsv(access.organization.id, value));
}

export async function createRedemptionCodes(req: Request, input: RedemptionCodeInput) {
  const actor = await authorize(req);
  const result = await modelGateway.createRedemptionBatch(input, actor.id);
  await modelGateway.recordAudit({
    actorId: actor.id, action: "redemption.create", targetType: "redemptionBatch", targetId: result.batchId,
    summary: `生成 ${result.codes.length} 张兑换码`, details: { batchName: result.batchName, points: result.points, count: result.codes.length },
  });
  return result;
}

export async function listRedemptionCodes(req: Request, input: ListRedemptionCodesInput) {
  await authorize(req);
  return modelGateway.listRedemptionCodes(input);
}

export async function revokeRedemptionCodes(req: Request, input: RevokeRedemptionCodeInput) {
  const actor = await authorize(req);
  const count = await modelGateway.revokeRedemptionCodes(input);
  await modelGateway.recordAudit({
    actorId: actor.id, action: "redemption.revoke",
    targetType: input.codeHash ? "redemptionCode" : "redemptionBatch",
    targetId: input.codeHash ?? input.batchId ?? "",
    summary: `作废 ${count} 张兑换码`, details: { count },
  });
  return { count };
}

export async function redeemUserCode(req: Request, code: string) {
  assertAppRequest(req);
  const user = requestIdentity(req);
  if (!user || user.role !== "user") throw Object.assign(new Error("只有普通账号可以兑换充值码"), { status: 403 });
  return modelGateway.redeemCode(user.id, code);
}

export async function getCommercialOverview(req: Request, days: 7 | 30 | 90) {
  await authorize(req);
  return modelGateway.getCommercialOverview(days);
}

export async function getUserProjectCost(req: Request, projectName: string) {
  assertAppRequest(req);
  const user = requestIdentity(req);
  if (!user) throw Object.assign(new Error("请先登录 hjtv"), { status: 401 });
  if (user.role !== "user") throw Object.assign(new Error("只有普通账号可以查看个人项目成本"), { status: 403 });
  return modelGateway.getUserProjectCost(user.id, projectName);
}

export async function queryAdminLedger(req: Request, input: AdminLedgerQuery) {
  await authorize(req);
  return modelGateway.queryAdminLedger(input);
}

export async function exportAdminLedgerCsv(req: Request, input: AdminLedgerQuery) {
  await authorize(req);
  return modelGateway.exportAdminLedgerCsv(input);
}

export async function listAudits(req: Request, input: AuditLogQuery) {
  await authorize(req);
  return modelGateway.listAudits(input);
}

export async function readOwnBalance(req: Request) {
  assertAppRequest(req);
  const user = requestIdentity(req);
  if (!user) throw Object.assign(new Error("请先登录 hjtv"), { status: 401 });
  if (user.role !== "user") {
    const snapshot = await modelGateway.readPointsConfig();
    return {
      wallets: (["CNY", "USD"] as const).map(currency => ({ currency, balance: "0", reserved: "0", available: "0" })),
      pointsWallet: { currency: "POINTS", balance: "0", reserved: "0", available: "0" },
      pointsConfig: {
        unitName: snapshot.config.unitName,
        displayDecimals: snapshot.config.displayDecimals,
        rates: snapshot.config.rates,
      },
      packages: snapshot.config.packages.filter(item => item.enabled).sort((left, right) => left.sortOrder - right.sortOrder)
        .map(item => ({
          id: item.id,
          name: item.name,
          fiatCurrency: item.currency,
          fiatAmount: item.amount,
          basePoints: item.basePoints,
          bonusPoints: item.bonusPoints,
          totalPoints: addDecimalAmounts(item.basePoints, item.bonusPoints),
        })),
      transactions: [],
    };
  }
  return modelGateway.readBalance(user.id);
}
