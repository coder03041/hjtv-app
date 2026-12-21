import type { BillingSnapshot, BillingTransaction } from "@toonflow/multi-tenant-billing/config";

export type UserOrganization = {
  orgId: string;
  name: string;
  code: string;
  role: "owner" | "admin" | "member";
  disabled: boolean;
};
export type UserIdentity = { id: string; userName: string; role: "admin" | "user"; organization?: UserOrganization | null };
export type UserSession = {
  user: UserIdentity | null;
  enabled: boolean;
  publicWeb: boolean;
  host: boolean;
  registrationEnabled: boolean;
  creationPort?: number;
  creationPublicUrl?: string;
};
export type UserRequest = <T>(config: {
  method: "GET" | "POST";
  url: string;
  data?: unknown;
  params?: Record<string, string | number | boolean>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}) => Promise<T>;
export type PointsLedgerKind = "all" | "credit" | "model";
export type PointsLedgerPage = { list: PointsTransaction[]; total: number; page: number; limit: number };

export type { BillingPurchaseSummary, PointsConfigSnapshot, PointsPackage, PublicPointsMeta, RedeemCodeResult, UserOrganizationInfo } from "@toonflow/multi-tenant-billing/config";
export type PointsTransaction = BillingTransaction;
export type PointsSnapshot = BillingSnapshot;
