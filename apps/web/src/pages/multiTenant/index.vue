<template>
  <div class="multiTenantPage">
    <adminWeb :request="requestAdmin" :logoUrl="logoUrl" :creationUrl="creationUrl.href" :accountName="currentUser?.userName" @enabledChange="applyMultiTenantEnabled" @back="openCreation" />
    <desktopQuit v-if="actualPlatform.isDesktop" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount } from "vue";
import adminWeb from "@toonflow/multi-tenant-admin-web";
import type { UserIdentity } from "@toonflow/multi-tenant-user-web/types";
import logoUrl from "@toonflow/assets/logoMark.png";
import desktopQuit from "@/components/desktopQuit.vue";
import http from "@/lib/http";
import { actualPlatform } from "@/lib/platform";
import { applyMultiTenantEnabled, settings } from "@/stores/settings";
import { creationPort, creationPublicUrl, currentUser, resolveCreationUrl } from "@/stores/multiTenant";
import { registerAppearance } from "@/lib/appearance";
import { registerLanguage } from "@/lib/i18n";

const hostWindow = window as Window & { __electrobunSendToHost?: (message: { type: "openExternal"; url: string }) => void };
const creationUrl = computed(() => resolveCreationUrl());

onBeforeUnmount(registerAppearance());
onBeforeUnmount(registerLanguage());

async function requestAdmin<T>(config: Parameters<typeof http>[0]): Promise<T> {
  const result = await http<T>(config);
  if (config.url === "/api/multiTenant/state") {
    const state = result as { user: UserIdentity | null; ui: Record<string, unknown>; creationPort?: number; creationPublicUrl?: string };
    currentUser.value = state.user;
    settings.value.ui = state.ui;
    if (typeof state.creationPublicUrl === "string") creationPublicUrl.value = state.creationPublicUrl;
    if (typeof state.creationPort === "number" && Number.isInteger(state.creationPort) && state.creationPort > 0) creationPort.value = state.creationPort;
  }
  return result;
}

function openCreation() {
  if (actualPlatform.isDesktop && hostWindow.__electrobunSendToHost) {
    hostWindow.__electrobunSendToHost({ type: "openExternal", url: "http://127.0.0.1:10888/#/home" });
    return;
  }
  window.open(creationUrl.value.href, "_blank", "noopener,noreferrer,popup,width=1280,height=960");
}
</script>

<style lang="scss" scoped>
.multiTenantPage {
  min-height: 100svh;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
  font-family: var(--el-font-family);
}
</style>
