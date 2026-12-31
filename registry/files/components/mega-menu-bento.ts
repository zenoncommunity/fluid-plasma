/**
 * Registers `<fp-mega-menu-bento>` and exports the corresponding element class.
 *
 * @module
 */

import { FpMegaMenu } from "./mega-menu.ts";

/**
 * A mega menu whose panel is a bento of accent cards and link rows. The bar,
 * the neck and the open and close behaviour come from `fp-mega-menu`.
 *
 * A card is a `slot="card"` link with `data-tone` `zen`, `quasar`, `plasma` or
 * `raised`, holding a `strong` title, a `span` note, an optional `data-action`
 * line and an optional `svg data-art` drawing. Rows go in a `slot="column"`
 * element. Card order sets the place:
 *
 * - `tall`: feature, wide, small, small.
 * - `hero`: wide, small, small, feature.
 * - `mosaic`: feature, small, wide, tall.
 *
 * Anatomy from `06.15 Mega menu bento` in `design/fluid-plasma.figcraft`.
 *
 * @event menu-toggle - Fired when the reader opens or closes a panel. `detail.open` and `detail.value`.
 * @slot brand - The wordmark or product name.
 * @slot - The `fp-nav-item` elements.
 * @slot panel - One bento panel per expandable item.
 */
export class FpMegaMenuBento extends FpMegaMenu {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-mega-menu-bento";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["value", "inline", "label", "layout"];

  /** Arrangement of the cards and rows. @property */
  layout: "tall" | "hero" | "mosaic" = "tall";
}

FpMegaMenuBento.define();

/** Supported values of `FpMegaMenuBento.layout`. */
export type FpMegaMenuBentoLayout = FpMegaMenuBento["layout"];
