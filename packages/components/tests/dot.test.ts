import { expect, test } from "vitest";

import { reducedMotion, settles, tick } from "./styles.ts";

import { FpDot } from "../src/components/dot.ts";
FpDot.define();

async function make(attrs: Record<string, string> = {}): Promise<FpDot> {
  const el = document.createElement("fp-dot") as FpDot;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const canvas = (el: FpDot) => el.querySelector("canvas")!;

function painted(el: FpDot): boolean {
  const c = canvas(el);
  return c
    .getContext("2d")!
    .getImageData(0, 0, c.width, c.height)
    .data.some((value) => value !== 0);
}

test("paints a blob at 12 pixels, or 16 at size m", async () => {
  const el = await make();
  expect(painted(el)).toBe(true);
  await settles(() => getComputedStyle(el).width, "12px");
  expect(getComputedStyle(canvas(el)).width).toBe("12px");
  el.size = "m";
  await el.updateComplete;
  await settles(() => getComputedStyle(el).width, "16px");
  expect(getComputedStyle(canvas(el)).width).toBe("16px");
});

test("is decoration without a label and a named image with one", async () => {
  const el = await make();
  expect(el.getAttribute("aria-hidden")).toBe("true");
  expect(el.hasAttribute("role")).toBe(false);
  el.label = "New activity";
  await el.updateComplete;
  expect(el.getAttribute("role")).toBe("img");
  expect(el.getAttribute("aria-label")).toBe("New activity");
  expect(el.hasAttribute("aria-hidden")).toBe(false);
});

test("moves while connected and releases the canvas on disconnect", async () => {
  const el = await make({ size: "m" });
  expect(el.animating).toBe(true);
  el.remove();
  expect(el.animating).toBe(false);
  expect(canvas(el).hasAttribute("data-fp-motion")).toBe(false);
  document.body.append(el);
  await el.updateComplete;
  expect(el.animating).toBe(true);
});

test("pauses while off screen", async () => {
  const el = await make();
  el.style.position = "fixed";
  el.style.insetBlockStart = "-100px";
  for (let i = 0; i < 50 && el.animating; i++) await tick();
  expect(el.animating).toBe(false);
  el.style.insetBlockStart = "0";
  for (let i = 0; i < 50 && !el.animating; i++) await tick();
  expect(el.animating).toBe(true);
});

test("holds a painted still frame under reduced motion", async () => {
  await reducedMotion("reduce");
  try {
    const el = await make({ size: "m" });
    expect(el.animating).toBe(false);
    const before = canvas(el).toDataURL();
    await tick();
    expect(canvas(el).toDataURL()).toBe(before);
    expect(painted(el)).toBe(true);
  } finally {
    await reducedMotion("no-preference");
  }
});
