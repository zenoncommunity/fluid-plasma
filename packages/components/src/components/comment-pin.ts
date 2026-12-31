/**
 * Registers `<fp-comment-pin>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { iconPlus } from "@znn/fp-icons/icons/plus.ts";
import { emit } from "../runtime/events.ts";
import {
  ensureGlyph,
  ensurePart,
  orderParts,
  removePart,
  setAttr,
  setText,
} from "../runtime/parts.ts";
import { FpPopover } from "./popover.ts";

FpIcon.provide([iconCheck, iconPlus]);

/**
 * A round marker on the thing being discussed. It opens the thread beside it,
 * with a field to reply.
 *
 * With no `count` it offers to start a comment.
 *
 * Anatomy from `13.06 Comment pin` in `design/fluid-plasma.figcraft`.
 *
 * @event popover-toggle - Fired when the thread opens or closes. `detail.open`.
 * @event reply - Fired when a reply is entered. `detail.value`. Cancel it to keep the text.
 * @slot - The comment.
 */
export class FpCommentPin extends FpPopover {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-comment-pin";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [...FpPopover.props, "count", "author", "unread", "resolved"];
  /** Named content slots and the default slot accepted by this element. */
  static override slots: string[] = ["default"];

  /** Comments in the thread. @property */
  count: number = 0;
  /** Who started the thread. @property */
  author: string = "";
  /** Marks a thread with something new. @property */
  unread: boolean = false;
  /** Marks a settled thread. @property */
  resolved: boolean = false;

  /** Preferred side and alignment relative to the trigger. */
  override placement: FpPopover["placement"] = "right";
  /** Accessible name for the comment trigger. */
  override label: string = "Comment thread";

  #pinEl: HTMLButtonElement | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("keydown", this.#onReplyKey);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("keydown", this.#onReplyKey);
    this.#pinEl = null;
  }

  /** Returns the panel corner radius in pixels. */
  protected override panelCorner(): number {
    return 22;
  }

  /** Returns the element to focus when the panel opens. */
  protected override focusTarget(panel: HTMLElement): HTMLElement | null {
    return panel.querySelector<HTMLElement>('[data-fp-part="reply"]');
  }

  /** Finds the element that activates this panel. */
  protected override resolveTrigger(): HTMLElement {
    if (this.#pinEl?.parentElement === this) return this.#pinEl;
    const pin = ensurePart(this, "button", "pin");
    pin.type = "button";
    pin.slot = "trigger";
    if (this.firstElementChild !== pin) this.prepend(pin);
    this.#pinEl = pin;
    return pin;
  }

  #syncPin(): void {
    const pin = this.resolveTrigger();
    if (this.firstElementChild !== pin) this.prepend(pin);
    const fresh = this.count <= 0 && !this.resolved;
    if (fresh || this.resolved) {
      removePart(pin, "count");
      ensureGlyph(pin, "glyph", this.resolved ? "check" : "plus");
    } else {
      removePart(pin, "glyph");
      setText(ensurePart(pin, "span", "count"), String(this.count));
    }
    let ariaLabel = "Add comment";
    if (!fresh) {
      const parts = [`${this.count} ${this.count === 1 ? "comment" : "comments"}`];
      if (this.author) parts.push(`from ${this.author}`);
      if (this.unread) parts.push("unread");
      if (this.resolved) parts.push("resolved");
      ariaLabel = parts.join(", ");
    }
    setAttr(pin, "aria-label", ariaLabel);
  }

  /** Builds the panel structure and returns the container for its content. */
  protected override fill(panel: HTMLElement): Element {
    this.#syncPin();
    const body = super.fill(panel);
    if (this.author) {
      const author = ensurePart(panel, "strong", "author");
      setText(author, this.author);
    } else {
      removePart(panel, "author");
    }
    const reply = ensurePart(panel, "input", "reply");
    reply.type = "text";
    reply.placeholder = this.count > 0 ? "Reply" : "Add a comment";
    setAttr(reply, "aria-label", reply.placeholder);
    orderParts(panel, ["head", "author", "body", "reply"]);
    return body;
  }

  #onReplyKey = (event: KeyboardEvent): void => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement) || field.dataset.fpPart !== "reply") return;
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    const value = field.value.trim();
    if (value && emit(this, "reply", { cancelable: true, detail: { value } })) field.value = "";
  };
}

FpCommentPin.define();
