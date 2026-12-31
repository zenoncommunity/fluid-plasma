/**
 * Registers `<fp-menu>`, `<fp-menu-item>` and `<fp-menu-label>` and exports the corresponding element classes.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretRight } from "@znn/fp-icons/icons/caret-right.ts";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import {
  Anchored,
  setTriggerState,
  triggerControl,
  type AnchoredPoint,
} from "../runtime/anchored.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import type { DropPopoverVariant } from "../runtime/motion/drop-popover.ts";
import { isOverlayPlacement, type OverlayPlacement } from "../runtime/overlay-position.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconCaretRight, iconCheck]);

FpSpinner.define();

const TYPEAHEAD_MS = 500;
const SUBMENU = ':scope > fp-menu[slot="submenu"]';

let menuIds = 0;

/** The text of a menu item, without its icon, shortcut or submenu. */
export function menuItemLabel(item: Element): string {
  return [...item.childNodes]
    .filter(
      (node) =>
        !(node instanceof Element) ||
        (!node.hasAttribute("data-fp-part") && node.getAttribute("slot") !== "submenu"),
    )
    .map((node) => node.textContent ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * One row of a menu: an optional icon, the label, and a shortcut, a check or a
 * submenu arrow. Put an `<fp-menu slot="submenu">` inside it to nest a menu.
 *
 * Anatomy from `05.01 Menu item` in `design/fluid-plasma.figcraft`.
 *
 * @slot - The label.
 * @slot submenu - A nested `fp-menu`.
 */
export class FpMenuItem extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-menu-item";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "value",
    "icon",
    "shortcut",
    "tone",
    "disabled",
    "checkable",
    "checked",
  ];

  /** Reported by `menu-select`. The label is used when empty. @property */
  value: string = "";
  /** Name of an fp-icon shown before the label. @property */
  icon: string = "";
  /** Key hint shown at the end of the row. @property */
  shortcut: string = "";
  /** `danger` marks an action that destroys something. @property */
  tone: "default" | "danger" = "default";
  /** Stays focusable and cannot be activated. @property */
  disabled: boolean = false;
  /** Makes the row a checkbox item. @property */
  checkable: boolean = false;
  /** Shows the check. @property */
  checked: boolean = false;

  #observer: MutationObserver | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#block, { capture: true });
    this.addEventListener("keydown", this.#onKeyDown);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#block, { capture: true });
    this.removeEventListener("keydown", this.#onKeyDown);
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #sync(): void {
    if (!this.isConnected) return;
    const option = this.closest('[data-fp-part="options"]') !== null;
    const submenu = this.querySelector(SUBMENU) !== null;
    let role = "menuitem";
    if (option) role = "option";
    else if (this.checkable) role = "menuitemcheckbox";
    setAttr(this, "role", role);
    if (!this.hasAttribute("tabindex")) this.tabIndex = -1;
    setAttr(this, "aria-disabled", this.disabled ? "true" : null);
    setAttr(this, "aria-checked", this.checkable && !option ? String(this.checked) : null);
    setAttr(this, "aria-haspopup", submenu ? "menu" : null);
    if (submenu) {
      setAttr(this, "aria-label", menuItemLabel(this));
      if (!this.hasAttribute("aria-expanded")) this.setAttribute("aria-expanded", "false");
    }

    if (this.icon) ensureGlyph(this, "icon", this.icon);
    else removePart(this, "icon");
    if (this.shortcut) setText(ensurePart(this, "span", "shortcut"), this.shortcut);
    else removePart(this, "shortcut");
    if (this.checked) ensureGlyph(this, "check", "check");
    else removePart(this, "check");
    if (submenu) ensureGlyph(this, "caret", "caret-right");
    else removePart(this, "caret");
    this.#observer?.takeRecords();
  }

  #block = (event: Event): void => {
    if (!this.disabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.target !== this || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    this.click();
  };
}

FpMenuItem.define();

/**
 * A heading for the rows below it, or a divider when it has no text.
 *
 * Anatomy from `05.02 Menu label` in `design/fluid-plasma.figcraft`.
 *
 * @slot - The heading text.
 */
export class FpMenuLabel extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-menu-label";

  #observer: MutationObserver | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true, characterData: true, subtree: true });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#observer?.disconnect();
    this.#observer = null;
  }

  #sync(): void {
    if (!this.isConnected) return;
    const text = this.textContent?.trim() ?? "";
    setAttr(this, "role", "separator");
    setAttr(this, "aria-label", text || null);
    setAttr(this, "data-kind", text ? "title" : "divider");
  }
}

FpMenuLabel.define();

