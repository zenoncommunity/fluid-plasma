import type {
  FpBalanceChart,
  FpCityNodeMap,
  FpComposedChart,
  FpCountryNodeMap,
  FpEpochBarsChart,
  FpHeatmapChart,
  FpHolderBubbleMap,
  FpHoldersTreemapChart,
  FpHourlyBarsChart,
  FpLiquidLineChart,
  FpPillarTableChart,
  FpSankeyChart,
  FpScatterChart,
  FpShareRingChart,
  FpSparklineChart,
  FpTreemapChart,
  FpWaterfallChart,
} from "@znn/fp";
import { dayTime, shortDay } from "../../../packages/components/src/runtime/charts/dates.ts";
import { toChartNumber } from "../../../packages/components/src/runtime/charts/format.ts";
import { createRollingText } from "../../../packages/components/src/runtime/charts/readout.ts";
import {
  activity,
  balanceData,
  dailyData,
  epochData,
  flows,
  holderBubbles,
  holders,
  hourlyCounts,
  pillarRows,
  pillarWeights,
  rings,
  scatterData,
  sparkRows,
  supply,
  whoHolds,
} from "../data/charts/data.ts";
import { nodePlaces } from "../data/charts/map-data.ts";
import { sampleLiquidData } from "../lib/chart-catalog.ts";

let ac: AbortController | null = null;
let stoppers: (() => void)[] = [];

function cleanup(): void {
  ac?.abort();
  ac = null;
  for (const stop of stoppers) stop();
  stoppers = [];
}

function hydrateSparkCard(card: Element, index: number, signal: AbortSignal): void {
  const row = sparkRows[index];
  if (!row) return;
  const when = card.querySelector<HTMLElement>("[data-spark-when]");
  const figure = card.querySelector<HTMLElement>("[data-spark-figure]");
  const value = figure?.querySelector<HTMLElement>("fp-amount");
  const missing = card.querySelector<HTMLElement>("[data-spark-missing]");
  const delta = card.querySelector<HTMLElement>("[data-spark-delta]");
  if (!when || !figure || !value || !missing || !delta) return;

  const present = row.rows.flatMap((item) => (item.volume === null ? [] : [item.volume]));
  const byDay = new Map(row.rows.map((item) => [item.utcDay, item]));
  const firstValue = toChartNumber(present[0] ?? "0", row.decimals);
  const change = createRollingText(delta);
  stoppers.push(change.stop);

  const read = (day: string | null): void => {
    const at = day ? byDay.get(day) : undefined;
    const raw = at ? at.volume : (present[present.length - 1] ?? null);
    when.textContent = at ? shortDay(dayTime(at.utcDay)) : "30 days";
    figure.hidden = raw === null;
    missing.hidden = raw !== null;
    if (raw !== null) {
      value.toggleAttribute("short", !at);
      value.setAttribute("value", raw);
    }
    delta.hidden = raw === null;
    if (raw === null) return;
    const moved = Math.round(
      ((toChartNumber(raw, row.decimals) - firstValue) / (firstValue || 1)) * 100,
    );
    change(`${moved >= 0 ? "Up" : "Down"} ${Math.abs(moved)}%`);
    delta.dataset.direction = moved >= 0 ? "up" : "down";
  };

  read(null);
  card.addEventListener(
    "chart-hover",
    (event) => {
      read((event as CustomEvent<{ key: string | null }>).detail.key);
    },
    { signal },
  );
}

