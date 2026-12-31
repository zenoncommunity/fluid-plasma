import { beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { FpAvatarGroup } from "../src/components/avatar-group.ts";
import { FpAvatar } from "../src/components/avatar.ts";
import { FpBanner } from "../src/components/banner.ts";
import { FpCode } from "../src/components/code.ts";
import { FpEmpty } from "../src/components/empty.ts";
import { FpMarkdown } from "../src/components/markdown.ts";
import { FpMeter } from "../src/components/meter.ts";
import { FpOverflowList } from "../src/components/overflow-list.ts";
import { FpProgressSteps, FpStep } from "../src/components/progress-steps.ts";
import { createStreamingText } from "../src/runtime/streaming-text.ts";
import { reducedMotion, tick } from "./styles.ts";

FpAvatar.define();
FpAvatarGroup.define();
FpBanner.define();
FpCode.define();
FpEmpty.define();
FpMarkdown.define();
FpMeter.define();
FpOverflowList.define();
FpStep.define();
FpProgressSteps.define();

beforeEach(async () => {
  await reducedMotion("no-preference");
});

async function mount<T extends Element>(markup: string): Promise<T> {
  document.body.innerHTML = markup;
  await tick();
  return document.body.firstElementChild as T;
}

const part = (el: Element, name: string): HTMLElement =>
  el.querySelector<HTMLElement>(`[data-fp-part="${name}"]`)!;

const frame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve));

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function sample<T>(frames: number, read: () => T): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < frames; i++) {
    await frame();
    out.push(read());
  }
  return out;
}

function seek(animation: Animation, ms: number): void {
  animation.pause();
  animation.currentTime = ms;
}

const STEPS = ["One", "Two", "Three", "Four"]
  .map((name) => `<fp-step label="${name}" description="About ${name}"></fp-step>`)
  .join("");

function extent(el: Element): [number, number] {
  const d = el.querySelector('[data-fp-part="liquid"] path')!.getAttribute("d")!;
  const [, x0, x1] = /^M([\d.]+) [\d.]+L([\d.]+) /.exec(d)!;
  const r = Number(/A([\d.]+) /.exec(d)![1]);
  return [Number(x0) - r, Number(x1) + r];
}

for (const dir of ["ltr", "rtl"] as const) {
  test(`the step marker stretches and travels through intermediate shapes, ${dir}`, async () => {
    const wrap = await mount<HTMLElement>(
      `<div dir="${dir}" style="width:800px"><fp-progress-steps current="0">${STEPS}</fp-progress-steps></div>`,
    );
    const el = wrap.querySelector<FpProgressSteps>("fp-progress-steps")!;
    await expect.poll(() => el.querySelector('[data-fp-part="liquid"] path')).toBeTruthy();
    await wait(100);
    const [left, right] = extent(el);
    el.current = 1;
    const shapes = await sample(90, () => extent(el));
    const [endLeft, endRight] = shapes.at(-1)!;
    const travel = endLeft - left;
    expect(Math.sign(travel)).toBe(dir === "ltr" ? 1 : -1);
    const between = shapes.filter(([x]) => Math.abs(x - left) > 2 && Math.abs(x - endLeft) > 2);
    expect(between.length).toBeGreaterThan(4);
    const widest = Math.max(...shapes.map(([a, b]) => b - a));
    expect(widest).toBeGreaterThan((right - left) * 1.3);
    expect(endRight - endLeft).toBeCloseTo(right - left, 0);
  });
}

test("one change of current builds each step once", async () => {
  const el = await mount<FpProgressSteps>(
    `<fp-progress-steps current="0">${STEPS}</fp-progress-steps>`,
  );
  await wait(100);
  const spy = vi.spyOn(FpStep.prototype, "syncFromParent");
  el.current = 1;
  await wait(100);
  expect(spy).toHaveBeenCalledTimes(4);
  spy.mockRestore();
});

