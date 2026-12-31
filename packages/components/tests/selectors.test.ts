import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpComplexSelector } from "../src/components/complex-selector.ts";
import { FpTransferList } from "../src/components/transfer-list.ts";

FpComplexSelector.define();
FpTransferList.define();

const GROUPS = `[{"name":"token","label":"Token","options":[{"value":"znn","label":"ZNN"},{"value":"qsr","label":"QSR"}]},{"name":"plasma","label":"Plasma","options":[{"value":"fused","label":"Fused","summary":"fused plasma"},{"value":"work","label":"Work"}]}]`;
const ITEMS = `[{"value":"hash","label":"Hash"},{"value":"from","label":"From"},{"value":"to","label":"To"},{"value":"age","label":"Age"}]`;

const part = <T extends HTMLElement>(el: Element, name: string) =>
  el.querySelector<T>(`[data-fp-part="${name}"]`)!;
const names = (el: Element, side: string) =>
  [...el.querySelectorAll(`[data-fp-part="${side}"] [data-fp-part="name"]`)].map(
    (node) => node.textContent,
  );

async function selector(attributes = ""): Promise<[FpComplexSelector, HTMLFormElement]> {
  const form = await mount<HTMLFormElement>(
    `<form><fp-complex-selector name="pay" label="Pay with" placeholder="Choose a source" groups='${GROUPS}' ${attributes}></fp-complex-selector></form>`,
  );
  return [form.firstElementChild as FpComplexSelector, form];
}

async function transfer(attributes = ""): Promise<[FpTransferList, HTMLFormElement]> {
  const form = await mount<HTMLFormElement>(
    `<form><fp-transfer-list name="column" items='${ITEMS}' value="hash,from" placeholder="Find a column" ${attributes}></fp-transfer-list></form>`,
  );
  return [form.firstElementChild as FpTransferList, form];
}

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("complex selector picks each part by keyboard and reads it back", async () => {
  const [el, form] = await selector("required");
  const field = part<HTMLButtonElement>(el, "field");
  const changes = vi.fn();
  el.addEventListener("change", (event) => changes((event as CustomEvent).detail.picks));
  expect(field.textContent).toContain("Choose a source");
  field.focus();
  await userEvent.keyboard("[ArrowDown]");
  await until(() => document.activeElement?.getAttribute("role") === "radio");
  await userEvent.keyboard("[ArrowRight][ArrowLeft]");
  expect(el.picks).toEqual({ token: "znn" });
  expect(form.checkValidity()).toBe(false);
  await userEvent.keyboard("[ArrowDown][Enter]");
  expect(el.value).toBe("token=znn&plasma=fused");
  expect(field.textContent).toContain("ZNN, fused plasma");
  expect(new FormData(form).get("pay")).toBe("token=znn&plasma=fused");
  expect(form.checkValidity()).toBe(true);
  expect(changes).toHaveBeenLastCalledWith({ token: "znn", plasma: "fused" });
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(false);
  expect(document.activeElement).toBe(field);
});

test("complex selector marks checked radios, loads and disables", async () => {
  const [el] = await selector('value="token=qsr&plasma=work"');
  const groups = el.querySelectorAll('[role="radiogroup"]');
  expect(groups).toHaveLength(2);
  expect(groups[0]!.querySelector('[aria-checked="true"]')!.textContent).toBe("QSR");
  el.loading = true;
  await tick();
  expect(el.querySelector("fp-spinner")).not.toBeNull();
  el.show();
  expect(el.open).toBe(false);
  el.loading = false;
  el.disabled = true;
  await tick();
  expect(part<HTMLButtonElement>(el, "field").disabled).toBe(true);
  expect(el.querySelector("fp-spinner")).toBeNull();
});

test("complex selector pours and cleans up on disconnect", async () => {
  await moving();
  const [el] = await selector();
  el.show();
  await until(() => el.querySelector("canvas") !== null);
  el.remove();
  expect(el.querySelector("canvas")).toBeNull();
  expect(el.open).toBe(false);
});

test("transfer list moves one and all, and submits the chosen order", async () => {
  const [el, form] = await transfer();
  expect(names(el, "chosen")).toEqual(["Hash", "From"]);
  expect(names(el, "available")).toEqual(["To", "Age"]);
  const add = el.querySelector<HTMLButtonElement>('button[aria-label="Add To"]')!;
  add.focus();
  await userEvent.keyboard("[Enter]");
  expect(names(el, "chosen")).toEqual(["Hash", "From", "To"]);
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Add Age");
  expect(new FormData(form).getAll("column")).toEqual(["hash", "from", "to"]);
  el.querySelector<HTMLButtonElement>('[data-fp-part="chosen"] [data-fp-part="bulk"]')!.click();
  expect(el.value).toBe("");
  expect(part(el, "empty").textContent).toBe("Nothing shown");
  el.querySelector<HTMLButtonElement>('[data-fp-part="available"] [data-fp-part="bulk"]')!.click();
  expect(names(el, "chosen")).toHaveLength(4);
  form.reset();
  await tick();
  expect(el.value).toBe("hash,from");
});

test("transfer list filters both columns and bulk moves only what shows", async () => {
  const [el] = await transfer();
  await userEvent.fill(part<HTMLInputElement>(el, "input"), "a");
  expect(names(el, "chosen")).toEqual(["Hash"]);
  expect(names(el, "available")).toEqual(["Age"]);
  el.querySelector<HTMLButtonElement>('[data-fp-part="available"] [data-fp-part="bulk"]')!.click();
  expect(el.value).toBe("hash,from,age");
  await userEvent.fill(part<HTMLInputElement>(el, "input"), "zz");
  expect(part(el, "empty").textContent).toBe("No matches");
});

test("transfer list walks rows and reorders from the keyboard", async () => {
  const [el] = await transfer("reorderable");
  el.querySelector<HTMLElement>('button[aria-label="Remove Hash"]')!.focus();
  await userEvent.keyboard("[ArrowDown]");
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Remove From");
  el.querySelector<HTMLElement>('button[aria-label="Move Hash"]')!.focus();
  await userEvent.keyboard("[Enter][ArrowDown][Enter]");
  expect(el.value).toBe("from,hash");
  await userEvent.keyboard("[Enter][ArrowUp][Escape]");
  expect(el.value).toBe("from,hash");
});

test("transfer list disables every control", async () => {
  const [el] = await transfer("disabled");
  const controls = [...el.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button, input")];
  expect(controls.every((control) => control.disabled)).toBe(true);
});
