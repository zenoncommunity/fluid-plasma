import { expect, test } from "vitest";

import { resolved } from "./styles.ts";

import { FpLabel } from "../src/components/label.ts";
FpLabel.define();

function make(text?: string): FpLabel {
  const el = document.createElement("fp-label") as FpLabel;
  if (text) el.textContent = text;
  document.body.appendChild(el);
  return el;
}

function label(el: FpLabel): HTMLLabelElement {
  return el.querySelector("label")!;
}

test("renders a native label element in light DOM", () => {
  const el = make("Node address");
  expect(el.shadowRoot).toBeNull();
  expect(label(el) instanceof HTMLLabelElement).toBe(true);
  expect(label(el).textContent).toBe("Node address");
});

test("for property associates the label with its control", async () => {
  const input = document.createElement("input");
  input.id = "peer-id";
  document.body.appendChild(input);
  const el = make("Peer identifier");
  el.for = "peer-id";
  await el.updateComplete;
  expect(label(el).getAttribute("for")).toBe("peer-id");
  label(el).click();
  expect(document.activeElement).toBe(input);
});

test("label recipe is the muted caption label row of the FigCraft input", () => {
  const style = getComputedStyle(label(make("x")));
  expect(style.fontFamily).toBe(resolved("font-family", "var(--fp-font-label)"));
  expect(style.fontSize).toBe(resolved("font-size", "var(--fp-ui-fsize-caption)"));
  expect(style.fontWeight).toBe(resolved("font-weight", "var(--fp-weight-regular)"));
  expect(style.color).toBe(resolved("color", "var(--fp-text-muted)"));
});

test("tone roles bind semantic text tokens", async () => {
  const el = make("Primary peer");
  for (const tone of ["default", "strong", "muted", "inactive", "inverse"] as const) {
    el.tone = tone;
    await el.updateComplete;
    expect(getComputedStyle(label(el)).color, tone).toBe(
      resolved("color", `var(--fp-text-${tone})`),
    );
  }
});

test("required appends a visual marker without changing the label text", async () => {
  const el = make("Address");
  el.required = true;
  await el.updateComplete;
  expect(getComputedStyle(label(el), "::after").content).toBe('" *"');
  expect(label(el).textContent).toBe("Address");
});

test("clip enforces the one-line policy", async () => {
  const el = make("A very long control label that must stay on one line");
  el.clip = true;
  await el.updateComplete;
  const style = getComputedStyle(label(el));
  expect(style.whiteSpace).toBe("nowrap");
  expect(style.textOverflow).toBe("ellipsis");
});

test("optional appends a marker and visually-hidden keeps the accessible name", async () => {
  const input = document.createElement("input");
  input.id = "memo";
  document.body.appendChild(input);
  const el = make("Memo");
  el.for = "memo";
  el.setAttribute("optional", "");
  await el.updateComplete;
  expect(getComputedStyle(label(el), "::after").content).toBe('"Optional"');
  el.setAttribute("visually-hidden", "");
  expect(el.getBoundingClientRect().width).toBeLessThanOrEqual(1);
  expect(input.labels![0]!.textContent).toBe("Memo");
});
