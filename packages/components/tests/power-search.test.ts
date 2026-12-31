import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpPowerSearch } from "../src/components/power-search.ts";

FpPowerSearch.define();

const FIELDS = `[{"key":"type","label":"Type","options":["Send","Receive"]},{"key":"amount","label":"Amount","type":"number","operators":["is","over","under"]}]`;
const VALUE = `[{"field":"type","operator":"is","value":"Send"},{"field":"amount","operator":"over","value":"100"}]`;

const part = <T extends HTMLElement>(el: Element, name: string) =>
  el.querySelector<T>(`[data-fp-part="${name}"]`)!;
const tokens = (el: Element) =>
  [...el.querySelectorAll('fp-token [data-fp-part="text"]')].map((node) => node.textContent);

async function setup(attributes = ""): Promise<[FpPowerSearch, HTMLFormElement]> {
  const form = await mount<HTMLFormElement>(
    `<form><fp-power-search name="q" placeholder="Filter transactions" fields='${FIELDS}' ${attributes}></fp-power-search></form>`,
  );
  return [form.firstElementChild as FpPowerSearch, form];
}

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("power search builds a filter from the keyboard", async () => {
  const [el, form] = await setup();
  const input = part<HTMLInputElement>(el, "input");
  const changes = vi.fn();
  el.addEventListener("change", (event) => changes((event as CustomEvent).detail.filters));
  input.focus();
  expect(el.open).toBe(true);
  expect(input.getAttribute("role")).toBe("combobox");
  await userEvent.keyboard("[ArrowDown][Enter]");
  await until(() => document.activeElement?.getAttribute("name") === "value");
  el.querySelector<HTMLSelectElement>('select[name="operator"]')!.value = "over";
  el.querySelector('select[name="operator"]')!.dispatchEvent(
    new Event("change", { bubbles: true }),
  );
  await userEvent.keyboard("100[Enter]");
  expect(tokens(el)).toEqual(["Amount over 100"]);
  expect(el.open).toBe(false);
  expect(changes).toHaveBeenCalledExactlyOnceWith([
    { field: "amount", operator: "over", value: "100" },
  ]);
  expect(JSON.parse(new FormData(form).get("q") as string)).toEqual(el.filters);
  expect(document.activeElement).toBe(input);
});

test("power search says when no field matches and Escape closes", async () => {
  const [el] = await setup();
  part<HTMLInputElement>(el, "input").focus();
  await userEvent.keyboard("zx");
  expect(part(el, "empty").textContent).toBe("No matching field");
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(false);
});

test("power search edits a token, cancels, removes and clears", async () => {
  const [el] = await setup(`value='${VALUE}'`);
  expect(tokens(el)).toEqual(["Type is Send", "Amount over 100"]);
  el.querySelectorAll<HTMLButtonElement>('[data-fp-part="edit"]')[0]!.click();
  const value = el.querySelector<HTMLSelectElement>('select[name="value"]')!;
  expect(value.value).toBe("Send");
  value.value = "Receive";
  value.dispatchEvent(new Event("change", { bubbles: true }));
  part(el, "apply").click();
  expect(tokens(el)).toEqual(["Type is Receive", "Amount over 100"]);
  el.querySelectorAll<HTMLButtonElement>('[data-fp-part="edit"]')[1]!.click();
  part(el, "cancel").click();
  expect(el.open).toBe(false);
  expect(tokens(el)).toHaveLength(2);
  el.querySelector<HTMLButtonElement>('fp-token [data-fp-part="remove"]')!.click();
  expect(tokens(el)).toEqual(["Amount over 100"]);
  el.querySelector<HTMLButtonElement>('[data-fp-part="clear"]')!.click();
  expect(el.value).toBe("");
});

test("Backspace marks then removes the last filter, and disabled holds them", async () => {
  const [el] = await setup(`value='${VALUE}'`);
  part<HTMLInputElement>(el, "input").focus();
  await userEvent.keyboard("[Escape][Backspace]");
  expect(tokens(el)).toHaveLength(2);
  await userEvent.keyboard("[Backspace]");
  expect(tokens(el)).toEqual(["Type is Send"]);
  el.disabled = true;
  await tick();
  expect(part<HTMLInputElement>(el, "input").disabled).toBe(true);
  expect(el.querySelector<HTMLButtonElement>('[data-fp-part="edit"]')!.disabled).toBe(true);
  el.show();
  expect(el.open).toBe(false);
});

test("power search pours and cleans up on disconnect", async () => {
  await moving();
  const [el] = await setup();
  el.show();
  await until(() => el.querySelector("canvas") !== null);
  el.remove();
  expect(el.querySelector("canvas")).toBeNull();
  expect(el.open).toBe(false);
});
