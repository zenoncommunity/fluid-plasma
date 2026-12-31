/**
 * Registers `<fp-overlay>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";
import { adoptSlot, ensurePart, removePart, setAttr } from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpSpinner.define();

/**
 * A scrim over a picture or a panel. Actions rise on hover or keyboard focus,
 * and `loading` covers the content with a spinner. Where there is no hover,
 * the actions stay visible.
 *
 * Anatomy from `08.09 Overlay` in `design/fluid-plasma.figcraft`.
 *
 * @slot - The content under the scrim.
 * @slot actions - Buttons shown over the scrim.
 */
export class FpOverlay extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-overlay";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["position", "loading", "open", "label"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "actions"];

  /** A strip along the bottom, or the whole surface. @property */
  position: "bottom" | "center" = "bottom";
  /** Covers the content while it loads. @property */
  loading: boolean = false;
  /** Keeps the scrim and actions showing. @property */
  open: boolean = false;
  /** Accessible name of the loading spinner. @property */
  label: string = "Loading";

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
    const scrim = ensurePart(this, "div", "scrim");
    setAttr(scrim, "aria-hidden", "true");
    adoptSlot(this, this, "actions");
    setAttr(this, "aria-busy", this.loading ? "true" : null);
    if (this.loading) {
      const spinner = ensurePart(this, "fp-spinner" as "div", "spinner");
      setAttr(spinner, "tone", "current");
      setAttr(spinner, "label", this.label);
    } else {
      removePart(this, "spinner");
    }
    const actions = this.querySelector<HTMLElement>(':scope > [data-fp-part="actions"]');
    if (actions) actions.inert = this.loading;
    this.#observer?.takeRecords();
  }
}

FpOverlay.define();
