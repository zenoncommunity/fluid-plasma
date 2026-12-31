/**
 * Registers `<fp-time-input>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconClock } from "@znn/fp-icons/icons/clock.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { FpFieldBase } from "../runtime/field-base.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconClock, iconX]);

const TIME_PATTERN = /^(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?(?:m\.?)?$/i;
const DAY_MINUTES = 24 * 60;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function toKey(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Reads typed time as `HH:MM`, or nothing when it is not a time of day. */
export function parseTime(text: string, hour12: boolean = false): string {
  const found = TIME_PATTERN.exec(text.trim());
  if (!found) return "";
  let hours = Number(found[1]);
  const minutes = Number(found[2] ?? 0);
  const half = found[3]?.toLowerCase();
  if (half) {
    if (!hour12 || hours < 1 || hours > 12) return "";
    hours = (hours % 12) + (half === "p" ? 12 : 0);
  }
  return hours > 23 || minutes > 59 ? "" : toKey(hours * 60 + minutes);
}

/** Formats a time for display using a 12-hour or 24-hour clock. */
export function formatTime(value: string, hour12: boolean = false): string {
  if (!value || !hour12) return value;
  const [hours, minutes] = value.split(":").map(Number);
  return `${hours % 12 || 12}:${pad(minutes)} ${hours < 12 ? "AM" : "PM"}`;
}

/**
 * A time field with a list of times that pours from it.
 *
 * Type a time, or use Arrow Up and Arrow Down to step the hour or the minute
 * under the caret. Alt with Arrow Down, or a click, opens the list; the arrows
 * then move through it, Enter picks and Escape closes. The value is always
 * `HH:MM` on a 24 hour clock.
 *
 * Anatomy from `04.04 Time input` in `design/fluid-plasma.figcraft`.
 *
 * @event input - Fired as the reader types. `detail.value`.
 * @event change - Fired when the time changes. `detail.value`.
 */
