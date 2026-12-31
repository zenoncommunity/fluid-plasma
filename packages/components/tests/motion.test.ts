import { afterEach, beforeEach, expect, test, vi, type MockInstance } from "vitest";
import { cdp, userEvent } from "vitest/browser";

import "./styles.ts";

import {
  createLiquidDropsHost,
  getMotionSpeed,
  mountBlobSpinner,
  mountCardStack,
  mountDropPopover,
  mountLiquidButton,
  mountLiquidChips,
  mountLiquidInputGroup,
  mountLiquidOutline,
  mountLiquidProgress,
  readTokenRgb,
  squirclePath,
  type BlobSpinnerVariant,
} from "../src/runtime/index.ts";

const POLL = { timeout: 8000, interval: 30 };
const disposers: (() => void)[] = [];
let consoleSpies: MockInstance[] = [];
let pageErrors: string[] = [];
const onPageError = (event: ErrorEvent): void => {
  pageErrors.push(event.message);
};

beforeEach(() => {
  consoleSpies = [vi.spyOn(console, "error"), vi.spyOn(console, "warn")];
  pageErrors = [];
  window.addEventListener("error", onPageError);
  document.documentElement.setAttribute("data-fp-speed", "4");
});

afterEach(async () => {
  for (const dispose of disposers.splice(0)) dispose();
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-fp-speed");
  await setReducedMotion("no-preference");
  window.removeEventListener("error", onPageError);
  for (const spy of consoleSpies) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  }
  expect(pageErrors).toEqual([]);
});

async function setReducedMotion(value: "reduce" | "no-preference"): Promise<void> {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value }],
  });
}

function track<T extends { dispose(): void }>(handle: T): T {
  disposers.push(() => handle.dispose());
  return handle;
}

function html(markup: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = markup;
  document.body.appendChild(host);
  return host.firstElementChild as HTMLElement;
}

function frames(count = 3): Promise<void> {
  return new Promise((resolve) => {
    const next = (left: number): void => {
      if (left === 0) resolve();
      else requestAnimationFrame(() => next(left - 1));
    };
    next(count);
  });
}

function pixels(canvas: HTMLCanvasElement): Uint8ClampedArray {
  return canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
}

function paintedCount(canvas: HTMLCanvasElement): number {
  const data = pixels(canvas);
  let count = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 200) count++;
  return count;
}

function countWhere(
  canvas: HTMLCanvasElement,
  match: (r: number, g: number, b: number) => boolean,
): number {
  const data = pixels(canvas);
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 200 && match(data[i], data[i + 1], data[i + 2])) count++;
  }
  return count;
}

function pixel(canvas: HTMLCanvasElement, x: number, y: number): number[] {
  const dpr = canvas.width / canvas.clientWidth;
  const data = canvas
    .getContext("2d")!
    .getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data;
  return [...data];
}

const isZen = (r: number, g: number, b: number): boolean => g > 180 && r < 180 && b < 140;
const isQuasar = (r: number, g: number, b: number): boolean => b > 200 && r < 140 && g < 200;

function withoutWebgl(): () => void {
  const original = HTMLCanvasElement.prototype.getContext;
  const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
    id: string,
    options?: unknown,
  ) {
    return id === "webgl2" ? null : original.call(this, id, options);
  } as typeof HTMLCanvasElement.prototype.getContext);
  return () => spy.mockRestore();
}

test("motion env: speed multiplier and token colours in both modes", () => {
  expect(getMotionSpeed()).toBe(4);
  document.documentElement.setAttribute("data-fp-speed", "nope");
  expect(getMotionSpeed()).toBe(1);
  const light = html('<div data-mode="light"></div>');
  const dark = html('<div data-mode="dark"></div>');
  const zen = readTokenRgb("--fp-accent-brand", light).map((v) => Math.round(v * 255));
  expect(zen).toEqual([115, 235, 72]);
  expect(readTokenRgb("--fp-focus-ring", light)).not.toEqual(readTokenRgb("--fp-focus-ring", dark));
});

