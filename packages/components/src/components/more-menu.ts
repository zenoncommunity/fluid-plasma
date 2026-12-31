/**
 * Registers `<fp-more-menu>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconDotsThreeVertical } from "@znn/fp-icons/icons/dots-three-vertical.ts";
import type { DropPopoverVariant } from "../runtime/motion/drop-popover.ts";
import type { OverlayPlacement } from "../runtime/overlay-position.ts";
import { ensureGlyph, ensurePart, setAttr } from "../runtime/parts.ts";
import { FpMenu } from "./menu.ts";

FpIcon.provide([iconDotsThreeVertical]);

/**
 * A round button with three dots that pours a menu of actions from itself.
 *
 * Anatomy from `05.05 More menu` in `design/fluid-plasma.figcraft`.
 *
 * @event menu-toggle - Fired when the menu opens or closes. `detail.open`.
 * @event menu-select - Fired when a row is picked. `detail.value`. Cancel it to keep the menu open.
 * @slot - `fp-menu-item` and `fp-menu-label` elements.
 */
export class FpMoreMenu extends FpMenu {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-more-menu";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [...FpMenu.props, "size", "disabled"];
  /** Named content slots and the default slot accepted by this element. */
  static override slots: string[] = ["default"];

  /** Accessible name of the button and the menu. @property */
  override label: string = "More actions";
  /** Preferred side of the button. @property */
  override placement: OverlayPlacement = "bottom-end";
  /** 40px or 32px button. @property */
  size: "s" | "m" = "m";
  /** Prevents opening. @property */
  disabled: boolean = false;

  #triggerEl: HTMLButtonElement | null = null;

  /** Opens the panel. */
  override show(focus?: number): void {
    if (!this.disabled) super.show(focus);
  }

  /** Finds the element that activates this panel. */
  protected override resolveTrigger(): HTMLElement {
    if (this.#triggerEl?.parentElement === this) return this.#triggerEl;
    const button = ensurePart(this, "button", "trigger");
    button.type = "button";
    ensureGlyph(button, "glyph", "dots-three-vertical");
    this.#triggerEl = button;
    return button;
  }

  /** Reconciles the control and its DOM with the current state. */
  protected override sync(): void {
    if (!this.isConnected) return;
    const button = this.resolveTrigger();
    setAttr(button, "aria-label", this.label);
    setAttr(button, "disabled", this.disabled ? "" : null);
    super.sync();
    if (this.disabled && this.open) this.hide();
  }

  /** Resolves the container for a slotted child. */
  protected override routeChild(_slot: string | null, panel: HTMLElement): Element {
    return panel;
  }

  /** Selects the motion pattern for the menu. */
  protected override dropVariant(): DropPopoverVariant {
    return "bud";
  }

  /** Whether the panel stays in page flow instead of using the top layer. */
  protected override inPage(): boolean {
    return true;
  }
}

FpMoreMenu.define();
