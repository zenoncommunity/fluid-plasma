/**
 * Registers `<fp-collapsible>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretDown } from "@znn/fp-icons/icons/caret-down.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconCaretDown]);

let collapsibles = 0;

/**
 * One section that opens and closes under its heading.
 *
 * Anatomy from `10.04 Collapsible` in `design/fluid-plasma.figcraft`.
 *
 * @event toggle - Fired when the reader opens or closes it. `detail.open`.
 * @slot - The hidden content.
 */
export class FpCollapsible extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-collapsible";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["heading", "open", "disabled"];

  /** Text of the trigger. @property */
  heading: string = "";
  /** Whether the content shows. @property */
  open: boolean = false;
  /** Prevents toggling. @property */
  disabled: boolean = false;

  #id = `fp-collapsible-${++collapsibles}`;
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

  /** Opens or closes the content. */
  toggle(open: boolean = !this.open): void {
    this.open = open;
    this.#sync();
  }

  #sync(): void {
    if (!this.isConnected) return;
    const trigger = ensurePart(this, "button", "trigger");
    if (this.firstElementChild !== trigger) this.prepend(trigger);
    const region = ensurePart(this, "div", "region");
    const body = ensurePart(ensurePart(region, "div", "clip"), "div", "body");
    adoptChildren(this, () => body);

    trigger.type = "button";
    trigger.id = `${this.#id}-trigger`;
    trigger.disabled = this.disabled;
    setText(ensurePart(trigger, "span", "title"), this.heading);
    ensureGlyph(trigger, "caret", "caret-down");
    setAttr(trigger, "aria-expanded", String(this.open));
    setAttr(trigger, "aria-controls", `${this.#id}-region`);
    region.id = `${this.#id}-region`;
    setAttr(region, "role", "region");
    setAttr(region, "aria-labelledby", trigger.id);
    region.toggleAttribute("inert", !this.open);
    this.setState(this.open ? "open" : "closed");
    this.#observer?.takeRecords();
  }

  #onClick = (event: Event): void => {
    const trigger = (event.target as Element).closest('[data-fp-part="trigger"]');
    if (!trigger || trigger.parentElement !== this || this.disabled) return;
    this.toggle();
    emit(this, "toggle", { detail: { open: this.open } });
  };
}

FpCollapsible.define();
