/**
 * Registers `<fp-number-input>` and exports the corresponding element class.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpIcon } from "@znn/fp-icons";
import { iconInfo } from "@znn/fp-icons/icons/info.ts";
import { iconMinus } from "@znn/fp-icons/icons/minus.ts";
import { iconPlus } from "@znn/fp-icons/icons/plus.ts";
import { FpFormControl } from "../runtime/form-control.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { createDigitRoll } from "../runtime/motion/digit-roll.ts";
import { prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import { ensureGlyph, setAttr } from "../runtime/parts.ts";
import "./tooltip.ts";

FpIcon.provide([iconInfo, iconMinus, iconPlus]);

const HOLD_MS = 400;
const REPEAT_MS = 110;
const FASTEST_MS = 40;
const ACCELERATION = 0.88;
const PAGE = 10;
const STEP_KEYS: Record<string, number> = {
  ArrowUp: 1,
  ArrowDown: -1,
  PageUp: PAGE,
  PageDown: -PAGE,
};

function decimals(value: number): number {
  return String(value).split(".")[1]?.length ?? 0;
}

/**
 * A number field with steppers. Holding a stepper repeats and speeds up; arrow
 * keys step by one and Page keys by ten.
 *
 * Anatomy from `02.05 Number input` in `design/fluid-plasma.figcraft`; motion
 * from `spikes/fluid-button/parts.js`.
 *
 * @attr {boolean} hide-label - Keeps the label for assistive technology and hides it on screen.
 */
