import { afterEach, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { resolved, settles, tick } from "./styles.ts";

import { FpMegaMenu } from "../src/components/mega-menu.ts";
FpMegaMenu.define();

const row = (name: string): string =>
  `<a href="#${name}"><fp-icon name="cube"></fp-icon><strong>${name}</strong><span>About ${name}</span></a>`;

const MARKUP = `
  <span slot="brand">Zenon</span>
  <fp-nav-item expandable data-value="network">Network</fp-nav-item>
  <fp-nav-item expandable data-value="build">Build</fp-nav-item>
  <fp-nav-item href="#wallet">Wallet</fp-nav-item>
  <div slot="panel" data-value="network">
    <div slot="column"><h3>Explore</h3>${row("momentums")}${row("tokens")}</div>
    <a slot="featured" href="#node">
      <fp-icon name="rocket-launch"></fp-icon><strong>Run a node</strong>
      <span>Keep your own ledger.</span>
      <span data-action>Set up<fp-icon name="caret-right"></fp-icon></span>
    </a>
  </div>
  <div slot="panel" data-value="build">
    <div slot="column"><h3>Build</h3>${row("docs")}</div>
  </div>`;

async function make(attrs: Record<string, string> = {}): Promise<FpMegaMenu> {
  const el = document.createElement("fp-mega-menu") as FpMegaMenu;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.innerHTML = MARKUP;
  const outside = document.createElement("button");
  outside.textContent = "outside";
  outside.style.cssText = "position:fixed;inset-block-end:0;inset-inline-end:0";
  document.body.replaceChildren(el, outside);
  await tick();
  return el;
}

const trigger = (el: Element, index = 0): HTMLButtonElement =>
  el.querySelectorAll<HTMLButtonElement>("fp-nav-item button")[index]!;
const panel = (el: Element, value: string): HTMLElement =>
  el.querySelector<HTMLElement>(`[slot="panel"][data-value="${value}"]`)!;
const stage = (el: Element): HTMLElement => el.querySelector('[data-fp-part="stage"]')!;
const neck = (el: Element): SVGElement => el.querySelector('[data-fp-part="neck"]')!;

async function reduceMotion(value: "reduce" | "no-preference"): Promise<void> {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value }],
  });
}

afterEach(async () => {
  document.body.replaceChildren();
  await reduceMotion("no-preference");
});

test("a named navigation bar with closed panels wired to their items", async () => {
  const el = await make();
  expect(el.getAttribute("role")).toBe("navigation");
  expect(el.getAttribute("aria-label")).toBe("Main");
  expect(stage(el).hidden).toBe(true);
  expect(trigger(el).getAttribute("aria-expanded")).toBe("false");
  expect(trigger(el).getAttribute("aria-controls")).toBe(panel(el, "network").id);
  expect(trigger(el, 1).getAttribute("aria-controls")).toBe(panel(el, "build").id);
});

test("clicking an item opens its panel with the neck under it", async () => {
  const el = await make();
  const events: unknown[] = [];
  el.addEventListener("menu-toggle", (event) => events.push((event as CustomEvent).detail));
  await userEvent.click(trigger(el));
  await tick();
  expect(el.value).toBe("network");
  expect(trigger(el).getAttribute("aria-expanded")).toBe("true");
  expect(panel(el, "network").hidden).toBe(false);
  expect(panel(el, "build").hidden).toBe(true);
  const under = neck(el).getBoundingClientRect();
  expect([under.width, under.height]).toEqual([48, 18]);
  await expect
    .poll(() => {
      const item = trigger(el).getBoundingClientRect();
      return Math.abs(neck(el).getBoundingClientRect().left + 24 - (item.left + item.width / 2));
    })
    .toBeLessThan(1);
  expect(neck(el).querySelector("path")!.getAttribute("d")).toContain("C36 1 31 5 31 9");
  await userEvent.click(trigger(el, 1));
  await tick();
  expect(panel(el, "network").hidden).toBe(true);
  expect(panel(el, "build").hidden).toBe(false);
  expect(trigger(el).getAttribute("aria-expanded")).toBe("false");
  await userEvent.click(trigger(el, 1));
  await tick();
  expect(stage(el).hidden).toBe(true);
  expect(events).toEqual([
    { open: true, value: "network" },
    { open: true, value: "build" },
    { open: false, value: "" },
  ]);
});

test("board geometry: 56px pill bar, 32px panel, 20px rows and the featured card", async () => {
  await reduceMotion("reduce");
  const el = await make({ value: "network" });
  const bar = el.querySelector<HTMLElement>('[data-fp-part="bar"]')!;
  expect(bar.getBoundingClientRect().height).toBe(56);
  const style = getComputedStyle(panel(el, "network"));
  expect(style.borderTopLeftRadius).toBe("32px");
  expect(style.paddingTop).toBe("12px");
  expect(style.borderTopWidth).toBe("0px");
  expect(style.boxShadow).toBe(resolved("box-shadow", "var(--fp-top-light)", el));
  expect(
    panel(el, "network").getBoundingClientRect().top - bar.getBoundingClientRect().bottom,
  ).toBe(16);
  const link = panel(el, "network").querySelector<HTMLElement>('[slot="column"] > a')!;
  expect(link.getBoundingClientRect().height).toBe(64);
  expect(getComputedStyle(link).borderTopLeftRadius).toBe("20px");
  const tile = link.querySelector("fp-icon")!.getBoundingClientRect();
  expect([tile.width, tile.height]).toEqual([40, 40]);
  const featured = panel(el, "network").querySelector<HTMLElement>('[slot="featured"]')!;
  expect(getComputedStyle(featured).backgroundColor).toBe(
    resolved("color", "var(--fp-accent-brand)"),
  );
});

