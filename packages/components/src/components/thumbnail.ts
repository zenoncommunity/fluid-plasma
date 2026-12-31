/**
 * Registers `<fp-thumbnail>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconImage } from "@znn/fp-icons/icons/image.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { safeUrl } from "../runtime/markdown.ts";
import { ensureGlyph, ensurePart, removePart, setAttr } from "../runtime/parts.ts";

FpIcon.provide([iconImage, iconX]);

/** Supported thumbnail size values for `fp-thumbnail`. */
export type FpThumbnailSize = "s" | "m" | "l";

/**
 * A small preview of a picture or file that opens it.
 *
 * Anatomy from `11.11 Thumbnail` in `design/fluid-plasma.figcraft`.
 *
 * @event open - Fired when the preview is pressed.
 * @event remove - Fired when the remove button is pressed. Cancel it to keep the thumbnail.
 */
export class FpThumbnail extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-thumbnail";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["src", "label", "size", "href", "loading", "removable"];

  /** Image address. @property */
  src: string = "";
  /** Accessible name of the picture. @property */
  label: string = "";
  /** 40, 64 or 96 pixels. @property */
  size: FpThumbnailSize = "m";
  /** Makes the preview a link. @property */
  href: string = "";
  /** Shows an empty placeholder. @property */
  loading: boolean = false;
  /** Adds a remove button. @property */
  removable: boolean = false;

  #failed = "";

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("error", this.#onError, true);
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("error", this.#onError, true);
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.label.trim()) this.warnMissingAccessibleName();
  }

  #sync(): void {
    if (!this.isConnected) return;
    const missing = Boolean(this.src) && this.#failed === this.src;
    this.setState(this.loading ? "loading" : missing ? "error" : "ready");
    if (this.loading) {
      removePart(this, "remove");
      removePart(this, "open");
      const bone = ensurePart(this, "span", "bone");
      setAttr(bone, "role", "img");
      setAttr(bone, "aria-busy", "true");
      setAttr(bone, "aria-label", this.label || "Loading");
      return;
    }
    removePart(this, "bone");
    const url = safeUrl(this.href);
    const open = ensurePart(this, url ? "a" : "button", "open");
    if (open instanceof HTMLButtonElement) open.type = "button";
    setAttr(open, "href", url);
    setAttr(open, "aria-label", missing ? `${this.label}, preview unavailable` : this.label);
    if (this.firstElementChild !== open) this.prepend(open);
    if (missing) {
      removePart(open, "image");
      ensureGlyph(open, "missing", "image");
    } else {
      removePart(open, "missing");
      if (this.src) {
        const image = ensurePart(open, "img", "image");
        image.alt = "";
        image.loading = "lazy";
        image.decoding = "async";
        setAttr(image, "src", this.src);
      } else {
        removePart(open, "image");
      }
    }
    if (!this.removable) {
      removePart(this, "remove");
      return;
    }
    const remove = ensurePart(this, "button", "remove");
    remove.type = "button";
    setAttr(remove, "aria-label", `Remove ${this.label}`.trim());
    ensureGlyph(remove, "glyph", "x");
  }

  #onError = (event: Event): void => {
    if (!(event.target instanceof HTMLImageElement)) return;
    this.#failed = this.src;
    this.#sync();
  };

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-fp-part="remove"]')) {
      if (emit(this, "remove", { cancelable: true })) this.remove();
    } else if (target.closest('[data-fp-part="open"]')) {
      emit(this, "open");
    }
  };
}

FpThumbnail.define();
