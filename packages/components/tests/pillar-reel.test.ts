import { afterEach, beforeEach, expect, test } from "vitest";

import { moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpPillarReel } from "../src/components/pillar-reel.ts";
FpPillarReel.define();

const PILLARS = ["Anvil", "Beacon", "Cinder", "Dune", "Ember", "Flux", "Glade"].map((name, i) => ({
  name,
  weight: 243040 - i,
  epoch: "162/166",
  rank: i + 1,
}));

async function make(set: Partial<FpPillarReel> = {}): Promise<FpPillarReel> {
  const el = document.createElement("fp-pillar-reel") as FpPillarReel;
  Object.assign(el, { pillars: PILLARS, current: 4 }, set);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const current = (el: FpPillarReel) =>
  el.querySelector('[aria-current="true"] [data-fp-part="plate"] > [data-fp-part="name"]')
    ?.textContent;
const list = (el: FpPillarReel) => el.querySelector('[data-fp-part="cards"]')!;

beforeEach(moving);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("lands on the current pillar with its data", async () => {
  const el = await make({ remaining: "4" });
  expect(el.getAttribute("role")).toBe("group");
  expect(el.getAttribute("aria-label")).toBe("Pillar reel");
  expect(el.dataset.state).toBe("landed");
  expect(el.animating).toBe(false);
  expect(current(el)).toBe("Ember");
  const card = el.querySelector('[aria-current="true"]')!;
  expect(card.querySelector('[data-fp-part="rank"]')!.textContent).toBe("#5");
  expect(card.querySelector('[data-fp-part="weight"]')!.textContent).toContain("243,036");
  expect(card.querySelector("fp-zts")!.getAttribute("aria-label")).toBe("ZNN");
  expect(card.querySelector('[data-fp-part="ring"]')!.getAttribute("aria-label")).toBe(
    "4 seconds left",
  );
  el.remaining = "";
  await el.updateComplete;
  expect(card.querySelector('[data-fp-part="ring"]')).toBeNull();
});

test("takes pillars as a JSON attribute", async () => {
  const el = document.createElement("fp-pillar-reel") as FpPillarReel;
  el.setAttribute("pillars", JSON.stringify(PILLARS));
  el.setAttribute("current", "1");
  document.body.appendChild(el);
  await el.updateComplete;
  expect(current(el)).toBe("Beacon");
});

test("rolls, then lands on the new current pillar", async () => {
  const el = await make();
  el.rolling = true;
  await el.updateComplete;
  expect(el.dataset.state).toBe("rolling");
  expect(el.animating).toBe(true);
  expect(el.getAttribute("aria-busy")).toBe("true");
  expect(list(el).getAttribute("aria-hidden")).toBe("true");
  expect(el.querySelector("[aria-current]")).toBeNull();
  el.current = 1;
  el.rolling = false;
  await el.updateComplete;
  await until(() => el.dataset.state === "landed");
  expect(el.animating).toBe(false);
  expect(el.hasAttribute("aria-busy")).toBe(false);
  expect(list(el).hasAttribute("aria-hidden")).toBe(false);
  expect(current(el)).toBe("Beacon");
});

test("steps to the next pillar while landed", async () => {
  const el = await make();
  el.current = 5;
  await el.updateComplete;
  expect(el.dataset.state).toBe("moving");
  expect(list(el).getAttribute("aria-hidden")).toBe("true");
  await until(() => el.dataset.state === "landed");
  expect(list(el).hasAttribute("aria-hidden")).toBe(false);
  expect(current(el)).toBe("Flux");
});

test("pauses while off screen", async () => {
  const el = await make({ rolling: true });
  el.style.position = "fixed";
  el.style.insetBlockStart = "-1000px";
  await until(() => !el.animating);
  el.style.insetBlockStart = "0";
  await until(() => el.animating);
});

test("disposes the loop on disconnect and starts again on reconnect", async () => {
  const el = await make({ rolling: true });
  expect(el.animating).toBe(true);
  el.remove();
  expect(el.animating).toBe(false);
  document.body.append(el);
  await el.updateComplete;
  expect(el.animating).toBe(true);
  expect(el.querySelectorAll('[data-fp-part="cards"]')).toHaveLength(1);
});

test("holds still and lands at once under reduced motion", async () => {
  await still();
  const el = await make({ rolling: true });
  expect(el.animating).toBe(false);
  const shot = () => list(el).innerHTML;
  const before = shot();
  await tick();
  expect(shot()).toBe(before);
  el.current = 2;
  el.rolling = false;
  await el.updateComplete;
  expect(el.dataset.state).toBe("landed");
  expect(current(el)).toBe("Cinder");
  expect(el.animating).toBe(false);
});

test("without pillars it shows no cards", async () => {
  const el = await make({ pillars: [] });
  expect(el.querySelector('[data-fp-part="cards"]')).toBeNull();
  expect(el.getAttribute("aria-label")).toBe("Pillar reel");
  el.pillars = PILLARS;
  await el.updateComplete;
  expect(current(el)).toBe("Ember");
});

const choosing = (el: FpPillarReel) => el.querySelector<HTMLElement>('[data-fp-part="choosing"]');
const cards = (el: FpPillarReel) => [...el.querySelectorAll<HTMLElement>('[data-fp-part="card"]')];
const exposed = (el: FpPillarReel) =>
  cards(el)
    .filter((card) => !card.closest('[aria-hidden="true"]'))
    .filter((card) => getComputedStyle(card).visibility === "visible")
    .map((card) => {
      const part = card.dataset.role === "main" ? "plate" : "side";
      return card.querySelector(`[data-fp-part="${part}"] > [data-fp-part="name"]`)!.textContent;
    });
const whens = (el: FpPillarReel) =>
  cards(el)
    .filter((card) => card.dataset.role === "side" && !card.hasAttribute("aria-hidden"))
    .map((card) => card.querySelector('[data-fp-part="when"]')!.textContent)
    .sort();
const geometry = (el: FpPillarReel) =>
  cards(el).map((card) => {
    const { x, y, width, height } = card.getBoundingClientRect();
    return [card.dataset.role, ...[x, y, width, height].map((value) => Math.round(value))];
  });
const pointers = (el: FpPillarReel) => el.querySelectorAll(":scope > svg");
const frames = async (count: number) => {
  for (let i = 0; i < count; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
};

test("says it is choosing while rolling, in view only under reduced motion", async () => {
  const el = await make({ rolling: true });
  expect(choosing(el)!.textContent).toBe("Choosing the next pillar");
  expect(choosing(el)!.closest('[aria-hidden="true"]')).toBeNull();
  expect(choosing(el)!.getBoundingClientRect().width).toBeLessThanOrEqual(1);
  await still();
  await until(() => choosing(el)!.getBoundingClientRect().width > 100);
  expect(getComputedStyle(choosing(el)!).visibility).toBe("visible");
  expect(exposed(el)).toEqual([]);
  el.rolling = false;
  await el.updateComplete;
  expect(choosing(el)).toBeNull();
  expect(current(el)).toBe("Ember");
});

test("side cards name an order, and a time only when the seconds are known", async () => {
  const el = await make();
  expect(whens(el)).toEqual(["Next", "Previous"]);
  el.remaining = "4";
  await el.updateComplete;
  expect(whens(el)).toEqual(["6s ago", "in 4s"]);
});

test("each visible pillar is exposed once", async () => {
  const el = await make({ pillars: PILLARS.slice(0, 1), current: 0 });
  expect(exposed(el)).toEqual(["Anvil"]);
  el.pillars = PILLARS.slice(0, 2);
  await el.updateComplete;
  expect(exposed(el).sort()).toEqual(["Anvil", "Beacon"]);
  el.pillars = PILLARS;
  el.current = 4;
  await el.updateComplete;
  await until(() => el.dataset.state === "landed");
  expect(exposed(el).sort()).toEqual(["Dune", "Ember", "Flux"]);
});

test("appending a pillar after wrapping keeps the current producer", async () => {
  const el = await make({ pillars: PILLARS, current: 6 });
  expect(current(el)).toBe("Glade");
  el.current = 0;
  await el.updateComplete;
  await until(() => el.dataset.state === "landed");
  expect(current(el)).toBe("Anvil");
  el.pillars = [...PILLARS, { name: "Harbor", weight: 210000, epoch: "99.1%", rank: 8 }];
  await el.updateComplete;
  expect(current(el)).toBe("Anvil");
});

test("landing starts from where the roll stopped, also when current changes on the way", async () => {
  const el = await make({ rolling: true });
  await frames(5);
  el.current = 1;
  el.rolling = false;
  let before = geometry(el);
  await el.updateComplete;
  expect(geometry(el)).toEqual(before);
  await frames(3);
  before = geometry(el);
  el.current = 6;
  await el.updateComplete;
  expect(el.dataset.state).toBe("rolling");
  expect(geometry(el)).toEqual(before);
  await until(() => el.dataset.state === "landed", 300);
  expect(current(el)).toBe("Glade");
});

test.each(["rolling", "moving"])("emptying while %s leaves nothing behind", async (state) => {
  const el = await make(state === "rolling" ? { rolling: true } : {});
  if (state === "moving") el.current = 5;
  await el.updateComplete;
  await frames(3);
  el.pillars = [];
  await el.updateComplete;
  expect(pointers(el)).toHaveLength(0);
  expect(el.children).toHaveLength(0);
  expect(el.dataset.state).toBe("empty");
  expect(el.hasAttribute("aria-busy")).toBe(false);
  await until(() => !el.animating);
  el.rolling = false;
  el.current = 2;
  el.pillars = PILLARS;
  await el.updateComplete;
  expect(el.dataset.state).toBe("landed");
  expect(current(el)).toBe("Cinder");
  expect(pointers(el)).toHaveLength(2);
});

test("a rolling frame writes only styles", async () => {
  const el = await make({ rolling: true });
  await frames(2);
  const changes: MutationRecord[] = [];
  const watch = new MutationObserver((records) =>
    changes.push(...records.filter((record) => record.attributeName !== "style")),
  );
  watch.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
  await frames(20);
  watch.disconnect();
  expect(
    changes.map(
      (r) => `${r.type} ${r.attributeName} ${(r.target as Element).getAttribute?.("data-fp-part")}`,
    ),
  ).toEqual([]);
});

const main = (el: FpPillarReel) => cards(el)[3]!;
const centre = (el: Element) => {
  const { x, width } = el.getBoundingClientRect();
  return x + width / 2;
};
const fromCentre = (el: FpPillarReel) => centre(main(el)) - centre(el);
const trace = async (el: FpPillarReel) => {
  const seen: number[] = [];
  for (let i = 0; i < 600 && el.dataset.state !== "landed"; i++) {
    await frames(1);
    seen.push(fromCentre(el));
  }
  return seen;
};

test("a step overshoots the centre once, then settles on it", async () => {
  const el = await make();
  el.current = 5;
  await el.updateComplete;
  const seen = (await trace(el)).filter((offset) => Math.abs(offset) < 60);
  expect(Math.min(...seen)).toBeLessThan(-10);
  expect(Math.abs(seen.at(-1)!)).toBeLessThan(1);
});

test("pulls back before it spins up", async () => {
  const el = await make();
  const start = fromCentre(el);
  el.rolling = true;
  await el.updateComplete;
  await frames(4);
  expect(fromCentre(el)).toBeLessThan(start);
});

test("cards move by transform and opacity, never by size or position", async () => {
  const el = await make();
  const boxes = () =>
    cards(el).map((card) => [card.offsetLeft, card.offsetTop, card.offsetWidth, card.offsetHeight]);
  const landed = boxes();
  el.rolling = true;
  await el.updateComplete;
  await frames(10);
  expect(boxes()).toEqual(landed);
  el.rolling = false;
  await el.updateComplete;
  await until(() => el.dataset.state === "landed", 300);
  expect(boxes()).toEqual(landed);
});

test("the landed card keeps its drawn size", async () => {
  const el = await make();
  const box = (card: Element) => {
    const { width, height } = card.getBoundingClientRect();
    return [Math.round(width), Math.round(height)];
  };
  expect(box(main(el))).toEqual([220, 300]);
  expect(box(cards(el)[4]!)).toEqual([84, 216]);
  expect(box(main(el).querySelector('[data-fp-part="plate"]')!)).toEqual([200, 114]);
});

test("a settled reel keeps no layer hints and no blur", async () => {
  const el = await make({ rolling: true });
  const smear = () => main(el).querySelector<HTMLElement>('[data-fp-part="smear"]')!;
  await frames(40);
  expect(getComputedStyle(main(el)).willChange).toBe("transform, opacity");
  expect(Number(smear().style.opacity)).toBeGreaterThan(0.5);
  el.rolling = false;
  await el.updateComplete;
  await until(() => el.dataset.state === "landed", 300);
  expect(getComputedStyle(main(el)).willChange).toBe("auto");
  expect(smear().style.opacity).toBe("0");
  expect(el.animating).toBe(false);
});