for (const variant of ["droplet", "moon", "pair"] as BlobSpinnerVariant[]) {
  test(`blob spinner ${variant}: paints, animates and disposes`, async () => {
    const canvas = html("<canvas></canvas>") as HTMLCanvasElement;
    const spinner = track(mountBlobSpinner(canvas, { variant, size: 72 }));
    expect(canvas.clientWidth).toBe(72);
    expect(paintedCount(canvas)).toBeGreaterThan(200);
    expect(countWhere(canvas, isZen)).toBeGreaterThan(0);
    expect(spinner.animating).toBe(true);
    const first = canvas.toDataURL();
    await expect.poll(() => canvas.toDataURL() !== first, POLL).toBe(true);
    spinner.dispose();
    expect(spinner.animating).toBe(false);
    expect(canvas.hasAttribute("style")).toBe(false);
    expect(canvas.hasAttribute("data-fp-motion")).toBe(false);
  });

  test(`blob spinner ${variant}: still frame redraws on resize under reduced motion`, async () => {
    await setReducedMotion("reduce");
    const canvas = html("<canvas></canvas>") as HTMLCanvasElement;
    const spinner = track(mountBlobSpinner(canvas, { variant, size: 40 }));
    expect(spinner.animating).toBe(false);
    expect(paintedCount(canvas)).toBeGreaterThan(50);
    const still = canvas.toDataURL();
    await frames(6);
    expect(canvas.toDataURL()).toBe(still);
    spinner.resize();
    expect(canvas.toDataURL()).toBe(still);
    const small = paintedCount(canvas);
    spinner.update({ size: 72 });
    expect(paintedCount(canvas)).toBeGreaterThan(small);
  });
}

test("blob spinner: holds still after rest, and wake or a new rest moves it again", async () => {
  const canvas = html("<canvas></canvas>") as HTMLCanvasElement;
  const spinner = track(mountBlobSpinner(canvas, { size: 40, rest: 0.1 }));
  await vi.waitFor(() => expect(spinner.animating).toBe(false), POLL);
  spinner.wake();
  expect(spinner.animating).toBe(true);
  await vi.waitFor(() => expect(spinner.animating).toBe(false), POLL);
  spinner.update({ rest: 60 });
  expect(spinner.animating).toBe(true);
  await frames(30);
  expect(spinner.animating).toBe(true);
});

test("blob spinner: pair carries Zen and Quasar, on-accent is monochrome", async () => {
  const canvas = html("<canvas></canvas>") as HTMLCanvasElement;
  const spinner = track(mountBlobSpinner(canvas, { variant: "pair", size: 72 }));
  await expect
    .poll(() => countWhere(canvas, isZen) * countWhere(canvas, isQuasar), POLL)
    .not.toBe(0);
  spinner.update({ tone: "on-accent" });
  expect(countWhere(canvas, (r, g, b) => r + g + b > 60)).toBe(0);
});

test("liquid outline: the bead follows its target on the rail", async () => {
  const canvas = html(
    '<canvas style="display:block;width:24px;height:180px"></canvas>',
  ) as HTMLCanvasElement;
  const outline = track(mountLiquidOutline(canvas, { target: 45 }));
  expect(canvas.getAttribute("data-fp-renderer")).toBe("webgl");
  expect(isZen(...(pixel(canvas, 12, 45).slice(0, 3) as [number, number, number]))).toBe(true);
  expect(pixel(canvas, 16, 135)[3]).toBeLessThan(50);
  outline.moveTo(135);
  await expect.poll(() => Math.round(outline.position), POLL).toBe(135);
  await expect.poll(() => pixel(canvas, 16, 135)[3], POLL).toBeGreaterThan(200);
  expect(pixel(canvas, 16, 45)[3]).toBeLessThan(50);
  outline.dispose();
  expect(canvas.hasAttribute("data-fp-motion")).toBe(false);
});

