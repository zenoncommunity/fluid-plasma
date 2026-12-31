import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpToken, FpTokenizer } from "../src/components/tokenizer.ts";

FpToken.define();
FpTokenizer.define();

const input = (el: Element): HTMLInputElement =>
  el.querySelector<HTMLInputElement>('[data-fp-part="input"]')!;
const tokens = (el: Element): string[] =>
  [...el.querySelectorAll<FpToken>("fp-token:not([data-leaving])")].map((token) => token.label);
const OPTIONS = `<fp-option value="alice">alice</fp-option><fp-option value="carol">carol</fp-option><fp-option value="cashier">cashier</fp-option>`;

async function setup(attributes = "", options = ""): Promise<[FpTokenizer, HTMLFormElement]> {
  const form = await mount<HTMLFormElement>(
    `<form><fp-tokenizer name="to" label="Recipients" ${attributes}>${options}</fp-tokenizer></form>`,
  );
  return [form.firstElementChild as FpTokenizer, form];
}

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("token keeps its text, names its remove button and can refuse removal", async () => {
  const token = await mount<FpToken>(`<fp-token tone="zen" removable>Mainnet</fp-token>`);
  const button = token.querySelector("button")!;
  expect(token.label).toBe("Mainnet");
  expect(button.getAttribute("aria-label")).toBe("Remove Mainnet");
  const hold = (event: Event) => event.preventDefault();
  token.addEventListener("remove", hold);
  button.click();
  expect(token.isConnected).toBe(true);
  token.disabled = true;
  await tick();
  expect(button.disabled).toBe(true);
  token.disabled = false;
  token.removeEventListener("remove", hold);
  await tick();
  button.click();
  await expect.poll(() => token.isConnected).toBe(false);
});

test("tokenizer makes tokens on Enter and comma, and submits each", async () => {
  const [el, form] = await setup("required");
  const changes = vi.fn();
  el.addEventListener("change", (event) => changes((event as CustomEvent).detail.value));
  expect(form.checkValidity()).toBe(false);
  input(el).focus();
  await userEvent.keyboard("alice[Enter]");
  await userEvent.keyboard("bob,");
  await userEvent.keyboard("alice[Enter]");
  expect(tokens(el)).toEqual(["alice", "bob"]);
  expect(input(el).value).toBe("");
  expect(new FormData(form).getAll("to")).toEqual(["alice", "bob"]);
  expect(changes).toHaveBeenCalledTimes(2);
  expect(el.querySelector('[data-fp-part="live"]')!.textContent).toBe("bob added");
  expect(form.checkValidity()).toBe(true);
  form.reset();
  await tick();
  expect(tokens(el)).toEqual([]);
});

test("Backspace marks the last token first and removes it second", async () => {
  const [el] = await setup('value="alice,bob"');
  input(el).focus();
  await userEvent.keyboard("[Backspace]");
  const last = () => [...el.querySelectorAll("fp-token")].at(-1)!;
  expect(last().hasAttribute("data-armed")).toBe(true);
  expect(tokens(el)).toEqual(["alice", "bob"]);
  await userEvent.keyboard("x");
  expect(last().hasAttribute("data-armed")).toBe(false);
  await userEvent.keyboard("[Backspace][Backspace][Backspace]");
  expect(tokens(el)).toEqual(["alice"]);
});

test("tokenizer suggests, filters and picks with the arrow keys", async () => {
  const [el] = await setup('value="alice"', OPTIONS);
  input(el).focus();
  expect(el.open).toBe(true);
  await userEvent.keyboard("ca");
  const shown = [...el.querySelectorAll<HTMLElement>("fp-option:not([hidden])")];
  expect(shown.map((o) => o.textContent)).toEqual(["carol", "cashier"]);
  expect(input(el).getAttribute("aria-activedescendant")).toBe(shown[0]!.id);
  await userEvent.keyboard("[ArrowDown][Enter]");
  expect(tokens(el)).toEqual(["alice", "cashier"]);
  await userEvent.keyboard("zx");
  expect(el.querySelector('[data-fp-part="empty"]')!.textContent).toBe("No matches");
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(false);
});

test("tokenizer removes by token button, clears all and honours disabled", async () => {
  const [el, form] = await setup('value="alice,bob,carol"');
  el.querySelector<HTMLButtonElement>('fp-token [data-fp-part="remove"]')!.click();
  expect(tokens(el)).toEqual(["bob", "carol"]);
  el.querySelector<HTMLButtonElement>('[data-fp-part="clear"]')!.click();
  expect(el.value).toBe("");
  expect(new FormData(form).getAll("to")).toEqual([]);
  el.value = "bob";
  el.disabled = true;
  await tick();
  expect(input(el).disabled).toBe(true);
  expect(el.add("dave")).toBe(false);
  expect(el.querySelector<HTMLButtonElement>('fp-token [data-fp-part="remove"]')!.disabled).toBe(
    true,
  );
});

test("tokenizer animates removal and leaves nothing behind on disconnect", async () => {
  await moving();
  const [el] = await setup('value="alice,bob"');
  el.discard("alice");
  expect(tokens(el)).toEqual(["bob"]);
  await until(() => el.querySelectorAll("fp-token").length === 1);
  el.discard("bob");
  el.remove();
  expect(el.querySelectorAll("fp-token")).toHaveLength(0);
});
