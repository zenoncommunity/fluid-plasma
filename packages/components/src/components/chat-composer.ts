/**
 * Registers `<fp-chat-composer>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconMicrophone } from "@znn/fp-icons/icons/microphone.ts";
import { iconPaperPlaneTilt } from "@znn/fp-icons/icons/paper-plane-tilt.ts";
import { iconPaperclip } from "@znn/fp-icons/icons/paperclip.ts";
import { iconStop } from "@znn/fp-icons/icons/stop.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { emit } from "../runtime/events.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import {
  ensureGlyph,
  ensurePart,
  orderParts,
  removePart,
  setAttr,
  setText,
} from "../runtime/parts.ts";
import { FpBadge, type FpChipType } from "./badge.ts";

FpIcon.provide([iconMicrophone, iconPaperPlaneTilt, iconPaperclip, iconStop, iconX]);

FpBadge.define();

/** Inline reference attached to a composed message. */
export interface FpChatReference {
  /** Badge chip used to identify the reference. */
  readonly chip: FpChipType;
  /** Text shown to the reader. */
  readonly text: string;
}

const MIN_HEIGHT = 24;
const MAX_HEIGHT = 120;
const BARS = ["a", "b", "c", "d", "e", "f", "g", "h"];

let composers = 0;

/**
 * The field a person writes a chat message in. Enter sends, Shift and Enter
 * starts a new line, and the send button appears once there is text.
 *
 * Anatomy from `13.01 Chat composer` in `design/fluid-plasma.figcraft`. Motion
 * from `spikes/fluid-button/parts.js`. Reference chips sit where the
 * attachments do, in the colors of the `Chip` art in `design/primitives`.
 *
 * @event send - Fired on send. `detail.message`, `detail.attachments`, `detail.references`, a copy of `references`, and `detail.from`, the field's box. Cancel it to keep the draft.
 * @event attach - Fired when the paperclip is pressed.
 * @event dictate - Fired when dictation starts or ends. `detail.listening`.
 * @event stop - Fired when the stop button is pressed while sending.
 * @event attachment-remove - Fired when an attachment is taken away. `detail.name`.
 */