test("liquid progress: channel fills, waits and reports its value", async () => {
  const canvas = html(
    '<canvas role="progressbar" style="display:block;width:300px;height:32px"></canvas>',
  ) as HTMLCanvasElement;
  const bar = track(mountLiquidProgress(canvas, { value: 0.3 }));
  const zenAt = (x: number): boolean =>
    isZen(...(pixel(canvas, x, 16).slice(0, 3) as [number, number, number]));
  expect(canvas.getAttribute("aria-valuenow")).toBe("30");
  expect(zenAt(30)).toBe(true);
  expect(zenAt(240)).toBe(false);
  bar.setValue(1);
  expect(canvas.getAttribute("aria-valuenow")).toBe("100");
  await expect.poll(() => zenAt(280), POLL).toBe(true);
  bar.setValue(null);
  expect(canvas.hasAttribute("aria-valuenow")).toBe(false);
  await expect.poll(() => countWhere(canvas, isZen), POLL).toBeGreaterThan(0);
  bar.dispose();
  expect(canvas.hasAttribute("aria-valuenow")).toBe(false);
  expect(canvas.hasAttribute("data-fp-motion")).toBe(false);
});

test("liquid progress: a settled bar replays from zero and value, then stops drawing", async () => {
  const canvas = html(
    '<canvas style="display:block;width:104px;height:32px"></canvas>',
  ) as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  const frames = vi.spyOn(ctx, "drawImage");
  const bar = track(mountLiquidProgress(canvas, { value: 0, settle: true, contain: true }));
  const zenAt = (x: number): boolean =>
    isZen(...(pixel(canvas, x, 16).slice(0, 3) as [number, number, number]));
  const rest = async (): Promise<void> => {
    let seen = -1;
    await expect
      .poll(
        () => {
          const still = frames.mock.calls.length === seen;
          seen = frames.mock.calls.length;
          return still;
        },
        { timeout: 8000, interval: 250 },
      )
      .toBe(true);
  };
  await rest();
  expect(zenAt(5)).toBe(false);
  bar.setValue(0.7);
  await rest();
  expect(zenAt(60)).toBe(true);
  expect(zenAt(90)).toBe(false);
  const settled = frames.mock.calls.length;
  bar.replay();
  await expect.poll(() => zenAt(60), POLL).toBe(false);
  await rest();
  expect(frames.mock.calls.length).toBeGreaterThan(settled);
  expect(zenAt(60)).toBe(true);
  expect(bar.value).toBe(0.7);
});

test("liquid progress: feed variant, determinate and indeterminate, on a shared host", async () => {
  const host = track(createLiquidDropsHost());
  expect(host.available).toBe(true);
  const canvas = html(
    '<canvas style="display:block;width:300px;height:32px"></canvas>',
  ) as HTMLCanvasElement;
  const waiting = html(
    '<canvas style="display:block;width:300px;height:32px"></canvas>',
  ) as HTMLCanvasElement;
  const bar = track(mountLiquidProgress(canvas, { variant: "feed", value: 0.5, host }));
  track(mountLiquidProgress(waiting, { variant: "feed", host }));
  expect(countWhere(canvas, isZen)).toBeGreaterThan(100);
  await expect.poll(() => countWhere(waiting, isZen), POLL).toBeGreaterThan(20);
  const before = countWhere(canvas, isZen);
  bar.setValue(0.9);
  await expect.poll(() => countWhere(canvas, isZen), POLL).toBeGreaterThan(before * 1.4);
});

test("liquid drops: 2D fallback without WebGL2 and under reduced motion", async () => {
  const restore = withoutWebgl();
  try {
    const host = track(createLiquidDropsHost());
    expect(host.available).toBe(false);
    const canvas = html(
      '<canvas style="display:block;width:300px;height:32px"></canvas>',
    ) as HTMLCanvasElement;
    track(mountLiquidProgress(canvas, { value: 0.5, host }));
    expect(canvas.getAttribute("data-fp-renderer")).toBe("2d");
    expect(countWhere(canvas, isZen)).toBeGreaterThan(100);
  } finally {
    restore();
  }
  await setReducedMotion("reduce");
  const canvas = html(
    '<canvas style="display:block;width:24px;height:180px"></canvas>',
  ) as HTMLCanvasElement;
  const outline = track(mountLiquidOutline(canvas, { target: 45 }));
  expect(canvas.getAttribute("data-fp-renderer")).toBe("2d");
  outline.moveTo(135);
  expect(outline.position).toBe(135);
  expect(pixel(canvas, 12, 135)[3]).toBeGreaterThan(200);
});

