import {
  formatAmount as exactAmount,
  QSR_TOKEN_STANDARD,
  ZNN_TOKEN_STANDARD,
} from "../../../../packages/components/src/runtime/amount.ts";

export type Tone = "znn" | "qsr" | "neutral" | "alt1" | "alt2";

export const ZNN = ZNN_TOKEN_STANDARD;
export const QSR = QSR_TOKEN_STANDARD;

const COMPACT_FORMAT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});
const GROUPED_FORMAT = new Intl.NumberFormat("en-US");

export function tokenTone(tokenStandard: string): Tone {
  if (tokenStandard === ZNN) return "znn";
  if (tokenStandard === QSR) return "qsr";
  if (!tokenStandard) return "neutral";
  let hash = 0;
  for (let i = 0; i < tokenStandard.length; i++) hash += tokenStandard.charCodeAt(i);
  return hash % 2 ? "alt1" : "alt2";
}

export function decimalString(raw: string, decimals: number): string {
  const negative = raw.startsWith("-");
  const digits = (negative ? raw.slice(1) : raw).padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = decimals ? `.${digits.slice(digits.length - decimals)}` : "";
  return `${negative ? "-" : ""}${whole}${fraction}`;
}

export const toNumber = (raw: string, decimals: number): number =>
  Number(decimalString(raw, decimals));

export const formatAmount = (raw: string, decimals: number): string =>
  exactAmount(raw, decimals) ?? raw;

export const compactAmount = (raw: string, decimals: number): string =>
  COMPACT_FORMAT.format(decimalString(raw, decimals) as Intl.StringNumericLiteral);

export const compact = (value: number): string => COMPACT_FORMAT.format(value);

export const grouped = (value: number): string => GROUPED_FORMAT.format(value);

export const sumRaw = (values: readonly string[]): string =>
  String(values.reduce((sum, value) => sum + BigInt(value), 0n));

export function shareOf(part: string, total: string): number {
  const whole = BigInt(total);
  if (whole === 0n) return 0;
  return Number((BigInt(part) * 1_000_000n) / whole) / 1_000_000;
}

export function percent(share: number, places = 1): string {
  const value = share * 100;
  if (value > 0 && value < 10 ** -places) return `Under ${10 ** -places}%`;
  return `${value.toFixed(places)}%`;
}

export function truncateMiddle(text: string, side: number): string {
  if (!side || text.length <= side * 2 + 1) return text;
  return `${text.slice(0, side)}…${text.slice(-side)}`;
}