export class FpNumberInput extends FpFormControl {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-number-input";
  /** Selector for the inner control managed by Elena. */
  static override element: string = "input";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "placeholder",
    "units",
    "min",
    "max",
    "step",
    "disabled",
    "required",
    "readonly",
    "optional",
    "info",
    "size",
  ];

  /** Hint shown while empty. @property */
  placeholder: string = "";
  /** Unit shown after the value. @property */
  units: string = "";
  /** Smallest value. @property */
  min: string = "";
  /** Largest value. @property */
  max: string = "";
  /** Amount one step adds. @property */
  step: string = "1";
  /** Shows the value without steppers or editing. @property */
  readonly: boolean = false;

  #timer = 0;
  #raf = 0;
  #holding = false;
  readonly #digits = createDigitRoll();

  /** Native control used for input and validation. */
  protected override get control(): HTMLInputElement | null {
    return this.element as HTMLInputElement | null;
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.addEventListener("pointerup", this.#release);
    this.addEventListener("pointercancel", this.#release);
    this.addEventListener("pointerout", this.#onPointerOut);
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("input", this.#check);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.removeEventListener("pointerup", this.#release);
    this.removeEventListener("pointercancel", this.#release);
    this.removeEventListener("pointerout", this.#onPointerOut);
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("input", this.#check);
    this.#release();
    cancelAnimationFrame(this.#raf);
    this.#raf = 0;
    this.#digits.stop();
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const attr = (name: string, value: string) => (value ? html`${name}="${value}"` : nothing);
    return html`
      ${this.renderLabel()}
      <div class="field">
        <input
          id="${this.controlId}"
          type="number"
          inputmode="decimal"
          value="${this.defaultValue}"
          ${attr("name", this.name)}
          ${attr("placeholder", this.placeholder)}
          ${attr("min", this.min)}
          ${attr("max", this.max)}
          ${attr("step", this.step)}
          ${attr("aria-label", this.label ? "" : (this.getAttribute("aria-label") ?? ""))}
          ${attr("aria-describedby", this.describedBy)}
          ${this.disabled ? "disabled" : nothing}
          ${this.required ? "required" : nothing}
          ${this.readonly ? "readonly" : nothing}
        />
        ${this.units ? html`<span class="affix">${this.units}</span>` : nothing}
        <span class="steppers">
          <button type="button" class="stepper" data-by="-1"></button>
          <button type="button" class="stepper" data-by="1"></button>
        </span>
      </div>
      ${this.renderMessage()}
    `;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    super.updated();
    const subject = this.label || "value";
    for (const button of this.#steppers()) {
      const up = button.dataset.by === "1";
      setAttr(button, "aria-label", `${up ? "Increase" : "Decrease"} ${subject}`);
      ensureGlyph(button, "glyph", up ? "plus" : "minus");
    }
    this.#check();
  }

  /** Adds `steps` steps, clamped to the range. Returns false when nothing moved. */
  stepBy(steps: number): boolean {
    const control = this.control;
    if (!control || this.disabled || this.readonly) return false;
    const unit = Number(this.step) > 0 ? Number(this.step) : 1;
    const current = Number(control.value) || 0;
    const places = Math.max(decimals(unit), decimals(current));
    const next = Number(this.#clamp(current + steps * unit).toFixed(places));
    if (control.value !== "" && next === current) return false;
    const before = control.value;
    control.value = String(next);
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
    if (!prefersReducedMotion()) {
      const after = control.value;
      cancelAnimationFrame(this.#raf);
      this.#raf = requestAnimationFrame(() => {
        this.#raf = 0;
        if (!this.isConnected || control.value !== after) return;
        this.#digits.stop();
        this.#digits.update(control, before, after, steps > 0 ? 9 : -9);
      });
    }
    return true;
  }

  #clamp(value: number): number {
    const low = this.min === "" ? -Infinity : Number(this.min);
    const high = this.max === "" ? Infinity : Number(this.max);
    return Math.min(high, Math.max(low, value));
  }

  #steppers(): HTMLButtonElement[] {
    return [...this.querySelectorAll<HTMLButtonElement>(".stepper")];
  }

  #check = (event?: Event): void => {
    const control = this.control;
    if (!control) return;
    if (event) this.#digits.stop();
    const out = control.validity.rangeOverflow || control.validity.rangeUnderflow;
    this.toggleAttribute("data-out-of-range", out);
    setAttr(control, "aria-invalid", out || this.error ? "true" : null);
    const value = control.value === "" ? null : Number(control.value);
    for (const button of this.#steppers()) {
      const bound = button.dataset.by === "1" ? this.max : this.min;
      const spent =
        value !== null &&
        bound !== "" &&
        (button.dataset.by === "1" ? value >= Number(bound) : value <= Number(bound));
      button.disabled = this.disabled || spent;
    }
  };

  #stepper(target: EventTarget | null): HTMLButtonElement | null {
    return (target as Element | null)?.closest<HTMLButtonElement>(".stepper") ?? null;
  }

  #repeat(by: number, gap: number): void {
    this.#timer = window.setTimeout(() => {
      if (this.isConnected && this.stepBy(by)) {
        this.#repeat(by, Math.max(FASTEST_MS, gap * ACCELERATION));
      }
    }, gap);
  }

  #release = (): void => {
    window.clearTimeout(this.#timer);
    this.#timer = 0;
    if (!this.#holding) return;
    this.#holding = false;
    for (const button of this.#steppers()) button.removeAttribute("data-down");
  };

  #onPointerDown = (event: PointerEvent): void => {
    const button = this.#stepper(event.target);
    if (!button || button.disabled || event.button) return;
    this.#release();
    this.#holding = true;
    button.setAttribute("data-down", "");
    const by = Number(button.dataset.by);
    this.stepBy(by);
    this.#timer = window.setTimeout(() => this.#repeat(by, REPEAT_MS), HOLD_MS);
  };

  #onPointerOut = (event: PointerEvent): void => {
    const button = this.#stepper(event.target);
    if (button && !button.contains(event.relatedTarget as Node | null)) this.#release();
  };

  #onClick = (event: MouseEvent): void => {
    const button = this.#stepper(event.target);
    if (button && event.detail === 0) this.stepBy(Number(button.dataset.by));
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.target !== this.control) return;
    const by = STEP_KEYS[event.key];
    if (!by) return;
    event.preventDefault();
    this.stepBy(by);
  };
}

FpNumberInput.define();
