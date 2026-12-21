import { ref } from "vue";

export type CreationMode = "manual" | "auto";

const storageKey = "toonflow:creationMode";
const defaultCreationMode: CreationMode = "auto";

function readStoredCreationMode(): CreationMode {
  try {
    const stored = localStorage.getItem(storageKey);
    return stored === "manual" || stored === "auto" ? stored : defaultCreationMode;
  } catch {
    return defaultCreationMode;
  }
}

const creationMode = ref<CreationMode>(readStoredCreationMode());

// 其他标签页修改偏好时同步本页的模块级状态，仅接受合法值。
if (typeof window !== "undefined") {
  window.addEventListener("storage", event => {
    if (event.key !== storageKey) return;
    if (event.newValue === "manual" || event.newValue === "auto") creationMode.value = event.newValue;
  });
}

function setCreationMode(mode: CreationMode) {
  creationMode.value = mode;
  try {
    localStorage.setItem(storageKey, mode);
  } catch {
    // ACT: 隐私模式或禁用存储时无法持久化，保留本次会话内的选择即可。
  }
}

export function useCreationMode() {
  return { creationMode, setCreationMode };
}
