/**
 * Registers `<fp-calendar>` and `<fp-calendar-day>` and exports the corresponding element classes.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretLeft } from "@znn/fp-icons/icons/caret-left.ts";
import { iconCaretRight } from "@znn/fp-icons/icons/caret-right.ts";
import {
  addDays,
  addMonths,
  dayKey,
  longDay,
  mondayIndex,
  MONTH_NAMES,
  parseDay,
  parseRange,
  todayKey,
  utcDay,
} from "../runtime/date.ts";
import { emit } from "../runtime/events.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconCaretLeft, iconCaretRight]);

/** Day position within the selected date range. */
export type FpCalendarRange = "" | "start" | "middle" | "end";
/** Whether the calendar selects one day or a range. */
export type FpCalendarMode = "single" | "range";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEKS = 6;

let calendarIds = 0;

/**
 * One day in a calendar grid: today carries a bar, the picked day and the ends
 * of a range fill with Zen green, and a day out of reach is struck through.
 *
 * Anatomy from `04.01 Calendar day` in `design/fluid-plasma.figcraft`.
 *
 * @event calendar-day-select - Fired when an enabled day is pressed. `detail.date`.
 */
export class FpCalendarDay extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-calendar-day";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "date",
    "selected",
    "range",
    "today",
    "outside",
    "disabled",
    "current",
  ];

  /** The day as `YYYY-MM-DD`. @property */
  date: string = "";
  /** Marks the picked day. @property */
  selected: boolean = false;
  /** Place of the day inside a picked range. @property */
  range: FpCalendarRange = "";
  /** Marks today. @property */
  today: boolean = false;
  /** Dims a day of the month before or after. @property */
  outside: boolean = false;
  /** Strikes the day through and ignores presses. @property */
  disabled: boolean = false;
  /** Makes this the day that Tab reaches. @property */
  current: boolean = false;

  #syncedDate: string | null = null;
  #syncedState = "";
  #buttonEl: HTMLButtonElement | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#buttonEl = null;
    this.#syncedDate = null;
    this.#syncedState = "";
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.sync();
  }

  /** The button that takes focus. */
  get button(): HTMLButtonElement | null {
    return (this.#buttonEl ??= this.querySelector<HTMLButtonElement>(
      ':scope > [data-fp-part="day"]',
    ));
  }

  /** Brings the day button up to date at once. */
  sync(): void {
    if (!this.isConnected) return;
    const state = `${this.date}\0${this.disabled ? 1 : 0}${this.today ? 1 : 0}${this.current ? 1 : 0}${this.selected ? 1 : 0}${this.outside ? 1 : 0}\0${this.range}`;
    if (state === this.#syncedState && this.#buttonEl?.parentElement === this) return;
    this.#syncedState = state;
    const button =
      this.#buttonEl?.parentElement === this
        ? this.#buttonEl
        : (this.#buttonEl = ensurePart(this, "button", "day"));
    if (button.type !== "button") button.type = "button";
    if (this.#syncedDate !== this.date) {
      this.#syncedDate = this.date;
      const date = parseDay(this.date);
      setText(button, date ? String(date.getUTCDate()) : "");
      setAttr(button, "aria-label", date ? longDay(date) : null);
    }
    setAttr(button, "aria-disabled", this.disabled ? "true" : null);
    setAttr(button, "aria-current", this.today ? "date" : null);
    const nextTab = this.current ? 0 : -1;
    if (button.tabIndex !== nextTab) button.tabIndex = nextTab;
    this.toggleAttribute("data-selected", Boolean(this.selected));
    this.toggleAttribute("data-today", Boolean(this.today));
    this.toggleAttribute("data-outside", Boolean(this.outside));
    this.toggleAttribute("data-off", Boolean(this.disabled));
    setAttr(this, "data-range", this.range || null);
  }

  #onClick = (): void => {
    if (!this.disabled) emit(this, "calendar-day-select", { detail: { date: this.date } });
  };
}

FpCalendarDay.define();

/**
 * A month grid that picks one day or a range. Weeks start on Monday.
 *
 * Arrow keys move by day and week, Page Up and Page Down by month, with Shift by
 * year, and Home and End jump to the ends of the week. Enter or Space picks.
 *
 * Anatomy from `04.02 Calendar` in `design/fluid-plasma.figcraft`.
 *
 * @event change - Fired when a day or a whole range is picked. `detail.value`.
 */
