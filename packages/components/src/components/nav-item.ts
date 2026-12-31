/**
 * Registers `<fp-nav-item>` and exports the corresponding element class.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpIcon } from "@znn/fp-icons";
import { iconCaretDown } from "@znn/fp-icons/icons/caret-down.ts";
import { iconCaretUp } from "@znn/fp-icons/icons/caret-up.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";

FpIcon.provide([iconCaretDown, iconCaretUp]);

const NAV_ITEM_ATTRIBUTES = ["aria-current", "data-controls"];

/**
 * One pill of a navigation bar. A link with `href`, a button without it or when
 * it is `expandable`.
 *
 * Anatomy from `06.08 Nav item` in `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the item is activated.
 */
export class FpNavItem extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-nav-item";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["href", "current", "expandable", "open"];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "a, button";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["focus", "blur"];

  /** Host attributes that trigger attributeChangedCallback. */
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, ...NAV_ITEM_ATTRIBUTES];
  }

  /** URL the item links to. Ignored when `expandable`. @property */
  href: string = "";
  /** Marks the section in front of the reader. @property */
  current: boolean = false;
  /** Makes the item a button that opens a menu, with a chevron. @property */
  expandable: boolean = false;
  /** Whether the menu of an expandable item is open. @property */
  open: boolean = false;

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (NAV_ITEM_ATTRIBUTES.includes(name)) {
      if (oldValue !== newValue) this.requestUpdate();
      return;
    }
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const content = html`<span data-fp-part="label">${this.text}</span>${
        this.expandable
          ? html`<fp-icon name="${this.open ? "caret-up" : "caret-down"}"></fp-icon>`
          : nothing
      }`;
    return this.href && !this.expandable
      ? html`<a href="${this.href}">${content}</a>`
      : html`<button type="button">${content}</button>`;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    const control = this.element;
    if (!control) return;
    const current = this.current || this.getAttribute("aria-current") === "page";
    setAttr(control, "aria-current", current ? "page" : null);
    setAttr(control, "aria-expanded", this.expandable ? String(this.open) : null);
    setAttr(control, "aria-controls", this.getAttribute("data-controls"));
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.text.trim()) this.warnMissingAccessibleName();
  }
}

FpNavItem.define();