export class FpChatComposer extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-chat-composer";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    { name: "value", reflect: false },
    "label",
    "placeholder",
    "attachments",
    { name: "references", reflect: false },
    "listening",
    "sending",
    "disabled",
    "error",
  ];

  /** The draft. @property */
  value: string = "";
  /** Accessible name of the field. @property */
  label: string = "Message";
  /** Hint shown while the field is empty. @property */
  placeholder: string = "Write a message";
  /** Names of attached files, split by commas. @property */
  attachments: string = "";
  /**
   * What the draft names, as an array or a JSON attribute. The app finds them
   * and replaces the array. Sending empties it. @property
   */
  references: FpChatReference[] = [];
  /** Shows the dictation wave in place of the field. @property */
  listening: boolean = false;
  /** Swaps the send button for a stop button. @property */
  sending: boolean = false;
  /** Blocks writing and sending. @property */
  disabled: boolean = false;
  /** Says why the last message did not go. @property */
  error: string = "";

  #id = `fp-chat-composer-${++composers}`;
  #resize: ResizeObserver | null = null;
  #width = 0;
  #sentTimer = 0;
  #flight: Animation | null = null;
  #drop: HTMLElement | null = null;
  #filesAttachments = "";
  #filesDisabled = false;
  #fitValue: string | null = null;
  #fitWidth = -1;
  #wasHidden = false;

  /** The attached file names. */
  get files(): string[] {
    return this.attachments
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("input", this.#onInput);
    this.addEventListener("submit", this.#onSubmit);
    this.#sync();
    this.#resize = new ResizeObserver(() => {
      if (this.clientWidth === this.#width) return;
      this.#width = this.clientWidth;
      this.#fit();
    });
    this.#resize.observe(this);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("input", this.#onInput);
    this.removeEventListener("submit", this.#onSubmit);
    this.#resize?.disconnect();
    this.#resize = null;
    this.#clearLaunch();
    this.#fitValue = null;
    this.#fitWidth = -1;
    this.#wasHidden = false;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Moves keyboard focus to the editable control. */
  override focus(options?: FocusOptions): void {
    this.#field()?.focus(options);
  }

  /** Sends the draft, as Enter does. */
  send(): void {
    this.querySelector("form")?.requestSubmit();
  }

  #named(): FpChatReference[] {
    return Array.isArray(this.references) ? this.references : [];
  }

  #field(): HTMLTextAreaElement | null {
    return this.querySelector("textarea");
  }

  #button(parent: Element, part: string, label: string, icon: string): HTMLButtonElement {
    const button = ensurePart(parent, "button", part);
    button.type = part === "send" ? "submit" : "button";
    setAttr(button, "aria-label", label);
    ensureGlyph(button, "glyph", icon);
    return button;
  }

  #sync(): void {
    if (!this.isConnected) return;
    const form = ensurePart(this, "form", "form");

    const files = this.files;
    if (files.length) {
      const existing = form.querySelector<HTMLUListElement>(':scope > [data-fp-part="files"]');
      if (existing && this.attachments === this.#filesAttachments) {
        if (this.disabled !== this.#filesDisabled) {
          for (const button of existing.querySelectorAll<HTMLButtonElement>(
            '[data-fp-part="discard"]',
          )) {
            button.disabled = this.disabled;
          }
          this.#filesDisabled = this.disabled;
        }
      } else {
        const drawer = ensurePart(form, "ul", "files");
        setAttr(drawer, "aria-label", "Attachments");
        drawer.replaceChildren(
          ...files.map((name) => {
            const item = document.createElement("li");
            item.setAttribute("data-fp-part", "file");
            item.append(name);
            const remove = this.#button(item, "discard", `Remove ${name}`, "x");
            remove.dataset.name = name;
            remove.disabled = this.disabled;
            return item;
          }),
        );
        this.#filesAttachments = this.attachments;
        this.#filesDisabled = this.disabled;
      }
    } else {
      removePart(form, "files");
      this.#filesAttachments = "";
      this.#filesDisabled = false;
    }

    const references = this.#named();
    if (references.length) {
      const list = ensurePart(form, "ul", "references");
      setAttr(list, "aria-label", "In this message");
      while (list.children.length > references.length) list.lastElementChild!.remove();
      references.forEach(({ chip, text }, i) => {
        const item = list.children[i] ?? document.createElement("li");
        const badge =
          item.firstElementChild ?? item.appendChild(document.createElement("fp-badge"));
        setAttr(badge, "chip", chip);
        setText(badge, text);
        if (!item.parentElement) list.append(item);
      });
    } else {
      removePart(form, "references");
    }

    const entry = ensurePart(form, "div", "entry");
    const field = ensurePart(entry, "textarea", "input");
    field.id = `${this.#id}-input`;
    field.rows = 1;
    field.disabled = this.disabled;
    field.hidden = this.listening;
    field.placeholder = this.placeholder;
    setAttr(field, "aria-label", this.label);
    setAttr(field, "aria-invalid", this.error ? "true" : null);
    setAttr(field, "aria-describedby", this.error ? `${this.#id}-error` : null);
    if (field.value !== this.value) field.value = this.value;

    if (this.listening) {
      const wave = ensurePart(entry, "div", "listening");
      setAttr(wave, "role", "status");
      const bars = ensurePart(wave, "span", "wave");
      setAttr(bars, "aria-hidden", "true");
      for (const name of BARS) ensurePart(bars, "span", name);
      setText(ensurePart(wave, "span", "heard"), "Listening");
    } else {
      removePart(entry, "listening");
    }

    const actions = ensurePart(form, "div", "actions");
    this.#button(actions, "attach", "Attach a file", "paperclip").disabled = this.disabled;
    const dictate = this.#button(
      actions,
      "dictate",
      this.listening ? "Stop dictation" : "Dictate",
      this.listening ? "stop" : "microphone",
    );
    dictate.disabled = this.disabled;
    const slot = ensurePart(actions, "span", "slot");
    if (this.sending) {
      this.#button(slot, "stop", "Stop", "stop");
    } else {
      removePart(slot, "stop");
    }
    this.#button(slot, "send", "Send", "paper-plane-tilt");

    if (this.error) {
      const note = ensurePart(form, "p", "error");
      note.id = `${this.#id}-error`;
      setAttr(note, "role", "alert");
      setText(note, this.error);
    } else {
      removePart(form, "error");
    }
    setAttr(ensurePart(this, "span", "live"), "role", "status");
    orderParts(form, ["files", "references", "entry", "actions", "error"]);

    this.#arm();
    this.#fit();
  }

  #fit(): void {
    const field = this.#field();
    if (!field || field.hidden) {
      this.#wasHidden = true;
      return;
    }
    if (!this.#wasHidden && field.value === this.#fitValue && this.#width === this.#fitWidth) {
      return;
    }
    this.#fitValue = field.value;
    this.#fitWidth = this.#width;
    this.#wasHidden = false;
    if (!field.value) {
      field.style.height = `${MIN_HEIGHT}px`;
      field.style.overflowY = "hidden";
      return;
    }
    field.style.height = `${MIN_HEIGHT}px`;
    const full = field.scrollHeight;
    field.style.height = `${Math.max(MIN_HEIGHT, Math.min(full, MAX_HEIGHT))}px`;
    field.style.overflowY = full > MAX_HEIGHT ? "auto" : "hidden";
  }

  #arm(): void {
    const send = this.querySelector<HTMLButtonElement>('[data-fp-part="send"]');
    if (!send) return;
    send.disabled = this.disabled || this.sending || !this.value.trim();
  }

  #clearLaunch(): void {
    window.clearTimeout(this.#sentTimer);
    this.#sentTimer = 0;
    this.#flight?.cancel();
    this.#flight = null;
    this.#drop?.remove();
    this.#drop = null;
    this.removeAttribute("data-sent");
  }

  /** The green leaves the button as one stretching drop. */
  #launch(): void {
    const send = this.querySelector('[data-fp-part="send"]');
    if (!send || prefersReducedMotion()) return;
    this.#clearLaunch();
    const box = send.getBoundingClientRect();
    const own = this.getBoundingClientRect();
    const drop = document.createElement("span");
    drop.setAttribute("data-fp-part", "drop");
    drop.setAttribute("aria-hidden", "true");
    drop.style.left = `${box.left - own.left}px`;
    drop.style.width = `${box.width}px`;
    this.append(drop);
    const top = box.top - own.top;
    const size = box.height;
    const flight = drop.animate(
      [
        { top: `${top}px`, height: `${size}px`, opacity: 1, scale: "1 1" },
        {
          top: `${top - 70}px`,
          height: `${size + 44}px`,
          opacity: 1,
          scale: "0.7 1",
          offset: 0.45,
        },
        { top: `${top - 120}px`, height: `${size}px`, opacity: 0, scale: "0.5 1" },
      ],
      { duration: 480, easing: "cubic-bezier(0.3, 0, 0.5, 1)" },
    );
    this.#drop = drop;
    this.#flight = flight;
    flight.onfinish = () => {
      drop.remove();
      if (this.#drop === drop) {
        this.#drop = null;
        this.#flight = null;
      }
    };
    this.setAttribute("data-sent", "");
    this.#sentTimer = window.setTimeout(() => {
      this.#sentTimer = 0;
      this.removeAttribute("data-sent");
    }, 300);
  }

  #onInput = (event: Event): void => {
    const field = event.target;
    if (!(field instanceof HTMLTextAreaElement)) return;
    this.value = field.value;
    this.#fit();
    this.#arm();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (!(event.target instanceof HTMLTextAreaElement)) return;
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.send();
  };

  #onSubmit = (event: Event): void => {
    event.preventDefault();
    event.stopPropagation();
    const field = this.#field();
    const message = this.value.trim();
    if (!field || !message || this.disabled || this.sending) return;
    const detail = {
      message,
      attachments: this.files,
      references: this.#named().map((reference) => ({ ...reference })),
      from: field.getBoundingClientRect(),
    };
    if (!emit(this, "send", { cancelable: true, detail })) return;
    this.#launch();
    this.value = "";
    this.attachments = "";
    this.references = [];
    this.#sync();
    this.focus();
    setText(this.querySelector('[data-fp-part="live"]')!, "Message sent");
  };

  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!button || button.disabled) return;
    const part = button.dataset.fpPart;
    if (part === "attach") emit(this, "attach");
    else if (part === "stop") emit(this, "stop");
    else if (part === "dictate") {
      this.listening = !this.listening;
      this.#sync();
      emit(this, "dictate", { detail: { listening: this.listening } });
    } else if (part === "discard") {
      const name = button.dataset.name!;
      this.attachments = this.files.filter((file) => file !== name).join(",");
      this.#sync();
      this.focus();
      emit(this, "attachment-remove", { detail: { name } });
    }
  };
}

FpChatComposer.define();
