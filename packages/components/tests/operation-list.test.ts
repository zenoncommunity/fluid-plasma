import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { reducedMotion, resolved, tick } from "./styles.ts";

import { FpOperation, FpOperationList } from "../src/components/operation-list.ts";
FpOperation.define();
FpOperationList.define();

const OPERATIONS = `<span>Ledger</span>
  <fp-operation method="a.one" summary="One" selected></fp-operation>
  <fp-operation method="a.two" summary="Two"></fp-operation>`;

async function make(markup = OPERATIONS): Promise<FpOperationList> {
  document.body.innerHTML = `<fp-operation-list>${markup}</fp-operation-list>`;
  await tick();
  return document.querySelector("fp-operation-list")!;
}

test("picking moves the selection and reports the method", async () => {
  const el = await make();
  const [one, two] = el.querySelectorAll("fp-operation");
  const seen: string[] = [];
  el.addEventListener("operation-select", (event) =>
    seen.push((event as CustomEvent).detail.value),
  );
  await userEvent.click(two!.querySelector("button")!);
  await tick();
  expect(seen).toEqual(["a.two"]);
  expect(one!.hasAttribute("selected")).toBe(false);
  expect(two!.querySelector("button")!.getAttribute("aria-current")).toBe("true");
  expect(getComputedStyle(two!.querySelector('[data-fp-part="method"]')!).color).toBe(
    resolved("color", "var(--fp-accent-brand)"),
  );
});

test("arrow, Home and End keys move between operations", async () => {
  const el = await make();
  const buttons = el.querySelectorAll("button");
  buttons[0]!.focus();
  await userEvent.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(buttons[1]);
  await userEvent.keyboard("{Home}");
  expect(document.activeElement).toBe(buttons[0]);
  await userEvent.keyboard("{End}");
  expect(document.activeElement).toBe(buttons[1]);
});

test("loading and empty states", async () => {
  await reducedMotion("reduce");
  const el = await make("");
  expect(el.querySelector('[data-fp-part="empty"]')!.textContent).toBe("No methods match");
  el.loading = true;
  await tick();
  expect(el.querySelectorAll('[data-fp-part="bones"] > span').length).toBe(4);
  expect(el.querySelector('[data-fp-part="empty"]')).toBeNull();
  el.loading = false;
  el.insertAdjacentHTML("beforeend", OPERATIONS);
  await tick();
  expect(el.querySelector('[data-fp-part="empty"]')).toBeNull();
  expect(getComputedStyle(el.querySelector("button")!).transitionDuration).toBe("0s");
  await reducedMotion("no-preference");
});
