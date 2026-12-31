import { expect, test, vi } from "vitest";

import "@znn/fp-icons";

import { FpBalanceChart, type FpBalanceSeries } from "../src/components/balance-chart.ts";
import { FpComposedChart, type FpDailyRow } from "../src/components/composed-chart.ts";
import { FpCountryNodeMap, type FpNodePlace } from "../src/components/country-node-map.ts";
import { FpHolderBubbleMap } from "../src/components/holder-bubble-map.ts";
import { FpLiquidLineChart } from "../src/components/liquid-line-chart.ts";
import { FpSankeyChart } from "../src/components/sankey-chart.ts";
import { FpSparklineChart } from "../src/components/sparkline-chart.ts";
import { FpTreemapChart, type FpTreeNode } from "../src/components/treemap-chart.ts";
import { FpWaterfallChart } from "../src/components/waterfall-chart.ts";
import { ZNN_TOKEN_STANDARD } from "../src/runtime/amount.ts";
import { reducedMotion, tick } from "./styles.ts";

import "../src/components/balance-chart.css";
import "../src/components/chart-shell.css";
import "../src/components/option.css";
import "../src/components/toggle-group.css";

FpBalanceChart.define();
FpComposedChart.define();
FpCountryNodeMap.define();
FpHolderBubbleMap.define();
FpLiquidLineChart.define();
FpSankeyChart.define();
FpSparklineChart.define();
FpTreemapChart.define();
FpWaterfallChart.define();

async function mount<T extends Element>(markup: string): Promise<T> {
  document.body.innerHTML = markup;
  await tick();
  await tick();
  return document.body.firstElementChild as T;
}

function press(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}

const one = <T extends Element = HTMLElement>(root: Element, selector: string): T =>
  root.querySelector<T>(selector)!;

const text = (root: Element, part: string): string =>
  one(root, `[data-fp-part="${part}"]`).textContent ?? "";

const day = (i: number): string => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);

const balance = (days: number): FpBalanceSeries[] => [
  {
    tokenStandard: ZNN_TOKEN_STANDARD,
    symbol: "ZNN",
    decimals: 8,
    rows: Array.from({ length: days }, (_, i) => ({
      utcDay: day(i),
      balance: String((100 + i) * 100000000),
    })),
  },
];

