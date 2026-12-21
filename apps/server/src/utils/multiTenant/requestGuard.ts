import type { Request } from "express";
import { assertAppRequest } from "@/utils/mcp/control";
import { isEnabled } from "./mode";

export function assertUserRequest(req: Request) {
  if (!isEnabled()) throw Object.assign(new Error("多租户尚未开启"), { status: 403 });
  if (!req.res?.locals.multiTenantWeb) return assertAppRequest(req);
  let source: URL | undefined;
  try { source = new URL(req.get("origin") ?? req.get("referer") ?? ""); } catch { /* 来源无效时统一拒绝。 */ }
  if (!source || !["http:", "https:"].includes(source.protocol) || source.host !== req.get("host")
    || req.get("x-toonflow-workspace") !== "1") {
    throw Object.assign(new Error("只允许 hjtv 页面访问账号接口"), { status: 403 });
  }
}
