import { ref, shallowRef } from "vue";
import type { UserIdentity } from "@toonflow/multi-tenant-user-web/types";

export const currentUser = shallowRef<UserIdentity | null>(null);
export const publicWeb = ref(false);
export const hostWeb = ref(false);
export const creationPublicUrl = ref("");
export const creationPort = ref<number | undefined>(undefined);

// 优先使用服务端下发的公开创作地址，未配置时回退到当前主机的创作端口。
export function resolveCreationUrl(hash = "/home") {
  const publicAddress = creationPublicUrl.value.trim();
  if (publicAddress && URL.canParse(publicAddress)) {
    const url = new URL(publicAddress);
    if (url.protocol === "http:" || url.protocol === "https:") {
      url.hash = hash;
      return url;
    }
  }
  const url = new URL(window.location.origin);
  url.port = String(creationPort.value || 10888);
  url.hash = hash;
  return url;
}