export class FpTimeInput extends FpFieldBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-time-input";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "placeholder",
    "hour12",
    "step",
    "min",
    "max",
    "disabled",
    "required",
    "optional",
    "open",
  ];

  /** Text shown while empty. @property */
  placeholder: string = "";
  /** Shows and reads times on a 12 hour clock. @property */
  hour12: boolean = false;
  /** Minutes between the listed times. @property */
  step: number = 30;
  /** Earliest accepted time, as `HH:MM`. @property */
  min: string = "";
  /** Latest accepted time, as `HH:MM`. @property */
  max: string = "";
  /** Whether the list shows. @property */
  open: boolean = false;

  #shown: string | null = null;
  #active = 0;
  #lastActive = -1;
  #committed = "";

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("input", this.#onInput, true);
    this.addEventListener("change", this.#onNativeChange, true);
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.addEventListener("focusin", this.#onFocusIn);
    this.#committed = this.value;
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("input", this.#onInput, true);
    this.removeEventListener("change", this.#onNativeChange, true);
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.removeEventListener("focusin", this.#onFocusIn);
    this.open = false;
  }

  /** Opens the list of times. */
  show(): void {
    if (this.off || this.open) return;
    this.open = true;
    const times = this.#times();
    const at = times.findIndex((time) => time >= this.value);
    this.#active = Math.max(0, at);
    this.sync();
  }

  /** Closes the list. */
  hide(): void {
    if (!this.open) return;
    this.open = false;
    this.sync();
  }

  /** Closes any active popup for this field. */
  protected override dismiss(): void {
    this.hide();
  }

  /** Restores the field’s initial state. */
  protected override restore(): void {
    this.#shown = null;
    this.#committed = this.value;
    const input = this.#input();
    if (input) input.value = "";
    this.hide();
  }

  #input(): HTMLInputElement | null {
    return this.querySelector<HTMLInputElement>('[data-fp-part="input"]');
  }

  #times(): string[] {
    const step = Math.max(1, Math.floor(Number(this.step)) || 30);
    const times: string[] = [];
    for (let minutes = 0; minutes < DAY_MINUTES; minutes += step) {
      const time = toKey(minutes);
      if (!this.#outOfBounds(time)) times.push(time);
    }
    return times;
  }

  #outOfBounds(time: string): boolean {
    return (this.min !== "" && time < this.min) || (this.max !== "" && time > this.max);
  }

  #problem(input: HTMLInputElement): string {
    const typed = input.value.trim();
    if (typed && !parseTime(typed, this.hour12)) {
      return this.hour12 ? "Use a time like 2:30 PM" : "Use 24 hour time";
    }
    return this.value && this.#outOfBounds(this.value) ? "Pick a time in range" : "";
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    const id = `${this.uid}-control`;
    this.syncLabel(id);
    const field = ensurePart(this, "div", "field");
    ensureGlyph(field, "lead", "clock");
    const input = ensurePart(field, "input", "input");
    input.id = id;
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.disabled = this.off;
    input.placeholder = this.placeholder || (this.hour12 ? "hh:mm AM" : "hh:mm");

    const shown = `${this.value}|${this.hour12}`;
    if (this.#shown !== shown) {
      this.#shown = shown;
      if (this.value || parseTime(input.value, this.hour12)) {
        input.value = formatTime(this.value, this.hour12);
      }
    }

    if (input.value && !this.off) {
      const clear = ensurePart(field, "button", "clear");
      clear.type = "button";
      setAttr(clear, "aria-label", "Clear time");
      ensureGlyph(clear, "glyph", "x");
    } else {
      removePart(field, "clear");
    }

    const { panel } = this.ensureLayer();
    const list = ensurePart(panel, "div", "list");
    list.id = `${this.uid}-list`;
    setAttr(list, "role", "listbox");
    setAttr(list, "aria-label", "Times");
    const times = this.open ? this.#times() : [];
    if (this.open) {
      while (list.childElementCount > times.length) list.lastElementChild!.remove();
      this.#active = Math.min(Math.max(0, this.#active), Math.max(0, times.length - 1));
      times.forEach((time, index) => {
        let option = list.children[index] as HTMLElement | undefined;
        if (!option) {
          option = document.createElement("div");
          option.setAttribute("data-fp-part", "option");
          option.setAttribute("role", "option");
          list.append(option);
        }
        option.id = `${list.id}-${index}`;
        option.dataset.value = time;
        setText(option, formatTime(time, this.hour12));
        setAttr(option, "aria-selected", String(time === this.value));
        option.toggleAttribute("data-active", index === this.#active);
      });
    }

    const describedBy = this.syncMessage();
    const problem = this.#problem(input);
    setAttr(input, "role", "combobox");
    setAttr(input, "aria-autocomplete", "none");
    setAttr(input, "aria-controls", list.id);
    setAttr(input, "aria-expanded", String(this.open));
    setAttr(input, "aria-describedby", describedBy);
    setAttr(input, "aria-invalid", this.error || problem ? "true" : null);
    setAttr(input, "aria-required", this.required ? "true" : null);
    setAttr(input, "aria-label", this.label ? null : this.getAttribute("aria-label"));
    setAttr(input, "aria-activedescendant", times.length ? `${list.id}-${this.#active}` : null);
    this.toggleAttribute("data-bad", Boolean(problem));

    this.setState(this.open ? "open" : "closed");
    this.pour(this.open, field, 22);
    if (this.open) {
      if (this.#lastActive !== this.#active) {
        this.#lastActive = this.#active;
        (list.children[this.#active] as HTMLElement | undefined)?.scrollIntoView({
          block: "nearest",
        });
      }
    } else {
      this.#lastActive = -1;
    }
    this.submit({
      value: this.value || null,
      anchor: input,
      missing: this.value ? "" : "Enter a time",
      invalid: problem,
    });
  }

  #commit(): void {
    if (this.value === this.#committed) return;
    this.#committed = this.value;
    this.announce("change", { value: this.value });
  }

  #pick(value: string): void {
    this.value = value;
    const input = this.#input();
    if (input) input.value = formatTime(value, this.hour12);
    this.sync();
    this.#commit();
  }

  #stepSegment(input: HTMLInputElement, by: number): void {
    const colon = input.value.indexOf(":");
    const hours = colon < 0 || (input.selectionStart ?? 0) <= colon;
    const [hour, minute] = (parseTime(input.value, this.hour12) || "00:00").split(":").map(Number);
    const next = hours
      ? ((hour + by + 24) % 24) * 60 + minute
      : hour * 60 + ((minute + by + 60) % 60);
    this.#pick(toKey(next));
    const at = input.value.indexOf(":");
    if (hours) input.setSelectionRange(0, at);
    else input.setSelectionRange(at + 1, at + 3);
  }

  #onInput = (event: Event): void => {
    const input = this.#input();
    if (!input || event.target !== input) return;
    event.stopPropagation();
    this.value = parseTime(input.value, this.hour12);
    this.#shown = `${this.value}|${this.hour12}`;
    this.sync();
    this.announce("input", { value: this.value });
  };

  #onNativeChange = (event: Event): void => {
    const input = this.#input();
    if (!input || event.target !== input) return;
    event.stopPropagation();
    if (this.value) input.value = formatTime(this.value, this.hour12);
    this.sync();
    this.#commit();
  };

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-fp-part="clear"]')) {
      const input = this.#input()!;
      input.value = "";
      this.value = "";
      this.hide();
      this.sync();
      this.#commit();
      input.focus();
      return;
    }
    const option = target.closest<HTMLElement>('[data-fp-part="option"]');
    if (option) {
      this.#pick(option.dataset.value!);
      this.hide();
      return;
    }
    if (target.closest('[data-fp-part="field"]') && !this.off) {
      this.#input()?.focus();
      this.show();
    }
  };

  #onFocusIn = (event: FocusEvent): void => {
    if (!this.contains(event.relatedTarget as Node | null)) this.#committed = this.value;
  };

  #onPointerDown = (event: Event): void => {
    if ((event.target as Element).closest('[data-fp-part="layer"]')) event.preventDefault();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const input = this.#input();
    if (!input || event.target !== input || this.off) return;
    const arrow = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (arrow && event.altKey) {
      event.preventDefault();
      if (arrow > 0) this.show();
      else this.hide();
    } else if (arrow && this.open) {
      event.preventDefault();
      const count = this.#times().length;
      this.#active = (this.#active + arrow + count) % Math.max(1, count);
      this.sync();
    } else if (arrow) {
      event.preventDefault();
      this.#stepSegment(input, -arrow);
    } else if (event.key === "Enter" && this.open) {
      event.preventDefault();
      const time = this.#times()[this.#active];
      if (time) this.#pick(time);
      this.hide();
    } else if (event.key === "Escape" && this.open) {
      event.preventDefault();
      event.stopPropagation();
      this.hide();
    } else if (event.key === "Tab") {
      this.hide();
    }
  };
}

FpTimeInput.define();
