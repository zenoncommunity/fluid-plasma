import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { resolved, settles, tick } from "./styles.ts";

import { FpSidebar, FpSidebarItem } from "../src/components/sidebar.ts";
FpSidebarItem.define();
FpSidebar.define();

function make(markup: string, attrs: Record<string, string> = {}): FpSidebar {
  const el = document.createElement("fp-sidebar") as FpSidebar;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.innerHTML = markup;
  document.body.replaceChildren(el);
  return el;
}

const ITEMS = `
  <h2 slot="heading">Actions</h2>
  <fp-sidebar-item href="#button" icon="cube" count="3" current>Button</fp-sidebar-item>
  <fp-sidebar-item href="#icon">Icon button</fp-sidebar-item>
  <fp-sidebar-item href="#soon" disabled>Soon</fp-sidebar-item>
  <fp-sidebar-item>Sign out</fp-sidebar-item>`;

const control = (el: Element, index: number): HTMLElement =>
  el.querySelectorAll("fp-sidebar-item")[index]!.querySelector<HTMLElement>("a, button")!;

test("the panel is a named navigation landmark with the 22/6 geometry", async () => {
  const el = make(ITEMS);
  await el.updateComplete;
  expect(el.getAttribute("role")).toBe("navigation");
  expect(el.getAttribute("aria-label")).toBe("Sidebar");
  el.label = "Documentation";
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).toBe("Documentation");
  const style = getComputedStyle(el);
  expect(style.borderTopLeftRadius).toBe("22px");
  expect(style.paddingTop).toBe("6px");
  expect(style.backgroundColor).toBe(resolved("color", "var(--fp-ink)"));
});

test("items render links or buttons with icon, label and count", async () => {
  const el = make(ITEMS);
  await tick();
  const first = control(el, 0);
  expect(first.localName).toBe("a");
  expect(first.getAttribute("href")).toBe("#button");
  expect(first.getAttribute("aria-current")).toBe("page");
  expect(first.querySelector("fp-icon")!.getAttribute("name")).toBe("cube");
  expect(first.querySelector('[data-fp-part="count"]')!.textContent).toBe("3");
  expect(getComputedStyle(first).borderTopLeftRadius).toBe("16px");
  expect(getComputedStyle(first).blockSize).toBe("32px");
  expect(getComputedStyle(first).backgroundColor).toBe(resolved("color", "var(--fp-ink-line)"));
  expect(control(el, 2).getAttribute("aria-disabled")).toBe("true");
  expect(control(el, 2).hasAttribute("href")).toBe(false);
  expect(control(el, 3).localName).toBe("button");
});

test("aria-current on the host moves the lit state", async () => {
  const el = make(ITEMS);
  await tick();
  const items = el.querySelectorAll<FpSidebarItem>("fp-sidebar-item");
  items[0]!.current = false;
  items[1]!.setAttribute("aria-current", "page");
  await tick();
  expect(control(el, 0).hasAttribute("aria-current")).toBe(false);
  expect(control(el, 1).getAttribute("aria-current")).toBe("page");
  items[1]!.removeAttribute("aria-current");
  await tick();
  expect(control(el, 1).hasAttribute("aria-current")).toBe(false);
});

test("hover and keyboard focus use the ink hover and the ink halo", async () => {
  const el = make(ITEMS);
  await tick();
  const second = control(el, 1);
  await userEvent.hover(page.elementLocator(second));
  await settles(
    () => getComputedStyle(second).backgroundColor,
    resolved("color", "var(--fp-ink-hover)"),
  );
  await userEvent.unhover(page.elementLocator(second));
  control(el, 0).focus();
  await userEvent.keyboard("[Tab]");
  expect(document.activeElement).toBe(second);
  await expect
    .poll(() => getComputedStyle(second).boxShadow)
    .toBe(resolved("box-shadow", "var(--fp-halo-ink-focus)"));
});

test("the page surface swaps to page washes", async () => {
  const el = make(ITEMS, { surface: "page" });
  await tick();
  expect(getComputedStyle(el).backgroundColor).toBe(resolved("color", "var(--fp-orbit-1)"));
  await settles(
    () => getComputedStyle(control(el, 0)).backgroundColor,
    resolved("color", "var(--fp-silica-4)"),
  );
});
