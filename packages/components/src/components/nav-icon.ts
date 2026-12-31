/**
 * Registers `<fp-nav-icon>` and exports the corresponding element class.
 *
 * @module
 */

import { html } from "@elenajs/core";
import { FpBase } from "../runtime/fp-base.ts";

/**
 * A round icon tile that marks a destination.
 *
 * Anatomy from `06.07 Nav icon` in `design/fluid-plasma.figcraft`.
 */
export class FpNavIcon extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-nav-icon";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["icon", "tone", "size", "label"];

  /** Name of the fp-icon in the tile. @property */
  icon: string = "";
  /** Fill of the tile. @property */
  tone: "zen" | "quasar" | "ink" = "zen";
  /** `s` is 28px, `m` 36px and `l` 44px. @property */
  size: "s" | "m" | "l" = "m";
  /** Accessible name. Empty marks the tile as decoration. @property */
  label: string = "";

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return html`<fp-icon name="${this.icon}"></fp-icon>`;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (this.label) {
      this.setAttribute("role", "img");
      this.setAttribute("aria-label", this.label);
      this.removeAttribute("aria-hidden");
    } else {
      this.removeAttribute("role");
      this.removeAttribute("aria-label");
      this.setAttribute("aria-hidden", "true");
    }
  }
}

FpNavIcon.define();

/** Supported values of `FpNavIcon.tone`. */
export type FpNavIconTone = FpNavIcon["tone"];
/** Supported values of `FpNavIcon.size`. */
export type FpNavIconSize = FpNavIcon["size"];
