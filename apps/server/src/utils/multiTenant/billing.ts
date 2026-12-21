import { dirname } from "node:path";
import { z } from "zod";
import { createBilling } from "@toonflow/multi-tenant-billing";
import conf from "@/utils/conf";

export const multiTenantBilling = createBilling(dirname(conf.path));

export async function billingAccess<T>(operation: () => Promise<T> | T): Promise<T> {
  try {
    return await operation();
  } catch (cause) {
    if (cause instanceof z.ZodError) throw cause;
    const failure = (cause && typeof cause === "object" ? cause : {}) as { status?: number; code?: unknown; cause?: { code?: unknown } };
    if (failure.status && failure.status >= 400 && failure.status <= 599) throw cause;
    const code = failure.cause?.code ?? failure.code;
    throw Object.assign(new Error("多租户账务处理失败，请联系管理员"), {
      status: 503,
      ...(typeof code === "string" && /^[a-zA-Z0-9_]{1,64}$/.test(code) ? { code } : {}),
    });
  }
}
