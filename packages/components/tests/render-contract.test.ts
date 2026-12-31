import { expect, test } from "vitest";

import { FpButton } from "../src/components/button.ts";
FpButton.define();

test("render contract: attr interpolations patch in place across re-renders", async () => {
  const el = document.createElement("fp-button") as FpButton;
  document.body.appendChild(el);
  await el.updateComplete;
  const btn = el.querySelector("button")!;
  const firstNode = btn;
  el.disabled = true;
  await el.updateComplete;
  el.disabled = false;
  await el.updateComplete;
  expect(el.querySelector("button")).toBe(firstNode);
  expect(btn.hasAttribute("disabled")).toBe(false);
  expect(btn.getAttribute("type")).toBe("button");
});

test("render contract: child text values are escaped, text markup never injects", async () => {
  const el = document.createElement("fp-button") as FpButton;
  el.textContent = "<img src=x onerror=alert(1)>";
  document.body.appendChild(el);
  await el.updateComplete;
  const btn = el.querySelector("button")!;
  expect(btn.textContent?.trim()).toBe("<img src=x onerror=alert(1)>");
  expect(btn.querySelector("img")).toBeNull();
});
