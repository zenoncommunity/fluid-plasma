/**
 * Registers the built-in chip artwork with FpBadge and exports the vector paths by chip name.
 *
 * @module
 */

import { FpBadge } from "./badge.ts";
import { CHIP_ART } from "./chip-art.ts";

FpBadge.registerChips(CHIP_ART);

export { CHIP_ART };
