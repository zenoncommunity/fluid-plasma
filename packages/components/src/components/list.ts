/**
 * Registers `<fp-list>` and `<fp-list-item>` and exports the corresponding element classes.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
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

FpIcon.provide([iconCheck]);

const LIST_BONES = [13.75, 11.25, 15];

/**
 * One row of an `fp-list`: a title with an optional icon or initials, detail
 * line, trailing value and selection check drawn with `<fp-icon>`.
 *
 * Anatomy from `12.04 List item` in `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the row is activated.
 */
export class FpListItem extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-list-item";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "detail",
    "value",
    "icon",
    "initials",
    "href",
    "selected",
    "disabled",
  ];

  /** Title of the row. @property */
  label: string = "";
  /** Second line under the title. @property */
  detail: string = "";
  /** Trailing value. @property */
  value: string = "";
  /** Name of an fp-icon before the title. @property */
  icon: string = "";
  /** Initials shown in a round avatar. @property */
  initials: string = "";
  /** Turns the row into a link. @property */
  href: string = "";
  /** Marks the chosen row. @property */
  selected: boolean = false;
  /** Prevents activation. @property */
  disabled: boolean = false;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #build(): void {
    if (!this.isConnected) return;
    if (!this.label && this.text && !this.firstElementChild) this.label = this.text;
    setAttr(this, "role", "listitem");
    const link = Boolean(this.href) && !this.disabled;
    if (!this.querySelector(':scope > [data-fp-part="control"]')) this.replaceChildren();
    const control = ensurePart(this, link ? "a" : "button", "control");
    if (control instanceof HTMLButtonElement) {
      control.type = "button";
      control.disabled = this.disabled;
    } else setAttr(control, "href", this.href);
    setAttr(control, "aria-current", this.selected ? "true" : null);
    if (this.icon) ensureGlyph(control, "lead", this.icon);
    else removePart(control, "lead");
    if (this.initials) {
      const avatar = ensurePart(control, "span", "avatar");
      setText(avatar, this.initials);
      setAttr(avatar, "aria-hidden", "true");
    } else removePart(control, "avatar");
    const words = ensurePart(control, "span", "words");
    setText(ensurePart(words, "span", "title"), this.label);
    if (this.detail) setText(ensurePart(words, "span", "detail"), this.detail);
    else removePart(words, "detail");
    if (this.value) setText(ensurePart(control, "span", "value"), this.value);
    else removePart(control, "value");
    if (this.selected) ensureGlyph(control, "check", "check");
    else removePart(control, "check");
    orderParts(control, ["lead", "avatar", "words", "value", "check"]);
  }
}

FpListItem.define();

/**
 * An ink panel of `fp-list-item` rows, optionally titled, divided or numbered,
 * with loading and empty states.
 *
 * Anatomy from `12.05 List` in `design/fluid-plasma.figcraft`.
 *
 * @event list-select - Fired when a row is activated. `detail.value` is its label.
 * @slot - `fp-list-item` elements.
 */
export class FpList extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-list";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label", "heading", "empty", "divided", "numbered", "loading"];

  /** Accessible name. Falls back to the heading. @property */
  label: string = "";
  /** Visible title above the rows. @property */
  heading: string = "";
  /** Message when there are no rows. @property */
  empty: string = "No items yet";
  /** Draws hairlines between rows. @property */
  divided: boolean = false;
  /** Numbers the rows. @property */
  numbered: boolean = false;
  /** Shows placeholder rows. @property */
  loading: boolean = false;

  #observer: MutationObserver | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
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

  #sync(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", "list");
    setAttr(this, "aria-label", this.label || this.heading || null);
    setAttr(this, "aria-busy", this.loading ? "true" : null);
    if (this.heading) {
      const heading = ensurePart(this, "div", "heading");
      setAttr(heading, "aria-hidden", "true");
      setText(heading, this.heading);
      if (heading !== this.firstElementChild) this.prepend(heading);
    } else removePart(this, "heading");
    if (this.loading) {
      const bones = ensurePart(this, "div", "bones");
      setAttr(bones, "aria-hidden", "true");
      if (!bones.firstElementChild) {
        for (const width of LIST_BONES) {
          const row = document.createElement("span");
          row.style.setProperty("--_bone", `${width}rem`);
          bones.append(row);
        }
      }
    } else removePart(this, "bones");
    const none = !this.loading && !this.querySelector(":scope > fp-list-item");
    if (none) setText(ensurePart(this, "div", "empty"), this.empty);
    else removePart(this, "empty");
    this.#observer?.takeRecords();
  }

  #onClick = (event: Event): void => {
    const item = (event.target as Element).closest("fp-list-item");
    if (!item || item.hasAttribute("disabled")) return;
    emit(item, "list-select", { detail: { value: item.getAttribute("label") ?? "" } });
  };
}

FpList.define();
