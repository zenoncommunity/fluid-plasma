/**
 * Registers `<fp-chat-tool-calls>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretDown } from "@znn/fp-icons/icons/caret-down.ts";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { iconXCircle } from "@znn/fp-icons/icons/x-circle.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconCaretDown, iconCheck, iconXCircle]);

/** Execution state displayed for a tool call. */
export type FpChatToolStatus = "running" | "done" | "failed";

const WORDS = { running: "Running", done: "Done", failed: "Failed" } as const;

let calls = 0;

/**
 * What an assistant did on the way to its answer, in one line that opens to the
 * method and its result.
 *
 * Anatomy from `13.05 Chat tool calls` in `design/fluid-plasma.figcraft`.
 *
 * @event toggle - Fired when the reader opens or closes it. `detail.open`.
 * @slot - The method and result, one element per line.
 */
export class FpChatToolCalls extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-chat-tool-calls";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["heading", "status", "open"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** What the call does, in plain words. @property */
  heading: string = "";
  /** Progress of the call. @property */
  status: FpChatToolStatus = "done";
  /** Whether the detail shows. @property */
  open: boolean = false;

  #id = `fp-chat-tool-calls-${++calls}`;
  #observer: MutationObserver | null = null;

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
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.heading) this.warnMissingAccessibleName();
  }

  #sync(): void {
    if (!this.isConnected) return;
    const head = ensurePart(this, "button", "head");
    if (this.firstElementChild !== head) this.prepend(head);
    const region = ensurePart(this, "div", "region");
    const body = ensurePart(ensurePart(region, "div", "clip"), "div", "body");
    adoptChildren(this, () => body);

    const lead = ensurePart(head, "span", "lead");
    if (lead.dataset.status !== this.status) {
      lead.dataset.status = this.status;
      if (this.status === "running") {
        const spinner = document.createElement(FpSpinner.tagName);
        spinner.setAttribute("variant", "droplet");
        spinner.setAttribute("size", "s");
        spinner.setAttribute("label", WORDS.running);
        lead.replaceChildren(spinner);
      } else {
        lead.replaceChildren();
        const glyph = ensureGlyph(lead, "glyph", this.status === "failed" ? "x-circle" : "check");
        glyph.setAttribute("label", WORDS[this.status]);
      }
    }
    setText(ensurePart(head, "span", "title"), this.heading);
    const detail = body.childNodes.length > 0;
    if (detail) ensureGlyph(head, "caret", "caret-down");
    else removePart(head, "caret");

    head.type = "button";
    head.disabled = !detail;
    setAttr(head, "aria-expanded", detail ? String(this.open) : null);
    setAttr(head, "aria-controls", detail ? `${this.#id}-region` : null);
    region.id = `${this.#id}-region`;
    region.toggleAttribute("inert", !this.open || !detail);
    this.setState(this.open && detail ? "open" : "closed");
    this.#observer?.takeRecords();
  }

  #onClick = (event: Event): void => {
    const head = (event.target as Element).closest('[data-fp-part="head"]');
    if (!head || head.parentElement !== this) return;
    this.open = !this.open;
    this.#sync();
    emit(this, "toggle", { detail: { open: this.open } });
  };
}

FpChatToolCalls.define();
