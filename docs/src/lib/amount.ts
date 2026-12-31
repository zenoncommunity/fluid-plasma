import {
  QSR_TOKEN_STANDARD,
  ZNN_TOKEN_STANDARD,
} from "../../../packages/components/src/runtime/amount.ts";

export type Native = "ZNN" | "QSR";

export const NATIVE: Record<Native, string> = {
  ZNN: ZNN_TOKEN_STANDARD,
  QSR: QSR_TOKEN_STANDARD,
};

const DECIMALS = 8;

export function baseUnits(amount: string): string {
  const [whole, fraction = ""] = amount.replaceAll(",", "").split(".");
  return String(BigInt(`${whole}${fraction.padEnd(DECIMALS, "0")}`));
}

export const tokenAmount = (amount: string, symbol: Native = "ZNN", extra = ""): string =>
  `<fp-amount value="${baseUnits(amount)}" decimals="${DECIMALS}" symbol="${symbol}" token="${NATIVE[symbol]}"${extra}></fp-amount>`;

export const tokenName = (symbol: Native): string =>
  `<fp-amount symbol="${symbol}" token="${NATIVE[symbol]}"></fp-amount>`;
