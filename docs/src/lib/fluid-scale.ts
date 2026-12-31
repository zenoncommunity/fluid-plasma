import type { FpSlider } from "@znn/fp/components/slider.ts";
import {
  createDigitRoll,
  type DigitRoll,
} from "../../../packages/components/src/runtime/motion/digit-roll.ts";
import { prefersReducedMotion } from "../../../packages/components/src/runtime/motion/motion-env.ts";
import { evalClamp, parseClamp, type ClampParts } from "./fluid-math.ts";
import {
  clearMeasures,
  differs,
  frameAt,
  paintDrafts,
  paintMeasures,
  queryMeasureTargets,
  refreshMeasureTargets,
  type Sizes,
} from "./fluid-playback.ts";

const ROLL_OFFSET = 9;
const DRASTIC_WIDTH = 200;
const DRAG_SLOP = 4;
const RESIZE_SETTLE = 150;
const ROLL_EVERY = 120;
const JUMP_KEYS = ["PageUp", "PageDown", "Home", "End"];

interface Gesture {
  from: Sizes;
  width: number;
}

function mount(panel: HTMLElement): () => void {
  const slider = panel.querySelector<FpSlider>("fp-slider")!;
  const reset = panel.querySelector<HTMLElement>("[data-fluid-reset]")!;
  const mode = panel.querySelector<HTMLElement>("[data-fluid-mode]")!;
  const widthReadout = panel.querySelector<HTMLElement>("[data-fluid-width]")!;
  const tokens = (panel.dataset.tokens ?? "").split(" ").filter(Boolean);
  const widest = Number(slider.max);
  const rolls = new Map<HTMLElement, DigitRoll>();
  const listeners = new AbortController();
  const { signal } = listeners;

  const rootStyle = getComputedStyle(document.documentElement);
  let rootPx = Number.parseFloat(rootStyle.fontSize) || 16;
  const parsedTokens: [string, ClampParts][] = [];
  for (const name of tokens) {
    const parts = parseClamp(rootStyle.getPropertyValue(name));
    if (parts) parsedTokens.push([name, parts]);
  }

  const scopes = [...document.querySelectorAll<HTMLElement>("[data-fluid-scope]")].map((el) => {
    const names = el.dataset.fluidScope?.split(" ").filter(Boolean);
    return { el, names: names?.length ? names : tokens };
  });
  const valueNodes = [...document.querySelectorAll<HTMLElement>("[data-fluid-value]")].map(
    (el) => ({ el, name: el.dataset.fluidValue! }),
  );
  const reserveBoxes = [...document.querySelectorAll<HTMLElement>("[data-fluid-reserve]")];
  const measureTargets = queryMeasureTargets();

  let preview: number | null = null;
  let windowWidth = window.innerWidth;
  let frame = 0;
  let resizeFrame = 0;
  let shown: Sizes = new Map();
  const frameShown: Sizes = new Map();
  let play: { from: Sizes; to: Sizes; start: number; wrote: number } | null = null;
  let pointer: (Gesture & { x: number; dragged: boolean }) | null = null;
  let resizing: Gesture | null = null;
  let settle = 0;
  let key = "";
  let measuresActive = true;
  let pinnedActive = false;
  let prevReveal = -1;
  let prevOpacity = -1;

  const writeOne = (el: HTMLElement, after: string, animate = true): void => {
    const before = el.textContent ?? "";
    if (before === after) return;
    el.textContent = after;
    if (!animate) return;
    let roll = rolls.get(el);
    if (!roll) rolls.set(el, (roll = createDigitRoll()));
    const down = Number.parseFloat(after) < Number.parseFloat(before);
    roll.update(el, before, after, down ? -ROLL_OFFSET : ROLL_OFFSET);
  };

  const currentWidth = (): number => preview ?? window.innerWidth;

  const sizesAt = (width: number, target: Sizes = new Map()): Sizes => {
    target.clear();
    for (const [name, parts] of parsedTokens) {
      target.set(name, evalClamp(parts, width, rootPx));
    }
    return target;
  };

  const pin = (sizes: Sizes | null): void => {
    if (sizes === null && !pinnedActive) return;
    pinnedActive = sizes !== null;
    for (const { el, names } of scopes) {
      for (const name of names) {
        const size = sizes?.get(name);
        if (size == null) el.style.removeProperty(name);
        else el.style.setProperty(name, `${size}px`);
      }
    }
  };

  const writeValues = (animate = true): void => {
    const pending: { el: HTMLElement; before: string; after: string }[] = [];
    for (const { el, name } of valueNodes) {
      const size = shown.get(name);
      if (size == null) continue;
      const after = `${size.toFixed(1)}px`;
      const before = el.textContent ?? "";
      if (before === after) continue;
      el.textContent = after;
      if (animate) pending.push({ el, before, after });
    }
    for (const { el, before, after } of pending) {
      let roll = rolls.get(el);
      if (!roll) rolls.set(el, (roll = createDigitRoll()));
      const down = Number.parseFloat(after) < Number.parseFloat(before);
      roll.update(el, before, after, down ? -ROLL_OFFSET : ROLL_OFFSET);
    }
  };

  const renderControls = (animate = true): void => {
    writeOne(widthReadout, `${Math.round(currentWidth())}px`, animate);
    const nextMode = preview === null ? "Matching this window" : "Previewing";
    if (mode.textContent !== nextMode) mode.textContent = nextMode;
    reset.toggleAttribute("disabled", preview === null);
  };

  const halt = (): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    play = null;
  };

  const hideMeasures = (): void => {
    if (!measuresActive) return;
    clearMeasures(measureTargets);
    measuresActive = false;
  };

  const jump = (animate = true): void => {
    halt();
    shown = sizesAt(currentWidth(), shown);
    pin(preview === null ? null : shown);
    hideMeasures();
    paintDrafts(shown, measureTargets);
    writeValues(animate);
    renderControls(animate);
  };

  const step = (time: number): void => {
    if (!play) return;
    const { from, to } = play;
    const next = frameAt(from, to, Math.max(0, time - play.start), frameShown);
    if (next.done) {
      jump();
      return;
    }
    shown = next.shown;
    pin(shown);
    if (next.moving || next.reveal !== prevReveal || next.opacity !== prevOpacity) {
      paintMeasures(from, to, shown, next.reveal, next.opacity, measureTargets);
      measuresActive = true;
      prevReveal = next.reveal;
      prevOpacity = next.opacity;
    }
    if (!next.moving || time - play.wrote >= ROLL_EVERY) {
      play.wrote = time;
      writeValues(false);
    }
    frame = requestAnimationFrame(step);
  };

  const replay = (from: Sizes): void => {
    const snapshot = new Map(from);
    const to = sizesAt(currentWidth());
    if (!differs(snapshot, to)) {
      jump();
      return;
    }
    if (prefersReducedMotion()) {
      jump();
      paintMeasures(snapshot, to, snapshot, 1, 1, measureTargets);
      measuresActive = true;
      return;
    }
    halt();
    shown = new Map(snapshot);
    pin(shown);
    hideMeasures();
    paintDrafts(shown, measureTargets);
    writeValues();
    renderControls();
    play = { from: snapshot, to, start: performance.now(), wrote: 0 };
    prevReveal = -1;
    prevOpacity = -1;
    frame = requestAnimationFrame(step);
  };

  const follow = (): void => {
    preview = null;
    slider.max = String(Math.max(widest, window.innerWidth));
    slider.value = String(window.innerWidth);
  };

  const onInput = (): void => {
    preview = slider.values[0]!;
    const drastic = pointer
      ? !pointer.dragged && Math.abs(preview - pointer.width) >= DRASTIC_WIDTH
      : JUMP_KEYS.includes(key);
    if (drastic) replay(shown);
    else jump(!pointer?.dragged);
  };

  const flushResize = (): void => {
    resizeFrame = 0;
    if (window.innerWidth === windowWidth) return;
    rootPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    refreshMeasureTargets(measureTargets);
    const previous = resizing ? windowWidth : (preview ?? windowWidth);
    windowWidth = window.innerWidth;
    resizing ??= { from: new Map(shown), width: previous };
    follow();
    if (Math.abs(windowWidth - previous) >= DRASTIC_WIDTH) replay(shown);
    else if (play) {
      play.to = sizesAt(windowWidth);
      pin(shown);
      renderControls(false);
    } else jump(false);
    window.clearTimeout(settle);
    settle = window.setTimeout(() => {
      const { from, width } = resizing!;
      resizing = null;
      if (!play && Math.abs(windowWidth - width) >= DRASTIC_WIDTH) replay(from);
    }, RESIZE_SETTLE);
  };

  const onResize = (): void => {
    if (!resizeFrame) resizeFrame = requestAnimationFrame(flushResize);
  };

  const onPointerEnd = (): void => {
    if (!pointer) return;
    const { from, width, dragged } = pointer;
    pointer = null;
    if (dragged && Math.abs(currentWidth() - width) >= DRASTIC_WIDTH) replay(from);
  };

  const capture = { signal, capture: true };
  slider.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button) return;
      key = "";
      pointer = { from: new Map(shown), width: currentWidth(), x: event.clientX, dragged: false };
    },
    capture,
  );
  slider.addEventListener(
    "pointermove",
    (event) => {
      if (!pointer || pointer.dragged || Math.abs(event.clientX - pointer.x) < DRAG_SLOP) return;
      pointer.dragged = true;
      if (play) jump();
    },
    capture,
  );
  slider.addEventListener("keydown", (event) => (key = event.key), capture);
  window.addEventListener("pointerup", onPointerEnd, { signal });
  window.addEventListener("pointercancel", onPointerEnd, { signal });
  slider.addEventListener("input", onInput, { signal });
  reset.addEventListener(
    "click",
    () => {
      slider.querySelector<HTMLElement>('[role="slider"]')?.focus();
      const from = new Map(shown);
      follow();
      replay(from);
    },
    { signal },
  );
  window.addEventListener("resize", onResize, { signal, passive: true });

  const reserve = (): void => {
    if (!reserveBoxes.length) return;
    const largest = sizesAt(Number.MAX_SAFE_INTEGER);
    for (const box of reserveBoxes) box.style.minBlockSize = "";
    pin(largest);
    const heights = reserveBoxes.map((box) => box.offsetHeight);
    pin(play || preview !== null ? shown : null);
    for (let i = 0; i < reserveBoxes.length; i++) {
      reserveBoxes[i].style.minBlockSize = `${heights[i]}px`;
    }
  };
  const widths = new WeakMap<Element, number>();
  const observer = new ResizeObserver((entries) => {
    let changed = false;
    for (const { target, contentRect } of entries) {
      if (widths.get(target) !== contentRect.width) {
        widths.set(target, contentRect.width);
        changed = true;
      }
    }
    if (changed) {
      reserve();
      refreshMeasureTargets(measureTargets);
      if (!play) paintDrafts(shown, measureTargets);
    }
  });

  follow();
  jump(false);
  for (const box of reserveBoxes) observer.observe(box);
  if (document.fonts.status !== "loaded") {
    void document.fonts.ready.then(() => {
      if (signal.aborted) return;
      reserve();
      refreshMeasureTargets(measureTargets);
      if (!play) paintDrafts(shown, measureTargets);
    });
  }

  return () => {
    listeners.abort();
    observer.disconnect();
    cancelAnimationFrame(resizeFrame);
    window.clearTimeout(settle);
    halt();
    for (const roll of rolls.values()) roll.stop();
  };
}

let dispose: (() => void) | null = null;
let mountToken = 0;

export function unmountFluidViewport(): void {
  mountToken += 1;
  dispose?.();
  dispose = null;
}

export async function mountFluidViewport(): Promise<void> {
  const token = ++mountToken;
  await customElements.whenDefined("fp-slider");
  if (token !== mountToken) return;
  dispose?.();
  dispose = null;
  const panel = document.querySelector<HTMLElement>("[data-fluid-viewport]");
  if (panel) dispose = mount(panel);
}
