/**
 * Registers `<fp-chat-system-message>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconWarning } from "@znn/fp-icons/icons/warning.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, removePart, setAttr } from "../runtime/parts.ts";

FpIcon.provide([iconWarning]);

/** Supported chat system message type values for `fp-chat-system-message`. */
export type FpChatSystemMessageType = "note" | "divider" | "warning";

/**
 * A line in a conversation that nobody wrote: who joined, which day follows, or
 * what needs care.
 *
 * Anatomy from `13.04 Chat system message` in `design/fluid-plasma.figcraft`.
 *
 * @slot - The words.
 */
export class FpChatSystemMessage extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-chat-system-message";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["type"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Kind of line. @property */
  type: FpChatSystemMessageType = "note";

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
    const words = ensurePart(this, "span", "words");
    adoptChildren(this, () => words);
    if (this.type === "warning") {
      const glyph = ensureGlyph(this, "glyph", "warning");
      setAttr(glyph, "label", "Warning");
      if (this.firstElementChild !== glyph) this.prepend(glyph);
    } else {
      removePart(this, "glyph");
    }
    const divider = this.type === "divider";
    setAttr(this, "role", divider ? "separator" : "note");
    setAttr(this, "aria-label", divider ? (words.textContent ?? "").trim() : null);
    this.#observer?.takeRecords();
  }
}

FpChatSystemMessage.define();
