/**
 * Registers `<fp-balance-chart>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconArrowsOut } from "@znn/fp-icons/icons/arrows-out.ts";
import { iconFunnel } from "@znn/fp-icons/icons/funnel.ts";
import { iconMagnifyingGlassMinus } from "@znn/fp-icons/icons/magnifying-glass-minus.ts";
import { iconMagnifyingGlassPlus } from "@znn/fp-icons/icons/magnifying-glass-plus.ts";
import { presetFor, windowDays } from "../runtime/charts/controls.ts";
import {
  CHART_DAY_MS,
  dayTime,
  isoDay,
  longDay,
  monthName,
  shortDay,
} from "../runtime/charts/dates.ts";
import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import {
  compactNumber,
  formatChartAmount,
  formatPercent,
  shareOf,
  toChartNumber,
  tokenTone,
} from "../runtime/charts/format.ts";
import {
  chartLabel,
  chartSvg,
  drawLineSeries,
  endBlob,
  gridLine,
  linearScale,
  stepDomain,
  widestText,
  type ChartCurve,
  type ChartXY,
} from "../runtime/charts/scale.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
  type FpChartFigure,
  type FpChartHandle,
  type FpChartHead,
  type FpChartTooltip,
} from "../runtime/charts/types.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { FpAmount } from "./amount.ts";
import { FpButtonGroup } from "./button-group.ts";
import { FpIconButton } from "./icon-button.ts";
import { FpOption } from "./option.ts";
import { FpPopover } from "./popover.ts";
import { FpSelect } from "./select.ts";
import { FpToggleButton, FpToggleGroup } from "./toggle-group.ts";

FpIcon.provide([iconArrowsOut, iconFunnel, iconMagnifyingGlassMinus, iconMagnifyingGlassPlus]);
FpAmount.define();
FpButtonGroup.define();
FpIconButton.define();
FpOption.define();
FpPopover.define();
FpSelect.define();
FpToggleButton.define();
FpToggleGroup.define();

/** Closing token balance for one UTC day. */
export interface FpBalanceRow {
  /** Calendar date in UTC. */
  utcDay: string;
  /** Token balance in base units. */
  balance: string;
}

/** Daily balances for a single token. */
export interface FpBalanceSeries {
  /** Zenon token standard identifying the asset. */
  tokenStandard: string;
  /** Ticker shown alongside the amount. */
  symbol: string;
  /** Number of fractional digits in one whole token. */
  decimals: number;
  /** Ordered samples for this series. */
  rows: FpBalanceRow[];
}

/** History window for the balance series. */
export type FpBalanceRange = "30d" | "90d" | "1y" | "all";
/** Placement of the balance chart readout. */
export type FpBalancePlacement = "below" | "top-left" | "top-right";

interface BalanceEngineOptions extends FpChartCommonOptions {
  range: FpBalanceRange;
  placement: FpBalancePlacement;
  curve: ChartCurve;
  glow: boolean;
  area: boolean;
  dots: boolean;
  connect: boolean;
  zero: boolean;
  height: number;
  hidden: string[];
  yDomains?: Record<string, [number, number]>;
  formatValue(raw: string, decimals: number): string;
  formatAxis(value: number): string;
}

const BALANCE_RANGES: [FpBalanceRange, string, number, string][] = [
  ["30d", "30D", 30, "Past 30 days"],
  ["90d", "90D", 90, "Past 90 days"],
  ["1y", "1Y", 365, "Past year"],
  ["all", "All", Number.POSITIVE_INFINITY, "All time"],
];
const BALANCE_STEPS = 4;
const BALANCE_AXIS_GAP = 8;
const BALANCE_END_ROOM = 8;
const BALANCE_END_RADIUS = 5.5;
const BALANCE_SPANS = BALANCE_RANGES.map(([range, , days]): [FpBalanceRange, number] => [
  range,
  days,
]);
const balancePickedDays = (range: FpBalanceRange): number =>
  BALANCE_SPANS.find(([key]) => key === range)?.[1] ?? 365;

function balanceDayBounds(seriesList: FpBalanceSeries[]): {
  min: number;
  max: number;
  total: number;
} {
  let min = Infinity;
  let max = -Infinity;
  for (const series of seriesList) {
    for (const row of series.rows) {
      const t = dayTime(row.utcDay);
      if (t < min) min = t;
      if (t > max) max = t;
    }
  }
  return { min, max, total: Math.round((max - min) / CHART_DAY_MS) + 1 };
}

function balanceTotalDays(seriesList: FpBalanceSeries[]): number {
  return balanceDayBounds(seriesList).total;
}