function stackMarkup(): HTMLElement {
  return html(`<div style="width:420px"><div>
    <div data-fp-card data-fp-card-height="128">Balance<span data-fp-card-more>more</span></div>
    <div data-fp-card data-fp-card-height="108">Staked</div>
    <div data-fp-card data-fp-card-height="108">Received</div>
  </div></div>`).firstElementChild as HTMLElement;
}

const subpaths = (root: HTMLElement): number =>
  root.querySelector("svg path")!.getAttribute("d")!.split("M").length - 1;

test("card stack: squircle path and curved top-light filter", () => {
  const d = squirclePath(0, 0, 200, 120, 32);
  expect(d.startsWith("M")).toBe(true);
  expect(d.endsWith("Z")).toBe(true);
  expect(d.match(/a32 32 0 0 1/g)).toHaveLength(4);
  expect(d).not.toMatch(/NaN/);
  expect(squirclePath(0, 0, 10, 10, 0)).toBe("M0 0h10v10h-10Z");

  const root = stackMarkup();
  track(mountCardStack(root));
  const filter = root.querySelector("filter[data-fp-top-light]")!;
  expect(filter.querySelector("feOffset")!.getAttribute("dy")).toBe("1.5");
  expect(filter.querySelector("feComposite")!.getAttribute("operator")).toBe("out");
  const flood = filter.querySelector<SVGFEFloodElement>("feFlood")!;
  expect(flood.style.floodOpacity).toBe("0.85");
  expect(getComputedStyle(flood).floodColor).toBe("rgb(191, 191, 191)");
  expect(subpaths(root)).toBe(1);
});

test("card stack: hover opens, Enter detaches, drag pulls off, dispose restores", async () => {
  const root = stackMarkup();
  const before = root.innerHTML;
  const stack = track(mountCardStack(root));
  const cards = [...root.querySelectorAll<HTMLElement>("[data-fp-card]")];

  await userEvent.hover(cards[1]);
  await expect.poll(() => stack.active, POLL).toBe(1);
  await expect.poll(() => Math.round(parseFloat(cards[1].style.height)), POLL).toBe(136);
  const elsewhere = html('<button type="button" style="margin-left:600px">elsewhere</button>');
  await userEvent.hover(elsewhere);
  await expect.poll(() => stack.active, POLL).toBe(-1);

  cards[0].focus();
  await userEvent.keyboard("{Tab}");
  expect(document.activeElement).toBe(cards[1]);
  expect(cards[1].style.boxShadow).toContain("--fp-halo-ink-focus-inset");
  await userEvent.keyboard("{Enter}");
  expect(stack.pulled).toBe(1);
  expect(cards[1].getAttribute("aria-pressed")).toBe("true");
  await expect.poll(() => subpaths(root), POLL).toBe(2);
  await userEvent.keyboard("{Enter}");
  expect(stack.pulled).toBe(-1);
  await expect.poll(() => subpaths(root), POLL).toBe(1);
  (document.activeElement as HTMLElement).blur();

  const drag = (type: string, clientY: number): void => {
    cards[2].dispatchEvent(
      new PointerEvent(type, { bubbles: true, button: 0, pointerId: 7, clientY }),
    );
  };
  drag("pointerdown", 100);
  drag("pointermove", 400);
  await expect.poll(() => subpaths(root), POLL).toBe(2);
  drag("pointerup", 400);
  await expect.poll(() => subpaths(root), POLL).toBe(1);

  stack.dispose();
  expect(root.querySelector("svg")).toBeNull();
  expect(cards[0].hasAttribute("role")).toBe(false);
  expect(cards[0].hasAttribute("style")).toBe(false);
  expect(root.hasAttribute("style")).toBe(false);
  expect(root.innerHTML).toBe(before);
});

