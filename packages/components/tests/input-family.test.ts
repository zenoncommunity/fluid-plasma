import { afterEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { resolved, tick } from "./styles.ts";

import { FpButton } from "../src/components/button.ts";
import { FpField } from "../src/components/field.ts";
import { FpInputGroup } from "../src/components/input-group.ts";
import { FpInput } from "../src/components/input.ts";
import { FpSearchBox } from "../src/components/search-box.ts";
import { FpTextarea } from "../src/components/textarea.ts";

FpButton.define();
FpInput.define();
FpInputGroup.define();
FpTextarea.define();
FpSearchBox.define();
FpField.define();

afterEach(() => {
  document.body.replaceChildren();
});

function make<T extends HTMLElement>(tag: string, attrs: Record<string, string> = {}): T {
  const el = document.createElement(tag) as T;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  return el;
}

function inForm<T extends HTMLElement>(el: T): HTMLFormElement {
  const form = document.createElement("form");
  form.append(el);
  document.body.append(form);
  return form;
}

test("input participates in FormData and native required validation", async () => {
  const input = make<FpInput>("fp-input", { label: "Account", name: "account", required: "" });
  const form = inForm(input);

  expect(input.checkValidity()).toBe(false);
  expect(input.validity?.valueMissing).toBe(true);

  await userEvent.type(input.querySelector("input")!, "znn-user");
  await input.updateComplete;

  expect(input.checkValidity()).toBe(true);
  expect(input.value).toBe("znn-user");
  expect(new FormData(form).get("account")).toBe("znn-user");
});

test("label is the accessible name; help and error are linked to the control", async () => {
  const input = make<FpInput>("fp-input", { label: "Account", help: "Your handle" });
  document.body.append(input);
  const native = input.querySelector("input")!;
  expect(native.labels![0]!.textContent).toBe("Account");
  const help = document.getElementById(native.getAttribute("aria-describedby")!)!;
  expect(help.textContent).toBe("Your handle");

  input.error = "Unavailable";
  await input.updateComplete;
  const after = input.querySelector("input")!;
  expect(after.getAttribute("aria-invalid")).toBe("true");
  const message = document.getElementById(after.getAttribute("aria-describedby")!)!;
  expect(message.textContent).toBe("Unavailable");
});

test("unnamed input emits the accessible-name development warning", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  document.body.append(make("fp-input"));
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("no accessible name"));
  warn.mockRestore();
});

test("disabled and readonly reach the native input", async () => {
  const input = make<FpInput>("fp-input", { label: "Account", name: "account", value: "a" });
  const form = inForm(input);
  input.disabled = true;
  await input.updateComplete;
  expect(input.querySelector("input")!.disabled).toBe(true);
  expect(new FormData(form).has("account")).toBe(false);

  input.disabled = false;
  input.readonly = true;
  await input.updateComplete;
  expect(input.querySelector("input")!.readOnly).toBe(true);
  expect(input.querySelector("input")!.disabled).toBe(false);
});

test("an explicit error drives native validity and clears again", async () => {
  const input = make<FpInput>("fp-input", { label: "Account", error: "Unavailable" });
  document.body.append(input);
  expect(input.checkValidity()).toBe(false);
  expect(input.validationMessage).toBe("Unavailable");

  input.error = "";
  await input.updateComplete;
  expect(input.checkValidity()).toBe(true);
});

test("form reset restores the input and its host value", async () => {
  const input = make<FpInput>("fp-input", { label: "Account", name: "account", value: "start" });
  const form = inForm(input);
  input.value = "changed";
  await input.updateComplete;
  form.reset();
  await tick();
  expect([input.querySelector("input")!.value, input.value]).toEqual(["start", "start"]);
});

test("form reset restores the textarea and its host value", async () => {
  const textarea = make<FpTextarea>("fp-textarea", { label: "Notes", name: "notes" });
  const form = inForm(textarea);
  await userEvent.type(textarea.querySelector("textarea")!, "draft");
  await textarea.updateComplete;
  form.reset();
  await tick();
  expect([textarea.querySelector("textarea")!.value, textarea.value]).toEqual(["", ""]);
});

test("textarea with resize=auto grows with its content", async () => {
  const textarea = make<FpTextarea>("fp-textarea", { label: "Notes", rows: "1", resize: "auto" });
  document.body.append(textarea);
  const native = textarea.querySelector("textarea")!;
  const before = native.getBoundingClientRect().height;

  await userEvent.type(native, "one{Enter}two{Enter}three{Enter}four{Enter}five{Enter}six");
  await textarea.updateComplete;

  expect(native.getBoundingClientRect().height).toBeGreaterThan(before);
  expect(getComputedStyle(native).resize).toBe("none");
});

