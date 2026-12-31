/**
 * Registers `<fp-blockquote>` and exports the corresponding element class.
 *
 * @module
 */

import { adoptChildren } from "../runtime/adopt.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { safeUrl } from "../runtime/markdown.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

/**
 * A passage quoted from somewhere else, with its source underneath.
 *
 * Anatomy from `11.04 Blockquote` in `design/fluid-plasma.figcraft`.
 *
 * @slot - The quoted words.
 */
export class FpBlockquote extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-blockquote";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["source", "href"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Who or what is quoted. @property */
  source: string = "";
  /** Web address of the source. @property */
  href: string = "";

  #observer: MutationObserver | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #sync(): void {
    if (!this.isConnected) return;
    const figure = ensurePart(this, "figure", "figure");
    const quote = ensurePart(figure, "blockquote", "quote");
    adoptChildren(this, () => quote);
    if (!this.source) {
      removePart(figure, "source");
      setAttr(quote, "cite", null);
      this.#observer?.takeRecords();
      return;
    }
    const caption = ensurePart(figure, "figcaption", "source");
    const url = safeUrl(this.href);
    if (url) {
      const anchor = ensurePart(caption, "a", "link");
      setAttr(anchor, "href", url);
      setText(anchor, this.source);
      if (caption.childNodes.length !== 1 || caption.firstChild !== anchor) {
        caption.replaceChildren(anchor);
      }
      setAttr(quote, "cite", url);
    } else {
      if (caption.childElementCount > 0 || caption.textContent !== this.source) {
        caption.replaceChildren(this.source);
      }
      setAttr(quote, "cite", null);
    }
    this.#observer?.takeRecords();
  }
}

FpBlockquote.define();
