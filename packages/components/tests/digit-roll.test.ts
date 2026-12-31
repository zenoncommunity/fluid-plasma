import { afterEach, beforeEach, expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";

import { FpNumberInput } from "../src/components/number-input.ts";
import { createDigitRoll } from "../src/runtime/motion/digit-roll.ts";

FpNumberInput.define();

function subject(text: string): HTMLElement {
  const box = document.createElement("span");
  box.style.cssText = "position:relative;display:inline-block";
  const source = document.createElement("span");
  source.style.display = "inline-block";
  source.textContent = text;
  box.append(source);
  document.body.replaceChildren(box);
  return source;
}

const overlay = (): HTMLElement | null => document.querySelector(".fp-digit-roll");
const movingText = (): string =>
  [...overlay()!.children]
    .filter((cell) => cell.getAnimations().length)
    .map((cell) => cell.textContent)
    .join("");

function change(
  roll: ReturnType<typeof createDigitRoll>,
  source: HTMLElement,
  after: string,
): void {
  const before = source.textContent!;
  source.textContent = after;
  roll.update(source, before, after, 9);
}

beforeEach(moving);
afterEach(() => document.body.replaceChildren());

test("only the changed characters move and the plain text stays", async () => {
  const source = subject("1,250");
  const roll = createDigitRoll();
  change(roll, source, "1,290");
  expect(source.textContent).toBe("1,290");
  expect(overlay()!.getAttribute("aria-hidden")).toBe("true");
  expect(overlay()!.textContent).toBe("1,290");
  expect(movingText()).toBe("9");
  await until(() => overlay() === null);
  expect(source.style.color).toBe("");
});

test("characters are compared from the right when the length changes", async () => {
  const source = subject("999");
  change(createDigitRoll(), source, "1999");
  expect(movingText()).toBe("1");
});

test("a moving character takes its new value without starting again", async () => {
  const source = subject("10");
  const roll = createDigitRoll();
  change(roll, source, "11");
  const cell = overlay()!.children[1]!;
  const first = cell.getAnimations()[0]!;
  change(roll, source, "12");
  expect(overlay()!.children[1]).toBe(cell);
  expect(cell.textContent).toBe("2");
  expect(cell.getAnimations()).toEqual([first]);
  roll.stop();
  expect(overlay()).toBeNull();
  expect(source.style.color).toBe("");
});

test("reduced motion shows the new text at once", async () => {
  await still();
  const source = subject("10");
  change(createDigitRoll(), source, "11");
  expect(overlay()).toBeNull();
  expect(source.textContent).toBe("11");
});

test("a number input stepper moves only the digit that changed", async () => {
  const el = await mount<FpNumberInput>(
    `<fp-number-input label="Amount" value="120"></fp-number-input>`,
  );
  await userEvent.click(el.querySelector('button[data-by="1"]')!);
  await until(() => overlay() !== null);
  expect(movingText()).toBe("1");
  expect(el.querySelector("input")!.value).toBe("121");
});
