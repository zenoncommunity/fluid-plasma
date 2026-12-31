import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpBottomSheet } from "../src/components/bottom-sheet.ts";
import { FpDrawer } from "../src/components/drawer.ts";
import {
  createDragSpring,
  createVelocityTracker,
  DRAG_DAMPING,
  DRAG_STIFFNESS,
} from "../src/runtime/drag-spring.ts";

FpDrawer.define();
FpBottomSheet.define();

const DRAWER = `<fp-drawer heading="Transaction"><p>120 ZNN</p><button slot="actions">Copy</button></fp-drawer>`;
const SHEET = `<fp-bottom-sheet heading="Transaction"><p>120 ZNN</p></fp-bottom-sheet>`;

const dialog = (el: Element): HTMLDialogElement => el.querySelector("dialog")!;
const panel = (el: Element): HTMLElement => el.querySelector('[data-fp-part="panel"]')!;
const part = (el: Element, name: string): HTMLElement =>
  el.querySelector(`[data-fp-part="${name}"]`)!;
const shift = (el: Element): number => new DOMMatrix(getComputedStyle(panel(el)).transform).m41;

function drag(node: HTMLElement, from: [number, number], to: [number, number]): void {
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const send = (type: string, [clientX, clientY]: [number, number]): void => {
    node.dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerId: 7, button: 0, clientX, clientY }),
    );
  };
  send("pointerdown", from);
  send("pointermove", [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]);
  send("pointermove", to);
  send("pointerup", to);
}

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("the drag spring is 170 and 24 and settles on its goal", async () => {
  await moving();
  expect([DRAG_STIFFNESS, DRAG_DAMPING]).toEqual([170, 24]);
  const seen: number[] = [];
  const done = vi.fn();
  const spring = createDragSpring((x) => seen.push(x));
  spring.jump(0);
  spring.to(100, 0, done);
  await until(() => done.mock.calls.length === 1);
  expect(seen.at(-1)).toBe(100);
  expect(seen.length).toBeGreaterThan(5);
  expect(spring.running).toBe(false);
});

test("the drag spring jumps under reduced motion", () => {
  const done = vi.fn();
  const spring = createDragSpring(() => {});
  spring.to(50, 900, done);
  expect([spring.x, spring.running, done.mock.calls.length]).toEqual([50, false, 1]);
});

test("the velocity tracker reads px per second and forgets a resting pointer", () => {
  const clock = vi.spyOn(performance, "now");
  const tracker = createVelocityTracker();
  clock.mockReturnValue(1000);
  tracker.add(0);
  clock.mockReturnValue(1100);
  tracker.add(50);
  expect(tracker.speed()).toBe(500);
  clock.mockReturnValue(1300);
  expect(tracker.speed()).toBe(0);
  clock.mockRestore();
});

test("drawer opens modal with focus on close, and Escape returns it", async () => {
  const el = await mount<FpDrawer>(DRAWER);
  const opener = document.createElement("button");
  document.body.append(opener);
  opener.focus();
  el.show();
  await tick();
  expect(dialog(el).matches(":modal")).toBe(true);
  expect(document.activeElement).toBe(part(el, "close"));
  expect(getComputedStyle(panel(el)).width).toBe("320px");
  expect(shift(el)).toBe(0);
  await userEvent.keyboard("[Escape]");
  expect([el.open, dialog(el).open]).toEqual([false, false]);
  expect(document.activeElement).toBe(opener);
});

test("drawer scrim closes it and a cancelled drawer-close holds it", async () => {
  const el = await mount<FpDrawer>(DRAWER);
  el.addEventListener("drawer-close", (event) => event.preventDefault(), { once: true });
  el.show();
  await tick();
  part(el, "scrim").click();
  expect(dialog(el).open).toBe(true);
  part(el, "scrim").click();
  expect(dialog(el).open).toBe(false);
});

test("a long swipe towards the edge dismisses the drawer and a short one does not", async () => {
  const el = await mount<FpDrawer>(DRAWER);
  const reasons: string[] = [];
  el.addEventListener("drawer-close", (event) =>
    reasons.push((event as CustomEvent).detail.reason),
  );
  el.show();
  await tick();
  const body = part(el, "body");
  let now = 5000;
  vi.spyOn(performance, "now").mockImplementation(() => (now += 100));
  drag(body, [500, 100], [540, 100]);
  expect([el.open, shift(el)]).toEqual([true, 0]);
  drag(body, [500, 100], [760, 100]);
  vi.restoreAllMocks();
  expect([el.open, dialog(el).open]).toEqual([false, false]);
  expect(reasons).toEqual(["swipe"]);
});