test("card stack: reduced motion jumps straight to the new layout", async () => {
  await setReducedMotion("reduce");
  const root = stackMarkup();
  track(mountCardStack(root));
  const card = root.querySelector<HTMLElement>("[data-fp-card]")!;
  card.focus();
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  await userEvent.keyboard("{Tab}");
  await userEvent.keyboard("{Enter}");
  await frames();
  expect(subpaths(root)).toBe(2);
});

function groupMarkup(): HTMLElement {
  return html(`<div style="width:520px"><div>
    <input aria-label="Recipient" placeholder="Recipient address" />
    <button type="button" aria-label="Send">Send</button>
  </div></div>`).firstElementChild as HTMLElement;
}

test("liquid input group: the action is born, sends and is swallowed", async () => {
  const root = groupMarkup();
  const input = root.querySelector("input")!;
  const button = root.querySelector("button")!;
  const sent: string[] = [];
  const group = track(mountLiquidInputGroup(root, { onSend: (value) => sent.push(value) }));
  expect(group.mode).toBe("webgl");
  expect(group.phase).toBe("hidden");
  expect(button.inert).toBe(true);
  expect(group.send()).toBe(false);
  input.blur();
  await expect.poll(() => group.progress, POLL).toBe(0);

  input.focus();
  expect(group.phase).toBe("born");
  await expect.poll(() => group.progress, POLL).toBe(1);
  expect(button.inert).toBe(false);
  input.blur();
  await expect.poll(() => group.progress, POLL).toBe(0);

  input.focus();
  await userEvent.keyboard("z1qzal{Enter}");
  expect(sent).toEqual(["z1qzal"]);
  expect(group.phase).toBe("sending");
  expect(input.value).toBe("");
  expect(input.readOnly).toBe(true);
  expect(input.style.caretColor).toBe("transparent");
  expect(input.hasAttribute("placeholder")).toBe(false);
  expect(group.send()).toBe(false);
  await expect.poll(() => group.phase, POLL).toBe("born");
  expect(input.readOnly).toBe(false);
  expect(input.getAttribute("placeholder")).toBe("Recipient address");

  group.dispose();
  expect(root.querySelector("canvas")).toBeNull();
  expect(input.hasAttribute("style")).toBe(false);
  expect(input.classList.length).toBe(0);
  expect(button.inert).toBe(false);
});

test("liquid input group: static fallback keeps the action under reduced motion", async () => {
  await setReducedMotion("reduce");
  const root = groupMarkup();
  const input = root.querySelector("input")!;
  const button = root.querySelector("button")!;
  const group = track(mountLiquidInputGroup(root, { done: "Gone" }));
  expect(group.mode).toBe("static");
  expect(root.querySelector("canvas")).toBeNull();
  expect(button.inert).toBe(false);
  input.value = "z1q";
  expect(group.send()).toBe(true);
  expect(button.textContent).toBe("Gone");
  await expect.poll(() => group.phase, POLL).toBe("born");
  expect(button.textContent).toBe("Send");
});

test("liquid input group: a controlled send waits for the owner", async () => {
  const root = groupMarkup();
  const input = root.querySelector("input")!;
  const sent: string[] = [];
  let settled = 0;
  const group = track(
    mountLiquidInputGroup(root, {
      controlled: true,
      onSend: (value) => sent.push(value),
      onSettle: () => settled++,
    }),
  );
  input.focus();
  await userEvent.keyboard("z1q{Enter}");
  expect([sent, input.value, group.phase]).toEqual([["z1q"], "z1q", "born"]);
  group.busy(true);
  expect(group.send()).toBe(false);
  input.value = "";
  input.blur();
  expect(group.phase).toBe("born");
  input.value = "z1q";
  group.sent();
  expect([input.value, group.phase]).toEqual(["", "sending"]);
  await expect.poll(() => settled, POLL).toBe(1);
  expect(group.send()).toBe(false);
});

const CHIPS = [
  { name: "Transfers", count: 7 },
  { name: "Staking", count: 6 },
  { name: "Plasma", count: 4 },
];

