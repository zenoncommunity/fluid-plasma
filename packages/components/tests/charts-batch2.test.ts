import { expect, test } from "vitest";

import "@znn/fp-icons";

import { FpComposedChart, type FpDailyRow } from "../src/components/composed-chart.ts";
import { FpHeatmapChart, type FpHeatmapRow } from "../src/components/heatmap-chart.ts";
import {
  FpHoldersTreemapChart,
  type FpHolderGroup,
} from "../src/components/holders-treemap-chart.ts";
import { FpTreemapChart, type FpTreeNode } from "../src/components/treemap-chart.ts";
import { QSR_TOKEN_STANDARD, ZNN_TOKEN_STANDARD } from "../src/runtime/amount.ts";
import { tick } from "./styles.ts";

FpComposedChart.define();
FpHeatmapChart.define();
FpTreemapChart.define();
FpHoldersTreemapChart.define();

async function mount<T extends Element>(markup: string): Promise<T> {
  document.body.innerHTML = markup;
  await tick();
  await tick();
  return document.body.firstElementChild as T;
}

function press(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}

const SYMBOLS = { [ZNN_TOKEN_STANDARD]: "ZNN", [QSR_TOKEN_STANDARD]: "QSR" };
const DAILY_ROWS: FpDailyRow[] = [
  {
    utcDay: "2026-12-20",
    tokenStandard: ZNN_TOKEN_STANDARD,
    transactionCount: "100",
    volume: "120000000000",
    decimals: 8,
  },
  {
    utcDay: "2026-12-20",
    tokenStandard: QSR_TOKEN_STANDARD,
    transactionCount: "60",
    volume: "450000000000",
    decimals: 8,
  },
  {
    utcDay: "2026-12-21",
    tokenStandard: ZNN_TOKEN_STANDARD,
    transactionCount: "130",
    volume: "160000000000",
    decimals: 8,
  },
  {
    utcDay: "2026-12-21",
    tokenStandard: QSR_TOKEN_STANDARD,
    transactionCount: "75",
    volume: "520000000000",
    decimals: 8,
  },
];

test("fp-composed-chart renders bars and volume line, keyboard and states", async () => {
  const el = await mount<FpComposedChart>(
    `<fp-composed-chart symbols='${JSON.stringify(SYMBOLS)}' data='${JSON.stringify(DAILY_ROWS)}'></fp-composed-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll("path.ct-bar").length).toBe(4);
  expect(el.querySelectorAll("path.ct-line").length).toBe(1);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  press(plot, "Home");
  expect(el.activeKey).toBe("2026-12-20");
  press(plot, "ArrowRight");
  expect(el.activeKey).toBe("2026-12-21");

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
});

const HEAT_ROWS: FpHeatmapRow[] = [
  { utcDay: "2026-12-18", value: "0" },
  { utcDay: "2026-12-19", value: "120" },
  { utcDay: "2026-12-21", value: "380" },
];

test("fp-heatmap-chart distinguishes zero and missing days, supports keyboard and dispose", async () => {
  const el = await mount<FpHeatmapChart>(
    `<fp-heatmap-chart data='${JSON.stringify(HEAT_ROWS)}'></fp-heatmap-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll("rect.ct-day").length).toBe(4);
  expect(el.querySelectorAll("rect.ct-day-nodata").length).toBe(1);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  press(plot, "Home");
  expect(el.activeKey).toBe("2026-12-18");
  press(plot, "End");
  expect(el.activeKey).toBe("2026-12-21");

  el.loading = true;
  await tick();
  expect(el.getAttribute("data-state")).toBe("loading");
  el.remove();
  expect(el.childElementCount).toBe(0);
});

const TREE: FpTreeNode = {
  key: "root",
  name: "All pillars",
  children: [
    {
      key: "producing",
      name: "Producing",
      children: [
        { key: "p1", name: "Pillar 01", value: "600000000000" },
        { key: "p2", name: "Pillar 02", value: "400000000000" },
      ],
    },
    {
      key: "stopped",
      name: "Stopped",
      children: [{ key: "p3", name: "Pillar 03", value: "200000000000" }],
    },
  ],
};

test("fp-treemap-chart renders nested tiles, drills down with Enter and exits with Escape", async () => {
  const el = await mount<FpTreemapChart>(
    `<fp-treemap-chart symbol="ZNN" token="${ZNN_TOKEN_STANDARD}" data='${JSON.stringify(TREE)}'></fp-treemap-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  expect(el.querySelectorAll(".ct-cell").length).toBe(3);

  const plot = el.querySelector<HTMLElement>('[data-fp-part="plot"]')!;
  const focused: (string | null)[] = [];
  el.addEventListener("chart-focus", (e) => {
    focused.push((e as CustomEvent<{ key: string | null }>).detail.key);
  });
  press(plot, "Home");
  press(plot, "Enter");
  expect(focused).toEqual(["producing"]);
  expect(el.querySelectorAll(".ct-cell").length).toBe(2);

  press(plot, "Escape");
  expect(focused).toEqual(["producing", null]);
  expect(el.querySelectorAll(".ct-cell").length).toBe(3);
  el.remove();
  expect(el.childElementCount).toBe(0);
});

const HOLDER_GROUPS: FpHolderGroup[] = [
  {
    key: "top",
    name: "Top holders",
    holders: [
      { address: "z1qalpha00000000000000000000000000000000", balance: "50000000000" },
      { address: "z1qbravo00000000000000000000000000000000", balance: "30000000000" },
    ],
  },
  {
    key: "rest",
    name: "Everyone else",
    balance: "20000000000",
    count: 42,
  },
];

test("fp-holders-treemap-chart renders groups, roving keyboard links, events and empty state", async () => {
  const el = await mount<FpHoldersTreemapChart>(
    `<fp-holders-treemap-chart symbol="ZNN" data='${JSON.stringify(HOLDER_GROUPS)}'></fp-holders-treemap-chart>`,
  );
  expect(el.getAttribute("data-state")).toBe("ready");
  const cells = [...el.querySelectorAll<HTMLElement>(".hm-cell")];
  expect(cells.length).toBe(3);
  expect(cells[0]!.tagName).toBe("A");
  expect(cells[2]!.getAttribute("role")).toBe("img");

  const hovered: (string | null)[] = [];
  el.addEventListener("chart-hover", (e) => {
    hovered.push((e as CustomEvent<{ key: string | null }>).detail.key);
  });
  cells[0]!.focus();
  expect(hovered).toContain("z1qalpha00000000000000000000000000000000");
  press(cells[0]!, "ArrowRight");
  expect(document.activeElement).toBe(cells[1]);

  el.data = [];
  await tick();
  expect(el.getAttribute("data-state")).toBe("empty");
  el.remove();
  expect(el.childElementCount).toBe(0);
});