function balanceShownRange(
  options: BalanceEngineOptions,
  seriesList: FpBalanceSeries[],
  total = balanceTotalDays(seriesList),
): FpBalanceRange | "" {
  const days = windowDays(options.zoom, balancePickedDays(options.range), total);
  return presetFor(BALANCE_SPANS, options.range, days, total);
}

const BALANCE_DEFINITION: FpChartDefinition<FpBalanceSeries[], BalanceEngineOptions> = {
  name: "Account balance history",
  title: "Balance history",
  defaults: {
    ...CHART_COMMON_DEFAULTS,
    range: "1y",
    placement: "below",
    curve: "monotone",
    glow: true,
    area: true,
    dots: true,
    connect: false,
    zero: true,
    height: 260,
    hidden: [],
    formatValue: formatChartAmount,
    formatAxis: compactNumber,
  },
  isEmpty: (seriesList) => seriesList.every((series) => series.rows.length === 0),
  readout: true,
  card: false,
  legendPopover: true,
  filters: [
    {
      key: "range",
      label: "Range",
      side: "start",
      choices: () => BALANCE_RANGES.map(([range, text]) => [range, text]),
      value: balanceShownRange,
      patch: (range) => ({ range: range as FpBalanceRange }),
      inPlot: ({ placement }) =>
        placement === "below" ? null : placement === "top-left" ? "start" : "end",
    },
  ],
  zoom: { total: balanceTotalDays, picked: (options) => balancePickedDays(options.range) },
  toggle(key, options, seriesList) {
    const hidden = options.hidden.includes(key)
      ? options.hidden.filter((item) => item !== key)
      : [...options.hidden, key];
    return hidden.length < seriesList.length ? { hidden } : {};
  },
  draw({ canvas, width, id, data: seriesList, options }) {
    const height = options.height;
    const visible = seriesList
      .filter((series) => !options.hidden.includes(series.tokenStandard))
      .slice(0, 2);
    const { max: end, total } = balanceDayBounds(seriesList);
    const days = windowDays(options.zoom, balancePickedDays(options.range), total);
    const start = end - (days - 1) * CHART_DAY_MS;
    const preset = balanceShownRange(options, seriesList, total);
    const period = BALANCE_RANGES.find(([range]) => range === preset)?.[3] ?? `Past ${days} days`;
    const span = Array.from(
      { length: Math.round((end - start) / CHART_DAY_MS) + 1 },
      (_, i) => start + i * CHART_DAY_MS,
    );
    const values = visible.map((series) => {
      const rows = new Map(series.rows.map((row) => [row.utcDay, row.balance]));
      return span.map((time) => {
        const raw = rows.get(isoDay(time));
        return raw === undefined ? null : { raw, value: toChartNumber(raw, series.decimals) };
      });
    });
    const margin = {
      top: options.placement === "below" ? 12 : 56,
      right: BALANCE_END_ROOM,
      bottom: 24,
      left: 0,
    };
    const bottom = height - margin.bottom;
    const axes = visible.map((series, s) => {
      const present = values[s]!.flatMap((item) => (item ? [item.value] : []));
      const fixed = options.yDomains?.[series.tokenStandard];
      const low = options.zero ? 0 : Math.min(...present);
      const domain = fixed ?? stepDomain(low, Math.max(...present, low), BALANCE_STEPS);
      return { domain, y: linearScale(domain[0], domain[1], bottom, margin.top) };
    });
    const rowY = (i: number): number => bottom - (i / BALANCE_STEPS) * (bottom - margin.top);
    const numbers = axes.map(({ domain }, s) =>
      Array.from({ length: BALANCE_STEPS + 1 }, (_, i) => {
        const value = domain[0] + ((domain[1] - domain[0]) * i) / BALANCE_STEPS;
        const node = chartLabel(
          canvas,
          options.formatAxis(value),
          s === 0 ? 0 : width,
          rowY(i) + 4,
          "ct-number",
          s === 0 ? "start" : "end",
        );
        node.dataset.tone = tokenTone(visible[s]!.tokenStandard);
        return node;
      }),
    );
    margin.left = widestText(numbers[0] ?? []) + BALANCE_AXIS_GAP;
    if (numbers[1]) margin.right = widestText(numbers[1]) + BALANCE_AXIS_GAP;
    const right = width - margin.right;
    const x = linearScale(start, end, margin.left, right);
    for (let i = 0; i <= BALANCE_STEPS; i++)
      gridLine(canvas, margin.left, rowY(i), right - margin.left);
    const paths = visible.map((_, s) =>
      values[s]!.map((item, i): ChartXY | null =>
        item ? [x(span[i]!), axes[s]!.y(item.value)] : null,
      ),
    );
    const mask = chartSvg("mask", {
      id: `${id}-ahead`,
      maskUnits: "userSpaceOnUse",
      x: -16,
      y: 0,
      width: width + 32,
      height,
    });
    canvas.append(mask);
    const shade = { y: 0, height, fill: "white" };
    const behind = chartSvg("rect", { ...shade, x: -16, width: width + 32 }, mask);
    const ahead = chartSvg(
      "rect",
      { ...shade, x: width + 16, width: 0, "fill-opacity": 0.35 },
      mask,
    );
    const lines = chartSvg("g", { mask: `url(#${id}-ahead)` }, canvas);
    const blobs = [];
    for (let s = visible.length - 1; s >= 0; s--) {
      const tone = tokenTone(visible[s]!.tokenStandard);
      drawLineSeries(lines, `${id}-${s}`, paths[s]!, tone, {
        curve: options.curve,
        connect: options.connect,
        glow: options.glow,
        area: options.area,
        width,
        height,
        baseline: bottom,
      });
      const last = paths[s]!.findLast((point) => point !== null);
      if (options.dots && last) {
        blobs.push(endBlob(lines, last[0], last[1], BALANCE_END_RADIUS, tone, s * 2.6));
      }
    }
    const ticks = Math.min(
      span.length,
      Math.max(2, Math.min(7, Math.floor((right - margin.left) / 80))),
    );
    for (let k = 0; k < ticks; k++) {
      const time = span[Math.round((k / Math.max(1, ticks - 1)) * (span.length - 1))]!;
      const text = span.length > 120 ? monthName(time) : shortDay(time);
      const anchor = k === 0 ? "start" : k === ticks - 1 ? "end" : "middle";
      chartLabel(canvas, text, x(time), height - 6, "ct-axis", anchor);
    }
    const reading = (s: number, i: number): string => {
      const item = values[s]![i];
      const series = visible[s]!;
      return item
        ? `${options.formatValue(item.raw, series.decimals)} ${series.symbol}`
        : `No ${series.symbol} row for this day`;
    };
    const summary = visible
      .map((series, s) => {
        const present = values[s]!.flatMap((item) => (item ? [item] : []));
        if (!present.length) return `No ${series.symbol} rows.`;
        const first = options.formatValue(present[0]!.raw, series.decimals);
        const last = options.formatValue(present[present.length - 1]!.raw, series.decimals);
        return `${series.symbol} went from ${first} to ${last}.`;
      })
      .join(" ");
    const firstEntries = visible.map((_, s) => {
      const first = values[s]!.find((entry) => entry !== null);
      return first ? { raw: first.raw, big: BigInt(first.raw) } : null;
    });
    const figure = (s: number, i: number): FpChartFigure => {
      const series = visible[s]!;
      const item = values[s]![i];
      const tone = tokenTone(series.tokenStandard);
      if (!item) return { text: "No row", unit: series.symbol, tone };
      const first = firstEntries[s]!;
      const moved = BigInt(item.raw) - first.big;
      const size = moved < 0n ? -moved : moved;
      const sign = moved > 0n ? "+" : moved < 0n ? "-" : "";
      const share = first.big === 0n ? null : shareOf(String(size), first.raw);
      return {
        text: options.formatValue(item.raw, series.decimals),
        amount: {
          raw: item.raw,
          decimals: series.decimals,
          symbol: series.symbol,
          token: series.tokenStandard,
        },
        tone,
        change: {
          direction: moved > 0n ? "up" : moved < 0n ? "down" : "flat",
          text: `${sign}${options.formatValue(String(size), series.decimals)} ${series.symbol}${share === null ? "" : ` (${formatPercent(share, 2)})`}`,
        },
      };
    };
    const headAt = (i: number, moment: string): FpChartHead => ({
      figures: visible.map((_, s) => figure(s, i)),
      moment,
    });
    const extremes = visible.flatMap((series, s): [string, string][] => {
      const present = values[s]!.flatMap((item) => (item ? [item] : []));
      if (!present.length) return [];
      const pick = (higher: boolean): string =>
        options.formatValue(
          present.reduce((a, b) => (BigInt(b.raw) > BigInt(a.raw) === higher ? b : a)).raw,
          series.decimals,
        );
      return [
        [`${series.symbol} high`, pick(true)],
        [`${series.symbol} low`, pick(false)],
      ];
    });
    return {
      height,
      blobs,
      inset: { start: margin.left, end: margin.right },
      head: {
        rest: headAt(span.length - 1, period),
        at: (i) => headAt(i, longDay(span[i]!)),
      },
      guide: { kind: "line", top: margin.top, bottom },
      stats: extremes,
      summary: `${summary} ${shortDay(start)} to ${shortDay(end)}.`,
      legend: seriesList.map((series) => ({
        key: series.tokenStandard,
        label: `${series.symbol} balance`,
        tone: tokenTone(series.tokenStandard),
        hidden: options.hidden.includes(series.tokenStandard),
      })),
      scene: {
        rest: span.length - 1,
        points: span.map((time, i) => {
          const drops = visible.flatMap((series, s) => {
            const at = paths[s]![i];
            return at ? [{ x: at[0], y: at[1], tone: tokenTone(series.tokenStandard) }] : [];
          });
          return {
            key: isoDay(time),
            x: x(time),
            y: drops.length ? Math.min(...drops.map((drop) => drop.y)) : bottom,
            title: longDay(time),
            drops,
            rows: visible.map((series, s) => ({
              text: reading(s, i),
              tone: tokenTone(series.tokenStandard),
            })),
          };
        }),
        find: (px) =>
          Math.max(
            0,
            Math.min(
              span.length - 1,
              Math.round(((px - margin.left) / (right - margin.left)) * (span.length - 1)),
            ),
          ),
        mark: (index) => {
          const split = index < 0 ? width + 16 : x(span[index]!);
          behind.setAttribute("width", String(split + 16));
          ahead.setAttribute("x", String(split));
          ahead.setAttribute("width", String(width + 16 - split));
        },
      },
    };
  },
};

