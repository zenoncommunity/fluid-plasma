import { afterEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { reducedMotion, resolved, tick } from "./styles.ts";

import { FpCopyText } from "../src/components/copy-text.ts";
FpCopyText.define();

async function make(attributes = 'value="z1qzal6xp4s"'): Promise<FpCopyText> {
  document.body.innerHTML = `<fp-copy-text ${attributes}></fp-copy-text>`;
  await tick();
  return document.querySelector("fp-copy-text")!;
}

const part = <T extends Element = HTMLElement>(el: Element, name: string): T =>
  el.querySelector<T & Element>(`[data-fp-part="${name}"]`)!;
const glyph = (el: Element): string | null => part(el, "glyph").getAttribute("name");

afterEach(async () => {
  vi.restoreAllMocks();
  await reducedMotion("no-preference");
});

test("inline is one labelled button, field adds a separate button on ink", async () => {
  const inline = await make();
  expect(part(inline, "control").localName).toBe("button");
  expect(part(inline, "control").getAttribute("aria-label")).toBe("Copy z1qzal6xp4s");
  expect(inline.getBoundingClientRect().height).toBe(28);
  const field = await make('value="z1qzal6xp4s" type="field"');
  const box = part(field, "field");
  expect(box.getBoundingClientRect().height).toBe(45);
  expect(getComputedStyle(box).backgroundColor).toBe(resolved("color", "var(--fp-ink)"));
});

test("masked shows the last four characters and keeps the value for copying", async () => {
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  const el = await make('value="z1qzal6abcdxp4s" type="masked"');
  expect(part(el, "value").textContent).toBe("••••••••••••xp4s");
  expect(part(el, "value").getAttribute("aria-hidden")).toBe("true");
  expect(part(el, "control").getAttribute("aria-label")).toBe("Copy masked value ending in xp4s");
  await el.copy();
  expect(write).toHaveBeenCalledWith("z1qzal6abcdxp4s");
});

test("a click copies, announces the result and returns to rest", async () => {
  vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  const el = await make('value="abc" type="field" duration="600"');
  await userEvent.click(part(el, "control"));
  await expect.poll(() => el.status).toBe("copied");
  await tick();
  expect(glyph(el)).toBe("check");
  expect(part(el, "note").getAttribute("role")).toBe("status");
  expect(part(el, "note").textContent).toBe("Copied");
  await expect.poll(() => el.status, { timeout: 3000 }).toBe("");
  await tick();
  expect(glyph(el)).toBe("copy");
  expect(part(el, "note").textContent).toBe("");
});

test("a refused clipboard shows the failed state", async () => {
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
  const el = await make('value="abc"');
  expect(await el.copy()).toBe(false);
  await tick();
  expect(glyph(el)).toBe("warning");
  expect(part(el, "note").textContent).toBe("Couldn't copy");
});

test("text-copy can be canceled and disabled never copies", async () => {
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  const el = await make('value="abc"');
  el.addEventListener("text-copy", (event) => event.preventDefault());
  expect(await el.copy()).toBe(false);
  const off = await make('value="abc" disabled');
  expect(part<HTMLButtonElement>(off, "control").disabled).toBe(true);
  expect(await off.copy()).toBe(false);
  expect(write).not.toHaveBeenCalled();
});

test("text content is the value, and moving the element keeps one control", async () => {
  document.body.innerHTML = "<fp-copy-text>from-text</fp-copy-text>";
  await tick();
  const el = document.querySelector("fp-copy-text")!;
  const wrap = document.createElement("div");
  document.body.append(wrap);
  wrap.append(el);
  el.setAttribute("label", "Copy it");
  await tick();
  expect(part(el, "value").textContent).toBe("from-text");
  expect(el.querySelectorAll("button").length).toBe(1);
});

test("reduced motion removes the transition", async () => {
  await reducedMotion("reduce");
  const el = await make();
  expect(getComputedStyle(part(el, "control")).transitionDuration).toBe("0s");
});
