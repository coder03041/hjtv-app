import type { BillingSnapshot, BillingTransaction, BillingWallet, PaymentCurrency } from "@toonflow/multi-tenant-billing/config";
import {
  addDecimalAmounts as sharedAddDecimalAmounts,
  convertPaymentToPoints,
  convertPointsToFiat,
  decimalToMicros,
  formatPointsDisplay as sharedFormatPointsDisplay,
  getDefaultPointsConfig,
} from "@toonflow/multi-tenant-billing/config";

export type {
  BillingCurrency, BillingPurchaseSummary, BillingTransaction, BillingWallet, PaymentCurrency,
  PointsConfig, PointsConfigSnapshot, PublicPointsMeta, RechargePackage,
} from "@toonflow/multi-tenant-billing/config";
export { billingPointsPurchaseSchema, pointsConfigSchema, rechargePackageIdPattern, rechargePackageSchema } from "@toonflow/multi-tenant-billing/config";

export type SaleCurrency = "POINTS" | "CNY" | "USD";
export type PointsWallet = BillingWallet;
export type PointsTransaction = BillingTransaction & { memberUserName?: string };
export type PointsSnapshot = BillingSnapshot;

export const decimalPattern = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,6})?$/;
export const defaultPointsConfig = getDefaultPointsConfig;

export function decimalMicros(value: string): bigint | null {
  try { return decimalToMicros(value); }
  catch { return null; }
}

export function addDecimalAmounts(left: string, right: string) {
  try { return sharedAddDecimalAmounts(left || "0", right || "0"); }
  catch { return ""; }
}

export function convertPaymentToPointsSafe(paymentAmount: string, rate: string) {
  try { return convertPaymentToPoints(paymentAmount || "0", rate); }
  catch { return ""; }
}

export function convertPointsToCny(points: string, rate: string) {
  try { return convertPointsToFiat(points || "0", rate, 6); }
  catch { return ""; }
}

export function formatPointsDisplay(value: string, decimals: number) {
  try { return sharedFormatPointsDisplay(value || "0", decimals); }
  catch { return value; }
}

export function formatAmount(value: string, intlLocale: string, fractionDigits = 6) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return value;
  return new Intl.NumberFormat(intlLocale, { maximumFractionDigits: fractionDigits }).format(parsed);
}

export function paymentSymbol(currency: PaymentCurrency) {
  return currency === "CNY" ? "¥" : "$";
}

export function bonusRate(basePoints: string, bonusPoints: string) {
  const base = decimalMicros(basePoints);
  const bonus = decimalMicros(bonusPoints);
  if (base === null || bonus === null || base === 0n || bonus === 0n) return "";
  const percent = Number(bonus * 10000n / base) / 100;
  return `${Number.isInteger(percent) ? percent : percent.toFixed(1)}%`;
}

export function isValidRate(value: string) {
  const micros = decimalMicros(value.trim());
  return micros !== null && micros > 0n;
}
