import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { resolved, settles } from "./styles.ts";

import { FpIconButton } from "../src/components/icon-button.ts";
FpIconButton.define();

const warnings: string[] = [];
console.warn = (msg: unknown) => warnings.push(String(msg));

let seq = 0;

function make(attrs: Record<string, string> = {}): FpIconButton {
  const el = document.createElement("fp-icon-button") as FpIconButton;
  el.id = `fpib-${++seq}`;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  document.body.appendChild(el);
  return el;
}

function inner(el: FpIconButton): HTMLButtonElement {
  const btn = el.querySelector("button");
  if (!(btn instanceof HTMLButtonElement)) throw new Error("inner button missing");
  return btn;
}

function bg(el: FpIconButton): string {
  return getComputedStyle(inner(el)).backgroundColor;
}

test("icon button renders square proportions from the control-height tokens", async () => {
  const medium = make({ icon: "plus", label: "Add" });
  const large = make({ icon: "plus", label: "Add large", size: "l" });
  await medium.updateComplete;
  await large.updateComplete;
  for (const [el, token] of [
    [medium, "var(--fp-control-height-s)"],
    [large, "var(--fp-control-height-l)"],
  ] as const) {
    const style = getComputedStyle(inner(el));
    expect(style.blockSize).toBe(resolved("block-size", token));
    expect(style.inlineSize).toBe(style.blockSize);
  }
});

test("icon prop renders the named fp-icon glyph and nothing else", async () => {
  const el = make({ icon: "copy", label: "Copy" });
  await el.updateComplete;
  const children = Array.from(inner(el).children);
  expect(children.map((child) => child.localName)).toEqual(["fp-icon"]);
  expect(children[0]!.getAttribute("name")).toBe("copy");
  expect(children[0]!.querySelector("svg"), "fp-icon rendered its glyph").toBeTruthy();
});

test("label prop provides the accessible name on the inner button", async () => {
  const el = make({ icon: "x", label: "Delete item" });
  await el.updateComplete;
  expect(inner(el).getAttribute("aria-label")).toBe("Delete item");
  el.label = "Delete all";
  await el.updateComplete;
  expect(inner(el).getAttribute("aria-label")).toBe("Delete all");
});

test("icon-only without an accessible name warns once (dev)", () => {
  const el = make({ icon: "plus" });
  make({ icon: "plus" });
  expect(el.getAttribute("data-fp-component")).toBe("fp-icon-button");
  expect(warnings.filter((w) => w.includes("accessible name"))).toHaveLength(1);
});

test("primary is a Zen green circle", async () => {
  const el = make({ icon: "plus", label: "Add", variant: "primary" });
  await el.updateComplete;
  expect(bg(el)).toBe(resolved("color", "var(--fp-accent-brand)"));
  expect(getComputedStyle(inner(el)).borderTopLeftRadius).toBe(
    resolved("border-top-left-radius", "var(--fp-radius-pill)"),
  );
});

test("disabled and loading states mirror fp-button behavior", async () => {
  const el = make({ icon: "plus", label: "Add" });
  await el.updateComplete;
  el.disabled = true;
  await el.updateComplete;
  expect(inner(el).hasAttribute("disabled")).toBe(true);
  await settles(() => bg(el), resolved("background-color", "var(--fp-button-disabled)"));
  el.disabled = false;
  el.loading = true;
  await el.updateComplete;
  expect(inner(el).getAttribute("aria-busy")).toBe("true");
  expect(inner(el).querySelector("canvas")?.getAttribute("data-fp-motion")).toBe("blob-spinner");
  expect(getComputedStyle(inner(el).querySelector("fp-icon")!).visibility).toBe("hidden");
});

test("keyboard: Enter on a focused icon button activates and submits its form", async () => {
  const form = document.createElement("form");
  document.body.appendChild(form);
  const el = make({ icon: "check", label: "Confirm", type: "submit" });
  form.appendChild(el);
  await el.updateComplete;
  let submitted = false;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submitted = true;
  });
  inner(el).focus();
  await userEvent.keyboard("{Enter}");
  expect(submitted, "Enter on submit-type icon button submits the form").toBe(true);
  form.remove();
});

test("secondary is ink with the curved top light and an ink hover", async () => {
  const el = make({ icon: "plus", label: "Add", variant: "secondary" });
  await el.updateComplete;
  expect(bg(el)).toBe(resolved("color", "var(--fp-ink)"));
  await userEvent.hover(page.elementLocator(inner(el)));
  await settles(() => bg(el), resolved("color", "var(--fp-ink-hover)"));
});

test("sizes s, m and l are circles of rising height", async () => {
  const sizes = ["s", "m", "l"].map((size) => make({ icon: "plus", label: size, size }));
  await Promise.all(sizes.map((el) => el.updateComplete));
  const boxes = sizes.map((el) => inner(el).getBoundingClientRect());
  for (const box of boxes) expect(box.width).toBe(box.height);
  expect(boxes[0]!.height).toBeLessThan(boxes[1]!.height);
  expect(boxes[1]!.height).toBeLessThan(boxes[2]!.height);
});

test("aria-label overrides label, and label returns when it is removed", async () => {
  const el = make({ icon: "plus", label: "Add", "aria-label": "Add pillar" });
  await el.updateComplete;
  expect(inner(el).getAttribute("aria-label")).toBe("Add pillar");
  el.removeAttribute("aria-label");
  await el.updateComplete;
  expect(inner(el).getAttribute("aria-label")).toBe("Add");
});
