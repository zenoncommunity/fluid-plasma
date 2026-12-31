import { networkOfMomentumWordmark } from "./network-of-momentum-wordmark.ts";
import { nomWordmark } from "./nom-wordmark.ts";
import { qsrLogomark } from "./qsr-logomark.ts";
import type { FpBrandMark } from "./svg.ts";
import { zenonLogomark } from "./zenon-logomark.ts";
import { zenonWordmark } from "./zenon-wordmark.ts";

export { brandSvg, type FpBrandMark, type FpBrandSvgOptions } from "./svg.ts";
export { networkOfMomentumWordmark, nomWordmark, qsrLogomark, zenonLogomark, zenonWordmark };

export const brandMarks: readonly FpBrandMark[] = [
  zenonLogomark,
  qsrLogomark,
  zenonWordmark,
  networkOfMomentumWordmark,
  nomWordmark,
];