test("a left drawer dismisses the other way", async () => {
  const el = await mount<FpDrawer>(DRAWER);
  el.side = "left";
  el.show();
  await tick();
  expect(panel(el).getBoundingClientRect().left).toBe(8);
  drag(part(el, "body"), [500, 100], [200, 100]);
  expect(el.open).toBe(false);
});

test("drawer slides with motion and leaves the top layer once at rest", async () => {
  await moving();
  const el = await mount<FpDrawer>(DRAWER);
  el.show();
  await tick();
  await until(() => shift(el) === 0);
  el.close();
  expect(dialog(el).open).toBe(true);
  await until(() => !dialog(el).open);
});

test("drawer loading and empty states", async () => {
  const el = await mount<FpDrawer>(`<fp-drawer inline heading="Transaction"></fp-drawer>`);
  expect(part(el, "empty").textContent).toBe("Nothing selected");
  el.loading = true;
  await tick();
  expect(el.querySelectorAll('[data-fp-part="loading"] > span')).toHaveLength(4);
  expect(el.querySelector('[data-fp-part="empty"]')).toBeNull();
});

test("the sheet rests at half, and the grip arrows raise, lower and dismiss", async () => {
  const el = await mount<FpBottomSheet>(SHEET);
  el.show();
  await tick();
  const grip = part(el, "grip");
  const frame = dialog(el).clientHeight;
  const half = panel(el).offsetHeight - frame / 2;
  expect(document.activeElement).toBe(grip);
  expect(grip.getAttribute("aria-label")).toBe("Resize sheet");
  expect(el.offset).toBeCloseTo(half, 0);
  await userEvent.keyboard("[ArrowUp]");
  expect(el.offset).toBe(0);
  await userEvent.keyboard("[ArrowDown]");
  expect(el.offset).toBeCloseTo(half, 0);
  await userEvent.keyboard("[ArrowDown]");
  expect([el.open, dialog(el).open]).toEqual([false, false]);
});

test("Enter on the grip toggles the height", async () => {
  const el = await mount<FpBottomSheet>(SHEET);
  el.show();
  await tick();
  await userEvent.keyboard("[Enter]");
  expect(el.offset).toBe(0);
  await userEvent.keyboard("[Enter]");
  expect(el.offset).toBeGreaterThan(0);
});

test("dragging the title snaps to the nearest height or dismisses", async () => {
  const el = await mount<FpBottomSheet>(SHEET);
  el.show();
  await tick();
  const head = part(el, "head");
  const rest = el.offset;
  let now = 5000;
  vi.spyOn(performance, "now").mockImplementation(() => (now += 1000));
  drag(head, [100, 400], [100, 400 - rest]);
  expect(el.offset).toBe(0);
  drag(head, [100, 100], [100, 140]);
  expect(el.offset).toBe(0);
  drag(head, [100, 100], [100, 100 + panel(el).offsetHeight]);
  vi.restoreAllMocks();
  expect(el.open).toBe(false);
});

test("snap sets the opening height", async () => {
  const el = await mount<FpBottomSheet>(SHEET);
  for (const [snap, visible] of [
    ["peek", 168],
    ["full", null],
  ] as const) {
    el.snap = snap;
    el.show();
    await tick();
    const height = panel(el).offsetHeight;
    expect(height - el.offset).toBeCloseTo(visible ?? height, 0);
    el.close();
  }
  el.snap = "auto";
  el.show();
  await tick();
  expect(el.offset).toBe(0);
  expect(panel(el).offsetHeight).toBeLessThan(dialog(el).clientHeight / 2);
});

test("removing a sheet in flight stops its spring", async () => {
  await moving();
  const el = await mount<FpBottomSheet>(SHEET);
  el.show();
  const cancel = vi.spyOn(window, "cancelAnimationFrame");
  el.remove();
  expect(cancel).toHaveBeenCalled();
  cancel.mockRestore();
});