test("rows wash on hover and take the ink halo on keyboard focus", async () => {
  await reduceMotion("reduce");
  const el = await make({ value: "network" });
  const links = panel(el, "network").querySelectorAll<HTMLElement>('[slot="column"] > a');
  await userEvent.hover(page.elementLocator(links[1]!));
  await settles(
    () => getComputedStyle(links[1]!).backgroundColor,
    resolved("color", "var(--fp-ink-line)"),
  );
  await userEvent.unhover(page.elementLocator(links[1]!));
  links[0]!.focus();
  await userEvent.keyboard("[Tab]");
  expect(document.activeElement).toBe(links[1]);
  await expect
    .poll(() => getComputedStyle(links[1]!).boxShadow)
    .toBe(resolved("box-shadow", "var(--fp-halo-ink-focus)", el));
});

test("keyboard: ArrowDown enters the panel, Escape returns to the item", async () => {
  const el = await make();
  trigger(el).focus();
  await userEvent.keyboard("[ArrowDown]");
  await tick();
  expect(el.value).toBe("network");
  expect(document.activeElement?.getAttribute("href")).toBe("#momentums");
  await userEvent.keyboard("[Escape]");
  await tick();
  expect(el.value).toBe("");
  expect(document.activeElement).toBe(trigger(el));
  await userEvent.keyboard("[Enter]");
  await tick();
  expect(el.value).toBe("network");
});

test("outside clicks, leaving focus and links close it", async () => {
  const el = await make();
  const outside = document.body.lastElementChild as HTMLButtonElement;
  await userEvent.click(trigger(el));
  await userEvent.click(outside);
  expect(el.value).toBe("");
  await userEvent.click(trigger(el));
  await tick();
  outside.focus();
  expect(el.value).toBe("");
  await userEvent.click(trigger(el));
  await tick();
  panel(el, "network").querySelector<HTMLAnchorElement>("a")!.click();
  expect(el.value).toBe("");
});

test("inline keeps the panel in flow and open", async () => {
  const el = await make({ inline: "", value: "network" });
  expect(getComputedStyle(stage(el)).position).toBe("relative");
  await userEvent.click(document.body.lastElementChild as HTMLButtonElement);
  await userEvent.keyboard("[Escape]");
  expect(el.value).toBe("network");
});

test("pointer opening pours the liquid drop, keyboard and reduced motion do not", async () => {
  const el = await make();
  const liquid = (): string | undefined => stage(el).dataset.liquid;
  await userEvent.click(trigger(el));
  await tick();
  expect(liquid()).toMatch(/^(true|false)$/);
  expect(el.querySelectorAll("canvas")).toHaveLength(liquid() === "true" ? 1 : 0);
  expect(trigger(el).classList.contains("fp-focus-ring")).toBe(false);
  expect(trigger(el).getAttribute("aria-expanded")).toBe("true");
  await userEvent.click(trigger(el));
  await tick();
  expect(liquid()).toBeUndefined();
  expect(el.querySelector("canvas")).toBeNull();
  expect(panel(el, "network").getAttribute("style") ?? "").toBe("");
  trigger(el).focus();
  await userEvent.keyboard("[Enter]");
  await tick();
  expect(el.value).toBe("network");
  expect(liquid()).toBeUndefined();
  await userEvent.keyboard("[Escape]");
  await reduceMotion("reduce");
  await userEvent.click(trigger(el));
  await tick();
  expect(el.value).toBe("network");
  expect(liquid()).toBeUndefined();
  expect(el.querySelector("canvas")).toBeNull();
});

test("adding an item and renaming keep one bar, one stage and one neck", async () => {
  const el = await make({ value: "network" });
  const open = panel(el, "network");
  const spy = vi.fn();
  el.addEventListener("menu-toggle", spy);
  const item = document.createElement("fp-nav-item");
  item.textContent = "Docs";
  el.append(item);
  el.label = "Site";
  await tick();
  expect(item.parentElement!.getAttribute("data-fp-part")).toBe("bar");
  expect(el.getAttribute("aria-label")).toBe("Site");
  expect(el.querySelectorAll('[data-fp-part="bar"]')).toHaveLength(1);
  expect(el.querySelectorAll('[data-fp-part="stage"]')).toHaveLength(1);
  expect(el.querySelectorAll('[data-fp-part="neck"]')).toHaveLength(1);
  expect(panel(el, "network")).toBe(open);
  expect(open.hidden).toBe(false);
  expect(spy).not.toHaveBeenCalled();
});
