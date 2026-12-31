import { afterEach, expect, test } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { resolved, settles, tick } from "./styles.ts";

import { FpMegaMenuBento } from "../src/components/mega-menu-bento.ts";
FpMegaMenuBento.define();

const card = (name: string, tone: string): string =>
  `<a slot="card" data-tone="${tone}" href="#${name}"><strong>${name}</strong><span>About ${name}</span></a>`;

const row = (name: string): string =>
  `<a href="#${name}"><fp-icon name="cube"></fp-icon><strong>${name}</strong><span>About ${name}</span></a>`;

const CARDS: Record<string, [string, string][]> = {
  tall: [
    ["node", "zen"],
    ["momentums", "quasar"],
    ["tokens", "raised"],
    ["plasma", "plasma"],
  ],
  hero: [
    ["momentums", "quasar"],
    ["tokens", "raised"],
    ["plasma", "plasma"],
    ["node", "zen"],
  ],
  mosaic: [
    ["node", "zen"],
    ["accelerator", "raised"],
    ["staking", "quasar"],
    ["plasma", "plasma"],
  ],
};

async function make(layout: string, width = 920): Promise<FpMegaMenuBento> {
  const el = document.createElement("fp-mega-menu-bento") as FpMegaMenuBento;
  el.setAttribute("layout", layout);
  el.setAttribute("value", "1");
  el.setAttribute("inline", "");
  el.style.setProperty("--fp-mega-menu-inline-size", `${width}px`);
  const headings = layout === "hero" ? "" : "<h3>Explore</h3>";
  el.innerHTML = `
    <fp-nav-item expandable>Network</fp-nav-item>
    <div slot="panel">
      ${CARDS[layout]!.map(([name, tone]) => card(name, tone)).join("")}
      <div slot="column">${headings}${row("a")}${row("b")}${row("c")}${row("d")}</div>
    </div>`;
  document.body.style.inlineSize = "1000px";
  document.body.replaceChildren(el);
  await tick();
  return el;
}

const panel = (el: Element): HTMLElement => el.querySelector('[slot="panel"]')!;
const box = (el: Element, name: string): number[] => {
  const origin = panel(el).getBoundingClientRect();
  const rect = el.querySelector(`[slot="card"][href="#${name}"]`)!.getBoundingClientRect();
  return [rect.left - origin.left, rect.top - origin.top, rect.width, rect.height].map(Math.round);
};
const cardOf = (el: Element, name: string): HTMLElement =>
  el.querySelector<HTMLElement>(`[slot="card"][href="#${name}"]`)!;

afterEach(async () => {
  document.body.replaceChildren();
  document.body.style.inlineSize = "";
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });
});

test.each([
  [
    "tall",
    {
      node: [12, 12, 280, 300],
      momentums: [628, 12, 280, 144],
      tokens: [628, 164, 136, 148],
      plasma: [772, 164, 136, 148],
    },
  ],
  [
    "hero",
    {
      momentums: [12, 12, 592, 188],
      tokens: [12, 208, 292, 188],
      plasma: [312, 208, 292, 188],
      node: [612, 12, 296, 384],
    },
  ],
  [
    "mosaic",
    {
      node: [340, 12, 284, 308],
      accelerator: [340, 328, 284, 160],
      staking: [632, 12, 276, 160],
      plasma: [632, 180, 276, 308],
    },
  ],
])("%s layout places its cards at the board sizes", async (layout, expected) => {
  const el = await make(layout);
  for (const [name, rect] of Object.entries(expected)) {
    expect({ name, box: box(el, name) }).toEqual({ name, box: rect });
  }
});

test("every card has the top light, a 20px radius, no border and its tone", async () => {
  const el = await make("tall");
  const tones = [
    ["node", "var(--fp-accent-brand)"],
    ["momentums", "var(--fp-accent-secondary-brand)"],
    ["tokens", "var(--fp-ink-raised)"],
    ["plasma", "var(--fp-accent-tertiary-brand)"],
  ];
  for (const [name, fill] of tones) {
    const style = getComputedStyle(cardOf(el, name!));
    expect(style.backgroundColor).toBe(resolved("color", fill!));
    expect(style.borderTopLeftRadius).toBe("20px");
    expect(style.borderTopWidth).toBe("0px");
    expect(style.boxShadow).toBe(resolved("box-shadow", "var(--fp-top-light)", el));
  }
});

