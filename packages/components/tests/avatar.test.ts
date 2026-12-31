import { expect, test } from "vitest";

import { resolved, settles } from "./styles.ts";

import { FpAvatar } from "../src/components/avatar.ts";
FpAvatar.define();

const warnings: string[] = [];
console.warn = (msg: unknown) => warnings.push(String(msg));

const PICTURE = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E";

function make(): FpAvatar {
  const el = document.createElement("fp-avatar") as FpAvatar;
  document.body.appendChild(el);
  return el;
}

function initials(el: FpAvatar): HTMLElement {
  return el.querySelector("span[role='img']")!;
}

test("image takes priority and carries the accessible label", async () => {
  const el = make();
  el.label = "Ada Lovelace";
  el.image = PICTURE;
  await el.updateComplete;
  expect(el.querySelector("img")!.getAttribute("alt")).toBe("Ada Lovelace");
  expect(initials(el)).toBeNull();
});

test("initials are the fallback when no image is set", async () => {
  const el = make();
  el.label = "Ada Lovelace";
  el.initials = "AL";
  await el.updateComplete;
  expect(initials(el).getAttribute("aria-label")).toBe("Ada Lovelace");
  expect(initials(el).textContent).toBe("AL");
});

test("initials derive from the label when not provided", async () => {
  const el = make();
  el.label = "Grace Murray Hopper";
  await el.updateComplete;
  expect(initials(el).textContent).toBe("GH");
});

test("failed image falls back to initials", async () => {
  const el = make();
  el.label = "Ada Lovelace";
  el.initials = "AL";
  el.image = "data:text/plain,not-an-image";
  await el.updateComplete;
  el.querySelector("img")?.dispatchEvent(new Event("error", { bubbles: false }));
  await new Promise((r) => requestAnimationFrame(r));
  await el.updateComplete;
  expect(el.querySelector("img")).toBeNull();
  expect(initials(el).textContent).toBe("AL");
});

test("changing the image resets the error state", async () => {
  const el = make();
  el.label = "Ada";
  el.initials = "AD";
  el.image = "data:text/plain,not-an-image";
  await el.updateComplete;
  el.querySelector("img")?.dispatchEvent(new Event("error", { bubbles: false }));
  await new Promise((r) => requestAnimationFrame(r));
  el.image = PICTURE;
  await el.updateComplete;
  expect(el.querySelector("img")).toBeTruthy();
});

test("missing accessible label warns once (dev)", async () => {
  const fresh = make();
  await fresh.updateComplete;
  expect(warnings.filter((w) => w.includes("accessible name"))).toHaveLength(1);
});

test("size scale follows the control-height tokens", async () => {
  const el = make();
  el.label = "A";
  for (const [size, width] of [
    ["xs", "calc(var(--fp-control-height-s) * 0.55)"],
    ["s", "calc(var(--fp-control-height-s) * 0.8)"],
    ["m", "var(--fp-control-height-s)"],
    ["l", "calc(var(--fp-control-height-l) * 1.5)"],
    ["xl", "calc(var(--fp-control-height-l) * 2)"],
  ] as const) {
    el.size = size;
    await el.updateComplete;
    await settles(() => getComputedStyle(el).width, resolved("width", width));
    expect(getComputedStyle(el).height).toBe(getComputedStyle(el).width);
  }
});

test("round borderless ink with the top light", () => {
  const el = make();
  el.label = "A";
  const style = getComputedStyle(el);
  expect(style.backgroundColor).toBe(resolved("background-color", "var(--fp-ink)"));
  expect(style.borderTopWidth).toBe("0px");
  expect(style.boxShadow).toContain("inset");
  expect(style.borderTopLeftRadius).toBe(
    resolved("border-top-left-radius", "var(--fp-radius-pill)"),
  );
});

test("tones colour the initials with the brand accents", async () => {
  const el = make();
  el.label = "A";
  for (const [tone, token] of [
    ["zen", "--fp-accent-brand"],
    ["quasar", "--fp-accent-secondary-brand"],
    ["plasma", "--fp-accent-tertiary-brand"],
    ["neutral", "--fp-ink-text-strong"],
  ] as const) {
    el.tone = tone;
    await el.updateComplete;
    expect(getComputedStyle(el).color, tone).toBe(resolved("color", `var(${token})`));
  }
});

test("icon and loading variants keep the accessible name", async () => {
  const el = make();
  el.label = "Treasury";
  el.icon = "key";
  await el.updateComplete;
  expect(initials(el).getAttribute("aria-label")).toBe("Treasury");
  expect(el.querySelector("fp-icon")!.getAttribute("name")).toBe("key");
  el.loading = true;
  await el.updateComplete;
  expect(initials(el).getAttribute("aria-busy")).toBe("true");
  expect(initials(el).textContent).toBe("");
  expect(el.querySelector("fp-icon")).toBeNull();
});
