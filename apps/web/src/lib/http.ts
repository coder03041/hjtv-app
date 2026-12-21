import axios from "axios";
import type { AxiosRequestConfig } from "axios";
import { ElMessageBox } from "element-plus";
import { translate } from "@toonflow/i18n/vue";
import type { UserSession } from "@toonflow/multi-tenant-user-web/types";
import { creationPort, creationPublicUrl, currentUser, publicWeb, resolveCreationUrl } from "@/stores/multiTenant";

type HttpRequestConfig = Pick<AxiosRequestConfig, "data" | "headers" | "params" | "signal" | "timeout"> & {
  method: "GET" | "POST" | "PUT" | "DELETE";
  url: string;
};
type HttpResponse<T> = { code: number; data: T; message?: string };
type InsufficientReason = "INSUFFICIENT_PERSONAL_POINTS" | "INSUFFICIENT_ORG_POOL" | "ORG_QUOTA_EXCEEDED";

// 服务端返回的 reason 用于区分个人积分、企业共享池与企业配额，缺失时按个人不足处理。
function readInsufficientReason(payload: unknown): InsufficientReason | undefined {
  const reason = (payload as { reason?: unknown } | null | undefined)?.reason;
  return reason === "INSUFFICIENT_PERSONAL_POINTS" || reason === "INSUFFICIENT_ORG_POOL" || reason === "ORG_QUOTA_EXCEEDED" ? reason : undefined;
}

function notifyInsufficientPoints(detail: string, reason?: InsufficientReason) {
  if (!publicWeb.value || currentUser.value?.role !== "user") return;
  window.dispatchEvent(new CustomEvent("toonflow:insufficient-points", { detail: { message: detail, reason } }));
}

const creationPortGuideCooldown = 15000;
let pendingCreationPortGuide: Promise<void> | null = null;
let creationPortGuideCooldownUntil = 0;

// 旧创作端口在多租户开启后会被拒绝；并发请求共用同一次引导，弹窗关闭后短时冷却，会话请求失败则释放锁允许重试。
function guideToCreationPort() {
  if (pendingCreationPortGuide) return pendingCreationPortGuide;
  if (Date.now() < creationPortGuideCooldownUntil) return Promise.resolve();
  pendingCreationPortGuide = (async () => {
    try {
      const { data } = await axios.get<HttpResponse<UserSession>>("/api/multiTenant/user/session", { headers: { "x-toonflow-workspace": "1" } });
      const session = data?.data;
      if (!session || session.enabled !== true || session.publicWeb) return;
      if (typeof session.creationPublicUrl === "string") creationPublicUrl.value = session.creationPublicUrl;
      if (typeof session.creationPort === "number" && Number.isInteger(session.creationPort) && session.creationPort > 0) creationPort.value = session.creationPort;
      const target = resolveCreationUrl().href;
      const choice = await ElMessageBox.confirm(
        `${translate("多租户已开启，当前端口仅用于平台管理后台，请前往创作端访问创作功能")}（${target}）。`,
        translate("请前往创作端"),
        { confirmButtonText: translate("前往创作端"), cancelButtonText: translate("刷新进入管理后台"), type: "warning", closeOnClickModal: false, distinguishCancelAndClose: true },
      ).then(() => "creation" as const, reason => reason === "cancel" ? "management" as const : "dismiss" as const);
      creationPortGuideCooldownUntil = Date.now() + creationPortGuideCooldown;
      if (choice === "creation") window.open(target, "_blank", "noopener,noreferrer");
      else if (choice === "management") window.location.reload();
    } catch {
      // 引导或会话请求失败不覆盖原请求错误，也不加冷却，下次 403 可重试。
    } finally {
      pendingCreationPortGuide = null;
    }
  })();
  return pendingCreationPortGuide;
}

export default async function http<T>(config: HttpRequestConfig): Promise<T> {
  if (!/^\/api\/[a-zA-Z0-9]+(?:\/[a-zA-Z0-9]+)*$/.test(config.url)) throw new Error("请求必须使用本地接口路径");
  try {
    const { data } = await axios.request<HttpResponse<T>>({
      timeout: 25000,
      ...config,
      headers: { ...config.headers, "x-toonflow-workspace": "1" },
    });
    if (!data || typeof data.code !== "number") throw new Error("接口响应格式不正确");
    if (data.code !== 200) {
      const detail = data.message || "请求失败";
      if (data.code === 402) notifyInsufficientPoints(detail, readInsufficientReason(data.data));
      throw Object.assign(new Error(detail), { status: data.code });
    }
    return data.data;
  } catch (error) {
    if (axios.isCancel(error) || !axios.isAxiosError<{ message?: unknown; data?: { reason?: unknown } }>(error)) throw error;
    const message = error.response?.data?.message;
    const status = error.response?.status;
    const detail = typeof message === "string" && message ? message : status === 402
      ? translate("余额不足，请充值后继续") : error.code === "ECONNABORTED"
        ? "请求超时，请重试" : "请求失败，请检查网络连接";
    if (status === 402) notifyInsufficientPoints(detail, readInsufficientReason(error.response?.data?.data));
    if (!publicWeb.value && status === 403 && detail.includes("10888")) void guideToCreationPort();
    throw Object.assign(new Error(detail), { status });
  }
}
