import { locale, translate } from "@toonflow/i18n/vue";
import type { ModelPrice } from "@toonflow/multi-tenant-models/config";
import { convertPointsToCny, formatPointsDisplay, type PublicPointsMeta } from "../../points";

export type PriceCurrencyDraft = ModelPrice["currency"];
export type PriceDraft = ModelPrice;

export type PriceLine = { primary: string; reference?: string };

export function modeLabel(mode: ModelPrice["mode"]) {
  return mode === "perMillionTokens" ? translate("每百万 Token") : mode === "perSecond" ? translate("每秒") : translate("每次请求");
}

function cnyReference(points: string, meta?: PublicPointsMeta | null) {
  const rate = meta?.rates.CNY;
  if (!rate || !points.trim()) return undefined;
  const raw = convertPointsToCny(points.trim(), rate);
  if (!raw) return undefined;
  const cny = Number(raw);
  if (!Number.isFinite(cny)) return undefined;
  return `≈ ¥${new Intl.NumberFormat(locale.value, { maximumFractionDigits: 4 }).format(cny)} CNY`;
}

export function priceLines(price: PriceDraft, meta?: PublicPointsMeta | null): PriceLine[] {
  const mode = modeLabel(price.mode);
  if (price.currency !== "POINTS") {
    if (price.mode === "perMillionTokens") {
      return [
        { primary: `${price.currency} · ${mode}` },
        { primary: `${translate("输入")} ${price.input} / ${translate("输出")} ${price.output}` },
        { primary: `${translate("缓存读取")} ${price.cacheRead} / ${translate("缓存写入")} ${price.cacheWrite}` },
      ];
    }
    return [{ primary: `${price.currency} ${price.amount} / ${mode}` }];
  }
  const unit = meta?.unitName.trim() || translate("积分");
  const decimals = meta?.displayDecimals ?? 2;
  const display = (value: string) => value.trim() ? formatPointsDisplay(value.trim(), decimals) : "0";
  if (price.mode === "perMillionTokens") {
    return [
      {
        primary: `${display(price.input)} / ${display(price.output)} ${unit} / ${mode}`,
        reference: [cnyReference(price.input, meta), cnyReference(price.output, meta)].filter(Boolean).join(" / ").replace(/≈ ¥/g, "¥") || undefined,
      },
      {
        primary: `${translate("缓存读取")} ${display(price.cacheRead)} / ${translate("缓存写入")} ${display(price.cacheWrite)} ${unit}`,
        reference: [cnyReference(price.cacheRead, meta), cnyReference(price.cacheWrite, meta)].filter(Boolean).join(" / ").replace(/≈ ¥/g, "¥") || undefined,
      },
    ];
  }
  return [{ primary: `${display(price.amount)} ${unit} / ${mode}`, reference: cnyReference(price.amount, meta) }];
}
