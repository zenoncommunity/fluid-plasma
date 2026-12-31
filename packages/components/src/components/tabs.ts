/**
 * Registers `<fp-tab>` and `<fp-tabs>` and exports the corresponding element classes.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";

const STATE_ATTRIBUTES = ["aria-current", "data-controls"];
const KEYS = ["ArrowLeft", "ArrowRight", "Home", "End"];

let tabsIds = 0;

/**
 * One tab of an `fp-tabs` row. A link with `href`, a tab button without it.
 *
 * Anatomy from `06.01 Tab` in `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the tab is activated.
 */
export class FpTab extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-tab";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["value", "href", "current", "selected", "disabled", "count"];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "a, button";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["focus", "blur"];

  /** Host attributes that trigger attributeChangedCallback. */
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, ...STATE_ATTRIBUTES];
  }

  /** Matches the `data-value` of the panel this tab shows. @property */
  value: string = "";
  /** Makes the tab a navigation link. @property */
  href: string = "";
  /** Marks a link tab as the page in front of the reader. @property */
  current: boolean = false;
  /** Whether a panel tab is the selected one. Set by `fp-tabs`. @property */
  selected: boolean = false;
  /** Prevents activation. @property */
  disabled: boolean = false;
  /** A count shown after the text. @property */
  count: string = "";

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
    const label = this.text.trim();
    const content = this.count
      ? html`<span data-fp-part="label">${label}</span
          ><span data-fp-part="count">${this.count}</span>`
      : html`<span data-fp-part="label">${label}</span>`;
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
    if (this.href) {
      const current = this.current || this.getAttribute("aria-current") === "page";
      setAttr(control, "aria-current", current ? "page" : null);
      return;
    }
    setAttr(control, "role", "tab");
    setAttr(control, "aria-selected", String(this.selected));
    setAttr(control, "tabindex", this.selected ? "0" : "-1");
    setAttr(control, "aria-controls", this.getAttribute("data-controls"));
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.text.trim()) this.warnMissingAccessibleName();
  }
}

FpTab.define();

/**
 * A row of `fp-tab` elements. With `href` on the tabs it is page navigation.
 * Without it the tabs show panels: children with `slot="panel"` and a
 * `data-value` that matches a tab's `value`. Arrow keys, Home and End move
 * between panel tabs.
 *
 * Anatomy from `06.01 Tab` and `06.02 Tabs` in `design/fluid-plasma.figcraft`.
 *
 * @event change - Fired when the reader picks another panel tab. `detail.value` holds its value.
 * @slot - The `fp-tab` elements.
 * @slot panel - One panel per tab.
 */
