/**
 * Registers `<fp-mobile-list-row>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconArrowDown } from "@znn/fp-icons/icons/arrow-down.ts";
import { iconArrowUp } from "@znn/fp-icons/icons/arrow-up.ts";
import { iconClock } from "@znn/fp-icons/icons/clock.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconArrowDown, iconArrowUp, iconClock, iconX]);

FpSpinner.define();

const MOBILE_KINDS = {
  sent: ["Sent", "arrow-up"],
  received: ["Received", "arrow-down"],
  pending: ["Pending", "clock"],
  failed: ["Failed", "x"],
} as const;

/**
 * A transaction row for narrow screens. The type picks the title and the
 * `<fp-icon>`, or a moving droplet while pending. The amount is shown as given,
 * sign included.
 *
 * Anatomy from `12.10 Mobile list row` in `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the row is activated.
 */
export class FpMobileListRow extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-mobile-list-row";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "type",
    "label",
    "address",
    "amount",
    "age",
    "href",
    "loading",
  ];

  /** Kind of transaction. @property */
  type: "sent" | "received" | "pending" | "failed" = "sent";
  /** Title, when the type name is not enough. @property */
  label: string = "";
  /** Counterparty. @property */
  address: string = "";
  /** Formatted amount. @property */
  amount: string = "";
  /** Formatted age. @property */
  age: string = "";
  /** Turns the row into a link. @property */
  href: string = "";
  /** Shows placeholders. @property */
  loading: boolean = false;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #build(): void {
    if (!this.isConnected) return;
    const tag = this.loading ? "div" : this.href ? "a" : "button";
    if (!this.querySelector(':scope > [data-fp-part="control"]')) this.replaceChildren();
    const previous = this.querySelector<HTMLElement>(':scope > [data-fp-part="control"]');
    const control = ensurePart(this, tag, "control");
    if (previous !== control) control.replaceChildren();
    setAttr(this, "aria-busy", this.loading ? "true" : null);
    if (this.loading) {
      setAttr(control, "role", "img");
      setAttr(control, "aria-label", "Loading");
      for (const part of ["tile", "lines", "figure"]) ensurePart(control, "span", part);
      return;
    }
    if (control instanceof HTMLButtonElement) control.type = "button";
    if (control instanceof HTMLAnchorElement) setAttr(control, "href", this.href);
    const [title, glyph] = MOBILE_KINDS[this.type] ?? MOBILE_KINDS.sent;
    const tile = ensurePart(control, "span", "glyph");
    if (this.type === "pending") {
      removePart(tile, "icon");
      if (!tile.querySelector(':scope > [data-fp-part="blob"]')) {
        const blob = document.createElement("fp-spinner");
        blob.setAttribute("data-fp-part", "blob");
        blob.setAttribute("variant", "droplet");
        blob.setAttribute("size", "s");
        blob.setAttribute("tone", "current");
        blob.setAttribute("aria-hidden", "true");
        tile.append(blob);
      }
    } else {
      removePart(tile, "blob");
      ensureGlyph(tile, "icon", glyph);
    }
    const words = ensurePart(control, "span", "words");
    setText(ensurePart(words, "span", "title"), this.label || title);
    setText(ensurePart(words, "span", "address"), this.address);
    const figures = ensurePart(control, "span", "figures");
    setText(ensurePart(figures, "span", "amount"), this.amount);
    setText(ensurePart(figures, "span", "age"), this.age);
  }
}

FpMobileListRow.define();

/** Supported values of `FpMobileListRow.type`. */
export type FpMobileListRowType = FpMobileListRow["type"];