/**
 * A menu of actions on an ink surface. With a `slot="trigger"` element the menu
 * pours from under it as a liquid drop. Without one it sits in the page.
 *
 * Arrows, Home, End and typing a name move between rows. Escape closes and
 * returns focus to the trigger. Under reduced motion it appears at once.
 *
 * Anatomy from `05.03 Menu` in `design/fluid-plasma.figcraft`.
 *
 * @event menu-toggle - Fired when the menu opens or closes. `detail.open`.
 * @event menu-select - Fired when a row is picked. `detail.value`. Cancel it to keep the menu open.
 * @slot - `fp-menu-item` and `fp-menu-label` elements.
 * @slot trigger - The control that opens the menu.
 */
export class FpMenu extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-menu";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["open", "label", "placement", "loading", "message"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "trigger"];

  /** Whether the menu is showing. @property */
  open: boolean = false;
  /** Accessible name. @property */
  label: string = "Menu";
  /** Preferred side of the trigger. It flips when there is no room. @property */
  placement: OverlayPlacement = "bottom-start";
  /** Shows a loading row instead of the items. @property */
  loading: boolean = false;
  /** Shown when there are no items. @property */
  message: string = "No results";

  /** Controller for panel positioning and transitions. */
  protected anchored: Anchored | null = null;

  #observer: MutationObserver | null = null;
  #panel: HTMLElement | null = null;
  #typed = "";
  #typedTimer = 0;
  #wasOpen = false;
  #outsideListening = false;
  #hasOpenSubmenu = false;
  #focusAt: number | null = null;
  #id = `fp-menu-${++menuIds}`;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("pointerover", this.#onPointerOver);
    this.#observer = new MutationObserver(() => this.sync());
    this.#observer.observe(this, { childList: true });
    this.sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("pointerover", this.#onPointerOver);
    this.#setOutsideListener(false);
    this.#observer?.disconnect();
    this.#observer = null;
    window.clearTimeout(this.#typedTimer);
    this.anchored?.dispose();
    this.anchored = null;
    this.#wasOpen = false;
    this.#hasOpenSubmenu = false;
    this.#focusAt = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.sync();
  }

  /** Opens the menu. `focus` moves to the first row, or the last one for -1. */
  show(focus?: number): void {
    this.#focusAt = focus ?? null;
    if (this.open) this.sync();
    else {
      this.open = true;
      this.sync();
      emit(this, "menu-toggle", { detail: { open: true } });
    }
  }

  /** Closes the menu, and returns focus to the trigger when asked. */
  hide(returnFocus: boolean = false): void {
    if (!this.open) return;
    this.open = false;
    this.sync();
    if (returnFocus) this.returnFocus();
    emit(this, "menu-toggle", { detail: { open: false } });
  }

  /** Switches between the open and closed states. */
  toggle(): void {
    if (this.open) this.hide();
    else this.show();
  }

  /** The rows of the top level, in order. */
  get items(): FpMenuItem[] {
    return this.#panel
      ? [...this.#panel.querySelectorAll<FpMenuItem>(":scope > fp-menu-item")]
      : [];
  }

  /** Whether this menu is a submenu. */
  protected get nested(): boolean {
    return this.parentElement?.localName === "fp-menu-item";
  }

  /** Finds the element that activates this panel. */
  protected resolveTrigger(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > [slot="trigger"]');
  }

  /** Resolves the container for a slotted child. */
  protected routeChild(slot: string | null, panel: HTMLElement): Element | null {
    return slot === "trigger" ? null : panel;
  }

  /** Whether the panel rounds into a blob on its way out. */
  protected blobExit(): boolean {
    return false;
  }

  /** Selects the motion pattern for the menu. */
  protected dropVariant(): DropPopoverVariant {
    return "fall";
  }

  /** Whether the panel stays in page flow instead of using the top layer. */
  protected inPage(): boolean {
    return false;
  }

  /** Computes viewport coordinates for a panel of the given size. */
  protected anchorPoint?: (size: {
    /** Width in local drawing units. */
    width: number;
    /** Height in local drawing units. */
    height: number;
  }) => AnchoredPoint;

  /** Restores focus after the menu closes. */
  protected returnFocus(): void {
    const trigger = this.resolveTrigger();
    if (trigger) triggerControl(trigger).focus();
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    const trigger = this.nested ? null : this.resolveTrigger();
    const floating = trigger !== null;
    const panel = this.#panel ?? this.#build(floating);
    adoptChildren(this, (_, slot) => this.routeChild(slot, panel));
    setAttr(panel, "role", "menu");
    setAttr(panel, "aria-label", this.label);
    setAttr(this, "data-floating", floating ? "" : null);
    this.#syncStatus(panel, floating);
    if (!floating) {
      this.#setOutsideListener(false);
      this.#syncRoving();
      this.#observer?.takeRecords();
      return;
    }
    const control = triggerControl(trigger);
    if (!control.id) control.id = `${this.#id}-trigger`;
    setTriggerState(trigger, "aria-haspopup", "menu");
    setTriggerState(trigger, "aria-controls", panel.id);

    const layer = panel.parentElement === this ? panel : panel.parentElement!;
    if (this.anchored && this.anchored.options.trigger !== trigger) {
      this.anchored.dispose();
      this.anchored = null;
      this.#wasOpen = false;
    }
    this.anchored ??= new Anchored({
      host: this,
      layer,
      panel,
      trigger,
      variant: this.dropVariant(),
      blobExit: this.blobExit(),
      corner: 22,
      gap: this.dropVariant() === "bud" ? 6 : 15,
      placement: () =>
        isOverlayPlacement(this.placement) ? this.placement : ("bottom-start" as const),
      position: this.anchorPoint,
    });
    if (this.open && !this.#wasOpen) {
      this.#wasOpen = true;
      this.#setOutsideListener(true);
      this.anchored.show();
    } else if (!this.open && this.#wasOpen) {
      this.#wasOpen = false;
      this.#setOutsideListener(false);
      this.#closeSubmenus();
      this.anchored.hide();
    } else if (this.open) {
      this.anchored.place();
    }
    setTriggerState(trigger, "aria-expanded", String(this.open));
    if (this.open && this.#focusAt !== null) {
      this.anchored.focus(this.items.at(this.#focusAt));
      this.#focusAt = null;
    }
    this.#observer?.takeRecords();
  }

  #setOutsideListener(on: boolean): void {
    if (on === this.#outsideListening) return;
    this.#outsideListening = on;
    if (on) document.addEventListener("pointerdown", this.#onOutside, true);
    else document.removeEventListener("pointerdown", this.#onOutside, true);
  }

  #build(floating: boolean): HTMLElement {
    const existing = this.querySelector<HTMLElement>(
      ':scope > [data-fp-part="panel"], :scope > [data-fp-part="layer"] > [data-fp-part="panel"]',
    );
    if (existing) {
      this.#panel = existing;
      return existing;
    }
    const panel = document.createElement("div");
    panel.setAttribute("data-fp-part", "panel");
    panel.id = `${this.#id}-panel`;
    this.#panel = panel;
    if (floating && !this.inPage()) {
      const layer = document.createElement("div");
      layer.setAttribute("data-fp-part", "layer");
      layer.setAttribute("popover", "manual");
      layer.append(panel);
      this.append(layer);
    } else {
      this.append(panel);
    }
    return panel;
  }

  #syncStatus(panel: HTMLElement, floating: boolean): void {
    const empty = !this.items.length;
    setAttr(panel, "aria-busy", this.loading ? "true" : null);
    setAttr(this, "data-state", this.loading ? "loading" : empty ? "empty" : "list");
    if (!this.loading && !empty) {
      removePart(panel, "status");
      return;
    }
    const status = ensurePart(panel, "div", "status");
    setAttr(status, "role", "status");
    if (this.loading) {
      if (!floating || this.open) {
        const spinner = ensurePart(status, "fp-spinner" as "div", "spinner");
        setAttr(spinner, "size", "s");
        setAttr(spinner, "tone", "current");
      } else {
        removePart(status, "spinner");
      }
      setText(ensurePart(status, "span", "message"), "Loading");
    } else {
      removePart(status, "spinner");
      setText(ensurePart(status, "span", "message"), this.message);
    }
  }

  #syncRoving(): void {
    if (this.nested) return;
    const items = this.items;
    const current = items.find((item) => item.tabIndex === 0) ?? items[0];
    for (const item of items) item.tabIndex = item === current ? 0 : -1;
  }

  #rows(panel: Element): FpMenuItem[] {
    return [...panel.querySelectorAll<FpMenuItem>(":scope > fp-menu-item")].filter(
      (item) => !item.hidden,
    );
  }

  #focusRow(rows: FpMenuItem[], index: number): void {
    const next = rows[(index + rows.length) % rows.length];
    if (!next) return;
    if (!this.hasAttribute("data-floating")) {
      for (const row of rows) row.tabIndex = row === next ? 0 : -1;
    }
    next.focus();
  }

  #openSubmenu(item: Element, focus: boolean): void {
    const submenu = item.querySelector<HTMLElement>(SUBMENU);
    if (!submenu || item.getAttribute("aria-disabled") === "true") return;
    this.#closeSubmenus(item.parentElement!);
    item.setAttribute("data-submenu-open", "");
    item.setAttribute("aria-expanded", "true");
    this.#hasOpenSubmenu = true;
    const box = item.getBoundingClientRect();
    const flip = box.right + submenu.offsetWidth + 12 > window.innerWidth;
    submenu.toggleAttribute("data-flip", flip);
    if (focus) submenu.querySelector<HTMLElement>("fp-menu-item")?.focus();
  }

  #closeSubmenus(within: Element = this): void {
    if (!this.#hasOpenSubmenu) return;
    for (const item of within.querySelectorAll("fp-menu-item[data-submenu-open]")) {
      item.removeAttribute("data-submenu-open");
      item.setAttribute("aria-expanded", "false");
    }
    if (within === this) this.#hasOpenSubmenu = false;
    else this.#hasOpenSubmenu = this.querySelector("fp-menu-item[data-submenu-open]") !== null;
  }

  #typeahead(rows: FpMenuItem[], from: number, key: string): void {
    window.clearTimeout(this.#typedTimer);
    this.#typedTimer = window.setTimeout(() => (this.#typed = ""), TYPEAHEAD_MS);
    this.#typed += key.toLowerCase();
    const repeated = [...this.#typed].every((char) => char === this.#typed[0]);
    const needle = repeated ? this.#typed[0]! : this.#typed;
    const start = repeated ? from + 1 : Math.max(from, 0);
    for (let step = 0; step < rows.length; step++) {
      const index = (start + step) % rows.length;
      if (menuItemLabel(rows[index]!).toLowerCase().startsWith(needle)) {
        this.#focusRow(rows, index);
        return;
      }
    }
  }

  #onClick = (event: Event): void => {
    if (this.nested) return;
    const target = event.target as Element;
    const trigger = this.resolveTrigger();
    if (trigger && trigger.contains(target)) {
      if (this.open) this.hide();
      else this.show((event as MouseEvent).detail === 0 ? 0 : undefined);
      return;
    }
    const item = target.closest<FpMenuItem>("fp-menu-item");
    if (!item || !this.contains(item) || item.getAttribute("aria-disabled") === "true") return;
    if (item.querySelector(SUBMENU)) {
      this.#openSubmenu(item, (event as MouseEvent).detail === 0);
      return;
    }
    if (item.checkable) item.checked = !item.checked;
    const value = item.value || menuItemLabel(item);
    const proceed = emit(this, "menu-select", { detail: { value }, cancelable: true });
    if (proceed && !item.checkable && trigger) this.hide(true);
  };

  #onPointerOver = (event: PointerEvent): void => {
    if (this.nested || event.pointerType === "touch") return;
    const item = (event.target as Element).closest("fp-menu-item");
    if (!item || !this.contains(item)) return;
    if (item.querySelector(SUBMENU)) this.#openSubmenu(item, false);
    else this.#closeSubmenus(item.parentElement!);
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (this.nested || event.defaultPrevented) return;
    const target = event.target as Element;
    const trigger = this.resolveTrigger();
    const { key } = event;
    if (trigger && trigger.contains(target)) {
      if (key === "ArrowDown" || key === "ArrowUp") {
        event.preventDefault();
        this.show(key === "ArrowDown" ? 0 : -1);
      } else if (key === "Escape" && this.open) {
        event.preventDefault();
        event.stopPropagation();
        this.hide(true);
      }
      return;
    }
    const item = target.closest<FpMenuItem>("fp-menu-item");
    if (!item || !this.contains(item)) return;
    const panel = item.parentElement!;
    const rows = this.#rows(panel);
    const index = rows.indexOf(item);
    const parent = panel.closest("fp-menu")?.parentElement?.closest<HTMLElement>("fp-menu-item");
    const to = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: rows.length - 1,
    }[key];
    if (to !== undefined) {
      event.preventDefault();
      this.#focusRow(rows, to);
    } else if (key === "ArrowRight" && item.querySelector(SUBMENU)) {
      event.preventDefault();
      this.#openSubmenu(item, true);
    } else if ((key === "ArrowLeft" || key === "Escape") && parent && this.contains(parent)) {
      event.preventDefault();
      event.stopPropagation();
      this.#closeSubmenus(parent.parentElement!);
      parent.focus();
    } else if (key === "Escape" && this.open && trigger) {
      event.preventDefault();
      event.stopPropagation();
      this.hide(true);
    } else if (key === "Tab" && trigger) {
      this.hide();
    } else if (key.length === 1 && key !== " " && !event.ctrlKey && !event.metaKey) {
      this.#typeahead(rows, index, key);
    }
  };

  #onOutside = (event: Event): void => {
    if (this.nested || !this.open || !this.resolveTrigger()) return;
    if (!event.composedPath().includes(this)) this.hide();
  };
}

FpMenu.define();