export class FpTabs extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-tabs";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["value", "variant", "label"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "panel"];

  /** Value of the selected panel tab. @property */
  value: string = "";
  /** `segment` is an ink pill list. `underline` sits on the page. @property */
  variant: "segment" | "underline" = "segment";
  /** Accessible name of the list. @property */
  label: string = "Tabs";

  #observer: MutationObserver | null = null;
  #resize: ResizeObserver | null = null;
  #observingResize = false;
  #id = `fp-tabs-${++tabsIds}`;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observe();
    this.#resize = new ResizeObserver(() => this.#syncThumb());
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#resize?.disconnect();
    this.#resize = null;
    this.#observingResize = false;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
    queueMicrotask(() => this.#sync());
  }

  #list(): HTMLElement {
    let list = this.querySelector<HTMLElement>(':scope > [data-fp-part="list"]');
    if (!list) {
      list = document.createElement("div");
      list.setAttribute("data-fp-part", "list");
      this.prepend(list);
    }
    return list;
  }

  #tabs(): FpTab[] {
    return [...this.querySelectorAll<FpTab>(':scope > [data-fp-part="list"] > fp-tab')];
  }

  #panels(): HTMLElement[] {
    return [...this.querySelectorAll<HTMLElement>(':scope > [slot="panel"]')];
  }

  #observe(): void {
    this.#observer?.observe(this, { childList: true });
    const list = this.querySelector(':scope > [data-fp-part="list"]');
    if (list) this.#observer?.observe(list, { childList: true });
  }

  #isLinks(tabs: FpTab[]): boolean {
    return tabs.some((tab) => tab.hasAttribute("href"));
  }

  #sync(): void {
    if (!this.isConnected) return;
    const list = this.#list();
    for (const tab of this.querySelectorAll(":scope > fp-tab")) list.append(tab);
    this.#observe();

    const tabs = this.#tabs();
    if (this.#isLinks(tabs)) {
      list.removeAttribute("role");
      list.removeAttribute("aria-label");
      if (!this.hasAttribute("role")) setAttr(this, "role", "navigation");
      if (!this.hasAttribute("aria-label") && !this.hasAttribute("aria-labelledby")) {
        setAttr(this, "aria-label", this.label);
      }
      this.#syncThumb(list, tabs);
      this.#observer?.takeRecords();
      return;
    }
    setAttr(list, "role", "tablist");
    setAttr(list, "aria-label", this.label);
    if (tabs.length === 0) {
      this.#clearThumb(list);
      this.#observer?.takeRecords();
      return;
    }

    tabs.forEach((tab, index) => {
      if (!tab.hasAttribute("value")) tab.setAttribute("value", String(index + 1));
      if (!tab.id) tab.id = `${this.#id}-tab-${index + 1}`;
    });
    const enabled = tabs.filter((tab) => !tab.hasAttribute("disabled"));
    const selected =
      enabled.find((tab) => tab.getAttribute("value") === this.value) ??
      enabled.find((tab) => tab.hasAttribute("selected")) ??
      enabled[0];
    const value = selected?.getAttribute("value") ?? "";
    if (value !== this.value) this.value = value;

    for (const tab of tabs) {
      if (tab.hasAttribute("selected") !== (tab === selected)) {
        tab.toggleAttribute("selected", tab === selected);
      }
    }

    this.#panels().forEach((panel, index) => {
      const tab = tabs.find((item) => item.getAttribute("value") === panel.dataset.value);
      if (!panel.id) panel.id = `${this.#id}-panel-${index + 1}`;
      setAttr(panel, "role", "tabpanel");
      setAttr(panel, "tabindex", "0");
      const hidden = panel.dataset.value !== value;
      if (panel.hidden !== hidden) panel.hidden = hidden;
      if (!tab) return;
      setAttr(panel, "aria-labelledby", tab.id);
      setAttr(tab, "data-controls", panel.id);
    });
    this.#syncThumb(list, tabs);
    this.#observer?.takeRecords();
  }

  #clearThumb(list = this.querySelector<HTMLElement>(':scope > [data-fp-part="list"]')): void {
    if (this.#observingResize) {
      this.#resize?.disconnect();
      this.#observingResize = false;
    }
    if (!list) return;
    list.removeAttribute("data-fluid-thumb");
    list.removeAttribute("data-ready");
    list.querySelector(':scope > [data-fp-part="thumb"]')?.remove();
  }

  #syncThumb(
    list = this.querySelector<HTMLElement>(':scope > [data-fp-part="list"]'),
    tabs = this.#tabs(),
  ): void {
    if (!this.isConnected || !list || this.variant === "underline") {
      this.#clearThumb(list);
      return;
    }
    if (!this.#observingResize && this.#resize) {
      this.#resize.observe(this);
      this.#observingResize = true;
    }
    const active = this.#isLinks(tabs)
      ? tabs.find((tab) => tab.current || tab.getAttribute("aria-current") === "page")
      : tabs.find((tab) => tab.selected);
    if (!active) {
      this.#clearThumb(list);
      return;
    }
    const left = active.offsetLeft;
    const top = active.offsetTop;
    const width = active.offsetWidth;
    const height = active.offsetHeight;
    if (!width || !height) return;
    let thumb = list.querySelector<HTMLElement>(':scope > [data-fp-part="thumb"]');
    const fresh = !thumb;
    if (!thumb) {
      thumb = document.createElement("span");
      thumb.setAttribute("data-fp-part", "thumb");
      thumb.setAttribute("aria-hidden", "true");
      list.prepend(thumb);
    }
    if (fresh) {
      list.removeAttribute("data-ready");
      thumb.style.transition = "none";
    }
    thumb.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    thumb.style.inlineSize = `${width}px`;
    thumb.style.blockSize = `${height}px`;
    if (fresh) {
      void thumb.offsetWidth;
      thumb.style.transition = "";
      list.setAttribute("data-ready", "true");
    }
    list.setAttribute("data-fluid-thumb", "true");
  }

  #select(tab: FpTab): void {
    const value = tab.getAttribute("value") ?? "";
    if (value === this.value) return;
    this.value = value;
    this.#sync();
    emit(this, "change", { detail: { value } });
  }

  #ownTab(target: EventTarget | null): FpTab | null {
    const tab = (target as Element | null)?.closest<FpTab>("fp-tab") ?? null;
    return tab && this.#tabs().includes(tab) ? tab : null;
  }

  #onClick = (event: Event): void => {
    const tab = this.#ownTab(event.target);
    if (!tab || tab.hasAttribute("disabled") || this.#isLinks(this.#tabs())) return;
    this.#select(tab);
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const tab = this.#ownTab(event.target);
    if (!tab || !KEYS.includes(event.key) || this.#isLinks(this.#tabs())) return;
    const enabled = this.#tabs().filter((item) => !item.hasAttribute("disabled"));
    if (enabled.length === 0) return;
    event.preventDefault();
    let next: number;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = enabled.length - 1;
    else {
      const rtl = getComputedStyle(this).direction === "rtl";
      const forward = event.key === (rtl ? "ArrowLeft" : "ArrowRight");
      const index = enabled.indexOf(tab);
      next = (index + (forward ? 1 : -1) + enabled.length) % enabled.length;
    }
    const target = enabled[next];
    if (!target) return;
    this.#select(target);
    target.querySelector<HTMLElement>("button")?.focus();
  };
}

FpTabs.define();

/** Supported values of `FpTabs.variant`. */
export type FpTabsVariant = FpTabs["variant"];
