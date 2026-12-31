import { expect, test } from "vitest";
import { FpButton } from "../src/components/button.ts";
import { FpText } from "../src/components/text.ts";
import { devWarn, FP_DATA_COMPONENT, FP_DATA_STATE } from "../src/runtime/fp-base.ts";
FpButton.define();
FpText.define();

function make(): FpButton {
  const el = document.createElement("fp-button") as FpButton;
  document.body.appendChild(el);
  return el;
}

test("data-fp-component marks the host on connect", () => {
  const el = make();
  expect(el.getAttribute(FP_DATA_COMPONENT)).toBe("fp-button");
});

test("setState sets the data-state attribute", () => {
  const el = make();
  el.setState("loading");
  expect(el.getAttribute(FP_DATA_STATE)).toBe("loading");
});

test("devWarn dedupes per component class", () => {
  class FpProbe extends FpButton {}
  const warnings: string[] = [];
  const orig = console.warn;
  console.warn = (m: unknown) => warnings.push(String(m));
  try {
    devWarn(FpProbe, "problem A");
    devWarn(FpProbe, "problem A");
    expect(warnings.filter((w) => w.includes("problem A"))).toHaveLength(1);
    devWarn(FpProbe, "problem B");
    expect(warnings.filter((w) => w.includes("problem B"))).toHaveLength(1);
  } finally {
    console.warn = orig;
  }
});

test("base does not leak a shadow root for light-DOM components", () => {
  const el = make();
  expect(el.shadowRoot, "FpButton is light-DOM (no shadow)").toBeNull();
});

test("light-DOM text is captured once at connect", () => {
  const el = document.createElement("fp-text") as FpText;
  el.append("  Visible copy  ");
  document.body.appendChild(el);
  expect(el.text).toBe("Visible copy");
});