test("charts without a token render plain figures and do not warn (keep first)", async () => {
  const warn = vi.spyOn(console, "warn");
  const flow = await mount<FpSankeyChart>(`<fp-sankey-chart></fp-sankey-chart>`);
  flow.nodes = ["In", "Out"];
  flow.data = [{ source: 0, target: 1, value: "100000000" }];
  await tick();
  expect(flow.getAttribute("data-state")).toBe("ready");

  const tree = await mount<FpTreemapChart>(`<fp-treemap-chart></fp-treemap-chart>`);
  tree.data = TREE;
  await tick();
  expect(tree.getAttribute("data-state")).toBe("ready");

  const fall = await mount<FpWaterfallChart>(`<fp-waterfall-chart></fp-waterfall-chart>`);
  fall.data = [{ key: "in", label: "In", type: "initial", amount: "100000000" }];
  await tick();
  expect(fall.getAttribute("data-state")).toBe("ready");
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

test("balance zoom survives a data refresh and clears when the range changes", async () => {
  await reducedMotion("reduce");
  const el = await mount<FpBalanceChart>(`<fp-balance-chart></fp-balance-chart>`);
  el.data = balance(180);
  await tick();
  const whole = text(el, "summary");
  one(el, 'fp-icon-button[label="Zoom in"]').click();
  await tick();
  const zoomed = text(el, "summary");
  expect(zoomed).not.toBe(whole);

  el.data = balance(180);
  await tick();
  expect(text(el, "summary")).toBe(zoomed);

  el.range = "30d";
  await tick();
  expect(text(el, "summary")).toContain("went from 250.00 to 279.00");
  await reducedMotion("no-preference");
});

test("balance does not repeat date labels for a three day series", async () => {
  const el = await mount<FpBalanceChart>(
    `<fp-balance-chart style="width: 900px"></fp-balance-chart>`,
  );
  el.data = balance(3);
  await tick();
  const labels = [...el.querySelectorAll("text.ct-axis")].map((node) => node.textContent);
  expect(labels).toHaveLength(3);
  expect(new Set(labels).size).toBe(3);
});

test("narrow charts show the range select in place of the toggle group", async () => {
  const el = await mount<FpBalanceChart>(
    `<fp-balance-chart style="width: 360px"></fp-balance-chart>`,
  );
  el.data = balance(180);
  await tick();
  const shown = (selector: string): boolean => one(el, selector).checkVisibility();
  await expect.poll(() => shown(".ct-dock .ct-filter fp-select")).toBe(true);
  expect(shown(".ct-dock .ct-filter fp-toggle-group")).toBe(false);

  el.style.width = "900px";
  await expect.poll(() => shown(".ct-dock .ct-filter fp-toggle-group")).toBe(true);
  expect(shown(".ct-dock .ct-filter fp-select")).toBe(false);
});

const DAILY: FpDailyRow[] = Array.from({ length: 30 }, (_, i) => ({
  utcDay: day(i),
  tokenStandard: ZNN_TOKEN_STANDARD,
  transactionCount: String(10 + i),
  volume: "100000000",
  decimals: 8,
}));

test("composed chart reads the focused day, follows the range and hides series", async () => {
  await reducedMotion("reduce");
  const el = await mount<FpComposedChart>(
    `<fp-composed-chart style="width: 900px"></fp-composed-chart>`,
  );
  el.symbols = { [ZNN_TOKEN_STANDARD]: "ZNN" };
  el.data = DAILY;
  await tick();
  expect(el.querySelectorAll("g.ct-item")).toHaveLength(30);
  expect(text(el, "summary")).toContain("735 transactions");

  const plot = one(el, '[data-fp-part="plot"]');
  press(plot, "Home");
  expect(plot.getAttribute("aria-valuetext")).toContain("10 ZNN transactions");
  press(plot, "End");
  expect(plot.getAttribute("aria-valuetext")).toContain("39 ZNN transactions");

  el.range = "7d";
  await tick();
  expect(el.querySelectorAll("g.ct-item")).toHaveLength(7);
  expect(text(el, "summary")).toContain("252 transactions");
  await reducedMotion("no-preference");
});

const TREE: FpTreeNode = {
  key: "root",
  name: "All",
  children: [
    {
      key: "a",
      name: "Alpha",
      children: [
        { key: "a1", name: "A one", value: "600" },
        { key: "a2", name: "A two", value: "400" },
      ],
    },
    { key: "b", name: "Beta", children: [{ key: "b1", name: "B one", value: "500" }] },
  ],
};

test("treemap drills with Enter and keeps focus on the plot after a breadcrumb", async () => {
  await reducedMotion("reduce");
  const el = await mount<FpTreemapChart>(
    `<fp-treemap-chart style="width: 700px"></fp-treemap-chart>`,
  );
  el.data = TREE;
  await tick();
  const plot = one(el, '[data-fp-part="plot"]');
  const levels: (string | null)[] = [];
  el.addEventListener("chart-focus", (e) => {
    levels.push((e as CustomEvent<{ key: string | null }>).detail.key);
  });
  plot.focus();
  press(plot, "Home");
  press(plot, "Enter");
  await tick();
  expect(levels).toEqual(["a"]);

  const root = one<HTMLButtonElement>(el, ".ct-crumbs button");
  root.focus();
  root.click();
  await tick();
  expect(levels).toEqual(["a", null]);
  expect(document.activeElement).toBe(plot);
  await reducedMotion("no-preference");
});

test("sparkline and bubble map rename themselves with their data", async () => {
  const spark = await mount<FpSparklineChart>(
    `<fp-sparkline-chart name="ZNN"></fp-sparkline-chart>`,
  );
  spark.data = [
    { utcDay: day(0), volume: "100000000" },
    { utcDay: day(1), volume: "200000000" },
  ];
  await tick();
  expect(spark.getAttribute("aria-label")).toBe("ZNN volume per day");
  spark.name = "QSR";
  await tick();
  expect(spark.getAttribute("aria-label")).toBe("QSR volume per day");

  const bubbles = await mount<FpHolderBubbleMap>(
    `<fp-holder-bubble-map symbol="ZNN"></fp-holder-bubble-map>`,
  );
  bubbles.data = [
    { key: "top", name: "Top", holders: [{ address: "z1aaa", balance: "900000000" }] },
  ];
  await tick();
  expect(bubbles.getAttribute("aria-label")).toBe("ZNN holder bubble map");
  bubbles.symbol = "QSR";
  await tick();
  expect(bubbles.getAttribute("aria-label")).toBe("QSR holder bubble map");
  expect(bubbles.querySelectorAll('[data-fp-part="plot"]')).toHaveLength(1);
});

const PLACES: FpNodePlace[] = [
  {
    country: "DE",
    city: "Frankfurt",
    latitude: 50.11,
    longitude: 8.68,
    count: 14,
    versions: { "0.0.6": 14 },
  },
];

test("map zoom survives a data refresh", async () => {
  await reducedMotion("reduce");
  const el = await mount<FpCountryNodeMap>(
    `<fp-country-node-map style="width: 700px"></fp-country-node-map>`,
  );
  el.data = PLACES;
  await tick();
  const plot = one(el, '[data-fp-part="plot"]');
  one(el, 'fp-icon-button[label="Zoom in"]').click();
  await expect.poll(() => plot.hasAttribute("data-zoomed")).toBe(true);
  el.data = [{ ...PLACES[0]!, count: 15 }];
  await tick();
  expect(plot.hasAttribute("data-zoomed")).toBe(true);
  one(el, 'fp-icon-button[label="Reset zoom"]').click();
  await expect.poll(() => plot.hasAttribute("data-zoomed")).toBe(false);
  await reducedMotion("no-preference");
});

test("liquid line reads each day's counts without repeating date labels", async () => {
  await reducedMotion("reduce");
  const el = await mount<FpLiquidLineChart>(
    `<fp-liquid-line-chart style="width: 900px"></fp-liquid-line-chart>`,
  );
  el.data = [
    {
      key: "blocks",
      label: "Account blocks",
      tone: "znn",
      rows: [420, 610, 540].map((count, i) => ({ utcDay: day(i), count: String(count) })),
    },
  ];
  await tick();
  const labels = [...el.querySelectorAll("text.ct-axis")].map((node) => node.textContent);
  expect(labels).toHaveLength(3);
  expect(new Set(labels).size).toBe(3);
  const plot = one(el, '[data-fp-part="plot"]');
  press(plot, "Home");
  expect(plot.getAttribute("aria-valuetext")).toContain("420");
  press(plot, "ArrowRight");
  expect(plot.getAttribute("aria-valuetext")).toContain("610");
  await reducedMotion("no-preference");
});
