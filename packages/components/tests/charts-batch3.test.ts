import { expect, test } from "vitest";

import "@znn/fp-icons";

import { FpHolderBubbleMap, type FpHolderLink } from "../src/components/holder-bubble-map.ts";
import { type FpHolderGroup } from "../src/components/holders-treemap-chart.ts";
import { FpScatterChart, type FpScatterPillar } from "../src/components/scatter-chart.ts";
import { FpSparklineChart, type FpSparkPoint } from "../src/components/sparkline-chart.ts";
import { FpWaterfallChart, type FpSupplyStep } from "../src/components/waterfall-chart.ts";
import { QSR_TOKEN_STANDARD } from "../src/runtime/amount.ts";
import { reducedMotion, tick } from "./styles.ts";

FpHolderBubbleMap.define();
FpScatterChart.define();
FpSparklineChart.define();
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

const BUBBLE_GROUPS: FpHolderGroup[] = [
  {
    key: "top",
    name: "Top holders",
    holders: [
      { address: "z1qalpha00000000000000000000000000000000", balance: "50000000000" },
      { address: "z1qbravo00000000000000000000000000000000", balance: "30000000000" },
    ],
  },
  { key: "rest", name: "Everyone else", balance: "20000000000", count: 15 },
];
const BUBBLE_LINKS: FpHolderLink[] = [
  {
    from: "z1qalpha00000000000000000000000000000000",
    to: "z1qbravo00000000000000000000000000000000",
  },
];

test("fp-holder-bubble-map renders packed blobs, transfer links, selection and keyboard", async () => {
  const el = await mount<FpHolderBubbleMap>(
    `<fp-holder-bubble-map symbol="ZNN" data='${JSON.stringify(BUBBLE_GROUPS)}' transfers='${JSON.stringify(BUBBLE_LINKS)}'></fp-holder-bubble-map>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll(".hb-blob").length).toBe(2);
  expect(el.querySelectorAll(".hb-links line").length).toBe(1);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  const selected: (string | null)[] = [];
  el.addEventListener("chart-select", (e) => {
    selected.push((e as CustomEvent<{ key: string | null }>).detail.key);
  });
  press(plot, "Home");
  expect(el.activeKey).toBe("z1qalpha00000000000000000000000000000000");
  press(plot, "Enter");
  expect(selected).toEqual(["z1qalpha00000000000000000000000000000000"]);

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
});

const SCATTER_PILLARS: FpScatterPillar[] = [
  {
    name: "Pillar 01",
    weight: "15000000000000",
    delegatorCount: "120",
    momentumCount: "48000",
    producing: true,
    delegateRate: { numerator: "640", denominator: "10000" },
    ownerRate: { numerator: "980", denominator: "10000" },
  },
  {
    name: "Pillar 02",
    weight: "5000000000000",
    delegatorCount: "40",
    momentumCount: "900",
    producing: false,
  },
];

test("fp-scatter-chart renders points, no-APR hollow dot, keyboard and empty state", async () => {
  const el = await mount<FpScatterChart>(
    `<fp-scatter-chart data='${JSON.stringify(SCATTER_PILLARS)}'></fp-scatter-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll(".ct-dot").length).toBe(2);
  expect(el.querySelectorAll(".ct-hollow").length).toBe(1);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  press(plot, "Home");
  expect(el.activeKey).toBe("Pillar 02");
  press(plot, "End");
  expect(el.activeKey).toBe("Pillar 01");

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
});

const SPARK_POINTS: FpSparkPoint[] = [
  { utcDay: "2026-12-20", volume: "10000000000" },
  { utcDay: "2026-12-21", volume: null },
  { utcDay: "2026-12-22", volume: "18000000000" },
];

test("fp-sparkline-chart renders line/bar variants, keyboard reading and dispose", async () => {
  await reducedMotion("reduce");
  const el = await mount<FpSparklineChart>(
    `<fp-sparkline-chart name="ZNN" data='${JSON.stringify(SPARK_POINTS)}'></fp-sparkline-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll("path.ct-line").length).toBe(2);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  press(plot, "Home");
  expect(el.activeKey).toBe("2026-12-20");
  expect(plot.hasAttribute("data-reading")).toBe(true);
  press(plot, "Escape");
  expect(plot.hasAttribute("data-reading")).toBe(false);

  el.variant = "bar";
  await tick();
  expect(el.querySelectorAll("path.ct-bar").length).toBe(3);

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
  await reducedMotion("no-preference");
});

const SUPPLY_STEPS: FpSupplyStep[] = [
  { key: "start", label: "Start", type: "initial", amount: "100000000000" },
  { key: "mint", label: "Mint", type: "gain", amount: "20000000000" },
  { key: "burn", label: "Burn", type: "loss", amount: "5000000000" },
  { key: "total", label: "Supply", type: "total" },
];

test("fp-waterfall-chart computes running BigInt totals, connectors, keyboard and dispose", async () => {
  const el = await mount<FpWaterfallChart>(
    `<fp-waterfall-chart symbol="QSR" token="${QSR_TOKEN_STANDARD}" data='${JSON.stringify(SUPPLY_STEPS)}'></fp-waterfall-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll("path.ct-bar").length).toBe(4);
  expect(el.querySelectorAll("line.ct-connector").length).toBe(3);
  expect(el.querySelector('[data-fp-part="readout"]')?.textContent).toContain("1,150.00");

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  press(plot, "Home");
  expect(el.activeKey).toBe("start");
  press(plot, "ArrowRight");
  expect(el.activeKey).toBe("mint");

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
});
