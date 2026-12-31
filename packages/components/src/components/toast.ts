/**
 * Registers `<fp-toast>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCheckCircle } from "@znn/fp-icons/icons/check-circle.ts";
import { iconInfo } from "@znn/fp-icons/icons/info.ts";
import { iconWarning } from "@znn/fp-icons/icons/warning.ts";
import { iconXCircle } from "@znn/fp-icons/icons/x-circle.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import {
  adoptSlot,
  ensureDismiss,
  ensureGlyph,
  ensurePart,
  orderParts,
  removePart,
  setAttr,
  setText,
} from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconCheckCircle, iconInfo, iconWarning, iconX, iconXCircle]);

FpSpinner.define();

const TOAST_GLYPHS = {
  neutral: "info",
  info: "info",
  success: "check-circle",
  warning: "warning",
  error: "x-circle",
} as const;

/**
 * A short report about something that just happened, on an ink panel. Errors
 * and warnings are alerts. The others are polite status messages.
 *
 * The layout follows the content: a `description` adds a second line, a
 * `slot="action"` child sits beside the heading, and `count` shows how many
 * toasts are stacked behind this one.
 *
 * Anatomy from `08.10 Toast` in `design/fluid-plasma.figcraft`.
 *
 * @event toast-dismiss - Cancelable. Fired by the close button before the toast hides.
 * @slot action - One button, such as `<fp-button variant="nested" size="s">`.
 */
export class FpToast extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-toast";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["status", "heading", "description", "count", "persistent"];

  /** What kind of report it is. @property */
  status: "neutral" | "info" | "success" | "warning" | "error" | "loading" = "neutral";
  /** The report in a few words. @property */
  heading: string = "";
  /** A second line of detail. @property */
  description: string = "";
  /** Number of stacked toasts. @property */
  count: string = "";
  /** Removes the close button. @property */
  persistent: boolean = false;

  #observer: MutationObserver | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#observer = new MutationObserver(() => this.#build());
    this.#observer.observe(this, { childList: true });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  /** Hides the toast unless `toast-dismiss` is cancelled. */
  dismiss(): boolean {
    if (!emit(this, "toast-dismiss", { cancelable: true })) return false;
    this.hidden = true;
    return true;
  }

  #build(): void {
    if (!this.isConnected) return;
    const urgent = this.status === "error" || this.status === "warning";
    setAttr(this, "role", urgent ? "alert" : "status");
    setAttr(this, "aria-busy", this.status === "loading" ? "true" : null);
    const row = ensurePart(this, "div", "row");
    if (row !== this.firstElementChild) this.prepend(row);
    if (this.status === "loading") {
      removePart(row, "glyph");
      const spinner = ensurePart(row, "span", "spinner");
      setAttr(spinner, "aria-hidden", "true");
      if (!spinner.firstElementChild) {
        const drop = document.createElement("fp-spinner");
        drop.setAttribute("variant", "pair");
        drop.setAttribute("size", "s");
        spinner.append(drop);
      }
    } else {
      removePart(row, "spinner");
      ensureGlyph(row, "glyph", TOAST_GLYPHS[this.status] ?? "info");
    }
    setText(ensurePart(row, "span", "heading"), this.heading);
    if (this.count) setText(ensurePart(row, "span", "count"), this.count);
    else removePart(row, "count");
    adoptSlot(this, row, "action");
    if (this.persistent) removePart(row, "close");
    else ensureDismiss(row, "Dismiss");
    orderParts(row, ["spinner", "glyph", "heading", "count", "action", "close"]);
    if (this.description) setText(ensurePart(this, "span", "description"), this.description);
    else removePart(this, "description");
    this.#observer?.takeRecords();
  }

  #onClick = (event: Event): void => {
    const close = (event.target as Element).closest('[data-fp-part="close"]');
    if (close && close.closest("fp-toast") === this) this.dismiss();
  };
}

FpToast.define();

/** Supported values of `FpToast.status`. */
export type FpToastStatus = FpToast["status"];