async function hydrateElement(el: HTMLElement, signal: AbortSignal): Promise<void> {
  const demo = el.dataset.chartDemo;
  if (!demo) return;
  await customElements.whenDefined(el.localName);
  if (signal.aborted || !el.isConnected) return;

  const idx = Number(el.dataset.chartIndex ?? "0");
  switch (demo) {
    case "balance":
      (el as FpBalanceChart).data = balanceData.series;
      break;
    case "epochs":
      (el as FpEpochBarsChart).data = epochData.rows;
      break;
    case "table":
      (el as FpPillarTableChart).data = pillarRows;
      break;
    case "hourly":
      (el as FpHourlyBarsChart).data = hourlyCounts;
      break;
    case "rings":
      (el as FpShareRingChart).data = rings[idx] ?? rings[0]!;
      break;
    case "composed": {
      const chart = el as FpComposedChart;
      chart.symbols = dailyData.symbols;
      chart.data = dailyData.rows;
      break;
    }
    case "heatmap":
      (el as FpHeatmapChart).data = activity.rows;
      break;
    case "treemap": {
      const trees = [pillarWeights, holders];
      (el as FpTreemapChart).data = (trees[idx] ?? trees[0]!).root;
      break;
    }
    case "holders":
      (el as FpHoldersTreemapChart).data = whoHolds.groups;
      break;
    case "bubbles": {
      const chart = el as FpHolderBubbleMap;
      chart.others = holderBubbles.others ?? [];
      chart.transfers = holderBubbles.links ?? [];
      chart.data = holderBubbles.groups;
      break;
    }
    case "scatter":
      (el as FpScatterChart).data = scatterData.pillars;
      break;
    case "sparkline": {
      const chart = el as FpSparklineChart;
      const row = sparkRows[idx] ?? sparkRows[0]!;
      chart.card = false;
      chart.data = row.rows;
      const card = el.closest("[data-spark-card]");
      if (card) hydrateSparkCard(card, idx, signal);
      break;
    }
    case "waterfall":
      (el as FpWaterfallChart).data = supply.steps;
      break;
    case "sankey": {
      const chart = el as FpSankeyChart;
      chart.nodes = flows.nodes;
      chart.data = flows.links;
      break;
    }
    case "countries":
      (el as FpCountryNodeMap).data = nodePlaces.places;
      break;
    case "cities":
      (el as FpCityNodeMap).data = nodePlaces.places;
      break;
    case "liquid":
      (el as FpLiquidLineChart).data = sampleLiquidData();
      break;
  }

  if ("chartSelectable" in el.dataset) {
    el.addEventListener(
      "chart-select",
      (event) => {
        const key = (event as CustomEvent<{ key: string | null }>).detail.key;
        if (!key) return;
        const selectable = el as HTMLElement & { selected: string };
        selectable.selected = selectable.selected === key ? "" : key;
        if (demo === "bubbles") {
          const pick = el.parentElement?.querySelector<HTMLElement>("[data-bubbles-pick]");
          if (pick) pick.textContent = selectable.selected ? `Selected ${selectable.selected}` : "";
        }
      },
      { signal },
    );
  }
}

function bindPlaygroundMirror(signal: AbortSignal): void {
  for (const root of document.querySelectorAll<HTMLElement>("[data-playground]")) {
    const stage = root.querySelector<HTMLElement>("[data-playground-stage]");
    if (!stage) continue;
    root.addEventListener(
      "playground-change",
      (event) => {
        const detail = (
          event as CustomEvent<{ target: HTMLElement; name: string; value: string | null }>
        ).detail;
        if (!detail?.target) return;
        const peers = [...stage.querySelectorAll<HTMLElement>(detail.target.localName)].filter(
          (peer) => peer !== detail.target,
        );
        for (const peer of peers) {
          if (
            detail.name === "label" ||
            detail.name === "name" ||
            detail.name === "token" ||
            detail.name === "symbol"
          ) {
            continue;
          }
          if (detail.value === null) peer.removeAttribute(detail.name);
          else peer.setAttribute(detail.name, detail.value);
        }
      },
      { signal },
    );
    root.addEventListener(
      "playground-reset",
      () => {
        for (const el of stage.querySelectorAll<FpSparklineChart>("fp-sparkline-chart")) {
          el.card = false;
        }
      },
      { signal },
    );
  }
}

function mount(): void {
  cleanup();
  const targets = [...document.querySelectorAll<HTMLElement>("[data-chart-demo]")];
  if (!targets.length) return;
  ac = new AbortController();
  const { signal } = ac;
  for (const el of targets) {
    void hydrateElement(el, signal);
  }
  bindPlaygroundMirror(signal);
}

mount();
document.addEventListener("astro:page-load", mount);
document.addEventListener("astro:before-swap", cleanup);
