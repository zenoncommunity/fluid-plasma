/**
 * Registers `<fp-sidebar>` and `<fp-sidebar-item>` and exports the corresponding element classes.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";

const STATE_ATTRIBUTES = ["aria-current"];

/**
 * One row of an `fp-sidebar`. A link with `href`, a button without it.
 *
 * Anatomy from `06.11 Sidebar item` in `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the item is activated.
 */
export class FpSidebarItem extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-sidebar-item";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["href", "icon", "count", "current", "disabled"];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "a, button";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["focus", "blur"];

  /** Host attributes that trigger attributeChangedCallback. */
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, ...STATE_ATTRIBUTES];
  }

  /** URL the item links to. @property */
  href: string = "";
  /** Name of an fp-icon shown before the text. @property */
  icon: string = "";
  /** A count or short tag shown at the end. @property */
  count: string = "";
  /** Marks the item for the page or view in front of the reader. @property */
  current: boolean = false;
  /** Prevents activation. @property */
  disabled: boolean = false;

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (STATE_ATTRIBUTES.includes(name)) {
      if (oldValue !== newValue) this.requestUpdate();
      return;
    }
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const content = html`
      ${this.icon ? html`<fp-icon name="${this.icon}"></fp-icon>` : nothing}
      <span data-fp-part="label">${this.text}</span>
      ${this.count ? html`<span data-fp-part="count">${this.count}</span>` : nothing}
    `;
    if (!this.href) {
      return html`<button type="button" ${this.disabled ? "disabled" : nothing}>
        ${content}
      </button>`;
    }
    return this.disabled
      ? html`<a role="link" aria-disabled="true">${content}</a>`
      : html`<a href="${this.href}">${content}</a>`;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    const control = this.element;
    if (!control) return;
    const current = this.current || this.getAttribute("aria-current") === "page";
    setAttr(control, "aria-current", current ? "page" : null);
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.text.trim()) this.warnMissingAccessibleName();
  }
}

FpSidebarItem.define();

/**
 * A panel of grouped navigation links. Fill it with `fp-sidebar-item`
 * elements and headings marked `slot="heading"`.
 *
 * Anatomy from `06.11 Sidebar item` and `06.12 Sidebar` in
 * `design/fluid-plasma.figcraft`.
 *
 * @slot - Sidebar items.
 * @slot head - A wordmark or product name above the items.
 * @slot heading - A group heading.
 */
export class FpSidebar extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-sidebar";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["surface", "label"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["head", "heading"];

  /** `ink` is the dark panel. `page` follows the page colors. @property */
  surface: "ink" | "page" = "ink";
  /** Accessible name of the navigation landmark. @property */
  label: string = "Sidebar";

  #ownsName = false;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.hasAttribute("role")) setAttr(this, "role", "navigation");
    if (!this.hasAttribute("aria-label") && !this.hasAttribute("aria-labelledby")) {
      this.#ownsName = true;
    }
    if (this.#ownsName) setAttr(this, "aria-label", this.label);
  }
}

FpSidebar.define();

/** Supported values of `FpSidebar.surface`. */
export type FpSidebarSurface = FpSidebar["surface"];
