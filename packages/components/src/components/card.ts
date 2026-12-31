/**
 * Registers `<fp-card>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";

/**
 * A borderless card. Place children with slot="media", "header" or "actions";
 * everything else is the body. Set `interactive` when the card contains one
 * primary link: the whole card becomes its hit area.
 *
 * Anatomy from `10.02 Card` in `design/fluid-plasma.figcraft`.
 *
 * @slot - The body.
 * @slot media - An image or picture, flush with the top edge.
 * @slot header - The title.
 * @slot actions - Buttons or links at the bottom.
 */
export class FpCard extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-card";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["surface", "selected", "loading", "interactive"];

  /** An ink fill, or the page's first raised orbit. @property */
  surface: "ink" | "orbit" = "ink";
  /** Rings the card and marks its header with a check. @property */
  selected: boolean = false;
  /** Swaps the content for placeholder bars. @property */
  loading: boolean = false;
  /** Makes the whole card the hit area of its one link. @property */
  interactive: boolean = false;

  #bones: HTMLSpanElement | null = null;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.loading) {
      if (this.#bones?.isConnected) this.removeAttribute("aria-busy");
      this.#bones?.remove();
      return;
    }
    if (!this.#bones) {
      this.#bones = document.createElement("span");
      this.#bones.className = "bones";
      this.#bones.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 4; i++) this.#bones.append(document.createElement("i"));
    }
    this.setAttribute("aria-busy", "true");
    if (this.#bones.parentElement !== this) this.append(this.#bones);
  }
}

FpCard.define();

/** Supported values of `FpCard.surface`. */
export type FpCardSurface = FpCard["surface"];
