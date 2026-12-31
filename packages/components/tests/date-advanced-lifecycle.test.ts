import { afterEach, beforeEach, expect, test } from "vitest";

import "@znn/fp-icons";

import { mount, moving, still } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpCalendar, FpCalendarDay } from "../src/components/calendar.ts";
import { FpComplexSelector } from "../src/components/complex-selector.ts";
import { FpDatePicker } from "../src/components/date-picker.ts";
import { FpDateTimeInput } from "../src/components/date-time-input.ts";
import { FpListInput } from "../src/components/list-input.ts";
import { FpPowerSearch } from "../src/components/power-search.ts";
import { FpTimeInput } from "../src/components/time-input.ts";
import { FpTimer } from "../src/components/timer.ts";
import { FpTimestamp } from "../src/components/timestamp.ts";
import { FpToken, FpTokenizer } from "../src/components/tokenizer.ts";
import { FpTransferList } from "../src/components/transfer-list.ts";

for (const element of [
  FpCalendarDay,
  FpCalendar,
  FpComplexSelector,
  FpDatePicker,
  FpDateTimeInput,
  FpListInput,
  FpPowerSearch,
  FpTimeInput,
  FpTimer,
  FpTimestamp,
  FpToken,
  FpTokenizer,
  FpTransferList,
]) {
  element.define();
}

const GROUPS = `[{"name":"token","label":"Token","options":[{"value":"znn","label":"ZNN"}]}]`;
const ITEMS = `[{"value":"hash","label":"Hash"},{"value":"from","label":"From"}]`;
const FIELDS = `[{"key":"type","label":"Type","options":["Send"]}]`;

const CASES: [string, string][] = [
  ["fp-calendar-day", `<fp-calendar-day date="2026-12-14"></fp-calendar-day>`],
  ["fp-calendar", `<fp-calendar month="2026-12"></fp-calendar>`],
  ["fp-date-picker", `<fp-date-picker label="Date" value="2026-12-14"></fp-date-picker>`],
  ["fp-time-input", `<fp-time-input label="Time" value="14:30"></fp-time-input>`],
  [
    "fp-date-time-input",
    `<fp-date-time-input label="When" value="2026-12-14T14:30"></fp-date-time-input>`,
  ],
  ["fp-timestamp", `<fp-timestamp value="2026-12-14T14:30:00Z"></fp-timestamp>`],
  ["fp-timer", `<fp-timer start="42"></fp-timer>`],
  ["fp-list-input", `<fp-list-input label="Items" value='[{"value":"a"}]'></fp-list-input>`],
  ["fp-token", `<fp-token removable>Mainnet</fp-token>`],
  ["fp-tokenizer", `<fp-tokenizer label="To" value="alice,bob"></fp-tokenizer>`],
  ["fp-complex-selector", `<fp-complex-selector groups='${GROUPS}'></fp-complex-selector>`],
  ["fp-transfer-list", `<fp-transfer-list items='${ITEMS}' value="hash"></fp-transfer-list>`],
  ["fp-power-search", `<fp-power-search fields='${FIELDS}'></fp-power-search>`],
];

const parts = (el: Element): string[] =>
  [...el.querySelectorAll("[data-fp-part]")].map(
    (node) => `${node.localName}:${node.getAttribute("data-fp-part")}`,
  );

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test.each(CASES)("%s keeps one set of parts when moved or re-added", async (_tag, markup) => {
  const el = await mount<HTMLElement>(markup);
  const before = parts(el);
  expect(before.length).toBeGreaterThan(0);
  const frame = el.parentElement!;
  const other = document.createElement("div");
  document.body.append(other);
  other.append(el);
  await tick();
  el.remove();
  await tick();
  frame.append(el);
  await tick();
  expect(parts(el)).toEqual(before);
});

test.each([
  ["fp-date-picker", `<fp-date-picker label="Date"></fp-date-picker>`, '[data-fp-part="field"]'],
  [
    "fp-complex-selector",
    `<fp-complex-selector groups='${GROUPS}'></fp-complex-selector>`,
    '[data-fp-part="field"]',
  ],
  [
    "fp-power-search",
    `<fp-power-search fields='${FIELDS}'></fp-power-search>`,
    '[data-fp-part="input"]',
  ],
])("%s opens with no motion under reduced motion", async (_tag, markup, trigger) => {
  const el = await mount<HTMLElement>(markup);
  el.querySelector<HTMLElement>(trigger)!.click();
  await tick();
  expect(el.querySelector('[data-fp-part="panel"]')).not.toBeNull();
  expect(el.querySelector("canvas")).toBeNull();
  expect(el.getAnimations({ subtree: true })).toHaveLength(0);
});

test("removing a token or a transfer row animates nothing under reduced motion", async () => {
  const tokenizer = await mount<FpTokenizer>(`<fp-tokenizer value="alice,bob"></fp-tokenizer>`);
  tokenizer.querySelector<HTMLButtonElement>("fp-token button")!.click();
  await tick();
  expect(tokenizer.querySelectorAll("fp-token")).toHaveLength(1);
  expect(tokenizer.getAnimations({ subtree: true })).toHaveLength(0);
  const list = await mount<FpTransferList>(
    `<fp-transfer-list items='${ITEMS}' value="hash"></fp-transfer-list>`,
  );
  list.querySelector<HTMLButtonElement>('[data-fp-part="chosen"] button')!.click();
  await tick();
  expect(list.getAnimations({ subtree: true })).toHaveLength(0);
});
