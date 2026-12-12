import { z } from "zod";
import { getLocalLanguageProvider, getLocalMediaPreset, getLocalVendorList, type BuiltinVendorKind } from "@toonflow/providers/builtinCatalog";
import { validateMediaProviderSource } from "@/utils/media/provider";

export const listSchema = z.strictObject({ kind: z.enum(["language", "media"]) });
export const sourceSchema = listSchema.extend({ id: z.string().max(96).regex(/^[a-z][a-zA-Z0-9-]*$/) });

export async function getVendors(kind: BuiltinVendorKind) {
  return getLocalVendorList(kind);
}

export async function getSource(id: string, kind: BuiltinVendorKind, _signal?: AbortSignal) {
  if (id.toLowerCase() === "toonflow") {
    throw Object.assign(new Error("不能使用账号保留 ID"), { status: 400 });
  }
  if (kind === "language") {
    const preset = getLocalLanguageProvider(id);
    if (!preset) throw Object.assign(new Error("未找到对应的内置文本供应商"), { status: 404 });
    const source = `export default ${JSON.stringify(preset, null, 2)};\n`;
    return { source, provider: preset };
  }
  const media = getLocalMediaPreset(id);
  if (!media) throw Object.assign(new Error("未找到对应的内置媒体供应商"), { status: 404 });
  const parsed = validateMediaProviderSource(media.source);
  if (parsed.id !== id) {
    throw Object.assign(new Error("供应商源码 ID 与所选供应商不一致"), { status: 500 });
  }
  return { source: media.source, provider: parsed };
}