test("search box clear action updates its form value and emits search", async () => {
  const search = make<FpSearchBox>("fp-search-box", { label: "Find", name: "q" });
  search.value = "plasma";
  const form = inForm(search);
  await search.updateComplete;
  let searches = 0;
  search.addEventListener("search", () => searches++);

  search.querySelector<HTMLButtonElement>("button.clear")!.click();
  await search.updateComplete;
  expect(search.value).toBe("");
  expect(new FormData(form).get("q")).toBe("");
  expect(searches).toBe(1);
  expect(search.querySelector("button.clear")).toBeNull();
});

test("search box falls back to the placeholder name and fires search on Enter", async () => {
  const search = make<FpSearchBox>("fp-search-box");
  document.body.append(search);
  const native = search.querySelector("input")!;
  expect(native.type).toBe("search");
  expect(native.getAttribute("aria-label")).toBe("Search");
  let searches = 0;
  search.addEventListener("search", () => searches++);
  await userEvent.type(native, "znn{Enter}");
  expect(searches).toBeGreaterThanOrEqual(1);
});

test("field lays out a native control and styles its help and error text", async () => {
  document.body.innerHTML = `<fp-field><label for="w">Wallet</label><input id="w" /><span slot="error">Invalid wallet</span></fp-field>`;
  await tick();
  const field = document.querySelector("fp-field")!;
  expect(getComputedStyle(field).display).toBe("grid");
  expect(field.querySelector("input")!.labels![0]!.textContent).toBe("Wallet");
  expect(getComputedStyle(field.querySelector("[slot='error']")!).color).toBe(
    resolved("color", "var(--fp-status-error)"),
  );
});

test("coalesced input group is one borderless ink bar", async () => {
  document.body.innerHTML = `<fp-input-group appearance="coalesced"><fp-input aria-label="Query"></fp-input><fp-button>Go</fp-button></fp-input-group>`;
  await tick();
  const bar = getComputedStyle(document.querySelector("fp-input-group .row")!);
  const field = getComputedStyle(document.querySelector("fp-input .field")!);
  expect(getComputedStyle(document.querySelector("fp-input-group")!).display).toBe("flex");
  await userEvent.hover(document.body, { position: { x: 1, y: 300 } });
  await expect.poll(() => bar.backgroundColor).toBe(resolved("color", "var(--fp-ink)"));
  expect(bar.borderTopWidth).toBe("0px");
  expect(bar.borderTopLeftRadius).toBe(resolved("border-radius", "var(--fp-radius-m)"));
  expect(field.backgroundColor).toBe("rgba(0, 0, 0, 0)");
  expect(field.boxShadow).toBe("none");
});

function group(attrs = ""): FpInputGroup {
  document.body.innerHTML = `<div style="width: 24rem"><fp-input-group ${attrs}><input name="to" aria-label="Recipient" placeholder="Recipient address" /><button type="button">Send</button></fp-input-group></div>`;
  return document.querySelector("fp-input-group") as FpInputGroup;
}

test("dispersed input group births a round action and reports what was sent", async () => {
  const el = group();
  await tick();
  const input = el.querySelector("input")!;
  const sent: unknown[] = [];
  el.addEventListener("send", (event) => sent.push((event as CustomEvent).detail.value));
  expect(el.getAttribute("appearance")).toBe("dispersed");
  expect(el.phase).toBe("hidden");

  await userEvent.type(input, "z1q");
  await expect.poll(() => el.phase).toBe("born");
  await userEvent.keyboard("{Enter}");
  expect(sent).toEqual(["z1q"]);
  expect(el.phase).toBe("sending");
  expect(input.value).toBe("");
  expect(input.style.caretColor).toBe("transparent");
});

test("input group disabled, loading and error reach the field and the action", async () => {
  const el = group();
  await tick();
  const input = el.querySelector("input")!;
  const button = el.querySelector("button")!;

  el.disabled = true;
  await el.updateComplete;
  expect([input.disabled, button.disabled]).toEqual([true, true]);
  expect(el.phase).toBeNull();
  el.disabled = false;
  el.loading = true;
  await el.updateComplete;
  expect([input.disabled, button.disabled]).toEqual([false, true]);
  expect(button.querySelector("canvas")).toBeTruthy();
  el.loading = false;
  el.required = true;
  el.error = "That address is not valid. Check it and try again.";
  await el.updateComplete;
  expect(button.disabled).toBe(false);
  expect(button.querySelector("canvas")).toBeNull();
  expect(input.required).toBe(true);
  expect(input.getAttribute("aria-invalid")).toBe("true");
  const message = document.getElementById(input.getAttribute("aria-describedby")!)!;
  expect(message.textContent).toBe("That address is not valid. Check it and try again.");
  expect(input.classList.contains("fp-error-ring--ink")).toBe(true);
  el.error = "";
  await el.updateComplete;
  expect(input.hasAttribute("aria-invalid")).toBe(false);
  expect(el.querySelector(".message")).toBeNull();
});
