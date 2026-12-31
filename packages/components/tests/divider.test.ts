import { expect, test } from "vitest";

import { resolved, tick } from "./styles.ts";

import { FpDivider } from "../src/components/divider.ts";
FpDivider.define();

async function make(attrs: Record<string, string> = {}, text = ""): Promise<FpDivider> {
  const el = document.createElement("fp-divider") as FpDivider;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.textContent = text;
  document.body.replaceChildren(el);
  await tick();
  return el;
}

const line = (el: FpDivider, side: "::before" | "::after"): CSSStyleDeclaration =>
  getComputedStyle(el, side);

test("a plain divider is one hairline separator", async () => {
  const el = await make();
  expect(el.getAttribute("role")).toBe("separator");
  expect(el.getAttribute("aria-orientation")).toBe("horizontal");
  expect(el.hasAttribute("aria-label")).toBe(false);
  expect(line(el, "::before").height).toBe("1px");
  expect(line(el, "::before").backgroundColor).toBe(resolved("color", "var(--fp-border-subtle)"));
  expect(line(el, "::after").display).toBe("none");
});

test("a label is the accessible name and sits between two lines or at the start", async () => {
  const el = await make({}, "Older");
  expect(el.getAttribute("aria-label")).toBe("Older");
  expect(line(el, "::after").display).not.toBe("none");
  el.align = "start";
  await el.updateComplete;
  expect(line(el, "::before").display).toBe("none");
});

test("vertical and ink variants", async () => {
  const el = await make({ orientation: "vertical", surface: "ink" });
  expect(el.getAttribute("aria-orientation")).toBe("vertical");
  expect(line(el, "::before").width).toBe("1px");
  expect(line(el, "::before").backgroundColor).toBe(resolved("color", "var(--fp-ink-line)"));
});
