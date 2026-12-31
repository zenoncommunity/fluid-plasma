/**
 * Registers `<fp-date-picker>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCalendarBlank } from "@znn/fp-icons/icons/calendar-blank.ts";
import { formatRange, parseDay, parseRange, shortDay } from "../runtime/date.ts";
import { FpFieldBase } from "../runtime/field-base.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, setAttr, setText } from "../runtime/parts.ts";
import { FpCalendar, type FpCalendarMode } from "./calendar.ts";

FpIcon.provide([iconCalendarBlank]);

/**
 * A field that opens a calendar, for one day or a range. The calendar pours from
 * the field as a liquid drop.
 *
 * Enter, Space or Arrow Down opens it and focuses the picked day. Escape closes
 * it and returns to the field.
 *
 * Anatomy from `04.03 Date picker` in `design/fluid-plasma.figcraft`.
 *
 * @event change - Fired when the picked value changes. `detail.value`.
 * @event date-picker-toggle - Fired when the calendar opens or closes. `detail.open`.
 */
export class FpDatePicker extends FpFieldBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-date-picker";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "placeholder",
    "mode",
    "month",
    "min",
    "max",
    "today",
    "disabled",
    "required",
    "optional",
    "open",
  ];

  /** Picks one day or a span of days. @property */
  mode: FpCalendarMode = "single";
  /** Text shown while nothing is picked. @property */
  placeholder: string = "";
  /** Month the calendar opens on, as `YYYY-MM`. @property */
  month: string = "";
  /** Earliest day that can be picked. @property */
  min: string = "";
  /** Latest day that can be picked. @property */
  max: string = "";
  /** Overrides which day is marked as today. @property */
  today: string = "";
  /** Whether the calendar shows. @property */
  open: boolean = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("change", this.#onPick, true);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("change", this.#onPick, true);
    this.open = false;
  }

  /** Opens the calendar and moves focus into it. */
  show(): void {
    if (this.off || this.open) return;
    this.open = true;
    this.#calendar()?.reset();
    this.sync();
    this.focusWhenShown(this.#calendar()?.focusTarget);
    this.announce("date-picker-toggle", { open: true });
  }

  /** Closes the calendar, returning focus to the field when asked. */
  hide(returnFocus: boolean = false): void {
    if (!this.open) return;
    this.open = false;
    this.sync();
    if (returnFocus) this.#field()?.focus();
    this.announce("date-picker-toggle", { open: false });
  }

  /** Closes any active popup for this field. */
  protected override dismiss(): void {
    this.hide();
  }

  /** Restores the field’s initial state. */
  protected override restore(): void {
    this.hide();
  }

  #field(): HTMLButtonElement | null {
    return this.querySelector<HTMLButtonElement>(':scope > [data-fp-part="field"]');
  }

  #calendar(): FpCalendar | null {
    return this.querySelector<FpCalendar>(FpCalendar.tagName);
  }

  #text(): string {
    if (this.mode === "range") {
      const range = parseRange(this.value);
      return range ? formatRange(parseDay(range[0])!, parseDay(range[1])!) : "";
    }
    const day = parseDay(this.value);
    return day ? shortDay(day) : "";
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    const id = `${this.uid}-control`;
    const label = this.syncLabel(id);
    const field = ensurePart(this, "button", "field");
    field.type = "button";
    field.id = id;
    field.disabled = this.off;
    const value = ensurePart(field, "span", "value");
    value.id = `${this.uid}-value`;
    const text = this.#text();
    const fallback = this.mode === "range" ? "Pick dates" : "Pick a date";
    setText(value, text || this.placeholder || fallback);
    value.toggleAttribute("data-empty", !text);
    ensureGlyph(field, "glyph", "calendar-blank");

    const { panel } = this.ensureLayer();
    setAttr(panel, "role", "dialog");
    setAttr(panel, "aria-label", this.label || this.getAttribute("aria-label") || "Calendar");
    panel.id = `${this.uid}-panel`;
    if (this.open) {
      let calendar = panel.querySelector<FpCalendar>(':scope > [data-fp-part="calendar"]');
      const fresh = !calendar;
      if (!calendar) {
        calendar = document.createElement(FpCalendar.tagName) as FpCalendar;
        calendar.setAttribute("data-fp-part", "calendar");
      }
      calendar.mode = this.mode;
      calendar.min = this.min;
      calendar.max = this.max;
      calendar.today = this.today;
      calendar.value = this.value;
      if (this.month && !this.value) calendar.month = this.month;
      if (fresh) panel.append(calendar);
      calendar.sync();
    }

    const describedBy = this.syncMessage();
    setAttr(field, "aria-haspopup", "dialog");
    setAttr(field, "aria-controls", panel.id);
    setAttr(field, "aria-expanded", String(this.open));
    setAttr(field, "aria-describedby", describedBy);
    const named = label ? label.id : null;
    setAttr(field, "aria-labelledby", named ? `${named} ${value.id}` : null);
    const own = this.getAttribute("aria-label");
    setAttr(field, "aria-label", named || !own ? null : `${own}, ${value.textContent}`);

    this.setState(this.open ? "open" : "closed");
    this.pour(this.open, field, 24);
    this.submit({
      value: this.value || null,
      anchor: field,
      missing: this.value ? "" : "Pick a date",
      invalid: this.#outOfBounds() ? "Pick a date in range" : "",
    });
  }

  #outOfBounds(): boolean {
    return this.value
      .split("/")
      .filter(Boolean)
      .some((day) => (this.min !== "" && day < this.min) || (this.max !== "" && day > this.max));
  }

  #onClick = (event: Event): void => {
    const field = this.#field();
    if (!field?.contains(event.target as Node)) return;
    if (this.open) this.hide();
    else this.show();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && this.open) {
      event.preventDefault();
      event.stopPropagation();
      this.hide(true);
    } else if (event.key === "ArrowDown" && event.target === this.#field()) {
      event.preventDefault();
      this.show();
    }
  };

  #onPick = (event: Event): void => {
    const calendar = this.#calendar();
    if (!calendar || event.target !== calendar) return;
    event.stopPropagation();
    const value = (event as CustomEvent<{ value: string }>).detail.value;
    const changed = value !== this.value;
    this.value = value;
    this.hide(true);
    this.sync();
    if (changed) this.announce("change", { value });
  };
}

FpDatePicker.define();
