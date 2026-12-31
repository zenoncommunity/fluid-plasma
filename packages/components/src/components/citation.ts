/**
 * Registers `<fp-citation>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconLink } from "@znn/fp-icons/icons/link.ts";
import { safeUrl } from "../runtime/markdown.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpPopover } from "./popover.ts";

FpIcon.provide([iconLink]);

/**
 * A numbered or named marker after a claim. Resting the pointer on it, focusing
 * it or pressing it pours out a card naming the source.
 *
 * Anatomy from `11.08 Citation` in `design/fluid-plasma.figcraft`.
 *
 * @event popover-toggle - Fired when the card opens or closes. `detail.open`.
 * @slot - Extra detail under the source address.
 */
export class FpCitation extends FpPopover {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-citation";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [...FpPopover.props, "number", "source", "origin", "href"];
  /** Named content slots and the default slot accepted by this element. */
  static override slots: string[] = ["default"];

  /** Number shown in the marker. @property */
  number: string = "1";
  /** Name shown in the marker in place of the number. @property */
  source: string = "";
  /** Where the source lives, such as a host name. @property */
  origin: string = "";
  /** Web address the origin links to. @property */
  href: string = "";

  /** Preferred side and alignment relative to the trigger. */
  override placement: FpPopover["placement"] = "top";

  #marker: HTMLButtonElement | null = null;

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#marker = null;
  }

  /** Returns opening and closing delays for pointer hover. */
  protected override hoverDelays(): {
    /** Delay before opening. */
    open: number;
    /** Delay before closing. */
    close: number;
  } {
    return { open: 250, close: 220 };
  }

  /** Returns the panel corner radius in pixels. */
  protected override panelCorner(): number {
    return 18;
  }

  /** Whether the panel includes a close button. */
  protected override closeable(): boolean {
    return false;
  }

  #syncMarker(): HTMLButtonElement {
    const marker = ensurePart(this, "button", "marker");
    marker.type = "button";
    marker.slot = "trigger";
    if (this.firstElementChild !== marker) this.prepend(marker);
    const name = this.source || this.number;
    if (this.source) ensureGlyph(marker, "glyph", "link");
    else removePart(marker, "glyph");
    setText(ensurePart(marker, "span", "name"), name);
    setAttr(marker, "aria-label", `Source ${name}${this.heading ? `: ${this.heading}` : ""}`);
    this.#marker = marker;
    return marker;
  }

  /** Finds the element that activates this panel. */
  protected override resolveTrigger(): HTMLElement {
    return this.#marker?.parentElement === this ? this.#marker : this.#syncMarker();
  }

  /** Builds the panel structure and returns the container for its content. */
  protected override fill(panel: HTMLElement): Element {
    this.#syncMarker();
    const body = super.fill(panel);
    const text = this.origin || this.href;
    if (!text) {
      removePart(body, "origin");
      return body;
    }
    const url = safeUrl(this.href);
    const origin = ensurePart(body, url ? "a" : "span", "origin");
    setAttr(origin, "href", url);
    setText(origin, text);
    if (body.firstElementChild !== origin) body.prepend(origin);
    return body;
  }
}

FpCitation.define();
