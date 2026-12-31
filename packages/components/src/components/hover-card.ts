/**
 * Registers `<fp-hover-card>` and exports the corresponding element class.
 *
 * @module
 */

import { ensurePart, removePart, setAttr } from "../runtime/parts.ts";
import { FpPopover } from "./popover.ts";

/**
 * A rich preview that pours from under its trigger after a short rest of the
 * pointer, or on keyboard focus. It stays while the pointer travels into it.
 *
 * Anatomy from `08.04 Hover card` in `design/fluid-plasma.figcraft`.
 *
 * @event popover-toggle - Fired when the card opens or closes. `detail.open`.
 * @slot trigger - The link or word the card describes.
 * @slot - The card content.
 */
export class FpHoverCard extends FpPopover {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-hover-card";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [...FpPopover.props, "loading"];

  /** Shows placeholder lines while the content loads. @property */
  loading: boolean = false;

  /** Milliseconds the pointer rests before the card opens. */
  openDelay: number = 250;
  /** Milliseconds the card waits for the pointer to come back. */
  closeDelay: number = 220;

  /** Returns opening and closing delays for pointer hover. */
  protected override hoverDelays(): {
    /** Delay before opening. */
    open: number;
    /** Delay before closing. */
    close: number;
  } {
    return { open: this.openDelay, close: this.closeDelay };
  }

  /** Returns the panel corner radius in pixels. */
  protected override panelCorner(): number {
    return 22;
  }

  /** Builds the panel structure and returns the container for its content. */
  protected override fill(panel: HTMLElement): Element {
    const body = super.fill(panel);
    setAttr(panel, "aria-busy", this.loading ? "true" : null);
    setAttr(body, "hidden", this.loading ? "" : null);
    if (this.loading) {
      const bones = ensurePart(panel, "div", "loading");
      setAttr(bones, "role", "status");
      setAttr(bones, "aria-label", "Loading");
      for (const name of ["first", "second", "third"]) ensurePart(bones, "span", name);
    } else {
      removePart(panel, "loading");
    }
    return body;
  }
}

FpHoverCard.define();
