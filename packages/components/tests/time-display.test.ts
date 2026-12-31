import { afterEach, beforeEach, expect, test, vi } from "vitest";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpTimer, formatClock } from "../src/components/timer.ts";
import { FpTimestamp } from "../src/components/timestamp.ts";

FpTimer.define();
FpTimestamp.define();

const time = (el: Element): HTMLTimeElement => el.querySelector("time")!;
const clock = (el: Element): string => el.querySelector('[data-fp-part="time"]')!.textContent!;

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  await moving();
});

test("timestamp writes each format in UTC", async () => {
  const formats: [string, string][] = [
    ["datetime", "14 Dec 2026, 14:30"],
    ["date", "14 Dec 2026"],
    ["time", "14:30:05"],
  ];
  for (const [format, text] of formats) {
    const el = await mount<FpTimestamp>(
      `<fp-timestamp value="2026-12-14T14:30:05Z" format="${format}"></fp-timestamp>`,
    );
    expect(time(el).textContent).toBe(text);
    expect(time(el).getAttribute("datetime")).toBe("2026-12-14T14:30:05.000Z");
    expect(el.querySelector("fp-tooltip")!.getAttribute("content")).toBe(
      "14 Dec 2026, 14:30:05 UTC",
    );
  }
});

test("relative timestamp keeps itself current and stops when removed", async () => {
  const value = new Date(Date.now() - 4000).toISOString();
  const el = await mount<FpTimestamp>(`<fp-timestamp value="${value}"></fp-timestamp>`);
  expect(time(el).textContent).toMatch(/^[45] seconds ago$/);
  const first = time(el).textContent;
  await until(() => time(el).textContent !== first);
  const cleared = vi.spyOn(window, "clearTimeout");
  el.remove();
  expect(cleared).toHaveBeenCalled();
});

test("timestamp is focusable, shows a tooltip and can drop it", async () => {
  const el = await mount<FpTimestamp>(`<fp-timestamp value="2026-12-14T14:30:05Z"></fp-timestamp>`);
  const trigger = el.querySelector<HTMLElement>('[data-fp-part="trigger"]')!;
  expect(trigger.tabIndex).toBe(0);
  trigger.focus();
  await until(() => (el.querySelector("fp-tooltip") as HTMLElement & { open: boolean }).open);
  el.plain = true;
  await tick();
  expect(el.querySelector("fp-tooltip")).toBeNull();
  expect(time(el)).not.toBeNull();
});

test("copying timestamp writes the ISO moment and says so", async () => {
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  const el = await mount<FpTimestamp>(
    `<fp-timestamp value="2026-12-14T14:30:05Z" copy></fp-timestamp>`,
  );
  const copied = vi.fn();
  el.addEventListener("copy-value", copied);
  const button = el.querySelector("button")!;
  expect(button.getAttribute("aria-label")).toBe("Copy 14 Dec 2026, 14:30:05 UTC");
  button.click();
  await until(() => copied.mock.calls.length === 1);
  expect(write).toHaveBeenCalledWith("2026-12-14T14:30:05.000Z");
  expect(el.querySelector("fp-tooltip")!.getAttribute("content")).toBe("Copied");
});

test("clock text grows an hour field only when needed", () => {
  expect(formatClock(42)).toBe("00:42");
  expect(formatClock(68.9)).toBe("01:08");
  expect(formatClock(3725)).toBe("1:02:05");
});

test("timer counts up, holds while paused and resets", async () => {
  const el = await mount<FpTimer>(`<fp-timer start="41"></fp-timer>`);
  expect(el.getAttribute("role")).toBe("timer");
  expect(el.getAttribute("data-state")).toBe("running");
  expect(el.querySelector("fp-spinner")).not.toBeNull();
  await until(() => clock(el) === "00:42");
  el.pause();
  expect(el.running).toBe(false);
  expect(el.querySelector('fp-icon[name="pause"]')).not.toBeNull();
  const held = el.elapsed;
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(el.elapsed).toBe(held);
  el.resume();
  expect(el.running).toBe(true);
  el.reset();
  expect(clock(el)).toBe("00:41");
});

test("timer counts down and finishes once", async () => {
  const el = document.createElement("fp-timer") as FpTimer;
  el.duration = 1;
  const complete = vi.fn();
  el.addEventListener("timer-complete", complete);
  document.body.append(el);
  await until(() => el.done);
  expect(clock(el)).toBe("00:00");
  expect(el.running).toBe(false);
  expect(el.querySelector('fp-icon[name="check"]')).not.toBeNull();
  expect(el.querySelector("fp-spinner")).toBeNull();
  el.finish();
  expect(complete).toHaveBeenCalledTimes(1);
});

test("timer clears its interval on disconnect and resumes on return", async () => {
  const cleared = vi.spyOn(window, "clearInterval");
  const el = await mount<FpTimer>(`<fp-timer></fp-timer>`);
  el.remove();
  expect(cleared).toHaveBeenCalled();
  expect(el.running).toBe(false);
  document.body.append(el);
  expect(el.running).toBe(true);
});
