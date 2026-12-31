/**
 * Registers `<fp-footer>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";

/**
 * The closing panel of a product: columns of links, a rule, then the product
 * name and a legal link.
 *
 * Give each column `slot="column"` with a heading and links inside it. Put the
 * product name or wordmark in `slot="brand"` and the closing link or notice in
 * `slot="legal"`. Columns stack when the footer is narrow.
 *
 * Anatomy from `07.05 Footer` in `design/fluid-plasma.figcraft`.
 *
 * @slot column - One column of links.
 * @slot brand - The product name or wordmark.
 * @slot legal - A source link or legal notice.
 */
export class FpFooter extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-footer";
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["column", "brand", "legal"];

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (this.hasAttribute("role")) return;
    if (this.closest("article, aside, main, nav, section")) return;
    this.setAttribute("role", "contentinfo");
  }
}

FpFooter.define();
