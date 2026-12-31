import { expect, test } from "vitest";

import "@znn/fp-icons";

import { FpBalanceChart, type FpBalanceSeries } from "../src/components/balance-chart.ts";
import { QSR_TOKEN_STANDARD, ZNN_TOKEN_STANDARD } from "../src/runtime/amount.ts";
import { reducedMotion, tick } from "./styles.ts";

FpBalanceChart.define();

const SERIES: FpBalanceSeries[] = [
  {
    tokenStandard: ZNN_TOKEN_STANDARD,
    symbol: "ZNN",
    decimals: 8,
    rows: [
      { utcDay: "2026-12-20", balance: "10000000000" },
      { utcDay: "2026-12-21", balance: "12000000000" },
      { utcDay: "2026-12-22", balance: "15000000000" },
    ],
  },
  {
    tokenStandard: QSR_TOKEN_STANDARD,
    symbol: "QSR",
    decimals: 8,
    rows: [
      { utcDay: "2026-12-20", balance: "50000000000" },
      { utcDay: "2026-12-21", balance: "60000000000" },
      { utcDay: "2026-12-22", balance: "80000000000" },
    ],
  },
];

async function mount(markup: string): Promise<FpBalanceChart> {
  document.body.innerHTML = markup;
  await tick();
  await tick();
  return document.body.firstElementChild as FpBalanceChart;
}

const part = (el: Element, name: string): HTMLElement | null =>
  el.querySelector(`[data-fp-part="${name}"]`);

function press(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}

test("renders balance series from JSON attribute, readout and stats", async () => {
  await reducedMotion("reduce");
  const el = await mount(`<fp-balance-chart data='${JSON.stringify(SERIES)}'></fp-balance-chart>`);
  expect(el.getAttribute("role")).toBe("figure");
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll("path.ct-line").length).toBe(2);
  expect(part(el, "readout")?.textContent).toContain("150.00");
  expect(part(el, "stats")?.textContent).toContain("ZNN high");
  expect(part(el, "stats")?.textContent).toContain("QSR low");
  await reducedMotion("no-preference");
});

test("supports keyboard reading, hover and select events", async () => {
  await reducedMotion("reduce");
  const el = await mount(`<fp-balance-chart data='${JSON.stringify(SERIES)}'></fp-balance-chart>`);
  const plot = part(el, "plot")!;
  const hovered: (string | null)[] = [];
  const selected: (string | null)[] = [];
  el.addEventListener("chart-hover", (e) => {
    hovered.push((e as CustomEvent<{ key: string | null }>).detail.key);
  });
  el.addEventListener("chart-select", (e) => {
    selected.push((e as CustomEvent<{ key: string | null }>).detail.key);
  });
  expect(plot.getAttribute("role")).toBe("slider");
  press(plot, "Home");
  expect(el.activeKey).toBe("2026-12-20");
  expect(hovered).toContain("2026-12-20");
  press(plot, "ArrowRight");
  expect(el.activeKey).toBe("2026-12-21");
  press(plot, "Enter");
  expect(selected).toEqual(["2026-12-21"]);
  press(plot, "Escape");
  expect(el.activeKey).toBeNull();
  await reducedMotion("no-preference");
});

test("updates data without remounting and handles loading, empty and error states", async () => {
  const el = await mount(`<fp-balance-chart data='${JSON.stringify(SERIES)}'></fp-balance-chart>`);
  el.loading = true;
  await tick();
  expect(el.getAttribute("data-state")).toBe("loading");
  expect(el.getAttribute("aria-busy")).toBe("true");
  expect(part(el, "notice")?.textContent).toContain("Loading");

  el.loading = false;
  el.error = "Network failed";
  await tick();
  expect(el.getAttribute("data-state")).toBe("error");
  expect(el.querySelector('[role="alert"]')?.textContent).toBe("Network failed");

  el.error = "";
  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  expect(part(el, "notice")?.textContent).toContain("No data yet");

  el.data = SERIES;
  await tick();
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll("path.ct-line").length).toBe(2);
});

test("disposes loop and listeners on disconnect and remounts cleanly", async () => {
  await reducedMotion("no-preference");
  const el = await mount(`<fp-balance-chart data='${JSON.stringify(SERIES)}'></fp-balance-chart>`);
  const plot = part(el, "plot")!;
  press(plot, "ArrowRight");
  await expect.poll(() => el.animating).toBe(true);
  el.remove();
  expect(el.animating).toBe(false);
  expect(el.childElementCount).toBe(0);
  document.body.append(el);
  await tick();
  await tick();
  expect(el.querySelectorAll("svg.ct-canvas").length).toBe(1);
});
