/**
 * Registers `<fp-date-time-input>` and exports the corresponding element class.
 *
 * @module
 */

import { parseDay } from "../runtime/date.ts";
import { FpFieldBase } from "../runtime/field-base.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { ensurePart, setAttr } from "../runtime/parts.ts";
import { FpDatePicker } from "./date-picker.ts";
import { FpTimeInput, parseTime } from "./time-input.ts";

/**
 * A day and a time picked together. The value is `YYYY-MM-DDTHH:MM` once both
 * are set.
 *
 * Anatomy from `04.05 Date time input` in `design/fluid-plasma.figcraft`.
 *
 * @event change - Fired when the day or the time changes. `detail.value`.
 */
export class FpDateTimeInput extends FpFieldBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-date-time-input";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "hour12",
    "step",
    "min",
    "max",
    "today",
    "disabled",
    "required",
    "optional",
  ];

  /** Shows and reads times on a 12 hour clock. @property */
  hour12: boolean = false;
  /** Minutes between the listed times. @property */
  step: number = 30;
  /** Earliest accepted moment, as `YYYY-MM-DDTHH:MM`. @property */
  min: string = "";
  /** Latest accepted moment, as `YYYY-MM-DDTHH:MM`. @property */
  max: string = "";
  /** Overrides which day is marked as today. @property */
  today: string = "";

  #date = "";
  #time = "";
  #seen: string | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("change", this.#onPart, true);
    this.addEventListener("input", this.#onPart, true);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("change", this.#onPart, true);
    this.removeEventListener("input", this.#onPart, true);
  }

  /** Restores the field’s initial state. */
  protected override restore(): void {
    this.#seen = null;
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    if (this.#seen !== this.value) {
      this.#seen = this.value;
      const [date = "", time = ""] = this.value.split("T");
      this.#date = parseDay(date) ? date : "";
      this.#time = parseTime(time.slice(0, 5));
    }
    const label = this.syncLabel(null);
    const group = ensurePart(this, "div", "parts");
    setAttr(group, "role", "group");
    setAttr(group, "aria-labelledby", label?.id ?? null);
    setAttr(group, "aria-label", label ? null : this.getAttribute("aria-label"));

    const picker = ensurePart(
      group,
      FpDatePicker.tagName as "div",
      "date",
    ) as HTMLElement as FpDatePicker;
    setAttr(picker, "aria-label", "Date");
    picker.value = this.#date;
    picker.min = this.min.split("T")[0];
    picker.max = this.max.split("T")[0];
    picker.today = this.today;
    picker.disabled = this.off;

    const time = ensurePart(
      group,
      FpTimeInput.tagName as "div",
      "time",
    ) as HTMLElement as FpTimeInput;
    setAttr(time, "aria-label", "Time");
    time.hour12 = this.hour12;
    time.step = this.step;
    time.value = this.#time;
    time.disabled = this.off;

    const describedBy = this.syncMessage();
    setAttr(group, "aria-describedby", describedBy);
    const out =
      this.value !== "" &&
      ((this.min !== "" && this.value < this.min) || (this.max !== "" && this.value > this.max));
    const partial = Boolean(this.#date) !== Boolean(this.#time);
    this.submit({
      value: this.value || null,
      anchor: picker.querySelector<HTMLElement>('[data-fp-part="field"]') ?? group,
      missing: this.value ? "" : "Pick a date and a time",
      invalid: partial ? "Pick a date and a time" : out ? "Pick a moment in range" : "",
    });
  }

  #onPart = (event: Event): void => {
    const picker = this.querySelector<FpDatePicker>(FpDatePicker.tagName);
    const time = this.querySelector<FpTimeInput>(FpTimeInput.tagName);
    if (!picker || !time || (event.target !== picker && event.target !== time)) return;
    event.stopPropagation();
    this.#date = picker.value;
    this.#time = time.value;
    const value = this.#date && this.#time ? `${this.#date}T${this.#time}` : "";
    const changed = value !== this.value;
    this.value = value;
    this.#seen = value;
    this.sync();
    if (changed) this.announce("change", { value });
  };
}

FpDateTimeInput.define();
