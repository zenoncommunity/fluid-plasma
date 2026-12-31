import { expect, test } from "vitest";

import "@znn/fp-icons";

import { FpCityNodeMap } from "../src/components/city-node-map.ts";
import { FpCountryNodeMap, type FpNodePlace } from "../src/components/country-node-map.ts";
import { FpLiquidLineChart, type FpLiquidSeries } from "../src/components/liquid-line-chart.ts";
import { FpSankeyChart, type FpFlowLink } from "../src/components/sankey-chart.ts";
import { reducedMotion, tick } from "./styles.ts";

FpSankeyChart.define();
FpCountryNodeMap.define();
FpCityNodeMap.define();
FpLiquidLineChart.define();

async function mount<T extends Element>(markup: string): Promise<T> {
  document.body.innerHTML = markup;
  await tick();
  await tick();
  return document.body.firstElementChild as T;
}

function press(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}

const SANKEY_NODES = ["Momentum rewards", "Staking", "Delegators", "Pillars"];
const SANKEY_LINKS: FpFlowLink[] = [
  { source: 0, target: 2, value: "40000000000" },
  { source: 0, target: 3, value: "60000000000" },
  { source: 1, target: 2, value: "25000000000" },
];

test("fp-sankey-chart renders nodes, ribbons, keyboard navigation, selection and dispose", async () => {
  const el = await mount<FpSankeyChart>(
    `<fp-sankey-chart symbol="ZNN" nodes='${JSON.stringify(SANKEY_NODES)}' data='${JSON.stringify(SANKEY_LINKS)}'></fp-sankey-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll(".ct-node").length).toBe(4);
  expect(el.querySelectorAll(".ct-flow").length).toBe(3);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  const selected: (string | null)[] = [];
  el.addEventListener("chart-select", (e) => {
    selected.push((e as CustomEvent<{ key: string | null }>).detail.key);
  });
  press(plot, "Home");
  expect(el.activeKey).toBe("Momentum rewards to Delegators");
  press(plot, "Enter");
  expect(selected).toEqual(["Momentum rewards to Delegators"]);

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
});

const NODE_PLACES: FpNodePlace[] = [
  {
    country: "DE",
    city: "Frankfurt",
    latitude: 50.11,
    longitude: 8.68,
    count: 14,
    versions: { "0.0.6": 10, "0.0.5": 4 },
  },
  {
    country: "US",
    city: "Ashburn",
    latitude: 39.04,
    longitude: -77.48,
    count: 9,
    versions: { "0.0.6": 9 },
  },
];

test("fp-country-node-map renders world choropleth, table alternative, keyboard and dispose", async () => {
  const el = await mount<FpCountryNodeMap>(
    `<fp-country-node-map data='${JSON.stringify(NODE_PLACES)}'></fp-country-node-map>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll(".ct-map-country").length).toBeGreaterThan(20);
  expect(el.querySelectorAll('.ct-map-country:not([data-level="0"])').length).toBe(2);
  expect(el.querySelectorAll("table.ct-table tbody tr").length).toBe(2);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  press(plot, "Home");
  expect(el.activeKey).toBe("DE");
  press(plot, "ArrowRight");
  expect(el.activeKey).toBe("US");

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
});

test("fp-city-node-map renders markers, shading toggle, keyboard and dispose", async () => {
  const el = await mount<FpCityNodeMap>(
    `<fp-city-node-map data='${JSON.stringify(NODE_PLACES)}'></fp-city-node-map>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll(".ct-map-dot").length).toBe(2);
  expect(el.querySelectorAll('.ct-map-country:not([data-level="0"])').length).toBe(2);

  el.shading = false;
  await tick();
  expect(el.querySelectorAll('.ct-map-country:not([data-level="0"])').length).toBe(0);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  const selected: (string | null)[] = [];
  el.addEventListener("chart-select", (e) => {
    selected.push((e as CustomEvent<{ key: string | null }>).detail.key);
  });
  press(plot, "Home");
  expect(el.activeKey).toBe("DE-Frankfurt");
  press(plot, "Enter");
  expect(selected).toEqual(["DE-Frankfurt"]);

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
});

const LIQUID_SERIES: FpLiquidSeries[] = [
  {
    key: "blocks",
    label: "Account blocks",
    tone: "znn",
    rows: [
      { utcDay: "2026-12-20", count: "420" },
      { utcDay: "2026-12-21", count: "610" },
      { utcDay: "2026-12-22", count: "540" },
    ],
  },
  {
    key: "sends",
    label: "Sends",
    tone: "qsr",
    rows: [
      { utcDay: "2026-12-20", count: "180" },
      { utcDay: "2026-12-21", count: "260" },
      { utcDay: "2026-12-22", count: "210" },
    ],
  },
];

test("fp-liquid-line-chart renders series, range filter, replay, reduced motion and dispose", async () => {
  await reducedMotion("reduce");
  const el = await mount<FpLiquidLineChart>(
    `<fp-liquid-line-chart data='${JSON.stringify(LIQUID_SERIES)}'></fp-liquid-line-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll(".ct-blobline path.ct-line").length).toBe(2);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  const hovers: (string | null)[] = [];
  el.addEventListener("chart-hover", (e) => {
    hovers.push((e as CustomEvent<{ key: string | null }>).detail.key);
  });
  press(plot, "Home");
  expect(el.activeKey).toBe("2026-12-20");
  expect(hovers).toContain("2026-12-20");

  el.replay();
  await tick();
  expect(el.getAttribute("data-state")).toBe("ready");

  const longRows = Array.from({ length: 45 }, (_, i) => ({
    utcDay: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10),
    count: String(300 + i * 5),
  }));
  el.data = [{ key: "blocks", label: "Account blocks", tone: "znn", rows: longRows }];
  el.range = "all";
  await tick();
  expect(el.querySelectorAll('fp-toggle-button[value="all"]').length).toBe(1);
  const zoomGroup = el.querySelector<HTMLElement>("fp-button-group.ct-zoom");
  expect(zoomGroup).not.toBeNull();
  const zoomButtons = zoomGroup!.querySelectorAll<HTMLElement>("fp-icon-button");
  expect(zoomButtons.length).toBe(3);
  expect(el.querySelectorAll("table tbody tr").length).toBe(45);
  zoomButtons[2]!.click();
  await tick();
  expect(el.querySelectorAll("table tbody tr").length).toBeLessThan(45);
  zoomButtons[1]!.click();
  await tick();
  expect(el.querySelectorAll("table tbody tr").length).toBe(45);

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
  await reducedMotion("no-preference");
});