test("the end slot comes back and the summary keeps its spinner", async () => {
  for (const layout of ["separated", "on-track"]) {
    const wrap = await mount<HTMLElement>(
      `<div style="width:700px"><fp-progress-steps current="1" interactive layout="${layout}">
        <fp-step label="One"></fp-step><fp-step label="Two"><span slot="end">OK</span></fp-step>
        <fp-step label="Three"></fp-step><fp-step label="Four"></fp-step>
      </fp-progress-steps></div>`,
    );
    const el = wrap.querySelector<FpProgressSteps>("fp-progress-steps")!;
    const second = el.querySelectorAll("fp-step")[1]!;
    wrap.style.width = "300px";
    await expect.poll(() => el.hasAttribute("data-compact")).toBe(true);
    await tick();
    const spinner = el.querySelector('[data-fp-part="summary"] fp-spinner');
    wrap.style.width = "340px";
    await wait(80);
    expect(el.querySelector('[data-fp-part="summary"] fp-spinner')).toBe(spinner);
    wrap.style.width = "700px";
    await expect.poll(() => el.hasAttribute("data-compact")).toBe(false);
    await tick();
    expect(part(second, "end")?.textContent).toBe("OK");
  }
});

test("past the end the compact summary names no step and goes back to the last", async () => {
  const wrap = await mount<HTMLElement>(
    `<div style="width:300px"><fp-progress-steps current="4" interactive>${STEPS}</fp-progress-steps></div>`,
  );
  const el = wrap.querySelector<FpProgressSteps>("fp-progress-steps")!;
  await expect.poll(() => el.hasAttribute("data-compact")).toBe(true);
  await tick();
  expect(el.querySelector('[data-fp-part="summary-label"]')).toBeNull();
  expect((part(el, "next") as HTMLButtonElement).disabled).toBe(true);
  (part(el, "prev") as HTMLButtonElement).click();
  await tick();
  expect(el.current).toBe(3);
});

test("step buttons are described, states are quiet and compact controls leave the list", async () => {
  const wrap = await mount<HTMLElement>(
    `<div style="width:700px"><fp-progress-steps current="1" interactive>${STEPS}</fp-progress-steps></div>`,
  );
  const el = wrap.querySelector<FpProgressSteps>("fp-progress-steps")!;
  const steps = [...el.querySelectorAll("fp-step")];
  const trigger = part(steps[1]!, "trigger");
  const described = document.getElementById(trigger.getAttribute("aria-describedby")!);
  expect(described?.textContent).toBe("About Two");
  expect(part(steps[0]!, "spoken")?.textContent).toBe(", done");
  expect(part(steps[1]!, "spoken")).toBeNull();
  expect(part(steps[2]!, "spoken")).toBeNull();
  expect(el.getAttribute("role")).toBe("list");
  wrap.style.width = "300px";
  await expect.poll(() => el.getAttribute("role")).toBe("group");
  const list = el.querySelector('[data-fp-part="list"]')!;
  expect(list.getAttribute("aria-owns")).toBe(steps.map((step) => step.id).join(" "));
  expect(list.querySelector("button")).toBeNull();
  wrap.style.width = "700px";
  await expect.poll(() => el.getAttribute("role")).toBe("list");
  expect(el.querySelector('[data-fp-part="list"]')).toBeNull();
});

test("the marker returns after a reconnect and after on-track", async () => {
  const el = await mount<FpProgressSteps>(
    `<fp-progress-steps current="1">${STEPS}</fp-progress-steps>`,
  );
  const liquid = (): Element | null => el.querySelector('[data-fp-part="liquid"]');
  await expect.poll(liquid).toBeTruthy();
  el.remove();
  expect(el.hasAttribute("data-liquid")).toBe(false);
  document.body.append(el);
  await expect.poll(liquid).toBeTruthy();
  el.layout = "on-track";
  await expect.poll(liquid).toBeNull();
  el.layout = "separated";
  await expect.poll(liquid).toBeTruthy();
});

function fillEdge(canvas: HTMLCanvasElement): number {
  const ctx = canvas.getContext("2d")!;
  const row = ctx.getImageData(0, Math.floor(canvas.height / 2), canvas.width, 1).data;
  for (let x = canvas.width - 1; x >= 0; x--) {
    const [r, g, b, a] = [row[x * 4]!, row[x * 4 + 1]!, row[x * 4 + 2]!, row[x * 4 + 3]!];
    if (a > 200 && Math.max(r, g, b) - Math.min(r, g, b) > 60) return x / canvas.width;
  }
  return 0;
}

