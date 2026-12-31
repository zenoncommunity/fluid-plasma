/**
 * Registers `<fp-divider>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";

/**
 * A hairline that separates content, with an optional label.
 *
 * Anatomy from `07.04 Divider` in `design/fluid-plasma.figcraft`.
 *
 * @slot - The label.
 */
export class FpDivider extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-divider";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["orientation", "align", "surface"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Direction of the line. @property */
  orientation: "horizontal" | "vertical" = "horizontal";
  /** Where the label sits on the line. @property */
  align: "center" | "start" = "center";
  /** `ink` draws the line for a dark surface. @property */
  surface: "page" | "ink" = "page";

  #ownsName = false;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.hasAttribute("role")) this.setAttribute("role", "separator");
    this.setAttribute("aria-orientation", this.orientation);
    const label = this.textContent.trim();
    this.toggleAttribute("data-label", Boolean(label));
    if (!this.hasAttribute("aria-label")) this.#ownsName = true;
    if (!this.#ownsName) return;
    if (label) this.setAttribute("aria-label", label);
    else this.removeAttribute("aria-label");
  }
}

FpDivider.define();

/** Supported values of `FpDivider.orientation`. */
export type FpDividerOrientation = FpDivider["orientation"];
/** Supported values of `FpDivider.align`. */
export type FpDividerAlign = FpDivider["align"];
/** Supported values of `FpDivider.surface`. */
export type FpDividerSurface = FpDivider["surface"];