/**
 * Daily ZNN and QSR token balances on separate vertical scales with range
 * controls, zoom buttons, rolling readout figures and a legend popover.
 *
 * @event chart-hover - Fired when the hovered or focused day changes. `detail.key` is the UTC day or null.
 * @event chart-select - Fired when a day is clicked or activated with Enter or Space. `detail.key` is the UTC day.
 * @event chart-filter - Fired when the range control changes. `detail.key` and `detail.value`.
 */
export class FpBalanceChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-balance-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "range",
    "placement",
    "curve",
    "glow",
    "area",
    "dots",
    "zero",
    "connect",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the chart. @property */
  label: string = "Balance history";
  /** Time window ending on the newest day. @property */
  range: FpBalanceRange = "1y";
  /** Position of the range switch relative to the plot. @property */
  placement: FpBalancePlacement = "below";
  /** How the line joins consecutive points. @property */
  curve: ChartCurve = "monotone";
  /** Adds a glow to each series line. @property */
  glow: boolean = true;
  /** Fades the series colour beneath each line. @property */
  area: boolean = true;
  /** Draws a liquid end blob at the latest point of each series. @property */
  dots: boolean = true;
  /** Extends the automatic vertical scales to include zero. @property */
  zero: boolean = true;
  /** Joins points across missing days instead of breaking the line. @property */
  connect: boolean = false;
  /** Plot height in pixels. @property */
  height: number = 260;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no balance rows. @property */
  empty: string = "No data yet";
  /** One series per token (up to two visible), as an array or JSON attribute. @property */
  data: FpBalanceSeries[] = [];

  /** Optional fixed y-axis domains keyed by `tokenStandard`. */
  yDomains?: Record<string, [number, number]>;
  /** Custom value formatter for base-unit integer strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom axis tick formatter. */
  formatAxis: (value: number) => string = compactNumber;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<FpBalanceSeries[], BalanceEngineOptions> | null = null;
  #syncing = false;

  /** Key of the day being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** True while the droplet frame loop is running. */
  get animating(): boolean {
    return this.#handle?.animating ?? false;
  }

  /** Moves the active reading to the given UTC day, or clears it with null. */
  hover(key: string | null): void {
    this.#handle?.hover(key);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.addEventListener("chart-filter", this.#onFilter);
    super.connectedCallback();
    this.#mount();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("chart-filter", this.#onFilter);
    this.#handle?.dispose();
    this.#handle = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (this.#syncing) return;
    if (!this.#handle) {
      this.#mount();
      return;
    }
    this.#handle.update({
      data: this.#series(),
      options: this.#options(),
    });
  }

  #series(): FpBalanceSeries[] {
    return Array.isArray(this.data) ? this.data : [];
  }

  #options(): Partial<BalanceEngineOptions> {
    return {
      label: this.label,
      range: this.range,
      placement: this.placement,
      curve: this.curve,
      glow: this.glow,
      area: this.area,
      dots: this.dots,
      zero: this.zero,
      connect: this.connect,
      height: Number(this.height) || 260,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      yDomains: this.yDomains,
      formatValue: this.formatValue,
      formatAxis: this.formatAxis,
      tooltip: this.tooltip,
    };
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#handle = mountChartEngine(this, BALANCE_DEFINITION, this.#series(), this.#options());
  }

  #onFilter = (event: Event): void => {
    const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail;
    if (detail?.key !== "range" || !detail.value) return;
    this.#syncing = true;
    this.range = detail.value as FpBalanceRange;
    this.#syncing = false;
  };
}

FpBalanceChart.define();
