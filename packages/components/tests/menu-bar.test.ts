import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { reducedMotion, resolved, tick } from "./styles.ts";

import { FpMenuBar, FpMenuBarItem } from "../src/components/menu-bar.ts";
FpMenuBarItem.define();
FpMenuBar.define();

const ITEMS = `
  <fp-menu-bar-item icon="cube" label="Home" current></fp-menu-bar-item>
  <fp-menu-bar-item icon="user" label="People"></fp-menu-bar-item>
  <fp-menu-bar-item icon="arrow-counter-clockwise" label="Sync" disabled></fp-menu-bar-item>
  <hr />
  <fp-menu-bar-item icon="x" label="Delete"></fp-menu-bar-item>`;

async function make(attrs: Record<string, string> = {}): Promise<FpMenuBar> {
  const el = document.createElement("fp-menu-bar") as FpMenuBar;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.innerHTML = ITEMS;
  document.body.replaceChildren(el);
  await tick();
  return el;
}

const controls = (el: Element): HTMLElement[] => [
  ...el.querySelectorAll<HTMLElement>("fp-menu-bar-item > :is(a, button)"),
];
const focused = (): string | null => document.activeElement?.getAttribute("aria-label") ?? null;
const tabbable = (el: Element): string[] =>
  controls(el)
    .filter((control) => control.getAttribute("tabindex") === "0")
    .map((control) => control.getAttribute("aria-label")!);

test.each([
  ["menubar", "horizontal", "menuitem"],
  ["menubar", "vertical", "menuitem"],
  ["toolbar", "horizontal", "button"],
  ["toolbar", "vertical", "button"],
])("%s %s has its roles, orientation and size", async (type, orientation, role) => {
  const el = await make({ type, orientation });
  expect(el.getAttribute("role")).toBe(type);
  expect(el.getAttribute("aria-orientation")).toBe(orientation);
  expect(el.getAttribute("aria-label")).toBe("Menu");
  expect(controls(el).map((control) => control.getAttribute("role"))).toEqual(Array(4).fill(role));
  const box = el.getBoundingClientRect();
  if (orientation === "horizontal") expect(box.height).toBe(40);
  else expect(box.width).toBe(44);
  expect(getComputedStyle(el).borderTopLeftRadius).toBe("14px");
  expect(getComputedStyle(el).boxShadow).toBe(resolved("box-shadow", "var(--fp-top-light)"));
  const item = controls(el)[1]!.getBoundingClientRect();
  expect([item.width, item.height]).toEqual([36, 32]);
  expect(getComputedStyle(controls(el)[0]!).backgroundColor).toBe(
    resolved("color", "var(--fp-accent-brand)"),
  );
});

test("one item takes Tab and arrows wrap past disabled items", async () => {
  const el = await make();
  expect(tabbable(el)).toEqual(["Home"]);
  controls(el)[0]!.focus();
  await userEvent.keyboard("[ArrowRight]");
  expect(focused()).toBe("People");
  await userEvent.keyboard("[ArrowRight]");
  expect(focused()).toBe("Delete");
  expect(tabbable(el)).toEqual(["Delete"]);
  await userEvent.keyboard("[ArrowRight]");
  expect(focused()).toBe("Home");
  await userEvent.keyboard("[End]");
  expect(focused()).toBe("Delete");
  await userEvent.keyboard("[Home]");
  expect(focused()).toBe("Home");
  await userEvent.keyboard("[ArrowDown]");
  expect(focused()).toBe("Home");
});

test("a vertical bar uses the up and down arrows", async () => {
  const el = await make({ orientation: "vertical", type: "toolbar" });
  controls(el)[0]!.focus();
  await userEvent.keyboard("[ArrowDown]");
  expect(focused()).toBe("People");
  await userEvent.keyboard("[ArrowUp][ArrowUp]");
  expect(focused()).toBe("Delete");
});

test("toggles, links and prop changes survive re-renders", async () => {
  const el = await make({ type: "toolbar" });
  const item = el.querySelectorAll<FpMenuBarItem>("fp-menu-bar-item")[1]!;
  const button = controls(el)[1]!;
  item.pressed = "true";
  await tick();
  expect(button.getAttribute("aria-pressed")).toBe("true");
  item.label = "Team";
  item.icon = "user";
  await tick();
  expect(controls(el)[1]).toBe(button);
  expect(button.getAttribute("aria-label")).toBe("Team");
  expect(button.getAttribute("tabindex")).toBe("-1");
  expect(button.getAttribute("role")).toBe("button");
  expect(item.querySelectorAll("fp-icon svg")).toHaveLength(1);
  item.disabled = true;
  await tick();
  expect((button as HTMLButtonElement).disabled).toBe(true);
  item.disabled = false;
  item.href = "#team";
  await tick();
  expect(controls(el)[1]!.getAttribute("href")).toBe("#team");
  expect(controls(el)[1]!.hasAttribute("aria-pressed")).toBe(false);
});

test("reduced motion drops the transition", async () => {
  const el = await make();
  const target = controls(el)[0]!;
  expect(getComputedStyle(target).transitionProperty).not.toBe("none");
  await reducedMotion("reduce");
  try {
    expect(getComputedStyle(target).transitionProperty).toBe("none");
  } finally {
    await reducedMotion("no-preference");
  }
});
