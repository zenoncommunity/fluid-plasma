import { expect, test } from "vitest";

import "@znn/fp-icons";

import { FpEpochBarsChart, type FpBarRow } from "../src/components/epoch-bars-chart.ts";
import { FpHourlyBarsChart } from "../src/components/hourly-bars-chart.ts";
import { FpPillarTableChart, type FpPillarRow } from "../src/components/pillar-table-chart.ts";
import { FpShareRingChart, type FpShareRingData } from "../src/components/share-ring-chart.ts";
import { ZNN_TOKEN_STANDARD } from "../src/runtime/amount.ts";
import { tick } from "./styles.ts";

FpEpochBarsChart.define();
FpHourlyBarsChart.define();
FpPillarTableChart.define();
FpShareRingChart.define();

async function mount<T extends Element>(markup: string): Promise<T> {
  document.body.innerHTML = markup;
  await tick();
  await tick();
  return document.body.firstElementChild as T;
}

function press(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}

const EPOCH_ROWS: FpBarRow[] = [
  { key: "1857", label: "1857", title: "Epoch 1857", value: "160" },
  { key: "1858", label: "1858", title: "Epoch 1858", value: "0" },
  { key: "1859", label: "1859", title: "Epoch 1859", value: null },
  { key: "1860", label: "1860", title: "Epoch 1860", value: "164" },
];

test("fp-epoch-bars-chart renders bars, missed/no-data stubs, keyboard and events", async () => {
  const el = await mount<FpEpochBarsChart>(
    `<fp-epoch-bars-chart highlight="1860" data='${JSON.stringify(EPOCH_ROWS)}'></fp-epoch-bars-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll("path.ct-bar").length).toBe(2);
  expect(el.querySelectorAll("rect.ct-missed").length).toBe(1);
  expect(el.querySelectorAll("rect.ct-nodata").length).toBe(1);
  expect(el.querySelector("[data-current]")).toBeTruthy();

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  const selected: (string | null)[] = [];
  el.addEventListener("chart-select", (e) => {
    selected.push((e as CustomEvent<{ key: string | null }>).detail.key);
  });
  press(plot, "Home");
  expect(el.activeKey).toBe("1857");
  press(plot, "Enter");
  expect(selected).toEqual(["1857"]);

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
});

test("fp-hourly-bars-chart buckets numeric counts, switches span, and disposes", async () => {
  const counts = Array.from({ length: 24 }, (_, i) => i + 1);
  const el = await mount<FpHourlyBarsChart>(
    `<fp-hourly-bars-chart data='${JSON.stringify(counts)}'></fp-hourly-bars-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll("g.ct-item").length).toBe(12);

  el.bucket = "1";
  await tick();
  expect(el.querySelectorAll("g.ct-item").length).toBe(24);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  press(plot, "End");
  expect(el.activeKey).toBe("h23");
  press(plot, "Escape");
  expect(el.activeKey).toBeNull();

  el.error = "Hourly feed unavailable";
  await tick();
  expect(el.getAttribute("data-state")).toBe("error");
  expect(el.querySelector('[role="alert"]')?.textContent).toBe("Hourly feed unavailable");
  el.remove();
  expect(el.childElementCount).toBe(0);
});

const PILLARS: FpPillarRow[] = [
  {
    name: "Pillar Alpha",
    weight: "41200000000000",
    epochs: [
      { epoch: 1858, producedMomentums: "160", expectedMomentums: "165" },
      { epoch: 1859, producedMomentums: "0", expectedMomentums: "165" },
      { epoch: 1860, producedMomentums: null, expectedMomentums: null },
    ],
  },
  {
    name: "Pillar Bravo",
    weight: "20000000000000",
    epochs: [
      { epoch: 1858, producedMomentums: "162", expectedMomentums: "165" },
      { epoch: 1859, producedMomentums: "163", expectedMomentums: "165" },
      { epoch: 1860, producedMomentums: "161", expectedMomentums: "165" },
    ],
  },
];

test("fp-pillar-table-chart renders rows, legend, keyboard strip, states and disposes", async () => {
  const el = await mount<FpPillarTableChart>(
    `<fp-pillar-table-chart legend data='${JSON.stringify(PILLARS)}'></fp-pillar-table-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll("tbody tr").length).toBe(2);
  expect(el.querySelector(".ct-scale")?.hasAttribute("hidden")).toBe(false);

  const stripPlot = el.querySelector<HTMLElement>('.ct-strip [data-fp-part="plot"]')!;
  const hovered: (string | null)[] = [];
  el.addEventListener("chart-hover", (e) => {
    hovered.push((e as CustomEvent<{ key: string | null }>).detail.key);
  });
  press(stripPlot, "Home");
  expect(hovered).toContain("1858");

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
});

const RING: FpShareRingData = {
  tokenStandard: ZNN_TOKEN_STANDARD,
  symbol: "ZNN",
  decimals: 8,
  part: "51234050000000",
  total: "548000000000000",
  partLabel: "Staked",
  restLabel: "Not staked",
};

test("fp-share-ring-chart renders isometric and flat rings, keyboard, empty state and disposes", async () => {
  const el = await mount<FpShareRingChart>(
    `<fp-share-ring-chart data='${JSON.stringify(RING)}'></fp-share-ring-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll(".ct-ring-iso-track").length).toBe(24);
  expect(el.querySelector(".ct-ring-head")?.textContent).toContain("%");

  el.perspective = "flat";
  await tick();
  expect(el.querySelectorAll(".ct-ring-track").length).toBe(24);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  press(plot, "Home");
  expect(el.activeKey).toBe("part");
  press(plot, "ArrowRight");
  expect(el.activeKey).toBe("rest");

  el.data = { ...RING, total: "0" };
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
});
