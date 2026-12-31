/**
 * Registers `<fp-mega-menu>` and exports the corresponding element class.
 *
 * @module
 */

import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { mountDropPopover, type DropPopoverHandle } from "../runtime/motion/drop-popover.ts";
import { prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import { setAttr } from "../runtime/parts.ts";
import { FpNavItem } from "./nav-item.ts";

FpNavItem.define();

const MEGA_NECK_PATH =
  "M0 0L48 0C36 1 31 5 31 9C31 13 36 17 48 18L0 18C12 17 17 13 17 9C17 5 12 1 0 0Z";
const MEGA_NECK_WIDTH = 48;
/** What scales in, one after another, once the liquid has landed. */
const MEGA_ITEMS = '[slot="column"] > *, [slot="featured"], [slot="card"]';
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

let megaMenuIds = 0;

/**
 * A top navigation bar whose items open a panel of described links. A liquid
 * neck joins the open item to its panel.
 *
 * Put the wordmark in `slot="brand"`, then `fp-nav-item` elements, then one
 * `slot="panel"` element per `expandable` item. An item and its panel pair by
 * `data-value`, or by order. In a panel, each `slot="column"` holds a heading
 * and links made of an `fp-icon`, a `strong` title and a `span`. A
 * `slot="featured"` link is the accent card.
 *
 * Anatomy from `06.14 Mega menu` in `design/fluid-plasma.figcraft`.
 *
 * @event menu-toggle - Fired when the reader opens or closes a panel. `detail.open` and `detail.value`.
 * @slot brand - The wordmark or product name.
 * @slot - The `fp-nav-item` elements.
 * @slot panel - One panel per expandable item.
 * @cssprop --fp-mega-menu-inline-size - Width of the bar and the panel.
 */
export class FpMegaMenu extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-mega-menu";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["value", "inline", "label"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "brand", "panel"];

  /** `data-value` of the open panel. Empty is closed. @property */
  value: string = "";
  /** Keeps the panel in the page flow and open when the reader clicks elsewhere. @property */
  inline: boolean = false;
  /** Accessible name of the navigation landmark. @property */
  label: string = "Main";

  #observer: MutationObserver | null = null;
  #resize: ResizeObserver | null = null;
  #drop: DropPopoverHandle | null = null;
  #neckFrame = 0;
  #outsideListening = false;
  #ownsName = false;
  #id = `fp-mega-menu-${++megaMenuIds}`;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("focusout", this.#onFocusOut);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
    this.#resize = new ResizeObserver(() => this.#placeNeck());
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("focusout", this.#onFocusOut);
    this.#setOutsideListener(false);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#resize?.disconnect();
    this.#resize = null;
    if (this.#neckFrame) {
      cancelAnimationFrame(this.#neckFrame);
      this.#neckFrame = 0;
    }
    this.#settle();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
    queueMicrotask(() => this.#sync());
  }

  /**
   * Opens the panel with this `data-value`, or closes the menu with an empty
   * string. `pour` plays the liquid opening.
   */
  select(value: string, pour: boolean = false): void {
    if (value === this.value) return;
    this.#settle();
    this.value = value;
    this.#sync();
    if (value && pour) this.#pour();
    emit(this, "menu-toggle", { detail: { open: value !== "", value } });
  }

  #part(name: string, parent: Element): HTMLElement {
    let part = parent.querySelector<HTMLElement>(`:scope > [data-fp-part="${name}"]`);
    if (!part) {
      part = document.createElement("div");
      part.setAttribute("data-fp-part", name);
      parent.append(part);
    }
    return part;
  }

  #neck(stage: HTMLElement): SVGSVGElement {
    let neck = stage.querySelector<SVGSVGElement>(':scope > [data-fp-part="neck"]');
    if (!neck) {
      neck = document.createElementNS(SVG_NAMESPACE, "svg");
      neck.setAttribute("data-fp-part", "neck");
      neck.setAttribute("viewBox", "0 0 48 18");
      neck.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(SVG_NAMESPACE, "path");
      path.setAttribute("d", MEGA_NECK_PATH);
      neck.append(path);
      stage.append(neck);
    }
    return neck;
  }

  #triggers(): HTMLElement[] {
    return [
      ...this.querySelectorAll<HTMLElement>(
        ':scope > [data-fp-part="bar"] > fp-nav-item[expandable]',
      ),
    ];
  }

  #panels(): HTMLElement[] {
    return [
      ...this.querySelectorAll<HTMLElement>(':scope > [data-fp-part="stage"] > [slot="panel"]'),
    ];
  }

  #key(element: HTMLElement, index: number): string {
    return element.dataset.value ?? String(index + 1);
  }

  #setOutsideListener(on: boolean): void {
    if (on === this.#outsideListening) return;
    this.#outsideListening = on;
    if (on) document.addEventListener("pointerdown", this.#onOutsidePointer);
    else document.removeEventListener("pointerdown", this.#onOutsidePointer);
  }

  #sync(): void {
    if (!this.isConnected) return;
    if (!this.hasAttribute("role")) setAttr(this, "role", "navigation");
    if (!this.hasAttribute("aria-label") && !this.hasAttribute("aria-labelledby")) {
      this.#ownsName = true;
    }
    if (this.#ownsName) setAttr(this, "aria-label", this.label);

    const bar = this.#part("bar", this);
    const stage = this.#part("stage", this);
    this.#neck(stage);
    for (const node of [...this.children]) {
      if (node === bar || node === stage) continue;
      const slot = node.getAttribute("slot");
      if (slot === "panel") stage.append(node);
      else if (slot === "brand") bar.prepend(node);
      else bar.append(node);
    }

    const panels = this.#panels();
    panels.forEach((panel, index) => {
      if (!panel.id) panel.id = `${this.#id}-panel-${index + 1}`;
      const hidden = this.#key(panel, index) !== this.value;
      if (panel.hidden !== hidden) panel.hidden = hidden;
    });
    this.#triggers().forEach((trigger, index) => {
      const key = this.#key(trigger, index);
      const panel = panels.find((item, position) => this.#key(item, position) === key);
      if (panel && trigger.getAttribute("data-controls") !== panel.id) {
        trigger.setAttribute("data-controls", panel.id);
      }
      if (trigger.hasAttribute("open") !== (key === this.value)) {
        trigger.toggleAttribute("open", key === this.value);
      }
    });
    const open = panels.some((panel) => !panel.hidden);
    stage.hidden = !open;
    this.#setOutsideListener(open && !this.inline);
    if (open) {
      this.#resize?.observe(this);
      for (const item of bar.querySelectorAll(":scope > fp-nav-item")) this.#resize?.observe(item);
      if (this.#neckFrame) cancelAnimationFrame(this.#neckFrame);
      this.#neckFrame = requestAnimationFrame(() => {
        this.#neckFrame = 0;
        this.#placeNeck();
      });
    } else {
      this.#resize?.disconnect();
      if (this.#neckFrame) {
        cancelAnimationFrame(this.#neckFrame);
        this.#neckFrame = 0;
      }
      this.#settle();
    }
    this.#observer?.takeRecords();
  }

  #placeNeck(): void {
    if (!this.isConnected) return;
    const stage = this.querySelector<HTMLElement>(':scope > [data-fp-part="stage"]');
    const trigger = this.#openTrigger();
    if (!stage || stage.hidden || !trigger) return;
    const neck = this.#neck(stage);
    const centre = trigger.getBoundingClientRect();
    const left = centre.left + centre.width / 2 - stage.getBoundingClientRect().left;
    neck.style.left = `${left - MEGA_NECK_WIDTH / 2}px`;
  }

  #openTrigger(): HTMLElement | undefined {
    return this.#triggers().find((trigger, index) => this.#key(trigger, index) === this.value);
  }

  #pour(): void {
    if (prefersReducedMotion()) return;
    const stage = this.querySelector<HTMLElement>(':scope > [data-fp-part="stage"]');
    const trigger = this.#openTrigger()?.querySelector<HTMLElement>("button");
    const panel = this.#panels().find((item) => !item.hidden);
    if (!stage || !trigger || !panel) return;
    this.#drop = mountDropPopover(trigger, panel, {
      variant: "fall",
      wire: false,
      describing: true,
      container: stage,
      corner: 32,
      pace: 0.5,
    });
    panel.querySelectorAll<HTMLElement>(MEGA_ITEMS).forEach((item, index) => {
      item.style.setProperty("--_order", String(index));
    });
    stage.dataset.liquid = String(this.#drop.mode === "webgl");
    this.#drop.open();
  }

  #settle(): void {
    this.#drop?.dispose();
    this.#drop = null;
    const stage = this.querySelector<HTMLElement>(':scope > [data-fp-part="stage"]');
    if (stage) delete stage.dataset.liquid;
  }

  #triggerOf(target: EventTarget | null): { item: HTMLElement; key: string } | null {
    const item = (target as Element | null)?.closest<HTMLElement>("fp-nav-item") ?? null;
    const index = item ? this.#triggers().indexOf(item) : -1;
    return item && index >= 0 ? { item, key: this.#key(item, index) } : null;
  }

  #onClick = (event: Event): void => {
    const trigger = this.#triggerOf(event.target);
    if (trigger) {
      const pointer = (event as MouseEvent).detail > 0;
      this.select(trigger.key === this.value ? "" : trigger.key, pointer);
      return;
    }
    if (!this.inline && (event.target as Element).closest("a[href]")) this.select("");
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && this.value && !this.inline) {
      event.preventDefault();
      const item = this.#openTrigger();
      this.select("");
      item?.querySelector<HTMLElement>("button")?.focus();
      return;
    }
    const trigger = this.#triggerOf(event.target);
    if (!trigger || event.key !== "ArrowDown") return;
    event.preventDefault();
    this.select(trigger.key);
    this.#settle();
    this.#panels()
      .find((panel) => !panel.hidden)
      ?.querySelector<HTMLElement>("a[href], button")
      ?.focus();
  };

  #onFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget as Node | null;
    if (!this.inline && next && !this.contains(next)) this.select("");
  };

  #onOutsidePointer = (event: Event): void => {
    if (!this.inline && this.value && !event.composedPath().includes(this)) this.select("");
  };
}

FpMegaMenu.define();