test("the meter fill travels across states on one canvas, then stops drawing", async () => {
  const el = await mount<FpMeter>('<fp-meter label="Plasma" value="8"></fp-meter>');
  const canvas = el.querySelector("canvas")!;
  await wait(100);
  const draw = vi.spyOn(CanvasRenderingContext2D.prototype, "drawImage");
  const draws = (): number =>
    draw.mock.contexts.filter((ctx) => (ctx as CanvasRenderingContext2D).canvas === canvas).length;
  await wait(400);
  expect(draws()).toBe(0);

  el.value = 100;
  const edges = await sample(120, () => fillEdge(canvas));
  expect(el.querySelector("canvas")).toBe(canvas);
  expect(edges.filter((x) => x > 0.2 && x < 0.9).length).toBeGreaterThan(4);
  expect(edges.at(-1)).toBeGreaterThan(0.95);

  let seen = -1;
  await expect
    .poll(
      async () => {
        const before = draws();
        await wait(300);
        seen = draws() - before;
        return seen;
      },
      { timeout: 10_000 },
    )
    .toBe(0);
  expect(draws()).toBeGreaterThan(20);

  const resting = draws();
  el.label = "Momentum weight";
  await wait(300);
  expect(draws()).toBe(resting);
  draw.mockRestore();
}, 20_000);

test("fast reveals in fewer frames than natural", async () => {
  const frames = async (speed: "natural" | "fast"): Promise<number> => {
    const text = "word ".repeat(80);
    const handle = createStreamingText({ speed, onUpdate: () => {} });
    handle.update(text, true);
    let count = 0;
    while (handle.text.length < text.length && count < 500) {
      await frame();
      count++;
    }
    handle.dispose();
    return count;
  };
  const natural = await frames("natural");
  const fast = await frames("fast");
  expect(fast).toBeLessThan(natural * 0.75);
});

test("streaming markdown keeps nodes, selection, one caret, and its place", async () => {
  const el = await mount<FpMarkdown>("<fp-markdown></fp-markdown>");
  const first = "A first paragraph to select.";
  el.speed = "natural";
  el.streaming = true;
  el.value = `${first}\n\nSecond`;
  await expect.poll(() => el.textContent).toContain("Second");
  const paragraph = el.querySelector("p")!;
  const caret = part(el, "caret");
  const range = document.createRange();
  range.setStart(paragraph.firstChild!, 2);
  range.setEnd(paragraph.firstChild!, 7);
  getSelection()!.removeAllRanges();
  getSelection()!.addRange(range);

  el.value = `${first}\n\nSecond goes on with **bold** words and more of them.`;
  await expect.poll(() => el.textContent).toContain("more of them.");
  expect(el.querySelector("p")).toBe(paragraph);
  expect(getSelection()!.toString()).toBe("first");
  expect(part(el, "caret")).toBe(caret);
  expect(el.querySelectorAll('[data-fp-part="caret"]').length).toBe(1);
  expect(el.querySelectorAll("strong").length).toBe(1);

  const shown = el.textContent!.length;
  el.remove();
  document.body.append(el);
  await tick();
  expect(el.textContent!.length).toBe(shown);
  el.streaming = false;
  await expect.poll(() => el.querySelector('[data-fp-part="caret"]')).toBeNull();
});

function clipboard(): void {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async () => {} },
  });
}

const LINES = Array.from({ length: 30 }, (_, i) => `line ${i}`).join("\n");

test("show more slides, and the copied report survives it and a text change", async () => {
  clipboard();
  const el = await mount<FpCode>(`<fp-code rows="4">${LINES}</fp-code>`);
  const box = el.querySelector<HTMLElement>(".frame")!;
  (el.querySelector(".copy") as HTMLButtonElement).click();
  await tick();
  const status = el.querySelector(".status")!;
  const canvas = el.querySelector(":scope > canvas");
  const closed = box.getBoundingClientRect().height;

  (el.querySelector(".more") as HTMLButtonElement).click();
  await expect.poll(() => box.getAnimations().length).toBe(1);
  const slide = box.getAnimations()[0]!;
  seek(slide, 40);
  const middle = box.getBoundingClientRect().height;
  slide.finish();
  const open = box.getBoundingClientRect().height;
  expect(middle).toBeGreaterThan(closed + 5);
  expect(middle).toBeLessThan(open - 5);
  expect(el.querySelector(".status")).toBe(status);
  expect(status.textContent).toBe("Copied");
  expect(el.querySelector(":scope > canvas")).toBe(canvas);

  el.text = "npm i";
  await tick();
  expect(el.querySelector(".status")).toBe(status);
  expect(status.textContent).toBe("Copied");
  expect(el.querySelector(":scope > canvas")).toBe(canvas);

  el.remove();
  expect(el.hasAttribute("data-copied")).toBe(false);
  document.body.append(el);
  await tick();
  expect(el.hasAttribute("data-copied")).toBe(false);
  expect(el.querySelector(".status")!.textContent).toBe("");
});

