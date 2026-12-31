import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpListInput } from "../src/components/list-input.ts";

FpListInput.define();

const FIELDS = `[{"key":"address","label":"Address","required":true},{"key":"amount","label":"Amount","width":"6rem"}]`;
const VALUE = `[{"address":"a","amount":"1"},{"address":"b","amount":"2"},{"address":"c","amount":"3"}]`;

const rows = (el: Element) => [...el.querySelectorAll('[data-fp-part="record"]')];
const addresses = (el: FpListInput) => el.records.map((record) => record.address);
const part = <T extends HTMLElement>(el: Element, name: string) =>
  el.querySelector<T>(`[data-fp-part="${name}"]`)!;

async function setup(attributes = ""): Promise<[FpListInput, HTMLFormElement]> {
  const form = await mount<HTMLFormElement>(
    `<form><fp-list-input name="to" label="Recipients" action="Add recipient" empty="No recipients yet" fields='${FIELDS}' ${attributes}></fp-list-input></form>`,
  );
  return [form.firstElementChild as FpListInput, form];
}

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("list input shows its empty state, adds rows and focuses them", async () => {
  const [el, form] = await setup("required");
  expect(part(el, "empty").textContent).toBe("No recipients yet");
  expect(form.checkValidity()).toBe(false);
  part(el, "add").click();
  expect(rows(el)).toHaveLength(1);
  const first = rows(el)[0]!.querySelector("input")!;
  expect(document.activeElement).toBe(first);
  expect(first.getAttribute("aria-label")).toBe("Address, row 1");
  expect(el.validationMessage).toBe("Complete every row");
  await userEvent.keyboard("z1q");
  expect(form.checkValidity()).toBe(true);
  expect(JSON.parse(new FormData(form).get("to") as string)).toEqual([{ address: "z1q" }]);
});

test("list input removes rows, reports changes and resets", async () => {
  const [el, form] = await setup(`value='${VALUE}'`);
  const changes = vi.fn();
  el.addEventListener("change", changes);
  rows(el)[1]!.querySelector<HTMLButtonElement>('[data-fp-part="remove"]')!.click();
  expect(addresses(el)).toEqual(["a", "c"]);
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Remove row 2");
  expect(changes).toHaveBeenCalledTimes(1);
  form.reset();
  await tick();
  expect(addresses(el)).toEqual(["a", "b", "c"]);
});

test("list input moves a held row with the arrow keys and Escape puts it back", async () => {
  const [el] = await setup(`reorderable value='${VALUE}'`);
  expect(part(el, "hint").textContent).toBe("Arrow keys move the row, Enter drops it");
  const handle = () => document.activeElement as HTMLElement;
  rows(el)[0]!.querySelector<HTMLElement>('[data-fp-part="handle"]')!.focus();
  await userEvent.keyboard("[Enter]");
  expect(handle().getAttribute("aria-pressed")).toBe("true");
  await userEvent.keyboard("[ArrowDown][ArrowDown]");
  expect(addresses(el)).toEqual(["b", "c", "a"]);
  await userEvent.keyboard("[Enter]");
  expect(handle().getAttribute("aria-pressed")).toBe("false");
  await userEvent.keyboard("[Enter][ArrowUp][Escape]");
  expect(addresses(el)).toEqual(["b", "c", "a"]);
});

test("list input drags a row by its handle and drops listeners on disconnect", async () => {
  const [el] = await setup(`reorderable value='${VALUE}'`);
  const handle = rows(el)[0]!.querySelector<HTMLElement>('[data-fp-part="handle"]')!;
  const bottom = rows(el)[2]!.getBoundingClientRect().bottom;
  handle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  window.dispatchEvent(new PointerEvent("pointermove", { clientY: bottom }));
  window.dispatchEvent(new PointerEvent("pointerup"));
  expect(addresses(el)).toEqual(["b", "c", "a"]);
  const removed = vi.spyOn(window, "removeEventListener");
  rows(el)[0]!
    .querySelector<HTMLElement>('[data-fp-part="handle"]')!
    .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  el.remove();
  expect(removed).toHaveBeenCalledWith("pointermove", expect.any(Function));
  removed.mockRestore();
});

test("list input shows row errors and honours disabled", async () => {
  const [el] = await setup(
    `value='${VALUE}' errors='[{"row":1,"field":"address","message":"Address is too short"}]'`,
  );
  const bad = rows(el)[1]!.querySelector("input")!;
  expect(bad.getAttribute("aria-invalid")).toBe("true");
  expect(part(el, "row-error").textContent).toBe("Address is too short");
  expect(el.validationMessage).toBe("Address is too short");
  el.disabled = true;
  await tick();
  expect(bad.disabled).toBe(true);
  expect(part<HTMLButtonElement>(el, "add").disabled).toBe(true);
});
