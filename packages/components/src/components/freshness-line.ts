/**
 * Registers `<fp-freshness-line>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconWarning } from "@znn/fp-icons/icons/warning.ts";
import { iconXCircle } from "@znn/fp-icons/icons/x-circle.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import {
  ensureGlyph,
  ensurePart,
  orderParts,
  removePart,
  setAttr,
  setText,
} from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconWarning, iconXCircle]);

FpSpinner.define();

const FRESHNESS = {
  fresh: { message: "Up to date", glyph: "", action: "" },
  stale: { message: "Out of date", glyph: "warning", action: "Refresh" },
  refreshing: { message: "Updating", glyph: "", action: "" },
  offline: { message: "Not connected", glyph: "x-circle", action: "Retry" },
} as const;

/**
 * Says how current the numbers on screen are. Live data shows a moving liquid
 * droplet. Stale and offline data show an icon and offer a way back.
 *
 * Anatomy from `09.10 Freshness line` in `design/fluid-plasma.figcraft`.
 *
 * @event freshness-refresh - Fired by the Refresh and Retry buttons.
 */
export class FpFreshnessLine extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-freshness-line";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["state", "message"];

  /** How current the data is. @property */
  state: "fresh" | "stale" | "refreshing" | "offline" = "fresh";
  /** Words shown beside the indicator, such as `Updated 4 seconds ago`. @property */
  message: string = "";

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #build(): void {
    if (!this.isConnected) return;
    const view = FRESHNESS[this.state] ?? FRESHNESS.fresh;
    if (view.glyph) {
      removePart(this, "droplet");
      setAttr(ensureGlyph(this, "glyph", view.glyph), "aria-hidden", "true");
    } else {
      removePart(this, "glyph");
      const droplet = ensurePart(this, "span", "droplet");
      setAttr(droplet, "aria-hidden", "true");
      if (!droplet.firstElementChild) {
        const drop = document.createElement("fp-spinner");
        drop.setAttribute("variant", "droplet");
        drop.setAttribute("size", "s");
        droplet.append(drop);
      }
    }
    const message = ensurePart(this, "span", "message");
    setAttr(message, "role", "status");
    setText(message, this.message || view.message);
    if (view.action) {
      const button = ensurePart(this, "button", "action");
      button.type = "button";
      setText(button, view.action);
    } else removePart(this, "action");
    orderParts(this, ["droplet", "glyph", "message", "action"]);
  }

  #onClick = (event: Event): void => {
    if ((event.target as Element).closest('[data-fp-part="action"]')) {
      emit(this, "freshness-refresh");
    }
  };
}

FpFreshnessLine.define();

/** Supported values of `FpFreshnessLine.state`. */
export type FpFreshnessState = FpFreshnessLine["state"];
