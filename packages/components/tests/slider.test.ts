import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpSlider } from "../src/components/slider.ts";
import { dropsTouch } from "../src/runtime/motion/slider-drops.ts";

FpSlider.define();

const thumbs = (el: Element): HTMLElement[] => [
  ...el.querySelectorAll<HTMLElement>('[role="slider"]'),
];
const now = (el: Element): string[] => thumbs(el).map((t) => t.getAttribute("aria-valuenow")!);

async function setup(attributes: string): Promise<[FpSlider, HTMLFormElement]> {
  const form = await mount<HTMLFormElement>(
    `<form style="inline-size: 300px"><fp-slider name="v" label="Amount" ${attributes}></fp-slider></form>`,
  );
  return [form.firstElementChild as FpSlider, form];
}

function pointer(el: Element, type: string, ratio: number): void {
  const rail = el.querySelector('[data-fp-part="rail"]')!;
  const box = rail.getBoundingClientRect();
  rail.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerId: 1,
      clientX: box.left + box.width * ratio,
      clientY: box.top + box.height / 2,
    }),
  );
}

const painted = (el: Element): boolean => {
  const canvas = el.querySelector("canvas")!;
  const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
  return data.some((value, i) => i % 4 === 3 && value > 0);
};

beforeEach(still);
afterEach(async () => {
  document.body.replaceChildren();
  await moving();
});

test("slider names its thumb and steps with arrows, pages, Home and End", async () => {
  const [el, form] = await setup('value="60" unit="ZNN"');
  const [thumb] = thumbs(el);
  expect(thumb!.getAttribute("aria-label")).toBe("Amount");
  expect(thumb!.getAttribute("aria-valuetext")).toBe("60 ZNN");
  thumb!.focus();
  await userEvent.keyboard("[ArrowRight]");
  expect(el.value).toBe("61");
  await userEvent.keyboard("[PageDown]");
  expect(el.value).toBe("51");
  await userEvent.keyboard("[End]");
  expect(el.value).toBe("100");
  await userEvent.keyboard("[Home]");
  expect(el.value).toBe("0");
  expect(new FormData(form).get("v")).toBe("0");
  form.reset();
  await tick();
  expect(now(el)).toEqual(["60"]);
  expect(painted(el)).toBe(true);
});

test("range thumbs never cross and submit both values", async () => {
  const [el, form] = await setup('value="20,60"');
  const [low, high] = thumbs(el);
  expect(low!.getAttribute("aria-label")).toBe("Amount, minimum");
  expect(low!.getAttribute("aria-valuemax")).toBe("60");
  low!.focus();
  await userEvent.keyboard("[End]");
  expect(el.value).toBe("60,60");
  high!.focus();
  await userEvent.keyboard("[ArrowLeft]");
  expect(el.value).toBe("60,60");
  expect(new FormData(form).getAll("v")).toEqual(["60", "60"]);
});

test("dragging moves the nearest thumb, shows its value and commits once", async () => {
  const [el] = await setup('value="20,60" step="5"');
  const inputs = vi.fn();
  const changes: string[] = [];
  el.addEventListener("input", inputs);
  el.addEventListener("change", (event) => changes.push((event as CustomEvent).detail.value));
  pointer(el, "pointerdown", 0.7);
  pointer(el, "pointermove", 0.81);
  const bubble = el.querySelector('[data-fp-part="bubble"]')!;
  await until(() => bubble.textContent === "80");
  expect(bubble.hasAttribute("data-on")).toBe(true);
  pointer(el, "pointerup", 0.81);
  expect(el.value).toBe("20,80");
  expect(changes).toEqual(["20,80"]);
  expect(inputs).toHaveBeenCalled();
});

test("thumbs spring with motion on, join when close and clean up", async () => {
  await moving();
  const [el] = await setup('value="20,80" tone="quasar"');
  const [, high] = thumbs(el);
  const before = parseFloat(high!.style.left);
  el.value = "20,24";
  const [low] = thumbs(el);
  await until(() => dropsTouch(parseFloat(low!.style.left), parseFloat(high!.style.left)));
  expect(parseFloat(high!.style.left)).toBeLessThan(before);
  expect(painted(el)).toBe(true);
  el.remove();
  const left = high!.style.left;
  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(high!.style.left).toBe(left);
});

test("disabled slider takes no focus, value or input", async () => {
  const [el, form] = await setup('value="40" disabled');
  expect(thumbs(el)[0]!.tabIndex).toBe(-1);
  expect(thumbs(el)[0]!.getAttribute("aria-disabled")).toBe("true");
  pointer(el, "pointerdown", 0.9);
  expect(el.value).toBe("40");
  expect(new FormData(form).get("v")).toBeNull();
});

test("an untouched slider stops drawing and the pointer wakes it", async () => {
  await moving();
  document.documentElement.setAttribute("data-fp-speed", "4");
  const [el] = await setup('value="50"');
  const draws = vi.spyOn(CanvasRenderingContext2D.prototype, "clearRect");
  const during = async (ms: number): Promise<number> => {
    draws.mockClear();
    await new Promise((resolve) => setTimeout(resolve, ms));
    return draws.mock.calls.length;
  };
  await new Promise((resolve) => setTimeout(resolve, 2000));
  expect(await during(300)).toBe(0);
  pointer(el, "pointermove", 0.1);
  expect(await during(300)).toBeGreaterThan(0);
  draws.mockRestore();
  document.documentElement.removeAttribute("data-fp-speed");
});
