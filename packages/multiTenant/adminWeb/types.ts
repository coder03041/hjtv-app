import type { AdminBillingLedgerItem, AuditLogItem, CommercialOverviewSnapshot, CreatedRedemptionBatch, OrganizationSummary, RedemptionCodeItem } from "@toonflow/multi-tenant-billing/config";

export type {
  AdminBillingLedgerItem, AuditLogItem, AuditLogSummary, BillingCurrency, BillingPurchaseSummary,
  CommercialOverviewSnapshot, CreatedRedemptionBatch, OrgMemberItem, OrganizationDetail, OrganizationSummary, OrgRole,
  PublicPointsMeta, RedemptionCodeItem,
} from "@toonflow/multi-tenant-billing/config";

export type AdminDataSourceState = {
  configured: boolean;
  provider: "sqlite" | "mysql" | null;
  target: string;
  connected: boolean;
  secretRequired: boolean;
  secretConfigured: boolean;
};

export type ServiceHealthSnapshot = {
  status: "ok" | "degraded";
  uptimeSec: number;
  appEnv?: "development" | "test" | "production";
  channelMode?: "local" | "remote";
  multiTenantEnabled: boolean;
  database: "ok" | "unconfigured" | "unavailable";
  secretReady: boolean;
};

export type AdminRequest = <T>(config: {
  method: "GET" | "POST" | "PUT" | "DELETE";
  url: string;
  data?: unknown;
  params?: Record<string, string | number | boolean>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeout?: number;
}) => Promise<T>;

export type CommercialOverviewSummary = CommercialOverviewSnapshot["summary"];
export type CommercialDailyTrendPoint = CommercialOverviewSnapshot["dailyTrend"][number];
export type CommercialTopModel = CommercialOverviewSnapshot["topModels"][number];
export type CommercialTopUser = CommercialOverviewSnapshot["topUsers"][number];

export type OrganizationPage = { items: OrganizationSummary[]; total: number };
export type OrganizationStatus = "all" | "enabled" | "disabled";

export type AdminBillingLedgerPage = { items: AdminBillingLedgerItem[]; total: number };
export type AuditLogPage = { items: AuditLogItem[]; total: number };
export type RedemptionCodePage = { items: RedemptionCodeItem[]; total: number };
export type RedemptionCodeStatus = RedemptionCodeItem["status"];
export type RedemptionCodeBatch = CreatedRedemptionBatch;

export type AdminSkillBoundExpert = { id: string; name: string };

export type AdminSkillItem = {
  name: string;
  displayName: string;
  description: string;
  version: string;
  author: string;
  enabled: boolean;
  builtin: boolean;
  fileCount: number;
  isDirectorySkill: boolean;
  boundExperts: AdminSkillBoundExpert[];
};

export type AdminSkillListResponse = { items: AdminSkillItem[] };
export type AdminSkillFilesResponse = { mainPath: string; files: string[] };
export type AdminSkillFileContent = { path: string; content: string; isMain: boolean };
export type AdminSkillTemplate = "blank" | "ecommerceLive" | "vlogOral" | "tvcCommercial" | "aiComicDrama" | "aiPetDrama" | "healingPictureBook" | "knowledgeExplainer" | "seedanceDirector" | "viralRemake";

export type PrivateMarketPluginType = "skill" | "node" | "tool" | "ext";
export type PrivateMarketPluginState = "published" | "offline";

export type PrivateMarketPluginItem = {
  id: number;
  type: PrivateMarketPluginType;
  identifier: string;
  name: string;
  version: string;
  description: string;
  supplier: string;
  tags: string[];
  fileName: string;
  cosObjectKey: string;
  coverUrl?: string;
  demoVideoUrl?: string;
  sha256: string;
  sizeBytes: number;
  state: PrivateMarketPluginState;
  downloadCount: number;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
};

export type PrivateMarketListResponse = {
  list: PrivateMarketPluginItem[];
  total: number;
  page: number;
  limit: number;
  cosConfigured: boolean;
};

export type CosStatus = {
  configured: boolean;
  bucket: string;
  region: string;
  prefix: string;
  customDomain: string;
  signedUrlTtlSeconds: number;
  missingEnvVars: string[];
};

export type CosProbeResult = {
  configured: boolean;
  ok: boolean;
  statusCode?: number;
  latencyMs: number;
  message: string;
};

export type CosStatusResponse = { status: CosStatus; probe?: CosProbeResult };
