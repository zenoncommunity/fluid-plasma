/**
 * Registers `<fp-asset-card>` and `<fp-asset-card-stack>` and exports the corresponding element classes.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";
import { mountCardStack, type CardStackHandle } from "../runtime/motion/card-stack.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

const CARD_HEIGHT = "108";

/**
 * A balance on an ink card. Its detail line opens on hover or focus.
 *
 * Anatomy from `10.01 Asset card` in `design/fluid-plasma.figcraft`.
 */
export class FpAssetCard extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-asset-card";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["heading", "amount", "symbol", "detail", "tone", "open"];

  /** What the amount is. @property */
  heading: string = "Balance";
  /** The figure, already formatted. @property */
  amount: string = "";
  /** Token symbol. @property */
  symbol: string = "";
  /** Second line, shown when the card opens. @property */
  detail: string = "";
  /** Colour of the symbol. @property */
  tone: "zen" | "quasar" = "zen";
  /** Keeps the detail showing. @property */
  open: boolean = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#sync();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #sync(): void {
    if (!this.isConnected) return;
    setText(ensurePart(this, "span", "heading"), this.heading);
    const figure = ensurePart(this, "span", "figure");
    setText(ensurePart(figure, "span", "amount"), this.amount);
    setText(ensurePart(figure, "span", "symbol"), this.symbol);
    const stacked = this.parentElement?.localName === "fp-asset-card-stack";
    if (this.detail) {
      const more = ensurePart(this, "span", "more");
      more.setAttribute("data-fp-card-more", "");
      setText(ensurePart(more, "span", "detail"), this.detail);
    } else {
      removePart(this, "more");
    }
    if (stacked) return;
    setAttr(this, "tabindex", this.detail && !this.open ? "0" : null);
  }
}

FpAssetCard.define();

/**
 * Asset cards drawn as one liquid outline. Hover or tap opens a card, dragging
 * pulls it off until the neck snaps, and Enter sets it apart.
 *
 * Anatomy from `Asset card stack` on `10.01 Asset card` in
 * `design/fluid-plasma.figcraft`; motion from `spikes/fluid-button/cards.js`.
 *
 * @slot - The `fp-asset-card` elements.
 */
export class FpAssetCardStack extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-asset-card-stack";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label"];

  /** Accessible name of the stack. @property */
  label: string = "Balances";

  #stack: CardStackHandle | null = null;
  #cards: Element[] = [];
  #observer: MutationObserver | null = null;

  /** Index of the card in use, or -1. */
  get active(): number {
    return this.#stack?.active ?? -1;
  }

  /** Index of the card set apart from the keyboard, or -1. */
  get pulled(): number {
    return this.#stack?.pulled ?? -1;
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
    queueMicrotask(() => this.#sync());
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#observer?.disconnect();
    this.#observer = null;
    this.#drop();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #drop(): void {
    this.#stack?.dispose();
    this.#stack = null;
    this.#cards = [];
  }

  #sync(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", "group");
    setAttr(this, "aria-label", this.label);
    const cards = [...this.querySelectorAll(":scope > fp-asset-card")];
    const same =
      cards.length === this.#cards.length && cards.every((card, i) => card === this.#cards[i]);
    if (same) return;
    this.#drop();
    if (!cards.length) return;
    for (const card of cards) {
      card.removeAttribute("tabindex");
      if (!card.hasAttribute("data-fp-card-height")) {
        card.setAttribute("data-fp-card-height", CARD_HEIGHT);
      }
    }
    this.#cards = cards;
    this.#stack = mountCardStack(this, { cardSelector: ":scope > fp-asset-card" });
  }
}

FpAssetCardStack.define();