export class FpCalendar extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-calendar";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "mode",
    { name: "value", reflect: false },
    "month",
    "min",
    "max",
    "today",
    "disabled",
  ];

  /** Picks one day or a span of days. @property */
  mode: FpCalendarMode = "single";
  /** `YYYY-MM-DD`, or `start/end` in range mode. @property */
  value: string = "";
  /** Month on show as `YYYY-MM`. Defaults to the picked day, then today. @property */
  month: string = "";
  /** Earliest day that can be picked. @property */
  min: string = "";
  /** Latest day that can be picked. @property */
  max: string = "";
  /** Overrides which day is marked as today. @property */
  today: string = "";
  /** Prevents picking any day. @property */
  disabled: boolean = false;

  #id = `fp-calendar-${++calendarIds}`;
  #focus = "";
  #pending = "";
  #preview = "";
  #seen: string | null = null;
  #days: FpCalendarDay[] = [];
  #weeks: HTMLElement[] = [];

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("calendar-day-select", this.#onSelect);
    this.addEventListener("pointerover", this.#onPointerOver);
    this.addEventListener("focusin", this.#onPointerOver);
    this.sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("calendar-day-select", this.#onSelect);
    this.removeEventListener("pointerover", this.#onPointerOver);
    this.removeEventListener("focusin", this.#onPointerOver);
    this.#pending = "";
    this.#preview = "";
    this.#days = [];
    this.#weeks = [];
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.sync();
  }

  /** The day button that keyboard focus belongs on. */
  get focusTarget(): HTMLButtonElement | null {
    return this.querySelector<HTMLButtonElement>('[data-fp-part="day"][tabindex="0"]');
  }

  /** Forgets a half-picked range and shows the picked month again. */
  reset(): void {
    this.#pending = "";
    this.#preview = "";
    this.#focus = "";
    this.month = "";
    this.#seen = null;
    this.sync();
  }

  get #today(): string {
    return parseDay(this.today) ? this.today : todayKey();
  }

  get #picked(): [string, string] | null {
    if (this.#pending) {
      const end = this.#preview || this.#pending;
      return end < this.#pending ? [end, this.#pending] : [this.#pending, end];
    }
    if (this.mode === "range") return parseRange(this.value);
    return parseDay(this.value) ? [this.value, this.value] : null;
  }

  #shownMonth(): Date {
    const found = parseDay(`${this.month}-01`);
    if (found) return found;
    const anchor = parseDay(this.#focus) ?? parseDay(this.#today)!;
    return utcDay(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1);
  }

  #outOfReach(key: string): boolean {
    return (
      this.disabled || (this.min !== "" && key < this.min) || (this.max !== "" && key > this.max)
    );
  }

  /** Redraws the month at once. */
  sync(): void {
    if (!this.isConnected) return;
    if (this.#seen !== this.value) {
      this.#seen = this.value;
      this.#pending = "";
      this.#preview = "";
      const start = this.value.split("/")[0];
      if (parseDay(start)) {
        this.#focus = start;
        this.month = start.slice(0, 7);
      }
    }
    const today = this.#today;
    const first = this.#shownMonth();
    const month = first.getUTCMonth();
    const firstKey = dayKey(first);
    const shownMonth = firstKey.slice(0, 7);
    if (this.#focus.slice(0, 7) !== shownMonth) {
      this.#focus = today.slice(0, 7) === shownMonth ? today : firstKey;
    }

    const head = ensurePart(this, "div", "head");
    const previous = this.#arrow(head, "previous", "Previous month", "caret-left");
    const title = ensurePart(head, "span", "title");
    title.id = `${this.#id}-title`;
    setAttr(title, "aria-live", "polite");
    setText(title, `${MONTH_NAMES[month]} ${first.getUTCFullYear()}`);
    const next = this.#arrow(head, "next", "Next month", "caret-right");
    previous.disabled = this.disabled;
    next.disabled = this.disabled;

    const grid = ensurePart(this, "div", "grid");
    setAttr(grid, "role", "grid");
    setAttr(grid, "aria-labelledby", title.id);
    setAttr(grid, "aria-multiselectable", this.mode === "range" ? "true" : null);
    if (!grid.childElementCount) {
      this.#days = [];
      this.#weeks = [];
      this.#build(grid);
    } else if (!this.#days.length) {
      this.#days = [...grid.querySelectorAll<FpCalendarDay>(FpCalendarDay.tagName)];
      this.#weeks = [...grid.querySelectorAll<HTMLElement>('[data-fp-part="week"]')];
    }

    const start = addDays(first, -mondayIndex(first));
    const picked = this.#picked;
    const weeks = Math.ceil(
      (mondayIndex(first) + addDays(addMonths(first, 1), -1).getUTCDate()) / 7,
    );
    for (let index = 0; index < this.#days.length; index++) {
      const day = this.#days[index]!;
      const date = addDays(start, index);
      const key = dayKey(date);
      const inside = picked !== null && key >= picked[0] && key <= picked[1];
      const edge = picked !== null && (key === picked[0] || key === picked[1]);
      let range: FpCalendarRange = "";
      if (inside && picked[0] !== picked[1]) {
        range = key === picked[0] ? "start" : key === picked[1] ? "end" : "middle";
      }
      const isToday = key === today;
      const isOutside = date.getUTCMonth() !== month;
      const isDisabled = this.#outOfReach(key);
      const isCurrent = key === this.#focus;
      let dirty = !day.button;
      if (day.date !== key) {
        day.date = key;
        dirty = true;
      }
      if (day.range !== range) {
        day.range = range;
        dirty = true;
      }
      if (day.selected !== edge) {
        day.selected = edge;
        dirty = true;
      }
      if (day.today !== isToday) {
        day.today = isToday;
        dirty = true;
      }
      if (day.outside !== isOutside) {
        day.outside = isOutside;
        dirty = true;
      }
      if (day.disabled !== isDisabled) {
        day.disabled = isDisabled;
        dirty = true;
      }
      if (day.current !== isCurrent) {
        day.current = isCurrent;
        dirty = true;
      }
      setAttr(day, "role", "gridcell");
      setAttr(day, "aria-selected", String(inside));
      if (dirty) day.sync();
    }
    for (let index = 0; index < this.#weeks.length; index++) {
      const row = this.#weeks[index]!;
      const hide = index >= weeks;
      if (row.hidden !== hide) row.hidden = hide;
    }
  }

  #build(grid: HTMLElement): void {
    const names = document.createElement("div");
    names.setAttribute("data-fp-part", "weekdays");
    names.setAttribute("role", "row");
    for (const name of WEEKDAYS) {
      const cell = document.createElement("span");
      cell.setAttribute("role", "columnheader");
      cell.setAttribute("aria-label", name);
      cell.textContent = name.slice(0, 2);
      names.append(cell);
    }
    grid.append(names);
    for (let week = 0; week < WEEKS; week++) {
      const row = document.createElement("div");
      row.setAttribute("data-fp-part", "week");
      row.setAttribute("role", "row");
      for (let day = 0; day < WEEKDAYS.length; day++) {
        const cell = document.createElement(FpCalendarDay.tagName) as FpCalendarDay;
        this.#days.push(cell);
        row.append(cell);
      }
      this.#weeks.push(row);
      grid.append(row);
    }
  }

  #arrow(head: HTMLElement, part: string, label: string, icon: string): HTMLButtonElement {
    const button = ensurePart(head, "button", part);
    button.type = "button";
    setAttr(button, "aria-label", label);
    ensureGlyph(button, "glyph", icon);
    return button;
  }

  #show(date: Date): void {
    this.#focus = dayKey(date);
    this.month = this.#focus.slice(0, 7);
    this.sync();
  }

  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest<HTMLElement>(
      '[data-fp-part="previous"], [data-fp-part="next"]',
    );
    if (!button) return;
    const step = button.dataset.fpPart === "next" ? 1 : -1;
    this.#show(addMonths(parseDay(this.#focus)!, step));
  };

  #onSelect = (event: Event): void => {
    event.stopPropagation();
    const key = (event as CustomEvent<{ date: string }>).detail.date;
    this.#focus = key;
    this.month = key.slice(0, 7);
    if (this.mode !== "range") {
      this.#commit(key);
    } else if (!this.#pending) {
      this.#pending = key;
      this.#preview = key;
      this.sync();
    } else {
      const [start, end] = [this.#pending, key].sort();
      this.#pending = "";
      this.#preview = "";
      this.#commit(`${start}/${end}`);
    }
  };

  #commit(value: string): void {
    const changed = value !== this.value;
    this.value = value;
    this.#seen = value;
    this.sync();
    if (changed || this.mode === "single") emit(this, "change", { detail: { value } });
  }

  #onPointerOver = (event: Event): void => {
    if (!this.#pending) return;
    const day = (event.target as Element).closest<FpCalendarDay>(FpCalendarDay.tagName);
    if (!day || day.disabled || day.date === this.#preview) return;
    this.#preview = day.date;
    this.sync();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (!(event.target as Element).matches('[data-fp-part="day"]')) return;
    const date = parseDay(this.#focus)!;
    const byMonth = event.shiftKey ? 12 : 1;
    let next: Date;
    switch (event.key) {
      case "ArrowLeft":
        next = addDays(date, -1);
        break;
      case "ArrowRight":
        next = addDays(date, 1);
        break;
      case "ArrowUp":
        next = addDays(date, -7);
        break;
      case "ArrowDown":
        next = addDays(date, 7);
        break;
      case "Home":
        next = addDays(date, -mondayIndex(date));
        break;
      case "End":
        next = addDays(date, 6 - mondayIndex(date));
        break;
      case "PageUp":
        next = addMonths(date, -byMonth);
        break;
      case "PageDown":
        next = addMonths(date, byMonth);
        break;
      default:
        return;
    }
    event.preventDefault();
    this.#show(next);
    if (this.#pending) this.#preview = this.#focus;
    this.sync();
    this.focusTarget?.focus();
  };
}

FpCalendar.define();
