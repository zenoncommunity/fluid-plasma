import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpCombobox } from "../src/components/combobox.ts";

FpCombobox.define();

const OPTIONS = `<fp-option value="znn">ZNN</fp-option><fp-option value="qsr">QSR</fp-option><fp-option value="btc">ppBTC</fp-option>`;
const input = (el: Element): HTMLInputElement => el.querySelector("input")!;
const shown = (el: Element): string[] =>
  [...el.querySelectorAll<HTMLElement>("fp-option:not([hidden])")].map((o) => o.textContent!);

async function setup(attributes = ""): Promise<[FpCombobox, HTMLFormElement]> {
  const form = await mount<HTMLFormElement>(
    `<form><fp-combobox name="token" label="Token" ${attributes}>${OPTIONS}</fp-combobox><button>Go</button></form>`,
  );
  return [form.firstElementChild as FpCombobox, form];
}

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("combobox is wired as a combobox over a listbox", async () => {
  const [el] = await setup();
  const list = el.querySelector('[role="listbox"]')!;
  expect(input(el).getAttribute("role")).toBe("combobox");
  expect(input(el).getAttribute("aria-controls")).toBe(list.id);
  expect(input(el).getAttribute("aria-expanded")).toBe("false");
  expect(list.querySelectorAll("fp-option")).toHaveLength(3);
});

test("combobox filters, moves the active option and picks with Enter", async () => {
  const [el, form] = await setup();
  const changes = vi.fn();
  el.addEventListener("change", (event) => changes((event as CustomEvent).detail.value));
  input(el).focus();
  await userEvent.keyboard("[ArrowDown]");
  expect(el.open).toBe(true);
  const first = el.querySelector("fp-option")!;
  expect(input(el).getAttribute("aria-activedescendant")).toBe(first.id);
  await userEvent.keyboard("[ArrowUp]");
  expect(input(el).getAttribute("aria-activedescendant")).toBe(
    el.querySelectorAll("fp-option")[2]!.id,
  );
  await userEvent.keyboard("qs");
  expect(shown(el)).toEqual(["QSR"]);
  await userEvent.keyboard("[Enter]");
  expect(el.value).toBe("qsr");
  expect(input(el).value).toBe("QSR");
  expect(el.open).toBe(false);
  expect(changes).toHaveBeenCalledWith("qsr");
  expect(changes).toHaveBeenCalledTimes(1);
  expect(new FormData(form).get("token")).toBe("qsr");
});

test("combobox highlight follows a moving pointer, not one that rests", async () => {
  const [el] = await setup();
  input(el).focus();
  await userEvent.keyboard("[ArrowDown]");
  const options = [...el.querySelectorAll("fp-option")];
  options[2]!.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
  expect(input(el).getAttribute("aria-activedescendant")).toBe(options[0]!.id);
  options[2]!.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }));
  expect(input(el).getAttribute("aria-activedescendant")).toBe(options[2]!.id);
});

test("combobox says when nothing matches, and Escape closes then clears", async () => {
  const [el] = await setup('value="znn"');
  input(el).focus();
  await userEvent.fill(input(el), "zzz");
  expect(el.querySelector('[data-fp-part="empty"]')!.textContent).toBe("No results");
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(false);
  expect(input(el).value).toBe("ZNN");
  await userEvent.keyboard("[Escape]");
  expect(el.value).toBe("");
  expect(input(el).value).toBe("");
});

test("multiple combobox keeps chips, submits each and Backspace removes the last", async () => {
  const [el, form] = await setup('multiple value="znn,qsr"');
  expect(el.querySelectorAll('[data-fp-part="chips"] > span')).toHaveLength(2);
  expect(new FormData(form).getAll("token")).toEqual(["znn", "qsr"]);
  input(el).focus();
  await userEvent.keyboard("[Backspace]");
  expect(el.value).toBe("znn");
  await userEvent.click(el.querySelector<HTMLButtonElement>("button[data-remove]")!);
  expect(el.value).toBe("");
});

test("combobox is invalid while required, resets, and shows loading", async () => {
  const [el, form] = await setup("required");
  expect(form.checkValidity()).toBe(false);
  el.value = "btc";
  await tick();
  expect(form.checkValidity()).toBe(true);
  form.reset();
  await tick();
  expect(el.value).toBe("");
  el.loading = true;
  el.show();
  await tick();
  expect(el.querySelector('[data-fp-part="empty"]')!.textContent).toBe("Loading");
  expect(el.querySelector("fp-spinner")).not.toBeNull();
});

test("combobox pours with the drop popover and drops it on disconnect", async () => {
  await moving();
  const [el] = await setup();
  el.show();
  await until(() => el.querySelector("canvas") !== null);
  el.remove();
  expect(el.querySelector("canvas")).toBeNull();
  expect(el.open).toBe(false);
});
