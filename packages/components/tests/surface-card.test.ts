import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { resolved, settles } from "./styles.ts";

import { FpCard } from "../src/components/card.ts";
import { FpSurface } from "../src/components/surface.ts";
FpSurface.define();
FpCard.define();

function makeSurface(orbit?: string): FpSurface {
  const el = document.createElement("fp-surface") as FpSurface;
  if (orbit) el.setAttribute("orbit", orbit);
  el.innerHTML = "<p>Altitude content</p>";
  document.body.appendChild(el);
  return el;
}

function makeCard(markup: string, attrs: Record<string, string> = {}): FpCard {
  const el = document.createElement("fp-card") as FpCard;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.innerHTML = markup;
  document.body.appendChild(el);
  return el;
}

function borderless(el: Element): void {
  const style = getComputedStyle(el);
  expect([
    style.borderTopWidth,
    style.borderRightWidth,
    style.borderBottomWidth,
    style.borderLeftWidth,
  ]).toEqual(["0px", "0px", "0px", "0px"]);
  expect(style.backdropFilter).toBe("none");
}

const fill = (token: string) => resolved("background-color", `var(${token})`);

test("surface: light DOM, children preserved, no injected style", () => {
  const el = makeSurface();
  expect(el.shadowRoot).toBeNull();
  expect(el.children).toHaveLength(1);
  expect(el.querySelector("p")!.textContent).toBe("Altitude content");
  expect(el.querySelector("style")).toBeNull();
});

test("surface: every orbit is a borderless fill of its elevation", () => {
  for (const orbit of ["-1", "0", "1", "2", "3"]) {
    const el = makeSurface(orbit);
    borderless(el);
    expect(getComputedStyle(el).backgroundColor, `orbit ${orbit}`).toBe(
      fill(`--fp-orbit-${orbit}`),
    );
  }
});

test("surface: ink fill takes the top light and dark text tokens", async () => {
  const el = makeSurface();
  el.surface = "ink";
  await el.updateComplete;
  borderless(el);
  const style = getComputedStyle(el);
  expect(style.backgroundColor).toBe(fill("--fp-ink"));
  expect(style.boxShadow).toContain("inset");
  expect(style.colorScheme).toBe("dark");
});

test("surface: radius steps follow the squircle tokens", async () => {
  const el = makeSurface();
  for (const radius of ["s", "m", "l", "xl"] as const) {
    el.radius = radius;
    await el.updateComplete;
    expect(getComputedStyle(el).borderTopLeftRadius, radius).toBe(
      resolved("border-top-left-radius", `var(--fp-radius-${radius})`),
    );
  }
});

test("card: media, header, body and actions stack with media first and actions last", () => {
  const el = makeCard(
    "<div slot='header'>H</div><p>Body</p><div slot='actions'>A</div><div slot='media'>M</div>",
  );
  const top = (selector: string) => el.querySelector(selector)!.getBoundingClientRect().top;
  expect(getComputedStyle(el).flexDirection).toBe("column");
  expect(top("[slot='media']")).toBeLessThan(top("[slot='header']"));
  expect(top("[slot='header']")).toBeLessThan(top("p"));
  expect(top("p")).toBeLessThan(top("[slot='actions']"));
});

test("card: media region bleeds to the card edges", () => {
  const el = makeCard("<div slot='media'>M</div><p>B</p>");
  const media = getComputedStyle(el.querySelector("[slot='media']")!);
  const padding = parseFloat(getComputedStyle(el).paddingTop);
  expect(padding).toBeGreaterThan(0);
  expect(parseFloat(media.marginLeft)).toBeCloseTo(-padding);
  expect(parseFloat(media.marginTop)).toBeCloseTo(-padding);
});

test("card: interactive card makes its one link the hit area with a focus halo", async () => {
  const el = makeCard("<p>Copy</p><a href='#open'>Open</a>", { interactive: "" });
  const link = el.querySelector("a")!;
  expect(getComputedStyle(link, "::after").position).toBe("absolute");
  const resting = getComputedStyle(el).boxShadow;
  await userEvent.tab();
  while (document.activeElement !== link && document.activeElement !== document.body) {
    await userEvent.tab();
  }
  expect(document.activeElement).toBe(link);
  await settles(() => String(getComputedStyle(el).boxShadow !== resting), "true");
  expect(getComputedStyle(el).outlineWidth).toBe("2px");
});

test("card: interactive card washes on hover without lifting", async () => {
  const el = makeCard("<a href='#open'>Open</a>", { interactive: "" });
  await userEvent.hover(el);
  await settles(() => getComputedStyle(el).backgroundColor, fill("--fp-ink-hover"));
  expect(getComputedStyle(el).translate).toBe("none");
});

test("card: borderless ink by default, orbit on request", async () => {
  const el = makeCard("<p>B</p>");
  borderless(el);
  expect(el.getAttribute("surface")).toBe("ink");
  expect(getComputedStyle(el).backgroundColor).toBe(fill("--fp-ink"));
  expect(getComputedStyle(el).borderTopLeftRadius).toBe(
    resolved("border-top-left-radius", "var(--fp-radius-xl)"),
  );
  el.surface = "orbit";
  await el.updateComplete;
  borderless(el);
  expect(getComputedStyle(el).backgroundColor).toBe(fill("--fp-orbit-1"));
});

test("card: selected rings the card and marks its header", async () => {
  const el = makeCard("<div slot='header'>H</div><p>B</p>");
  const header = el.querySelector("[slot='header']")!;
  const resting = getComputedStyle(el).boxShadow;
  el.selected = true;
  await el.updateComplete;
  borderless(el);
  expect(getComputedStyle(el).boxShadow).not.toBe(resting);
  expect(getComputedStyle(header, "::after").content).toContain("Selected");
});

test("card: loading swaps the content for bones and restores it", async () => {
  const el = makeCard("<div slot='header'>H</div><p>B</p>");
  el.loading = true;
  await el.updateComplete;
  expect(el.getAttribute("aria-busy")).toBe("true");
  expect(el.querySelectorAll(".bones i")).toHaveLength(4);
  expect(getComputedStyle(el.querySelector("p")!).display).toBe("none");
  el.loading = false;
  await el.updateComplete;
  expect(el.querySelector(".bones")).toBeNull();
  expect(el.hasAttribute("aria-busy")).toBe(false);
  expect(getComputedStyle(el.querySelector("p")!).display).not.toBe("none");
});
