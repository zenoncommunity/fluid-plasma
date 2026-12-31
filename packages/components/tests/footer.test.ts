import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { resolved, settles, tick } from "./styles.ts";

import { FpFooter } from "../src/components/footer.ts";
FpFooter.define();

const MARKUP = `
  <nav slot="column" aria-label="Network">
    <h2>Network</h2>
    <a href="#explorer">Explorer</a>
    <a href="#pillars">Pillars</a>
  </nav>
  <nav slot="column" aria-label="Build">
    <h2>Build</h2>
    <a href="#docs">Documentation</a>
  </nav>
  <p slot="brand">Network of Momentum</p>
  <a slot="legal" href="#source">Source on GitHub</a>`;

async function make(width: number, parent: Element = document.body): Promise<FpFooter> {
  const el = document.createElement("fp-footer") as FpFooter;
  el.style.inlineSize = `${width}px`;
  el.innerHTML = MARKUP;
  parent.replaceChildren(el);
  await tick();
  return el;
}

const part = (el: Element, selector: string): DOMRect =>
  el.querySelector(selector)!.getBoundingClientRect();
const columns = (el: Element): DOMRect[] =>
  [...el.querySelectorAll('[slot="column"]')].map((column) => column.getBoundingClientRect());

test("the panel is a borderless ink squircle with the curved top light", async () => {
  const el = await make(1080);
  const style = getComputedStyle(el);
  expect(el.getAttribute("role")).toBe("contentinfo");
  expect(style.borderTopWidth).toBe("0px");
  expect(style.borderTopLeftRadius).toBe("32px");
  expect(style.paddingTop).toBe("32px");
  expect(style.backgroundColor).toBe(resolved("color", "var(--fp-ink)"));
  expect(style.boxShadow).toBe(resolved("box-shadow", "var(--fp-top-light)"));
});

test("a footer inside a landmark does not claim contentinfo", async () => {
  const section = document.createElement("section");
  document.body.replaceChildren(section);
  const el = await make(600, section);
  expect(el.hasAttribute("role")).toBe(false);
});

test("desktop puts 200px columns in a row and the legal link at the far end", async () => {
  const el = await make(1080);
  const [first, second] = columns(el);
  expect(first!.width).toBe(200);
  expect(second!.top).toBe(first!.top);
  expect(second!.left - first!.right).toBe(64);
  const brand = part(el, '[slot="brand"]');
  const legal = part(el, '[slot="legal"]');
  expect(Math.abs(legal.bottom - brand.bottom)).toBeLessThan(3);
  expect(part(el, '[slot="legal"]').right).toBeCloseTo(el.getBoundingClientRect().right - 32, 0);
  expect(brand.top).toBeGreaterThan(first!.bottom);
  expect(getComputedStyle(el, "::after").height).toBe("1px");
});

test("a narrow footer stacks the columns and the legal row", async () => {
  const el = await make(360);
  const [first, second] = columns(el);
  expect(second!.top - first!.bottom).toBe(24);
  const brand = part(el, '[slot="brand"]');
  const legal = part(el, '[slot="legal"]');
  expect(Math.round(legal.top - brand.bottom)).toBe(8);
});

test("link hover underlines and focus draws the ink halo", async () => {
  const el = await make(1080);
  const link = el.querySelector<HTMLAnchorElement>('[slot="column"] a')!;
  expect(getComputedStyle(link).textDecorationLine).toBe("none");
  await userEvent.hover(page.elementLocator(link));
  await settles(() => getComputedStyle(link).textDecorationLine, "underline");
  await userEvent.unhover(page.elementLocator(link));
  const before = document.createElement("button");
  document.body.prepend(before);
  before.focus();
  await userEvent.keyboard("[Tab]");
  expect(document.activeElement).toBe(link);
  await expect
    .poll(() => getComputedStyle(link).boxShadow)
    .toBe(resolved("box-shadow", "var(--fp-halo-ink-focus)", el));
});

test("fills a flex row instead of collapsing", async () => {
  const row = document.createElement("div");
  row.style.cssText = "display: flex; inline-size: 800px";
  document.body.replaceChildren(row);
  const el = document.createElement("fp-footer") as FpFooter;
  el.innerHTML = MARKUP;
  row.append(el);
  await tick();
  expect(el.getBoundingClientRect().width).toBe(800);
});

test("adding a column keeps the existing nodes and the landmark role", async () => {
  const el = await make(1080);
  const before = [...el.children];
  const column = document.createElement("nav");
  column.slot = "column";
  column.innerHTML = '<a href="#forum">Forum</a>';
  el.append(column);
  await tick();
  expect([...el.children]).toEqual([...before, column]);
  expect(el.getAttribute("role")).toBe("contentinfo");
  expect(columns(el)).toHaveLength(3);
});
