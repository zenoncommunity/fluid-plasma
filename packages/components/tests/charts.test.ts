import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { FpBarChart } from "../src/components/bar-chart.ts";
import { FpTimeSeriesChart } from "../src/components/time-series-chart.ts";
import { dropletPath } from "../src/runtime/chart.ts";
import { reducedMotion, resolved, tick } from "./styles.ts";

FpBarChart.define();
FpTimeSeriesChart.define();

const BARS = JSON.stringify([
  { label: "Mon", value: 40 },
  { label: "Tue", value: 80 },
  { label: "Wed", value: 1200 },
]);
const SERIES = JSON.stringify([
  { key: "znn", label: "ZNN" },
  { key: "qsr", label: "QSR" },
]);
const MONTHS = JSON.stringify([
  { label: "June", znn: 700, qsr: 2000 },
  { label: "July", znn: 900, qsr: 5000 },
  { label: "August", znn: 1204, qsr: 8410 },
]);

async function mount<T extends Element>(markup: string): Promise<T> {
  document.body.innerHTML = markup;
  await tick();
  return document.body.firstElementChild as T;
}

const part = (el: Element, name: string): HTMLElement | null =>
  el.querySelector(`[data-fp-part="${name}"]`);

const bars = (el: Element): SVGPathElement[] => [
  ...el.querySelectorAll<SVGPathElement>('[data-fp-part="bar"]'),
];

const barChart = (): Promise<FpBarChart> =>
  mount(`<fp-bar-chart label="Per day" summary="150 today" data='${BARS}'></fp-bar-chart>`);

const lineChart = (): Promise<FpTimeSeriesChart> =>
  mount(
    `<fp-time-series-chart label="Balance" series='${SERIES}' data='${MONTHS}'></fp-time-series-chart>`,
  );

function press(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}

test("the droplet outline is irregular, never a circle", () => {
  const ends = [...dropletPath(0, 0, 10, 0.6, 0).matchAll(/ (-?[\d.]+),(-?[\d.]+)(?=C|Z)/g)].map(
    ([, x, y]) => Math.hypot(Number(x), Number(y)),
  );
  expect(ends.length).toBe(16);
  expect(Math.max(...ends) - Math.min(...ends)).toBeGreaterThan(1);
});

