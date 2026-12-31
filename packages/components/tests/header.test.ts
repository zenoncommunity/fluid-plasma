import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { resolved, tick } from "./styles.ts";

import { FpHeader } from "../src/components/header.ts";
FpHeader.define();

function make(attrs: Record<string, string> = {}): FpHeader {
  const el = document.createElement("fp-header") as FpHeader;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.innerHTML = `
    <a slot="brand" href="#home">Zenon</a>
    <nav slot="nav"><a href="#docs" aria-current="page">Docs</a><a href="#tokens">Tokens</a></nav>
    <div slot="actions"><button type="button">Act</button></div>`;
  document.body.replaceChildren(el);
  return el;
}

const toggle = (el: FpHeader): HTMLButtonElement =>
  el.querySelector<HTMLButtonElement>('[data-fp-part="toggle"]')!;

test("the authored slots stay and the bar is ink with the curved top light", async () => {
  const el = make();
  await el.updateComplete;
  expect(el.shadowRoot).toBeNull();
  expect(el.querySelectorAll('[slot="nav"] a')).toHaveLength(2);
  expect(el.getAttribute("surface")).toBe("ink");
  expect(getComputedStyle(el).backgroundColor).toBe(resolved("color", "var(--fp-ink)"));
  expect(getComputedStyle(el).boxShadow).toBe(resolved("box-shadow", "var(--fp-top-light)"));
  el.surface = "page";
  await el.updateComplete;
  expect(getComputedStyle(el).backgroundColor).toBe(resolved("color", "var(--fp-orbit-1)"));
});

test("wide screens show the navigation with 32px before the brand and hide the menu", async () => {
  await page.viewport(1280, 800);
  const el = make();
  await el.updateComplete;
  expect(getComputedStyle(el).paddingInlineStart).toBe("32px");
  expect(getComputedStyle(el.querySelector('[slot="nav"]')!).display).toBe("flex");
  expect(getComputedStyle(toggle(el)).display).toBe("none");
});

test("narrow screens open the navigation as a sheet; Escape closes and returns focus", async () => {
  await page.viewport(390, 800);
  const el = make();
  await el.updateComplete;
  const nav = el.querySelector<HTMLElement>('[slot="nav"]')!;
  const button = toggle(el);
  const events: boolean[] = [];
  el.addEventListener("menu-toggle", (event) =>
    events.push((event as CustomEvent<{ open: boolean }>).detail.open),
  );
  expect(getComputedStyle(nav).display).toBe("none");
  expect(button.getAttribute("aria-controls")).toBe(nav.id);
  expect(button.getAttribute("aria-label")).toBe("Menu");

  await userEvent.click(page.elementLocator(button));
  await el.updateComplete;
  expect(el.open).toBe(true);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(getComputedStyle(nav).display).toBe("grid");

  await userEvent.keyboard("{Escape}");
  await el.updateComplete;
  expect(el.open).toBe(false);
  expect(document.activeElement).toBe(button);
  expect(getComputedStyle(nav).display).toBe("none");
  expect(events).toEqual([true, false]);
});

test("a link or an outside click closes the menu", async () => {
  await page.viewport(390, 800);
  const el = make();
  const outside = document.createElement("button");
  outside.textContent = "outside";
  document.body.append(outside);
  await el.updateComplete;
  el.toggle(true);
  el.querySelector<HTMLAnchorElement>('[slot="nav"] a')!.click();
  expect(el.open).toBe(false);
  el.toggle(true);
  outside.click();
  expect(el.open).toBe(false);
});

test("with controls, the button names that element and leaves the navigation hidden", async () => {
  await page.viewport(390, 800);
  const drawer = document.createElement("div");
  drawer.id = "drawer";
  drawer.innerHTML = `<button type="button">inside</button>`;
  const el = make({ controls: "drawer" });
  document.body.append(drawer);
  await tick();
  expect(toggle(el).getAttribute("aria-controls")).toBe("drawer");
  el.toggle(true);
  await el.updateComplete;
  expect(getComputedStyle(el.querySelector('[slot="nav"]')!).display).toBe("none");
  drawer.querySelector("button")!.click();
  expect(el.open, "a click inside the drawer keeps it open").toBe(true);
});
