import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { reducedMotion, resolved, settles, tick } from "./styles.ts";

import { FpNavIcon } from "../src/components/nav-icon.ts";
import { FpNavItem } from "../src/components/nav-item.ts";
FpNavIcon.define();
FpNavItem.define();

function mount<T extends HTMLElement>(tag: string, attrs: Record<string, string>, text = ""): T {
  const el = document.createElement(tag) as T;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.textContent = text;
  document.body.replaceChildren(el);
  return el;
}

const TONES = [
  ["zen", "var(--fp-accent-brand)"],
  ["quasar", "var(--fp-accent-secondary-brand)"],
  ["ink", "var(--fp-ink)"],
] as const;

const SIZES = [
  ["s", "28px", "14px"],
  ["m", "36px", "18px"],
  ["l", "44px", "22px"],
] as const;

test.each(TONES.flatMap((tone) => SIZES.map((size) => [...tone, ...size] as const)))(
  "nav icon tone %s (%s) at size %s",
  async (tone, fill, size, box, icon) => {
    const el = mount<FpNavIcon>("fp-nav-icon", { tone, size, icon: "key" });
    await tick();
    const style = getComputedStyle(el);
    expect(style.inlineSize).toBe(box);
    expect(style.blockSize).toBe(box);
    expect(style.fontSize).toBe(icon);
    expect(style.backgroundColor).toBe(resolved("color", fill));
    expect(style.boxShadow).toBe(resolved("box-shadow", "var(--fp-top-light)"));
    expect(style.borderTopWidth).toBe("0px");
    expect(el.querySelector("fp-icon")!.getAttribute("name")).toBe("key");
  },
);

test("a nav icon is decoration until it has a label", async () => {
  const el = mount<FpNavIcon>("fp-nav-icon", { icon: "key" });
  await tick();
  expect(el.getAttribute("aria-hidden")).toBe("true");
  el.label = "Wallet";
  el.icon = "cube";
  await tick();
  expect(el.getAttribute("role")).toBe("img");
  expect(el.getAttribute("aria-label")).toBe("Wallet");
  expect(el.hasAttribute("aria-hidden")).toBe(false);
  expect(el.querySelectorAll("fp-icon")).toHaveLength(1);
  expect(el.querySelector("fp-icon")!.getAttribute("name")).toBe("cube");
});

test("nav item states: rest, hover, current and keyboard focus", async () => {
  const el = mount<FpNavItem>("fp-nav-item", { href: "#explorer" }, "Explorer");
  await tick();
  const link = el.querySelector("a")!;
  const before = document.createElement("button");
  document.body.prepend(before);
  expect(getComputedStyle(link).blockSize).toBe("36px");
  await userEvent.hover(document.body, { position: { x: 1, y: 300 } });
  await expect
    .poll(() => getComputedStyle(link).color)
    .toBe(resolved("color", "var(--fp-ink-text)"));
  await userEvent.hover(page.elementLocator(link));
  await settles(
    () => getComputedStyle(link).backgroundColor,
    resolved("color", "var(--fp-ink-line)"),
  );
  await userEvent.unhover(page.elementLocator(link));
  el.current = true;
  await tick();
  expect(link.getAttribute("aria-current")).toBe("page");
  expect(getComputedStyle(link).fontWeight).toBe("600");
  before.focus();
  await userEvent.keyboard("[Tab]");
  expect(document.activeElement).toBe(link);
  await expect
    .poll(() => getComputedStyle(link).boxShadow)
    .toBe(resolved("box-shadow", "var(--fp-halo-ink-focus)"));
});

test("an expandable nav item is a button with a chevron that follows open", async () => {
  const el = mount<FpNavItem>("fp-nav-item", { expandable: "", href: "#no" }, "Network");
  await tick();
  const button = el.querySelector("button")!;
  expect(el.querySelector("a")).toBeNull();
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(el.querySelector("fp-icon")!.getAttribute("name")).toBe("caret-down");
  el.open = true;
  await tick();
  expect(el.querySelector("button")).toBe(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(el.querySelector("fp-icon")!.getAttribute("name")).toBe("caret-up");
  expect(el.querySelectorAll("fp-icon svg")).toHaveLength(1);
  expect(el.querySelector('[data-fp-part="label"]')!.textContent).toBe("Network");
});

test("reduced motion drops the transition", async () => {
  const el = mount<FpNavItem>("fp-nav-item", { href: "#explorer" }, "Explorer");
  await tick();
  const target = el.querySelector("a")!;
  expect(getComputedStyle(target).transitionProperty).not.toBe("none");
  await reducedMotion("reduce");
  try {
    expect(getComputedStyle(target).transitionProperty).toBe("none");
  } finally {
    await reducedMotion("no-preference");
  }
});

test("tone, size and icon changes keep one icon node in a nav icon", async () => {
  const el = mount<FpNavIcon>("fp-nav-icon", { icon: "key" });
  await tick();
  const icon = el.querySelector("fp-icon")!;
  el.tone = "ink";
  el.size = "l";
  el.icon = "cube";
  await tick();
  expect(el.querySelector("fp-icon")).toBe(icon);
  expect(el.querySelectorAll("fp-icon svg")).toHaveLength(1);
});