test("bars are named, roving and read with the keyboard", async () => {
  const el = await barChart();
  expect(el.getAttribute("role")).toBe("figure");
  expect(bars(el).map((bar) => bar.getAttribute("aria-label"))).toEqual([
    "Mon: 40",
    "Tue: 80",
    "Wed: 1,200",
  ]);
  expect(bars(el).map((bar) => bar.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
  expect(part(el, "readout")!.textContent).toBe("150 today");
  bars(el)[0].focus();
  expect(el.activeIndex).toBe(0);
  await userEvent.keyboard("{End}");
  expect(document.activeElement).toBe(bars(el)[2]);
  expect(part(el, "readout")!.textContent).toBe("1,200");
  expect(part(el, "bubble")!.textContent).toBe("Wed: 1,200");
  expect(getComputedStyle(bars(el)[2]).fill).toBeTruthy();
  expect(part(el, "bead")!.getAttribute("d")).toContain("C");
  await userEvent.keyboard("{Escape}");
  expect(el.activeIndex).toBe(-1);
  expect(part(el, "bubble")).toBeNull();
  expect(part(el, "bead")!.getAttribute("d")).toBeNull();
});

test("pointing at a bar highlights it and leaving clears it", async () => {
  await reducedMotion("reduce");
  const el = await barChart();
  await userEvent.hover(bars(el)[1]);
  expect(el.activeIndex).toBe(1);
  expect(bars(el)[1].hasAttribute("data-active")).toBe(true);
  await expect
    .poll(() => getComputedStyle(bars(el)[1]).fill)
    .toBe(resolved("color", "var(--fp-ink-text-strong)"));
  await userEvent.unhover(el);
  expect(el.activeIndex).toBe(-1);
  await reducedMotion("no-preference");
});

test("the bead loop runs only while a point is read and never under reduced motion", async () => {
  await reducedMotion("no-preference");
  const el = await barChart();
  expect(el.animating).toBe(false);
  bars(el)[0].focus();
  await expect.poll(() => el.animating).toBe(true);
  const first = part(el, "bead")!.getAttribute("d");
  await expect.poll(() => part(el, "bead")!.getAttribute("d")).not.toBe(first);
  await reducedMotion("reduce");
  await expect.poll(() => el.animating).toBe(false);
  const still = part(el, "bead")!.getAttribute("d");
  await tick();
  expect(part(el, "bead")!.getAttribute("d")).toBe(still);
  await reducedMotion("no-preference");
});

test("loading and empty replace the plot and recover", async () => {
  const el = await barChart();
  el.loading = true;
  await tick();
  expect(el.getAttribute("aria-busy")).toBe("true");
  expect(el.querySelector("svg")).toBeNull();
  expect(part(el, "message")!.textContent).toContain("Loading");
  expect(el.querySelector("fp-spinner")).toBeTruthy();
  el.loading = false;
  el.data = [];
  await tick();
  expect(part(el, "text")!.textContent).toBe("No data yet");
  expect(el.querySelector("fp-spinner")).toBeNull();
  el.data = [{ label: "Thu", value: 5 }];
  await tick();
  expect(bars(el).length).toBe(1);
  expect(part(el, "message")).toBeNull();
});

test("removing a chart stops its loop and returning keeps one plot", async () => {
  await reducedMotion("no-preference");
  const el = await barChart();
  bars(el)[0].focus();
  await expect.poll(() => el.animating).toBe(true);
  el.remove();
  expect(el.animating).toBe(false);
  document.body.append(el);
  await tick();
  expect(el.querySelectorAll("svg").length).toBe(1);
  expect(bars(el).length).toBe(3);
  expect(el.activeIndex).toBe(-1);
});

test("the time series plot is a slider over time", async () => {
  const el = await lineChart();
  const plot = part(el, "plot")!;
  expect(plot.getAttribute("role")).toBe("slider");
  expect(plot.getAttribute("aria-valuemax")).toBe("2");
  plot.focus();
  expect(el.activeIndex).toBe(2);
  expect(plot.getAttribute("aria-valuetext")).toBe("August: 1,204 ZNN, 8,410 QSR");
  press(plot, "ArrowLeft");
  expect(plot.getAttribute("aria-valuenow")).toBe("1");
  expect(part(el, "moment")!.textContent).toBe("July");
  press(plot, "Home");
  expect(el.activeIndex).toBe(0);
  expect(el.querySelectorAll('[data-fp-part="bead"][d]').length).toBe(2);
  expect(part(el, "crosshair")!.getAttribute("height")).toBe("160");
  press(plot, "Escape");
  expect(el.activeIndex).toBe(-1);
  expect(part(el, "bubble")).toBeNull();
  expect(el.querySelectorAll('[data-fp-part="bead"][d]').length).toBe(0);
});

test("scrubbing with the pointer reads the nearest moment", async () => {
  const el = await lineChart();
  const plot = part(el, "plot")!;
  const box = plot.getBoundingClientRect();
  plot.dispatchEvent(
    new PointerEvent("pointermove", {
      clientX: box.left + box.width / 2,
      clientY: box.top + 10,
      bubbles: true,
      composed: true,
    }),
  );
  expect(el.activeIndex).toBe(1);
  el.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
  expect(el.activeIndex).toBe(-1);
});

test("incomplete steps are dashed and the legend names each series", async () => {
  const el = await lineChart();
  expect(el.querySelectorAll('[data-fp-part="pending"]').length).toBe(0);
  el.incomplete = 1;
  await tick();
  const pending = el.querySelectorAll('[data-fp-part="pending"]');
  expect(pending.length).toBe(2);
  expect(getComputedStyle(pending[0]).strokeDasharray).toBe("4px, 4px");
  expect(part(el, "legend")!.textContent).toBe("ZNNQSR");
  el.loading = true;
  await tick();
  expect(part(el, "plot")!.getAttribute("role")).toBeNull();
  expect(part(el, "plot")!.getAttribute("tabindex")).toBeNull();
  expect(part(el, "legend")).toBeTruthy();
});
