import { afterEach, beforeEach, expect, test } from "vitest";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpAmount } from "../src/components/amount.ts";
import {
  formatAmount,
  isNativeToken,
  QSR_TOKEN_STANDARD,
  shortTokenStandard,
  ZNN_TOKEN_STANDARD,
} from "../src/runtime/amount.ts";

FpAmount.define();

const OTHER = "zts1qpzry9x8gf2tvdw0s3jn54";

const amount = (attributes: string): Promise<FpAmount> =>
  mount<FpAmount>(`<fp-amount ${attributes}></fp-amount>`);
const znn = (value: string, extra = ""): Promise<FpAmount> =>
  amount(`value="${value}" decimals="8" symbol="ZNN" token="${ZNN_TOKEN_STANDARD}" ${extra}`);
const text = (el: Element): string => el.textContent!;
const order = (el: Element): string[] =>
  [...el.children].map((node) => node.getAttribute("data-fp-part") ?? node.localName);

beforeEach(still);
afterEach(() => document.body.replaceChildren());

test("formats base units without losing precision", () => {
  expect(formatAmount("12000000000", 8)).toBe("120.00");
  expect(formatAmount("1", 8)).toBe("0.00000001");
  expect(formatAmount("123456789012345678901234567890", 18)).toBe(
    "123,456,789,012.34567890123456789",
  );
  expect(formatAmount("9007199254740993", 0)).toBe("9,007,199,254,740,993");
  expect(formatAmount("-150000000", 8)).toBe("-1.50");
  expect(formatAmount("5", 1)).toBe("0.5");
  expect(formatAmount("000", 8)).toBe("0.00");
  expect(formatAmount("1.5", 8)).toBeNull();
  expect(formatAmount("1", 19)).toBeNull();
});

test("shortens toward zero and never to nothing", () => {
  const short = (value: string) => formatAmount(value, 8, { short: true });
  expect(short("41234500000000")).toBe("412K");
  expect(short("123999999999")).toBe("1.2K");
  expect(short("99999999999999")).toBe("999K");
  expect(short("120000000000000")).toBe("1.2M");
  expect(short("12000000000")).toBe("120.00");
  expect(short("1")).toBe("<0.01");
});

test("native tokens are told apart by token standard", () => {
  expect(isNativeToken(ZNN_TOKEN_STANDARD)).toBe(true);
  expect(isNativeToken(QSR_TOKEN_STANDARD)).toBe(true);
  expect(isNativeToken(OTHER)).toBe(false);
  expect(shortTokenStandard(OTHER)).toBe("zts1qpz…jn54");
});

test("an amount reads as one value with the ticker after it and no mark", async () => {
  const el = await znn("12000000000");
  expect(text(el)).toBe("120.00 ZNN");
  expect(el.querySelector("fp-zts")).toBeNull();
});

test("a name puts the mark first", async () => {
  const el = await amount(`symbol="QSR" token="${QSR_TOKEN_STANDARD}"`);
  expect(order(el)).toEqual(["fp-zts", "name"]);
  expect(el.querySelector("fp-zts")!.getAttribute("token")).toBe("qsr");
  expect(el.textContent!.trim()).toBe("QSR");
});

test("any other token shows its short token standard, whatever its symbol", async () => {
  const el = await amount(`value="1500" decimals="0" symbol="ZNN" token="${OTHER}"`);
  expect(text(el)).toBe("1,500 ZNN zts1qpz…jn54");
  expect(el.querySelector('[data-fp-part="token"]')!.getAttribute("title")).toBe(OTHER);
  el.mark = true;
  await tick();
  expect(el.querySelector("fp-zts")!.getAttribute("token")).toBe("zts");
});

test("a marked amount ends with the mark and marked names share a width", async () => {
  await mount(
    `<div role="row" style="display:inline-grid;justify-items:end">
      <fp-amount value="100000000" decimals="8" symbol="ZNN" token="${ZNN_TOKEN_STANDARD}" mark></fp-amount>
      <fp-amount value="100000000" decimals="8" symbol="TKN" token="${OTHER}" mark></fp-amount>
    </div>`,
  );
  const [first, second] = [...document.querySelectorAll("fp-amount")];
  expect(order(first!)).toEqual(["number", "name", "fp-zts"]);
  const right = (el: Element) =>
    Math.round(el.querySelector('[data-fp-part="number"]')!.getBoundingClientRect().right);
  expect(right(first!)).toBe(right(second!));
});

test("a bare cell shows the number alone", async () => {
  const el = await znn("12000000000", "bare");
  expect(text(el)).toBe("120.00");
});

test("a short amount keeps the full value for hover and screen readers", async () => {
  const el = await znn("41234500000000", "short");
  const digits = el.querySelector('[data-fp-part="digits"]')!;
  expect(digits.textContent).toBe("412K");
  expect(digits.getAttribute("aria-hidden")).toBe("true");
  expect(el.querySelector('[data-fp-part="exact"]')!.textContent).toBe("412,345.00");
  expect(el.getAttribute("title")).toBe("412,345.00 ZNN");
});

test("a value that is not an integer reads as unavailable", async () => {
  const el = await znn("1.5");
  expect(text(el)).toBe("Unavailable ZNN");
});

test("a changing value rolls only the digits that changed", async () => {
  await moving();
  const el = await znn("12000000000", "roll");
  expect(el.querySelector(".fp-digit-roll")).toBeNull();
  el.value = "12500000000";
  await until(() => el.querySelector(".fp-digit-roll") !== null);
  const cells = [...el.querySelector(".fp-digit-roll")!.children];
  expect(
    cells
      .filter((cell) => cell.getAnimations().length)
      .map((cell) => cell.textContent)
      .join(""),
  ).toBe("5");
  expect(el.querySelector('[data-fp-part="digits"]')!.textContent).toBe("125.00");
});

test("a changing value does not move under reduced motion", async () => {
  const el = await znn("12000000000", "roll");
  el.value = "12500000000";
  await tick();
  expect(el.querySelector(".fp-digit-roll")).toBeNull();
  expect(text(el)).toBe("125.00 ZNN");
});
