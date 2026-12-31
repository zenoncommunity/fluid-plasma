import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpDateTimeInput } from "../src/components/date-time-input.ts";
import { FpTimeInput, formatTime, parseTime } from "../src/components/time-input.ts";

FpTimeInput.define();
FpDateTimeInput.define();

const input = (el: Element): HTMLInputElement =>
  el.querySelector<HTMLInputElement>('[data-fp-part="input"]')!;

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("times parse and format on both clocks", () => {
  expect(parseTime("9:05")).toBe("09:05");
  expect(parseTime("1430")).toBe("14:30");
  expect(parseTime("25:00")).toBe("");
  expect(parseTime("2:30 pm")).toBe("");
  expect(parseTime("2:30 pm", true)).toBe("14:30");
  expect(parseTime("12 am", true)).toBe("00:00");
  expect(formatTime("00:15", true)).toBe("12:15 AM");
  expect(formatTime("14:30")).toBe("14:30");
});

test("time input submits typed time and rejects impossible ones", async () => {
  const form = await mount<HTMLFormElement>(
    `<form><fp-time-input name="at" label="Time" required></fp-time-input></form>`,
  );
  const el = form.querySelector("fp-time-input") as FpTimeInput;
  expect(input(el).getAttribute("role")).toBe("combobox");
  expect(input(el).placeholder).toBe("hh:mm");
  expect(form.checkValidity()).toBe(false);
  await userEvent.fill(input(el), "25:00");
  expect(el.value).toBe("");
  expect(el.validationMessage).toBe("Use 24 hour time");
  expect(input(el).getAttribute("aria-invalid")).toBe("true");
  expect(input(el).value).toBe("25:00");
  await userEvent.fill(input(el), "9:05");
  expect(new FormData(form).get("at")).toBe("09:05");
  expect(form.checkValidity()).toBe(true);
  form.reset();
  await tick();
  expect(input(el).value).toBe("");
});

test("time input steps the hour or minute under the caret", async () => {
  const el = await mount<FpTimeInput>(`<fp-time-input label="Time" value="23:59"></fp-time-input>`);
  const changes = vi.fn();
  el.addEventListener("change", (event) => changes((event as CustomEvent).detail.value));
  input(el).focus();
  input(el).setSelectionRange(0, 0);
  await userEvent.keyboard("[ArrowUp]");
  expect(el.value).toBe("00:59");
  input(el).setSelectionRange(5, 5);
  await userEvent.keyboard("[ArrowUp]");
  expect(el.value).toBe("00:00");
  await userEvent.keyboard("[ArrowDown]");
  expect(el.value).toBe("00:59");
  expect(changes).toHaveBeenLastCalledWith("00:59");
});

test("time input lists times, picks with Enter and clears", async () => {
  const el = await mount<FpTimeInput>(
    `<fp-time-input label="Time" value="14:30" hour12 min="14:00" max="15:30"></fp-time-input>`,
  );
  expect(input(el).value).toBe("2:30 PM");
  input(el).focus();
  await userEvent.keyboard("{Alt>}[ArrowDown]{/Alt}");
  expect(el.open).toBe(true);
  const options = [...el.querySelectorAll('[role="option"]')];
  expect(options.map((o) => o.textContent)).toEqual(["2:00 PM", "2:30 PM", "3:00 PM", "3:30 PM"]);
  expect(input(el).getAttribute("aria-activedescendant")).toBe(options[1]!.id);
  await userEvent.keyboard("[ArrowDown][Enter]");
  expect(el.value).toBe("15:00");
  expect(el.open).toBe(false);
  el.querySelector<HTMLButtonElement>('[data-fp-part="clear"]')!.click();
  expect(el.value).toBe("");
  expect(input(el).value).toBe("");
});

test("date time input submits only once both parts are set", async () => {
  const form = await mount<HTMLFormElement>(
    `<form><fp-date-time-input name="unlock" label="Unlock time"></fp-date-time-input></form>`,
  );
  const el = form.querySelector("fp-date-time-input") as FpDateTimeInput;
  const changes = vi.fn();
  el.addEventListener("change", (event) => changes((event as CustomEvent).detail.value));
  expect(el.querySelector('[role="group"]')!.getAttribute("aria-labelledby")).toBeTruthy();
  const time = input(el.querySelector("fp-time-input")!);
  await userEvent.fill(time, "14:30");
  expect(el.value).toBe("");
  expect(el.validationMessage).toBe("Pick a date and a time");
  const picker = el.querySelector("fp-date-picker")!;
  picker.querySelector<HTMLButtonElement>('[data-fp-part="field"]')!.click();
  await tick();
  picker.querySelector<HTMLButtonElement>('[data-fp-part="day"][tabindex="0"]')!.click();
  await tick();
  expect(el.value).toMatch(/^\d{4}-\d{2}-\d{2}T14:30$/);
  expect(new FormData(form).get("unlock")).toBe(el.value);
  expect([...new FormData(form).keys()]).toEqual(["unlock"]);
  expect(changes).toHaveBeenLastCalledWith(el.value);
  expect(form.checkValidity()).toBe(true);
  form.reset();
  await tick();
  expect(el.value).toBe("");
  expect(time.value).toBe("");
});

test("date time input splits its value and checks bounds", async () => {
  const el = await mount<FpDateTimeInput>(
    `<fp-date-time-input label="Unlock time" value="2026-12-14T14:30"></fp-date-time-input>`,
  );
  expect(el.querySelector("fp-date-picker")!.textContent).toContain("14 Dec 2026");
  expect(input(el.querySelector("fp-time-input")!).value).toBe("14:30");
  el.min = "2026-12-14T15:00";
  await tick();
  expect(el.validationMessage).toBe("Pick a moment in range");
  el.disabled = true;
  await tick();
  expect(input(el.querySelector("fp-time-input")!).disabled).toBe(true);
});
