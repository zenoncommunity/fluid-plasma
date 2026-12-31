/**
 * Registers `<fp-chat-message>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { iconCopy } from "@znn/fp-icons/icons/copy.ts";
import { iconWarning } from "@znn/fp-icons/icons/warning.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import {
  ensureGlyph,
  ensurePart,
  orderParts,
  removePart,
  setAttr,
  setText,
} from "../runtime/parts.ts";
import { FpAvatar } from "./avatar.ts";

FpIcon.provide([iconCheck, iconCopy, iconWarning]);

/** Sender role used to present a message. */
export type FpChatMessageFrom = "me" | "person" | "assistant";
/** Delivery or streaming state of a message. */
export type FpChatMessageState = "default" | "sending" | "streaming" | "failed";

const COPIED_MS = 1500;

/**
 * One message in a conversation: yours, another person's or an assistant's.
 *
 * Anatomy from `13.02 Chat message` in `design/fluid-plasma.figcraft`.
 *
 * @event retry - Fired when Retry is pressed on a failed message.
 * @event message-copy - Fired after the words are copied. `detail.text`.
 * @slot - The message.
 */
export class FpChatMessage extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-chat-message";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["from", "status", "time", "author", "image"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Who wrote it. @property */
  from: FpChatMessageFrom = "me";
  /** Delivery state. @property */
  status: FpChatMessageState = "default";
  /** When it was sent, as shown. @property */
  time: string = "";
  /** Name of the other person. @property */
  author: string = "";
  /** Picture of the other person. @property */
  image: string = "";

  #observer: MutationObserver | null = null;
  #timer = 0;

  /** The words of the message. */
  get message(): string {
    return (this.querySelector(':scope > * > [data-fp-part="bubble"]')?.textContent ?? "").trim();
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#observer?.disconnect();
    this.#observer = null;
    window.clearTimeout(this.#timer);
    this.#timer = 0;
    const copy = this.querySelector<HTMLButtonElement>(':scope > * > [data-fp-part="copy"]');
    if (copy && copy.getAttribute("aria-label") === "Copied") {
      copy.setAttribute("aria-label", "Copy message");
      ensureGlyph(copy, "glyph", "copy");
    }
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #sync(): void {
    if (!this.isConnected) return;
    const who =
      this.from === "me"
        ? "You"
        : this.author || (this.from === "person" ? "Someone" : "Assistant");
    setAttr(this, "role", "article");
    setAttr(this, "aria-label", `Message from ${who}`);

    const row = ensurePart(this, "div", "row");
    const bubble = ensurePart(row, "div", "bubble");
    adoptChildren(this, () => bubble);

    if (this.from === "person") {
      const found = row.querySelector<FpAvatar>(':scope > [data-fp-part="avatar"]');
      const avatar = found ?? (document.createElement(FpAvatar.tagName) as FpAvatar);
      avatar.setAttribute("data-fp-part", "avatar");
      setAttr(avatar, "label", who);
      setAttr(avatar, "image", this.image || null);
      if (!found) row.prepend(avatar);
    } else {
      removePart(row, "avatar");
    }

    const caret = bubble.querySelector('[data-fp-part="caret"]');
    if (this.status === "streaming") {
      if (!caret || bubble.lastElementChild !== caret) {
        const next = ensurePart(bubble, "span", "caret");
        next.setAttribute("aria-hidden", "true");
        bubble.append(next);
      }
    } else {
      caret?.remove();
    }

    this.#details();
    orderParts(this, ["row", "details"]);
    this.#observer?.takeRecords();
  }

  #details(): void {
    const details = ensurePart(this, "div", "details");
    const status = this.status;
    if (status === "failed") {
      ensureGlyph(details, "alert", "warning");
      const failed = ensurePart(details, "span", "failed");
      setAttr(failed, "role", "alert");
      setText(failed, "Not sent");
      const retry = ensurePart(details, "button", "retry");
      retry.type = "button";
      setText(retry, "Retry");
    } else {
      for (const part of ["alert", "failed", "retry"]) removePart(details, part);
    }
    if (status === "sending" || status === "streaming") {
      const progress = ensurePart(details, "span", "progress");
      setAttr(progress, "role", "status");
      setText(progress, status === "sending" ? "Sending" : "Writing");
    } else {
      removePart(details, "progress");
    }
    if (status !== "default") {
      removePart(details, "time");
      removePart(details, "copy");
      return;
    }
    if (this.time) setText(ensurePart(details, "time", "time"), this.time);
    else removePart(details, "time");
    const copy = ensurePart(details, "button", "copy");
    copy.type = "button";
    if (!copy.hasAttribute("aria-label")) copy.setAttribute("aria-label", "Copy message");
    ensureGlyph(copy, "glyph", copy.getAttribute("aria-label") === "Copied" ? "check" : "copy");
  }

  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (button?.parentElement?.parentElement !== this) return;
    if (button.dataset.fpPart === "retry") emit(this, "retry");
    else if (button.dataset.fpPart === "copy") void this.#copy(button);
  };

  async #copy(button: HTMLButtonElement): Promise<void> {
    const text = this.message;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    if (!this.isConnected) return;
    button.setAttribute("aria-label", "Copied");
    ensureGlyph(button, "glyph", "check");
    window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => {
      this.#timer = 0;
      if (!this.isConnected || !button.isConnected) return;
      button.setAttribute("aria-label", "Copy message");
      ensureGlyph(button, "glyph", "copy");
    }, COPIED_MS);
    emit(this, "message-copy", { detail: { text } });
  }
}

FpChatMessage.define();