test("the copy icons crossfade", async () => {
  clipboard();
  const el = await mount<FpCode>("<fp-code>npm i</fp-code>");
  const check = el.querySelector<HTMLElement>('.copy fp-icon[name="check"]')!;
  expect(getComputedStyle(check).opacity).toBe("0");
  (el.querySelector(".copy") as HTMLButtonElement).click();
  await expect.poll(() => check.getAnimations().length).toBeGreaterThan(0);
  for (const fade of check.getAnimations()) seek(fade, 60);
  const middle = Number(getComputedStyle(check).opacity);
  expect(middle).toBeGreaterThan(0.05);
  expect(middle).toBeLessThan(0.95);
  for (const fade of check.getAnimations()) fade.finish();
  expect(getComputedStyle(check).opacity).toBe("1");
});

for (const dir of ["ltr", "rtl"] as const) {
  test(`hovering a face moves only the faces after it, inside the group, ${dir}`, async () => {
    const wrap = await mount<HTMLElement>(
      `<div dir="${dir}" style="margin:40px"><fp-avatar-group total="7">
        <fp-avatar label="A B"></fp-avatar><fp-avatar label="C D"></fp-avatar><fp-avatar label="E F"></fp-avatar>
      </fp-avatar-group></div>`,
    );
    const group = wrap.querySelector("fp-avatar-group")!;
    const items = [...group.children] as HTMLElement[];
    const centres = (): number[] =>
      items.map((item) => {
        const box = item.getBoundingClientRect();
        return box.left + box.width / 2;
      });
    const before = centres();
    await userEvent.hover(items[1]!);
    await wait(500);
    const moved = centres().map((x, i) => Math.round(x - before[i]!));
    const shift = dir === "ltr" ? 8 : -8;
    expect(moved).toEqual([0, 0, shift, shift]);
    expect(getComputedStyle(items[1]!).scale).toBe("1.04");
    const outer = group.getBoundingClientRect();
    const chip = items[3]!.getBoundingClientRect();
    expect(chip.left).toBeGreaterThanOrEqual(outer.left - 0.5);
    expect(chip.right).toBeLessThanOrEqual(outer.right + 0.5);
    await userEvent.unhover(items[1]!);
  });
}

test("the overflow menu lines up with its button right to left", async () => {
  const items = ["ZNN", "QSR", "Plasma", "Pillar", "Sentinel"].map((n) => `<span>${n}</span>`);
  const wrap = await mount<HTMLElement>(
    `<div dir="rtl" style="width:260px;margin-inline:auto"><fp-overflow-list max="2">${items.join("")}</fp-overflow-list></div>`,
  );
  const el = wrap.querySelector("fp-overflow-list")!;
  const more = part(el, "more");
  more.click();
  const menu = part(el, "menu");
  await expect.poll(() => menu.matches(":popover-open")).toBe(true);
  await wait(300);
  expect(menu.getBoundingClientRect().left).toBeCloseTo(more.getBoundingClientRect().left, 0);
  expect(getComputedStyle(menu).transformOrigin.startsWith("0px 0px")).toBe(true);
});

test("a linked avatar grows on hover and gives way when pressed", async () => {
  const link = await mount<HTMLElement>(
    '<a href="#avatar"><fp-avatar label="Ada"></fp-avatar></a>',
  );
  const avatar = link.querySelector("fp-avatar")!;
  const scale = (): number => new DOMMatrix(getComputedStyle(avatar).transform).a;
  const pointer = userEvent.setup();
  link.addEventListener("click", (event) => event.preventDefault());
  await pointer.hover(avatar);
  await expect.poll(scale).toBeCloseTo(1.03, 3);
  await pointer.pointer({ keys: "[MouseLeft>]", target: avatar });
  await expect.poll(scale).toBeCloseTo(0.97, 3);
  await pointer.pointer({ keys: "[/MouseLeft]" });
});

