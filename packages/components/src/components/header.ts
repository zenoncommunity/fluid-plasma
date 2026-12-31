/**
 * Registers `<fp-header>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconList } from "@znn/fp-icons/icons/list.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { mountLiquidMarker, type LiquidMarkerHandle } from "../runtime/motion/liquid-marker.ts";
import { setAttr } from "../runtime/parts.ts";

FpIcon.provide([iconList, iconX]);

const DESKTOP = "(width >= 64rem)";

let navIds = 0;

/**
 * The top bar of a product: brand, navigation, actions and, on small screens,
 * a menu button.
 *
 * Put children in it with `slot="brand"`, `slot="nav"` and `slot="actions"`.
 * On small screens the menu button shows the navigation as a sheet. With
 * `controls`, the button opens an element you own instead, such as a drawer.
 *
 * Anatomy from `07.01 Header desktop` and `07.02 Header mobile` in
 * `design/fluid-plasma.figcraft`.
 *
 * @event menu-toggle - Fired when the menu opens or closes. `detail.open` holds the new state.
 * @slot brand - The wordmark or product name.
 * @slot nav - The main navigation links.
 * @slot actions - Buttons at the end of the bar.
 * @cssprop --fp-header-inset - Space before the brand on wide screens.
 */
export class FpHeader extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-header";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["surface", "open", "controls", "label", "condense"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["brand", "nav", "actions"];

  /** `ink` is the dark bar. `page` follows the page colors. @property */
  surface: "ink" | "page" = "ink";
  /** Whether the menu is open on small screens. @property */
  open: boolean = false;
  /** Id of an element the menu button opens instead of the navigation. @property */
  controls: string = "";
  /** Accessible name of the menu button. @property */
  label: string = "Menu";
  /** Draws the bar in once the page is scrolled. @property */
  condense: boolean = false;

  #marker: LiquidMarkerHandle | null = null;
  #watcher: MutationObserver | null = null;
  #resize: ResizeObserver | null = null;
  #frame = 0;
  #lined: Element | null = null;

  #toggle: HTMLButtonElement | null = null;
  #desktop: MediaQueryList | null = null;
  #openListening = false;
  #scrollListening = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#desktop = window.matchMedia(DESKTOP);
    this.#desktop.addEventListener("change", this.#onBreakpoint);
    this.addEventListener("pointerover", this.#onPoint);
    this.addEventListener("focusin", this.#onPoint);
    this.addEventListener("pointerleave", this.#onRest);
    this.addEventListener("focusout", this.#onRest);
    this.addEventListener("transitionend", this.#onRest);
    this.#watcher = new MutationObserver(this.#onRest);
    this.#watcher.observe(this, {
      subtree: true,
      childList: true,
      attributeFilter: ["aria-current"],
    });
    this.#resize = new ResizeObserver(this.#onRest);
    this.#resize.observe(this);
    this.#syncListeners();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#setOpenListeners(false);
    this.#setScrollListener(false);
    this.#desktop?.removeEventListener("change", this.#onBreakpoint);
    this.#desktop = null;
    this.removeEventListener("pointerover", this.#onPoint);
    this.removeEventListener("focusin", this.#onPoint);
    this.removeEventListener("pointerleave", this.#onRest);
    this.removeEventListener("focusout", this.#onRest);
    this.removeEventListener("transitionend", this.#onRest);
    this.#watcher?.disconnect();
    this.#watcher = null;
    this.#resize?.disconnect();
    this.#resize = null;
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#lined = null;
    this.#marker?.dispose();
    this.#marker = null;
  }

  #setOpenListeners(on: boolean): void {
    if (on === this.#openListening) return;
    this.#openListening = on;
    if (on) {
      document.addEventListener("click", this.#onOutsideClick);
      document.addEventListener("keydown", this.#onKeyDown);
    } else {
      document.removeEventListener("click", this.#onOutsideClick);
      document.removeEventListener("keydown", this.#onKeyDown);
    }
  }

  #setScrollListener(on: boolean): void {
    if (on === this.#scrollListening) return;
    this.#scrollListening = on;
    if (on) document.addEventListener("scroll", this.#onScroll, { capture: true, passive: true });
    else document.removeEventListener("scroll", this.#onScroll, { capture: true });
  }

  #syncListeners(): void {
    this.#setOpenListeners(this.open);
    this.#setScrollListener(this.condense);
  }

  #onPoint = (event: Event): void => {
    const link = (event.target as Element).closest('[slot="nav"] > a');
    if (link) this.#underline(link);
  };

  #onRest = (): void => {
    cancelAnimationFrame(this.#frame);
    this.#frame = requestAnimationFrame(() => {
      const held = this.querySelector('[slot="nav"] > a:is(:hover, :focus-visible)');
      this.#underline(held ?? this.querySelector('[slot="nav"] > a[aria-current="page"]'));
    });
  };

  #underline(link: Element | null): void {
    if (!link?.getClientRects().length) {
      this.#marker?.dispose();
      this.#marker = null;
      this.#lined = null;
      this.removeAttribute("data-liquid");
      return;
    }
    const box = link.getBoundingClientRect();
    const own = this.getBoundingClientRect();
    const [left, right] = [box.left - own.left + 12, box.right - own.left - 12];
    const y = box.bottom - own.top - 3;
    const fresh = !this.#marker;
    this.#marker ??= mountLiquidMarker(this, { radius: 1.5, span: 90 });
    this.toggleAttribute("data-liquid", true);
    if (fresh) this.#watcher?.takeRecords();
    if (fresh || this.#lined === link) this.#marker.jump(left, right, y);
    else this.#marker.move(left, right, y);
    this.#lined = link;
  }

  /** The box whose scrolling moves this header: a scrolling ancestor, or the page. */
  #scroller(): Element {
    for (let node = this.parentElement; node; node = node.parentElement) {
      if (node === document.body || node === document.documentElement) break;
      const scrolls = /auto|scroll/.test(getComputedStyle(node).overflowY);
      if (scrolls && node.scrollHeight > node.clientHeight) return node;
    }
    return document.documentElement;
  }

  #onScroll = (event: Event): void => {
    if (!this.condense) return;
    const source = event.target === document ? document.documentElement : event.target;
    if (!(source instanceof Element) || !source.contains(this)) return;
    const scroller = this.#scroller();
    if (source === scroller) {
      const condensed = scroller.scrollTop > 12;
      if (condensed !== this.hasAttribute("data-condensed")) {
        this.toggleAttribute("data-condensed", condensed);
      }
    }
  };

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#syncToggle();
    this.#syncListeners();
  }

  /** Opens or closes the menu and reports the change. */
  toggle(force: boolean = !this.open): void {
    if (force === this.open) return;
    this.open = force;
    this.#syncToggle();
    this.#syncListeners();
    emit(this, "menu-toggle", { detail: { open: force } });
  }

  #nav(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > [slot="nav"]');
  }

  #controlled(): HTMLElement | null {
    return this.controls ? document.getElementById(this.controls) : null;
  }

  #syncToggle(): void {
    let button = this.#toggle;
    if (!button || button.parentElement !== this) {
      button =
        this.querySelector<HTMLButtonElement>(':scope > [data-fp-part="toggle"]') ??
        document.createElement("button");
      button.type = "button";
      button.setAttribute("data-fp-part", "toggle");
      if (!button.firstElementChild) {
        const icon = document.createElement("fp-icon");
        icon.setAttribute("name", "list");
        button.append(icon);
      }
      if (button.parentElement !== this) this.append(button);
      this.#toggle = button;
    }
    const nav = this.#nav();
    if (nav && !nav.id) nav.id = `fp-header-nav-${++navIds}`;
    const target = this.controls || nav?.id;
    button.hidden = !target;
    if (target) setAttr(button, "aria-controls", target);
    setAttr(button, "aria-label", this.label);
    setAttr(button, "aria-expanded", String(this.open));
    if (button.firstElementChild)
      setAttr(button.firstElementChild, "name", this.open ? "x" : "list");
    this.#watcher?.takeRecords();
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (this.#toggle?.contains(target)) this.toggle();
    else if (target.closest("a[href]")) this.toggle(false);
  };

  #onOutsideClick = (event: Event): void => {
    if (!this.open) return;
    const path = event.composedPath();
    if (path.includes(this)) return;
    const drawer = this.#controlled();
    if (drawer && path.includes(drawer)) {
      const link = path.some((node) => node instanceof HTMLAnchorElement && node.href);
      if (link) this.toggle(false);
      return;
    }
    this.toggle(false);
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !this.open) return;
    this.toggle(false);
    this.#toggle?.focus();
  };

  #onBreakpoint = (event: MediaQueryListEvent): void => {
    if (event.matches) this.toggle(false);
  };
}

FpHeader.define();

/** Supported values of `FpHeader.surface`. */
export type FpHeaderSurface = FpHeader["surface"];
