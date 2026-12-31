import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpCalendar, FpCalendarDay } from "../src/components/calendar.ts";
import { FpDatePicker } from "../src/components/date-picker.ts";

FpCalendarDay.define();
FpCalendar.define();
FpDatePicker.define();

const dayButton = (root: Element, date: string): HTMLButtonElement =>
  root.querySelector<HTMLButtonElement>(`fp-calendar-day[date="${date}"] button`)!;
const focused = (): string =>
  document.activeElement?.closest<FpCalendarDay>("fp-calendar-day")?.date ?? "";

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("calendar day names the date, marks its state and reports presses", async () => {
  const day = await mount<FpCalendarDay>(
    `<fp-calendar-day date="2026-12-14" today selected></fp-calendar-day>`,
  );
  const picks = vi.fn();
  day.addEventListener("calendar-day-select", (event) => picks((event as CustomEvent).detail.date));
  const button = day.button!;
  expect(button.textContent).toBe("14");
  expect(button.getAttribute("aria-label")).toBe("14 December 2026");
  expect(button.getAttribute("aria-current")).toBe("date");
  expect(day.hasAttribute("data-selected")).toBe(true);
  button.click();
  expect(picks).toHaveBeenCalledWith("2026-12-14");
  day.disabled = true;
  await tick();
  button.click();
  expect(picks).toHaveBeenCalledTimes(1);
  expect(button.getAttribute("aria-disabled")).toBe("true");
});

test("calendar lays out a Monday-first grid with one tab stop", async () => {
  const calendar = await mount<FpCalendar>(
    `<fp-calendar value="2026-12-14" today="2026-12-25" max="2026-12-28"></fp-calendar>`,
  );
  expect(calendar.querySelector('[data-fp-part="title"]')!.textContent).toBe("December 2026");
  expect(calendar.querySelectorAll('[data-fp-part="week"]:not([hidden])')).toHaveLength(5);
  expect(calendar.querySelector("fp-calendar-day")!.getAttribute("date")).toBe("2026-11-30");
  expect(calendar.querySelectorAll('[data-fp-part="day"][tabindex="0"]')).toHaveLength(1);
  expect(dayButton(calendar, "2026-12-29").getAttribute("aria-disabled")).toBe("true");
  expect(calendar.querySelector('[role="grid"]')).not.toBeNull();
});

test("calendar keys move by day, week, month and year", async () => {
  const calendar = await mount<FpCalendar>(`<fp-calendar value="2026-12-14"></fp-calendar>`);
  calendar.focusTarget!.focus();
  const steps: [string, string][] = [
    ["[ArrowRight]", "2026-12-15"],
    ["[ArrowDown]", "2026-12-22"],
    ["[ArrowUp]", "2026-12-15"],
    ["[ArrowLeft]", "2026-12-14"],
    ["[End]", "2026-12-20"],
    ["[Home]", "2026-12-14"],
    ["[PageDown]", "2027-01-14"],
    ["[PageUp]", "2026-12-14"],
    ["{Shift>}[PageDown]{/Shift}", "2027-12-14"],
  ];
  for (const [key, date] of steps) {
    await userEvent.keyboard(key);
    expect(focused()).toBe(date);
  }
  await userEvent.keyboard("[Enter]");
  expect(calendar.value).toBe("2027-12-14");
});

test("calendar picks a range from two days in either order", async () => {
  const calendar = await mount<FpCalendar>(
    `<fp-calendar mode="range" month="2026-12"></fp-calendar>`,
  );
  const changes = vi.fn();
  calendar.addEventListener("change", (event) => changes((event as CustomEvent).detail.value));
  dayButton(calendar, "2026-12-17").click();
  expect(changes).not.toHaveBeenCalled();
  dayButton(calendar, "2026-12-08").click();
  expect(changes).toHaveBeenCalledWith("2026-12-08/2026-12-17");
  await tick();
  const range = (date: string) =>
    dayButton(calendar, date).parentElement!.getAttribute("data-range");
  expect(range("2026-12-08")).toBe("start");
  expect(range("2026-12-12")).toBe("middle");
  expect(range("2026-12-17")).toBe("end");
});

test("date picker is form associated, opens to the picked day and closes on a pick", async () => {
  const form = await mount<HTMLFormElement>(
    `<form><fp-date-picker name="on" label="Date" required today="2026-12-01"></fp-date-picker></form>`,
  );
  const picker = form.querySelector("fp-date-picker") as FpDatePicker;
  const field = picker.querySelector<HTMLButtonElement>('[data-fp-part="field"]')!;
  const changes = vi.fn();
  picker.addEventListener("change", (event) => changes((event as CustomEvent).detail.value));
  expect(field.textContent).toContain("Pick a date");
  expect(form.checkValidity()).toBe(false);
  field.focus();
  await userEvent.keyboard("[ArrowDown]");
  expect(picker.open).toBe(true);
  expect(field.getAttribute("aria-expanded")).toBe("true");
  await until(() => document.activeElement?.closest("fp-calendar-day") !== null);
  expect(focused()).toBe("2026-12-01");
  await userEvent.keyboard("[ArrowRight][Enter]");
  expect(picker.value).toBe("2026-12-02");
  expect(picker.open).toBe(false);
  expect(document.activeElement).toBe(field);
  expect(field.textContent).toContain("2 Dec 2026");
  expect(changes).toHaveBeenCalledExactlyOnceWith("2026-12-02");
  expect(new FormData(form).get("on")).toBe("2026-12-02");
  expect(form.checkValidity()).toBe(true);
  form.reset();
  await tick();
  expect(picker.value).toBe("");
});

test("date picker reads a range, honours Escape, disabled and bounds", async () => {
  const picker = await mount<FpDatePicker>(
    `<fp-date-picker mode="range" label="Dates" value="2026-12-08/2026-12-17"></fp-date-picker>`,
  );
  const field = picker.querySelector<HTMLButtonElement>('[data-fp-part="field"]')!;
  expect(field.textContent).toContain("8 to 17 Dec 2026");
  field.click();
  await until(() => document.activeElement?.closest("fp-calendar-day") !== null);
  await userEvent.keyboard("[Escape]");
  expect(picker.open).toBe(false);
  expect(document.activeElement).toBe(field);
  picker.min = "2026-12-10";
  await tick();
  expect(picker.validationMessage).toBe("Pick a date in range");
  picker.disabled = true;
  await tick();
  expect(field.disabled).toBe(true);
  picker.show();
  expect(picker.open).toBe(false);
});

test("date picker pours with the drop popover and cleans up on disconnect", async () => {
  await moving();
  const picker = await mount<FpDatePicker>(`<fp-date-picker label="Date"></fp-date-picker>`);
  picker.show();
  await until(() => picker.querySelector("canvas") !== null);
  picker.remove();
  expect(picker.querySelector("canvas")).toBeNull();
  expect(picker.open).toBe(false);
  document.body.append(picker);
  await tick();
  picker.show();
  expect(picker.open).toBe(true);
});
