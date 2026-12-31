/**
 * Registers `<fp-context-menu>` and exports the corresponding element class.
 *
 * @module
 */

import type { AnchoredPoint } from "../runtime/anchored.ts";
import type { DropPopoverVariant } from "../runtime/motion/drop-popover.ts";
import { ensurePart, setAttr } from "../runtime/parts.ts";
import { FpMenu } from "./menu.ts";

const LONG_PRESS_MS = 450;
const PRESS_SLOP = 8;
const POINTER_GAP = 4;
const EDGE = 8;

/**
 * A menu that opens where the reader right-clicks, long-presses or presses
 * Shift+F10 on the target. It pours from that point as a liquid drop.
 *
 * Anatomy from `05.04 Context menu` in `design/fluid-plasma.figcraft`.
 *
 * @event menu-toggle - Fired when the menu opens or closes. `detail.open`.
 * @event menu-select - Fired when a row is picked. `detail.value`. Cancel it to keep the menu open.
 * @slot target - The thing the menu acts on.
 * @slot - `fp-menu-item` and `fp-menu-label` elements.
 */
export class FpContextMenu extends FpMenu {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-context-menu";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [...FpMenu.props];
  /** Named content slots and the default slot accepted by this element. */
  static override slots: string[] = ["default", "target"];

  /** Accessible name. @property */
  override label: string = "Actions";

  #x = 0;
  #y = 0;
  #placed = false;
  #hold = 0;
  #pressed: [number, number] | null = null;
  #anchorEl: HTMLElement | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("contextmenu", this.#onContextMenu);
    this.addEventListener("keydown", this.#onTargetKey);
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.addEventListener("pointermove", this.#onPointerMove);
    this.addEventListener("pointerup", this.#release);
    this.addEventListener("pointercancel", this.#release);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("contextmenu", this.#onContextMenu);
    this.removeEventListener("keydown", this.#onTargetKey);
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.removeEventListener("pointermove", this.#onPointerMove);
    this.removeEventListener("pointerup", this.#release);
    this.removeEventListener("pointercancel", this.#release);
    this.#release();
    this.#anchorEl = null;
  }

  /** Opens the menu at a viewport point. `focus` moves to the first row. */
  openAt(x: number, y: number, focus: boolean = false): void {
    if (this.open) {
      this.anchored?.hide(true);
      this.hide();
    }
    this.#place(x, y);
    this.show(focus ? 0 : undefined);
  }

  #place(x: number, y: number): void {
    this.#x = x;
    this.#y = y;
    this.#placed = true;
    const anchor = this.resolveTrigger();
    anchor.style.left = `${x}px`;
    anchor.style.top = `${y}px`;
  }

  /** Finds the element that activates this panel. */
  protected override resolveTrigger(): HTMLElement {
    if (this.#anchorEl?.parentElement === this) return this.#anchorEl;
    return (this.#anchorEl = ensurePart(this, "span", "anchor"));
  }

  /** Resolves the container for a slotted child. */
  protected override routeChild(slot: string | null, panel: HTMLElement): Element | null {
    return slot === "target" ? null : panel;
  }

  /** Whether to animate a droplet as the panel closes. */
  protected override blobExit(): boolean {
    return true;
  }

  /** Selects the motion pattern for the menu. */
  protected override dropVariant(): DropPopoverVariant {
    return "bud";
  }

  /** Computes viewport coordinates for a panel of the given size. */
  protected override anchorPoint = (size: {
    /** Measured panel width in CSS pixels. */
    width: number;
    /** Measured panel height in CSS pixels. */
    height: number;
  }): AnchoredPoint => {
    const right = this.#x + size.width + EDGE <= window.innerWidth;
    const below = this.#y + size.height + EDGE <= window.innerHeight;
    return {
      left: right ? this.#x + POINTER_GAP : Math.max(POINTER_GAP, this.#x - size.width - 4),
      top: below ? this.#y + POINTER_GAP : Math.max(POINTER_GAP, this.#y - size.height - 4),
      placement: below ? "bottom-start" : "top-start",
    };
  };

  /** Restores focus after the menu closes. */
  protected override returnFocus(): void {
    this.#target()?.focus();
  }

  /** Reconciles the control and its DOM with the current state. */
  protected override sync(): void {
    const target = this.#target();
    if (!this.open) this.#placed = false;
    else if (!this.#placed && target) {
      const box = target.getBoundingClientRect();
      this.#place(box.left + box.width / 2, box.top + box.height / 2);
    }
    super.sync();
    if (!target) return;
    if (!target.hasAttribute("tabindex") && !target.matches("button, a[href], input")) {
      target.tabIndex = 0;
    }
    setAttr(target, "aria-haspopup", "menu");
    setAttr(target, "data-state", this.open ? "open" : "closed");
    target.removeAttribute("aria-expanded");
    this.resolveTrigger().removeAttribute("aria-expanded");
  }

  #target(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > [slot="target"]');
  }

  #onTarget(event: Event): HTMLElement | null {
    const target = this.#target();
    return target?.contains(event.target as Node) ? target : null;
  }

  #release = (): void => {
    window.clearTimeout(this.#hold);
    this.#pressed = null;
  };

  #onContextMenu = (event: MouseEvent): void => {
    if (!this.#onTarget(event)) {
      if ((event.target as Element).closest('[data-fp-part="panel"]')) event.preventDefault();
      return;
    }
    event.preventDefault();
    this.#release();
    const pointerType = (event as PointerEvent).pointerType;
    const keyboard = event.button !== 2 && pointerType !== "touch";
    this.openAt(event.clientX, event.clientY, keyboard);
  };

  #onTargetKey = (event: KeyboardEvent): void => {
    const target = this.#onTarget(event);
    if (!target) return;
    if (event.key === "Escape" && this.open) {
      event.preventDefault();
      this.hide(true);
      return;
    }
    if (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey)) return;
    event.preventDefault();
    const box = target.getBoundingClientRect();
    this.openAt(box.left + 16, box.bottom - 8, true);
  };

  #onPointerDown = (event: PointerEvent): void => {
    if (event.button || !this.#onTarget(event)) return;
    this.hide();
    if (event.pointerType !== "touch") return;
    const { clientX, clientY } = event;
    this.#pressed = [clientX, clientY];
    this.#hold = window.setTimeout(() => this.openAt(clientX, clientY), LONG_PRESS_MS);
  };

  #onPointerMove = (event: PointerEvent): void => {
    const from = this.#pressed;
    if (from && Math.hypot(event.clientX - from[0], event.clientY - from[1]) > PRESS_SLOP) {
      this.#release();
    }
  };
}

FpContextMenu.define();
