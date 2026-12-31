import { expect, test } from "vitest";
import { cdp } from "vitest/browser";

import { settles } from "./styles.ts";

import { FpSpinner } from "../src/components/spinner.ts";
FpSpinner.define();

async function setReducedMotion(value: "reduce" | "no-preference"): Promise<void> {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value }],
  });
}

function make(): FpSpinner {
  const el = document.createElement("fp-spinner") as FpSpinner;
  document.body.appendChild(el);
  return el;
}

function canvas(el: FpSpinner): HTMLCanvasElement {
  return el.querySelector("canvas")!;
}

test("renders a 2D canvas as a labelled image", async () => {
  const el = make();
  await el.updateComplete;
  expect(el.shadowRoot).toBeNull();
  expect(canvas(el).getAttribute("role")).toBe("img");
  expect(canvas(el).getAttribute("aria-label")).toBe("Loading");
});

function painted(el: FpSpinner): boolean {
  const c = canvas(el);
  return c
    .getContext("2d")!
    .getImageData(0, 0, c.width, c.height)
    .data.some((v) => v !== 0);
}

test("the blob paints on the canvas in every variant and tone", async () => {
  const el = make();
  el.size = "l";
  for (const variant of ["droplet", "moon", "pair"] as const) {
    for (const tone of ["accent", "on-accent", "current"] as const) {
      el.variant = variant;
      el.tone = tone;
      await el.updateComplete;
      expect(painted(el), `${variant} ${tone}`).toBe(true);
    }
  }
});

test("sizes s, m, l and xl are 16, 24, 40 and 72 pixels", async () => {
  const el = make();
  await el.updateComplete;
  expect(el.getAttribute("size")).toBe("m");
  expect(el.getAttribute("variant")).toBe("moon");
  for (const [size, pixels] of [
    ["s", "16px"],
    ["m", "24px"],
    ["l", "40px"],
    ["xl", "72px"],
  ] as const) {
    el.size = size;
    await el.updateComplete;
    await settles(() => getComputedStyle(el).width, pixels);
    expect(getComputedStyle(canvas(el)).width).toBe(pixels);
  }
});

test("animates via RAF and stops on disconnect (cleanup)", async () => {
  const el = make();
  await el.updateComplete;
  expect(el.animating, "RAF loop running while connected").toBe(true);
  el.remove();
  await new Promise((r) => requestAnimationFrame(r));
  expect(el.animating, "RAF cancelled on disconnect").toBe(false);
});

test("default frame advances (directional rotation)", async () => {
  const el = make();
  el.size = "l";
  await el.updateComplete;
  await new Promise((r) => setTimeout(r, 120));
  const a = canvas(el).toDataURL();
  await new Promise((r) => setTimeout(r, 120));
  const b = canvas(el).toDataURL();
  expect(a !== b, "orb motion visible across frames").toBe(true);
});

test("reduced motion freezes the resting frame", async () => {
  await setReducedMotion("reduce");
  try {
    const el = make();
    el.size = "l";
    await el.updateComplete;
    await new Promise((r) => setTimeout(r, 150));
    expect(el.animating, "no RAF loop under reduced motion").toBe(false);
    const a = canvas(el).toDataURL();
    await new Promise((r) => setTimeout(r, 150));
    const b = canvas(el).toDataURL();
    expect(a === b, "static resting frame, no animation").toBe(true);
  } finally {
    await setReducedMotion("no-preference");
  }
});

test("a resized spinner repaints under reduced motion", async () => {
  await setReducedMotion("reduce");
  try {
    const el = make();
    await new Promise((r) => setTimeout(r, 150));
    el.size = "l";
    await el.updateComplete;
    await new Promise((r) => setTimeout(r, 150));
    const c = canvas(el);
    const pixels = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    expect(pixels.some((v) => v !== 0)).toBe(true);
  } finally {
    await setReducedMotion("no-preference");
  }
});

test("custom label overrides the default aria-label", async () => {
  const el = make();
  el.label = "Syncing node list";
  await el.updateComplete;
  expect(canvas(el).getAttribute("aria-label")).toBe("Syncing node list");
});

test("a moved spinner restarts and leaves no controller behind", async () => {
  const el = make();
  await el.updateComplete;
  const host = document.createElement("div");
  document.body.append(host);
  host.append(el);
  await el.updateComplete;
  expect(el.animating).toBe(true);
  el.remove();
  expect(canvas(el).hasAttribute("data-fp-motion")).toBe(false);
});