test("hover washes toward ink-hover without lifting, keeping the curved top light", async () => {
  const el = await make("tall");
  const raised = cardOf(el, "tokens");
  await userEvent.hover(page.elementLocator(raised));
  await settles(
    () => getComputedStyle(raised).backgroundColor,
    resolved("color", "var(--fp-ink-hover)"),
  );
  await settles(() => getComputedStyle(raised).translate, "none");
  expect(getComputedStyle(raised).boxShadow).toContain("inset");
  await userEvent.unhover(page.elementLocator(raised));
});

test.each([
  ["node", "var(--fp-accent-brand)"],
  ["momentums", "var(--fp-accent-secondary-brand)"],
  ["plasma", "var(--fp-accent-tertiary-brand)"],
])("keyboard focus on %s draws a halo in its own tone", async (name, tone) => {
  const el = await make("tall");
  const names = CARDS.tall!.map(([entry]) => entry);
  const index = names.indexOf(name);
  const before = index === 0 ? el.querySelector("button")! : cardOf(el, names[index - 1]!);
  before.focus();
  await userEvent.keyboard("[Tab]");
  expect(document.activeElement).toBe(cardOf(el, name));
  const halo = resolved("color", `color-mix(in srgb, ${tone} 35%, transparent)`);
  await expect.poll(() => getComputedStyle(cardOf(el, name)).boxShadow).toContain(`${halo} 0px`);
});

test("a narrow menu keeps the large cards full width and pairs the small ones", async () => {
  const el = await make("mosaic", 600);
  const [node, accelerator, staking, plasma] = ["node", "accelerator", "staking", "plasma"].map(
    (name) => box(el, name),
  );
  expect(node![2]).toBe(576);
  expect(plasma![2]).toBe(576);
  expect(accelerator![1]).toBe(staking![1]);
  expect(accelerator![2]).toBe(staking![2]);
  expect(panel(el).scrollWidth).toBeLessThanOrEqual(panel(el).clientWidth);
});

test.each(["tall", "hero", "mosaic"])(
  "a narrow %s menu keeps each drawing above the card text",
  async (layout) => {
    const el = await make(layout, 320);
    for (const [name] of CARDS[layout]!) {
      const host = cardOf(el, name);
      host.insertAdjacentHTML(
        "afterbegin",
        '<svg data-art viewBox="0 0 280 300" preserveAspectRatio="xMidYMin meet"></svg>',
      );
      const art = host.querySelector("svg")!.getBoundingClientRect();
      const title = host.querySelector("strong")!.getBoundingClientRect();
      expect(art.height).toBeGreaterThan(0);
      expect(art.bottom).toBeLessThanOrEqual(title.top);
    }
  },
);

test("an inline panel grows with its content instead of scrolling", async () => {
  const el = await make("tall", 320);
  expect(panel(el).scrollHeight).toBeLessThanOrEqual(panel(el).clientHeight);
});

test("reduced motion drops the lift", async () => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  const el = await make("tall");
  const raised = cardOf(el, "tokens");
  await userEvent.hover(page.elementLocator(raised));
  await tick();
  expect(getComputedStyle(raised).translate).toBe("none");
  expect(getComputedStyle(raised).transitionProperty).toBe("none");
});

test("changing the layout rearranges the same nodes", async () => {
  const el = await make("tall");
  const node = cardOf(el, "node");
  el.layout = "mosaic";
  await tick();
  expect(cardOf(el, "node")).toBe(node);
  expect(el.getAttribute("layout")).toBe("mosaic");
  expect(el.querySelectorAll('[data-fp-part="stage"]')).toHaveLength(1);
});