test("liquid chips: toggle merges and splits, dispose removes what it added", async () => {
  const root = html('<div style="width:600px"><div></div></div>').firstElementChild as HTMLElement;
  const changes: number[] = [];
  const chips = track(
    mountLiquidChips(root, {
      items: CHIPS,
      total: 24,
      onChange: (_selected, count) => changes.push(count),
    }),
  );
  expect(chips.mode).toBe("webgl");
  const buttons = [...root.querySelectorAll("button")];
  expect(buttons.map((b) => b.textContent)).toEqual(["Transfers", "Staking", "Plasma"]);
  chips.toggle(0);
  await userEvent.click(buttons[1]);
  expect(chips.selected).toEqual(["Transfers", "Staking"]);
  expect(chips.count).toBe(11);
  expect(buttons[1].getAttribute("aria-pressed")).toBe("true");
  await frames(20);
  chips.toggle(0);
  expect(chips.selected).toEqual(["Staking"]);
  expect(changes).toEqual([17, 11, 18]);
  await frames(10);
  chips.dispose();
  expect(root.children).toHaveLength(0);
  expect(root.hasAttribute("style")).toBe(false);
  expect(() => mountLiquidChips(root, { items: [], total: 1 })).toThrow(RangeError);
  expect(() => mountLiquidChips(root, { items: CHIPS, total: 100 })).toThrow(RangeError);
});

test("liquid chips: selection survives the switch to the static fallback", async () => {
  const root = html('<div style="width:600px"><div></div></div>').firstElementChild as HTMLElement;
  const chips = track(mountLiquidChips(root, { items: CHIPS.slice(0, 2), total: 24 }));
  chips.toggle(1);
  await setReducedMotion("reduce");
  await expect.poll(() => chips.mode, POLL).toBe("static");
  expect(root.querySelector("canvas")).toBeNull();
  expect(chips.selected).toEqual(["Staking"]);
  expect(root.textContent).toContain("18 items");
});

function popoverMarkup(): {
  container: HTMLElement;
  trigger: HTMLButtonElement;
  panel: HTMLElement;
} {
  const container = html(`<div style="position:relative;width:340px;height:270px;font-size:14px">
    <button type="button" style="position:absolute;left:110px;top:24px;width:120px;height:40px">Plasma</button>
    <div style="position:absolute;left:30px;top:105px;width:280px;height:144px">
      <b>Plasma is low</b><span>Fuse QSR.</span><button type="button">Fuse</button>
    </div>
  </div>`);
  return {
    container,
    trigger: container.querySelector("button")!,
    panel: container.querySelector("div")!,
  };
}

test("drop popover: opens, draws the curved rim, closes and disposes", async () => {
  const { container, trigger, panel } = popoverMarkup();
  const styleOf = (): string[] =>
    [...container.querySelectorAll<HTMLElement>("*")].map((el) => el.style.cssText);
  const markup = container.cloneNode(true) as HTMLElement;
  const styles = styleOf();
  const popover = track(mountDropPopover(trigger, panel));
  expect(popover.mode).toBe("webgl");
  expect(popover.isOpen).toBe(false);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(panel.style.visibility).toBe("hidden");

  await userEvent.click(trigger);
  expect(popover.isOpen).toBe(true);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  await expect.poll(() => panel.style.visibility, POLL).toBe("visible");
  const child = panel.firstElementChild as HTMLElement;
  await expect.poll(() => child.style.opacity, POLL).toBe("1");
  await expect.poll(() => panel.style.transform, POLL).toBe("translate(0px, 0px)");

  const canvas = container.querySelector("canvas")!;
  const origin = canvas.getBoundingClientRect();
  const box = panel.getBoundingClientRect();
  const x = box.left - origin.left + box.width / 2;
  const top = box.top - origin.top;
  await expect.poll(() => pixel(canvas, x, top + 70)[3], POLL).toBeGreaterThan(240);
  expect(pixel(canvas, x, top + 70)[0]).toBeLessThan(30);
  expect(pixel(canvas, x, top + 0.75)[0]).toBeGreaterThan(70);
  expect(pixel(canvas, x, top + 4)[0]).toBeLessThan(30);

  await userEvent.keyboard("{Escape}");
  expect(popover.isOpen).toBe(false);
  await expect.poll(() => panel.style.visibility, POLL).toBe("hidden");
  popover.open();
  document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  expect(popover.isOpen).toBe(false);

  popover.dispose();
  expect(container.querySelector("canvas")).toBeNull();
  expect(trigger.hasAttribute("aria-expanded")).toBe(false);
  expect(styleOf()).toEqual(styles);
  for (const el of [trigger, panel]) el.removeAttribute("style");
  for (const el of markup.querySelectorAll<HTMLElement>(":scope > *")) el.removeAttribute("style");
  expect(container.innerHTML).toBe(markup.innerHTML);
});