for (const layout of ["grid", "flex;flex-direction:column"]) {
  test(`a dismissed banner folds and grows back without moving its words, ${layout}`, async () => {
    const wrap = await mount<HTMLElement>(
      `<div style="display:${layout};gap:12px;width:500px">
      <fp-banner heading="Plasma is low" description="Fuse QSR." dismissible></fp-banner>
      <p>Below</p></div>`,
    );
    const banner = wrap.querySelector<FpBanner>("fp-banner")!;
    const words = part(banner, "heading");
    const below = wrap.querySelector("p")!;
    const at = (): string => JSON.stringify(words.getBoundingClientRect());
    const home = at();
    const low = below.getBoundingClientRect().top;
    const high =
      wrap.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(below).marginTop);

    const through = (): number[] => {
      const running = document.getAnimations().filter((animation) => {
        const target = (animation.effect as KeyframeEffect).target;
        return target === banner || target === below;
      });
      const tops = [0, 30, 60, 100, 160, 299].map((ms) => {
        for (const animation of running) seek(animation, ms);
        expect(at()).toBe(home);
        return below.getBoundingClientRect().top;
      });
      for (const animation of running) animation.finish();
      return tops;
    };

    part(banner, "close").click();
    expect(banner.hidden).toBe(true);
    const folding = through();
    expect(folding[0]).toBeCloseTo(low, 0);
    expect(folding).toEqual([...folding].sort((x, y) => y - x));
    expect(folding.filter((top) => top > high + 2 && top < low - 2).length).toBeGreaterThan(1);
    expect(folding.at(-1)).toBeCloseTo(high, 0);
    expect(banner.getClientRects().length).toBe(0);

    banner.hidden = false;
    await tick();
    const growing = through();
    expect(growing[0]).toBeCloseTo(high, 0);
    expect(growing.at(-1)).toBeCloseTo(low, 0);
    expect(at()).toBe(home);

    await reducedMotion("reduce");
    banner.dismiss();
    expect(banner.getAnimations().length).toBe(0);
    expect(banner.getClientRects().length).toBe(0);
  });
}

for (const layout of ["grid", "flex;flex-direction:column"]) {
  test(`an interrupted banner fold carries on from where it was, ${layout}`, async () => {
    const wrap = await mount<HTMLElement>(
      `<div style="display:${layout};gap:24px;width:500px">
      <fp-banner heading="Plasma is low" dismissible></fp-banner><p>Below</p></div>`,
    );
    const banner = wrap.querySelector<FpBanner>("fp-banner")!;
    const below = wrap.querySelector("p")!;
    const top = (): number => below.getBoundingClientRect().top;
    const running = (): Animation[] =>
      document.getAnimations().filter((animation) => {
        const target = (animation.effect as KeyframeEffect).target;
        return target === banner || target === below;
      });
    const turns = [
      () => banner.dismiss(),
      () => (banner.hidden = false),
      () => banner.dismiss(),
      () => (banner.hidden = false),
    ];
    for (const turn of turns) {
      const before = top();
      turn();
      await Promise.resolve();
      for (const animation of running()) seek(animation, 0);
      expect(top()).toBeCloseTo(before, 0);
      for (const animation of running()) seek(animation, 40);
    }
  });
}

test("the empty state grows in one part after another, and not under reduced motion", async () => {
  const markup = '<fp-empty heading="Nothing yet" description="Receive ZNN."></fp-empty>';
  let el = await mount<FpEmpty>(markup);
  const scale = (name: string): number => {
    const value = getComputedStyle(part(el, name)).scale;
    return value === "none" ? 1 : Number(value);
  };
  el.remove();
  document.body.append(el);
  const all = (): Animation[] => el.getAnimations({ subtree: true });
  for (const grow of all()) seek(grow, 100);
  expect(scale("glyph")).toBeGreaterThan(0.7);
  expect(scale("heading")).toBeCloseTo(0.6, 2);
  expect(scale("description")).toBeCloseTo(0.6, 2);
  for (const grow of all()) grow.finish();
  expect(scale("description")).toBe(1);
  await reducedMotion("reduce");
  el = await mount<FpEmpty>(markup);
  expect(part(el, "glyph").getAnimations().length).toBe(0);
});
