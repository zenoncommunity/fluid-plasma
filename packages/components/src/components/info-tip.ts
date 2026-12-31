/**
 * Registers `<fp-info-tip>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconInfo } from "@znn/fp-icons/icons/info.ts";
import { ensureGlyph, ensurePart, setAttr } from "../runtime/parts.ts";
import { FpPopover } from "./popover.ts";

FpIcon.provide([iconInfo]);

const INFO_TIP_DELAYS = { open: 250, close: 220 };

/**
 * A small information button whose note pours from under it on hover, focus or
 * tap. A bead of liquid keeps morphing between the two while it is open.
 *
 * Anatomy from `08.02 Info tip` in `design/fluid-plasma.figcraft`.
 *
 * @event popover-toggle - Fired when the note opens or closes. `detail.open`.
 * @slot - The note: a sentence and at most one link.
 */
export class FpInfoTip extends FpPopover {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-info-tip";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [...FpPopover.props, "size", "disabled"];
  /** Named content slots and the default slot accepted by this element. */
  static override slots: string[] = ["default"];

  /** Accessible name of the button. @property */
  override label: string = "More information";
  /** 28px or 22px button. @property */
  size: "s" | "m" = "m";
  /** Prevents opening. @property */
  disabled: boolean = false;

  #triggerEl: HTMLButtonElement | null = null;

  /** Opens the panel. */
  override show(focus: boolean = false): void {
    if (!this.disabled) super.show(focus);
  }

  /** Finds the element that activates this panel. */
  protected override resolveTrigger(): HTMLElement {
    if (this.#triggerEl?.parentElement === this) return this.#triggerEl;
    const button = ensurePart(this, "button", "trigger");
    button.type = "button";
    ensureGlyph(button, "glyph", "info");
    this.#triggerEl = button;
    return button;
  }

  /** Returns opening and closing delays for pointer hover. */
  protected override hoverDelays(): {
    /** Delay before opening. */
    open: number;
    /** Delay before closing. */
    close: number;
  } {
    return INFO_TIP_DELAYS;
  }

  /** Returns the panel corner radius in pixels. */
  protected override panelCorner(): number {
    return 14;
  }

  /** Returns the ARIA role for the panel. */
  protected override panelRole(): string {
    return "group";
  }

  /** Reconciles the control and its DOM with the current state. */
  protected override sync(): void {
    if (!this.isConnected) return;
    const button = this.resolveTrigger();
    setAttr(button, "aria-label", this.label);
    setAttr(button, "disabled", this.disabled ? "" : null);
    super.sync();
    if (!this.panel) return;
    setAttr(button, "aria-describedby", this.panel.id);
    if (this.disabled && this.open) this.hide();
  }
}

FpInfoTip.define();
