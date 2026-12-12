import { onBeforeUnmount, ref, shallowRef, watch } from "vue";
import parse from "semver/functions/parse";
import {
  getLocalLanguageProvider,
  getLocalMediaPreset,
  getLocalVendorList,
  type BuiltinVendor,
} from "@toonflow/providers/builtinCatalog";
import http from "@/lib/http";
import type { CustomProvider } from "@/stores/settings";
import type { MediaProvider } from "@toonflow/provider-web/types";

export type BuiltinLanguageProvider = CustomProvider & {
  readme?: string;
  rules?: Record<string, unknown>[];
  maxRequestImageBytes?: number;
  maxRequestBytes?: number;
};

export async function getBuiltinSource<T extends { id: string }>(kind: "language" | "media", id: string, signal?: AbortSignal) {
  const data = await http<{ source: string; provider: T }>({ method: "GET", url: "/api/providers/builtin/source", params: { kind, id }, signal });
  if (!data || typeof data.source !== "string" || !data.source.trim() || data.provider?.id !== id) throw new Error("供应商源码响应格式不正确");
  return data;
}

export function useBuiltinProviders<T extends { id: string }>(kind: "language" | "media", enabled: () => boolean) {
  const vendors = shallowRef<BuiltinVendor[]>([]);
  const selectedProvider = ref("");
  const activeProvider = shallowRef<T>();
  const source = ref("");
  const listLoading = ref(false);
  const sourceLoading = ref(false);
  const listError = ref("");
  const sourceError = ref("");
  const listRefresh = ref(0);
  const sourceRefresh = ref(0);
  let usingLocalFallback = false;

  watch([enabled, listRefresh], async ([active], _previous, onCleanup) => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    vendors.value = [];
    selectedProvider.value = "";
    listError.value = "";
    usingLocalFallback = false;
    listLoading.value = active;
    if (!active) return;
    try {
      const data = await http<BuiltinVendor[]>({ method: "GET", url: "/api/providers/builtin/list", params: { kind }, signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!Array.isArray(data)) throw new Error("供应商列表格式不正确");
      if (!data.length) {
        usingLocalFallback = true;
        const localList = getLocalVendorList(kind);
        vendors.value = localList;
        selectedProvider.value = localList[0]?.id ?? "";
        return;
      }
      vendors.value = data;
      selectedProvider.value = data[0]?.id ?? "";
    } catch {
      if (controller.signal.aborted) return;
      usingLocalFallback = true;
      const localList = getLocalVendorList(kind);
      vendors.value = localList;
      selectedProvider.value = localList[0]?.id ?? "";
    } finally {
      if (!controller.signal.aborted) listLoading.value = false;
    }
  }, { immediate: true, flush: "sync" });

  watch([enabled, selectedProvider, sourceRefresh], async ([active, id], _previous, onCleanup) => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    activeProvider.value = undefined;
    source.value = "";
    sourceError.value = "";
    sourceLoading.value = false;
    if (!active || !id) return;
    if (usingLocalFallback) {
      if (kind === "language") {
        const localProvider = getLocalLanguageProvider(id);
        if (localProvider) {
          activeProvider.value = localProvider as unknown as T;
          return;
        }
      } else {
        const localMedia = getLocalMediaPreset(id);
        if (localMedia) {
          source.value = localMedia.source;
          activeProvider.value = localMedia.provider as unknown as T;
          return;
        }
      }
    }
    sourceLoading.value = true;
    try {
      const data = await getBuiltinSource<T>(kind, id, controller.signal);
      if (controller.signal.aborted) return;
      source.value = data.source;
      activeProvider.value = data.provider;
    } catch (error) {
      if (!controller.signal.aborted) sourceError.value = error instanceof Error ? error.message : "读取供应商代码失败";
    } finally {
      if (!controller.signal.aborted) sourceLoading.value = false;
    }
  }, { immediate: true, flush: "sync" });

  return { vendors, selectedProvider, activeProvider, source, listLoading, sourceLoading, listError, sourceError, listRefresh, sourceRefresh };
}

export function useBuiltinUpgrades(kind: "language" | "media") {
  const latestVersions = shallowRef(new Map<string, string>());
  const controller = new AbortController();
  onBeforeUnmount(() => controller.abort());
  http<BuiltinVendor[]>({ method: "GET", url: "/api/providers/builtin/list", params: { kind }, signal: controller.signal })
    .then(data => { if (Array.isArray(data)) latestVersions.value = new Map(data.map(item => [item.id, item.version ?? ""])); })
    .catch(() => {});
  return (provider: { id: string; version?: string }) => {
    const [current, latest] = [provider.version, latestVersions.value.get(provider.id)].map(value => parse(value ?? ""));
    return current && latest && latest.compare(current) > 0 ? latest.version : "";
  };
}
