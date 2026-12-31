/**
 * Registers `<fp-menu-bar>` and `<fp-menu-bar-item>` and exports the corresponding element classes.
 *
 * @module
 */

import { html } from "@elenajs/core";
import { FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";

const MENU_BAR_ITEM_ATTRIBUTES = ["aria-current", "data-tabindex", "data-role"];
const MENU_BAR_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]);

/**
 * One icon control of an `fp-menu-bar`. A link with `href`, a button without it.
 * Its `label` or text is the accessible name.
 *
 * Anatomy from `06.09 Menu bar item` in `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the item is activated.
 */
export class FpMenuBarItem extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-menu-bar-item";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["icon", "label", "href", "current", "pressed", "disabled"];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "a, button";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["focus", "blur"];

  /** Host attributes that trigger attributeChangedCallback. */
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, ...MENU_BAR_ITEM_ATTRIBUTES];
  }

  /** Name of the fp-icon shown. @property */
  icon: string = "";
  /** Accessible name. Falls back to the text. @property */
  label: string = "";
  /** URL the item links to. @property */
  href: string = "";
  /** Marks the page or view in front of the reader. @property */
  current: boolean = false;
  /** Set `true` or `false` to make the button a toggle. @property */
  pressed: "" | "true" | "false" = "";
  /** Prevents activation. @property */
  disabled: boolean = false;

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (MENU_BAR_ITEM_ATTRIBUTES.includes(name)) {
      if (oldValue !== newValue) this.requestUpdate();
      return;
    }
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const content = html`<fp-icon name="${this.icon}"></fp-icon>`;
    if (!this.href) return html`<button type="button">${content}</button>`;
    if (this.disabled) return html`<a role="link" aria-disabled="true">${content}</a>`;
    return html`<a href="${this.href}">${content}</a>`;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    const control = this.element;
    if (!control) return;
    setAttr(control, "aria-label", this.label || this.text || null);
    setAttr(
      control,
      "aria-current",
      this.current || this.getAttribute("aria-current") === "page" ? "page" : null,
    );
    setAttr(control, "aria-pressed", this.href ? null : this.pressed || null);
    setAttr(control, "tabindex", this.getAttribute("data-tabindex"));
    const role = this.getAttribute("data-role");
    if (role === "menuitem" || (role === "button" && control instanceof HTMLButtonElement)) {
      setAttr(control, "role", role);
    } else if (control instanceof HTMLAnchorElement) {
      setAttr(control, "role", this.disabled ? "link" : null);
    }
    if (control instanceof HTMLButtonElement) control.disabled = this.disabled;
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.label && !this.text.trim()) this.warnMissingAccessibleName();
  }
}

FpMenuBarItem.define();

/**
 * A short ink bar of `fp-menu-bar-item` controls. `menubar` moves between
 * destinations, `toolbar` groups actions. One item takes Tab, arrow keys, Home
 * and End move between them. Put an `hr` between groups.
 *
 * Anatomy from `06.10 Menu bar and toolbar` in `design/fluid-plasma.figcraft`.
 *
 * @slot - `fp-menu-bar-item` elements and `hr` dividers.
 */
export class FpMenuBar extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-menu-bar";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["type", "orientation", "label"];

  /** `menubar` for destinations, `toolbar` for actions. @property */
  type: "menubar" | "toolbar" = "menubar";
  /** Direction of the bar and of its arrow keys. @property */
  orientation: "horizontal" | "vertical" = "horizontal";
  /** Accessible name of the bar. @property */
  label: string = "Menu";

  #observer: MutationObserver | null = null;
  #active: Element | null = null;
  #ownsName = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("focusin", this.#onFocusIn);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, {
      childList: true,
      subtree: true,
      attributeFilter: ["disabled", "current"],
    });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("focusin", this.#onFocusIn);
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
    queueMicrotask(() => this.#sync());
  }

  #items(): FpMenuBarItem[] {
    return [...this.querySelectorAll<FpMenuBarItem>(":scope > fp-menu-bar-item")];
  }

  #enabled(): FpMenuBarItem[] {
    return this.#items().filter((item) => !item.hasAttribute("disabled"));
  }

  #sync(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", this.type);
    setAttr(this, "aria-orientation", this.orientation);
    if (!this.hasAttribute("aria-label") && !this.hasAttribute("aria-labelledby")) {
      this.#ownsName = true;
    }
    if (this.#ownsName) setAttr(this, "aria-label", this.label);

    const items = this.#items();
    const enabled = items.filter((item) => !item.hasAttribute("disabled"));
    const tabbable =
      enabled.find((item) => item === this.#active) ??
      enabled.find((item) => item.hasAttribute("current")) ??
      enabled[0];
    const role = this.type === "menubar" ? "menuitem" : "button";
    for (const item of items) {
      setAttr(item, "data-tabindex", item === tabbable ? "0" : "-1");
      setAttr(item, "data-role", role);
    }
    this.#observer?.takeRecords();
  }

  #onFocusIn = (event: Event): void => {
    const item = (event.target as Element).closest("fp-menu-bar-item");
    if (!item || item === this.#active) return;
    this.#active = item;
    this.#sync();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (!MENU_BAR_KEYS.has(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    const item = (event.target as Element).closest<FpMenuBarItem>("fp-menu-bar-item");
    if (!item) return;
    const vertical = this.orientation === "vertical";
    const rtl = !vertical && getComputedStyle(this).direction === "rtl";
    const forward = vertical ? "ArrowDown" : rtl ? "ArrowLeft" : "ArrowRight";
    const back = vertical ? "ArrowUp" : rtl ? "ArrowRight" : "ArrowLeft";
    if (
      event.key !== forward &&
      event.key !== back &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    const enabled = this.#enabled();
    if (enabled.length === 0) return;
    event.preventDefault();
    const index = enabled.indexOf(item);
    let next = (index + (event.key === forward ? 1 : -1) + enabled.length) % enabled.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = enabled.length - 1;
    const target = enabled[next];
    if (!target) return;
    this.#active = target;
    this.#sync();
    target.querySelector<HTMLElement>("a, button")?.focus();
  };
}

FpMenuBar.define();

/** Supported values of `FpMenuBar.type`. */
export type FpMenuBarType = FpMenuBar["type"];
/** Supported values of `FpMenuBar.orientation`. */
export type FpMenuBarOrientation = FpMenuBar["orientation"];