test("drop popover: fall variant hangs a drop under the word", async () => {
  const { container, trigger, panel } = popoverMarkup();
  const popover = track(mountDropPopover(trigger, panel, { variant: "fall", corner: 20 }));
  popover.open();
  await expect.poll(() => panel.style.visibility, POLL).toBe("visible");
  const canvas = container.querySelector("canvas")!;
  await expect.poll(() => paintedCount(canvas), POLL).toBeGreaterThan(5000);
  popover.close();
  await expect.poll(() => paintedCount(canvas), POLL).toBe(0);
});

test("drop popover: static panel under reduced motion", async () => {
  await setReducedMotion("reduce");
  const { container, trigger, panel } = popoverMarkup();
  const popover = track(mountDropPopover(trigger, panel));
  expect(popover.mode).toBe("static");
  expect(container.querySelector("canvas")).toBeNull();
  popover.open();
  expect(panel.style.visibility).toBe("visible");
  expect(getComputedStyle(panel).boxShadow).toContain("inset");
  popover.close();
  expect(panel.style.visibility).toBe("hidden");
});

function buttonMarkup(): HTMLElement {
  return html('<div style="width:600px"><div><button type="button">Send</button></div></div>')
    .firstElementChild as HTMLElement;
}

test("liquid button: press, done, rest, reset and dispose", async () => {
  const stage = buttonMarkup();
  const button = stage.querySelector("button")!;
  let presses = 0;
  const handle = track(mountLiquidButton(stage, { onPress: () => presses++ }));
  expect(handle.mode).toBe("webgl");
  expect(handle.state).toBe("rest");
  expect(stage.querySelector("canvas")!.width).toBeGreaterThan(0);

  await userEvent.click(button);
  expect(handle.state).toBe("pressed");
  handle.press();
  expect(presses).toBe(1);
  await expect.poll(() => handle.state, POLL).toBe("done");
  expect(stage.querySelector('[role="status"]')!.textContent).toBe("Sent");
  await expect.poll(() => handle.state, POLL).toBe("rest");

  handle.press();
  handle.reset();
  expect(handle.state).toBe("rest");

  handle.dispose();
  expect(stage.children).toHaveLength(1);
  expect(button.textContent).toBe("Send");
  expect(button.hasAttribute("style")).toBe(false);
  expect(button.classList.length).toBe(0);
  expect(stage.hasAttribute("style")).toBe(false);
  expect(stage.hasAttribute("data-state")).toBe(false);
});

test("liquid button: static ink button without WebGL2 and under reduced motion", async () => {
  const restore = withoutWebgl();
  const stage = buttonMarkup();
  const button = stage.querySelector("button")!;
  try {
    const handle = track(mountLiquidButton(stage, { done: "Requested" }));
    expect(handle.mode).toBe("static");
    expect(stage.querySelector("canvas")).toBeNull();
    handle.press();
    expect(handle.state).toBe("done");
    expect(button.textContent).toBe("Requested");
    handle.reset();
    expect(button.textContent).toBe("Send");
  } finally {
    restore();
  }
  await setReducedMotion("reduce");
  const other = buttonMarkup();
  const handle = track(mountLiquidButton(other));
  expect(handle.mode).toBe("static");
  handle.press();
  await expect.poll(() => handle.state, POLL).toBe("rest");
});
