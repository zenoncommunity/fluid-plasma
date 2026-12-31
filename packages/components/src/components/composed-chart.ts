/**
 * Registers `<fp-composed-chart>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconArrowsOut } from "@znn/fp-icons/icons/arrows-out.ts";
import { iconFunnel } from "@znn/fp-icons/icons/funnel.ts";
import { iconMagnifyingGlassMinus } from "@znn/fp-icons/icons/magnifying-glass-minus.ts";
import { iconMagnifyingGlassPlus } from "@znn/fp-icons/icons/magnifying-glass-plus.ts";
import { presetFor, windowDays } from "../runtime/charts/controls.ts";
import { CHART_DAY_MS, dayTime, isoDay, longDay, shortDay } from "../runtime/charts/dates.ts";
import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import {
  compactNumber,
  formatChartAmount,
  groupedNumber,
  sumRaw,
  toChartNumber,
  tokenTone,
} from "../runtime/charts/format.ts";
import {
  chartLabel,
  chartSvg,
  drawLineSeries,
  gridLine,
  linearScale,
  niceStep,
  roundedBarPath,
  widestText,
  type ChartCurve,
  type ChartXY,
} from "../runtime/charts/scale.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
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

/**
 * Dual-axis bars and line chart, drawing bar slot sizing, dual y scales and
 * shared pointer reading from Bklit UI (commit
 * a71feb4cd05a830388902c2e16de6d6e0a2345ec).
 *
 * @license
 * MIT License
 *
 * Copyright (c) 2026 uixmat
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

FpIcon.provide([iconArrowsOut, iconFunnel, iconMagnifyingGlassMinus, iconMagnifyingGlassPlus]);
FpAmount.define();
FpButtonGroup.define();
FpIconButton.define();
FpOption.define();
FpPopover.define();
FpSelect.define();
FpToggleButton.define();
FpToggleGroup.define();

/** Daily token volume and transaction count for the combined chart. */
export interface FpDailyRow {
  /** Calendar date in UTC. */
  utcDay: string;
  /** Zenon token standard identifying the asset. */
  tokenStandard: string;
  /** Transactions recorded on this day. */
  transactionCount: string;
  /** Volume for this sample in base units. */
  volume: string;
  /** Number of fractional digits in one whole token. */
  decimals?: number;
}

/** Time window shared by the bars and line. */
export type FpComposedRange = "7d" | "30d" | "90d" | "all";
/** How bars for the same date are arranged. */
export type FpComposedBarMode = "stacked" | "grouped" | "single";

interface ComposedDataPayload {
  rows: FpDailyRow[];
  symbols: Record<string, string>;
}

interface ComposedEngineOptions extends FpChartCommonOptions {
  range: FpComposedRange;
  barMode: FpComposedBarMode;
  barGap: number;
  stackGap: number;
  maxBarSize: number;
  curve: ChartCurve;
  glow: boolean;
  volumeToken: string;
  hidden: string[];
  height: number;
  countDomain?: [number, number];
  volumeDomain?: [number, number];
  formatCount(value: number): string;
  formatVolume(raw: string, decimals: number): string;
  formatCountAxis(value: number): string;
  formatVolumeAxis(value: number): string;
}

const COMPOSED_RANGES: Record<FpComposedRange, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  all: Number.POSITIVE_INFINITY,
};
const COMPOSED_SPANS = Object.entries(COMPOSED_RANGES) as [FpComposedRange, number][];
const COMPOSED_STEPS = 3;
const COMPOSED_MIN_SLOT = 3;
const COMPOSED_AXIS_GAP = 8;
const COMPOSED_BARE_EDGE = 8;

function composedDayBounds(data: ComposedDataPayload): { min: number; max: number; total: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const row of data.rows) {
    const t = dayTime(row.utcDay);
    if (t < min) min = t;
    if (t > max) max = t;
  }
  return { min, max, total: Math.round((max - min) / CHART_DAY_MS) + 1 };
}

function composedTotalDays(data: ComposedDataPayload): number {
  return composedDayBounds(data).total;
}

function composedShownRange(
  options: ComposedEngineOptions,
  data: ComposedDataPayload,
  total = composedTotalDays(data),
): FpComposedRange | "" {
  const days = windowDays(options.zoom, COMPOSED_RANGES[options.range], total);
  return presetFor(COMPOSED_SPANS, options.range, days, total);
}

const COMPOSED_DEFINITION: FpChartDefinition<ComposedDataPayload, ComposedEngineOptions> = {
  name: "Daily transactions and volume",
  title: "Daily transactions and volume",
  defaults: {
    ...CHART_COMMON_DEFAULTS,
    range: "30d",
    barMode: "stacked",
    barGap: 1,
    stackGap: 1,
    maxBarSize: 18,
    curve: "monotone",
    glow: true,
    volumeToken: "",
    hidden: [],
    height: 260,
    formatCount: groupedNumber,
    formatVolume: formatChartAmount,
    formatCountAxis: compactNumber,
    formatVolumeAxis: compactNumber,
  },
  isEmpty: (data) => data.rows.length === 0,
  readout: true,
  card: false,
  legendPopover: true,
  filters: [
    {
      key: "range",
      label: "Range",
      side: "start",
      choices: () => [
        ["7d", "7D"],
        ["30d", "30D"],
        ["90d", "90D"],
        ["all", "All"],
      ],
      value: composedShownRange,
      patch: (range) => ({ range: range as FpComposedRange }),
    },
    {
      key: "token",
      label: "Volume of",
      side: "end",
      choices: (data) => Object.entries(data.symbols).slice(0, 2),
      value: (options, data) => options.volumeToken || Object.keys(data.symbols)[0] || "",
      patch: (volumeToken) => ({ volumeToken }),
    },
    {
      key: "bars",
      label: "Bars",
      side: "end",
      choices: () => [
        ["stacked", "Stacked"],
        ["grouped", "Grouped"],
        ["single", "Single"],
      ],
      value: (options) => options.barMode,
      patch: (barMode) => ({ barMode: barMode as FpComposedBarMode }),
    },
  ],
  zoom: { total: composedTotalDays, picked: (options) => COMPOSED_RANGES[options.range] },
  toggle(key, options) {
    const hidden = options.hidden.includes(key)
      ? options.hidden.filter((item) => item !== key)
      : [...options.hidden, key];
    return { hidden };
  },
  draw({ canvas, width, id, data, options }) {
    const { height } = options;
    const tokens = Object.keys(data.symbols);
    const volumeToken = options.volumeToken || tokens[0] || "";
    const { max: end, total: totalSpan } = composedDayBounds(data);
    const days = windowDays(options.zoom, COMPOSED_RANGES[options.range], totalSpan);
    const start = end - (days - 1) * CHART_DAY_MS;
    const preset = composedShownRange(options, data, totalSpan);
    const period =
      preset === "all" ? "All time" : `Past ${preset ? COMPOSED_RANGES[preset] : days} days`;
    const rows = new Map(data.rows.map((row) => [`${row.utcDay} ${row.tokenStandard}`, row]));
    const showVolume = !options.hidden.includes("volume");
    const margin = { top: 12, right: COMPOSED_BARE_EDGE, bottom: 24, left: 0 };
    const bottom = height - margin.bottom;
    const rough = width - (showVolume ? 80 : 44);
    const bucket = Math.max(1, Math.ceil(COMPOSED_MIN_SLOT / (rough / days)));
    const decimals = data.rows.find((row) => row.tokenStandard === volumeToken)?.decimals ?? 0;
    const buckets = Array.from({ length: Math.ceil(days / bucket) }, (_, b) => {
      const to = end - (Math.ceil(days / bucket) - 1 - b) * bucket * CHART_DAY_MS;
      const from = Math.max(start, to - (bucket - 1) * CHART_DAY_MS);
      const times = Array.from(
        { length: Math.round((to - from) / CHART_DAY_MS) + 1 },
        (_, i) => from + i * CHART_DAY_MS,
      );
      const pick = (token: string): FpDailyRow[] =>
        times.flatMap((time) => rows.get(`${isoDay(time)} ${token}`) ?? []);
      const volumes = pick(volumeToken);
      return {
        from,
        to,
        counts: tokens.map((token) =>
          pick(token).reduce((sum, row) => sum + Number(row.transactionCount), 0),
        ),
        volume: volumes.length ? sumRaw(volumes.map((row) => row.volume)) : null,
      };
    });
    const shown = tokens
      .map((token, t) => ({ token, t }))
      .filter(({ token }) => !options.hidden.includes(`count:${token}`));
    const total = (b: (typeof buckets)[number]): number =>
      shown.reduce((sum, { t }) => sum + b.counts[t]!, 0);
    const peak = Math.max(
      1,
      ...buckets.map((b) =>
        options.barMode === "grouped"
          ? Math.max(0, ...shown.map(({ t }) => b.counts[t]!))
          : total(b),
      ),
    );
    const countDomain = options.countDomain ?? [0, niceStep(peak, COMPOSED_STEPS) * COMPOSED_STEPS];
    const volumeValues = buckets.map((b) =>
      b.volume === null ? null : toChartNumber(b.volume, decimals),
    );
    const volumePeak = Math.max(1, ...volumeValues.map((value) => value ?? 0));
    const volumeDomain = options.volumeDomain ?? [
      0,
      niceStep(volumePeak, COMPOSED_STEPS) * COMPOSED_STEPS,
    ];
    const countY = linearScale(countDomain[0], countDomain[1], bottom, margin.top);
    const volumeY = linearScale(volumeDomain[0], volumeDomain[1], bottom, margin.top);
    const steps = Array.from({ length: COMPOSED_STEPS + 1 }, (_, i) => i);
    const at = (domain: [number, number], i: number): number =>
      domain[0] + ((domain[1] - domain[0]) * i) / COMPOSED_STEPS;
    const counts = steps.map((i) => {
      const count = at(countDomain, i);
      return chartLabel(canvas, options.formatCountAxis(count), 0, countY(count) + 4, "ct-number");
    });
    const volumes = (showVolume ? steps : []).map((i) => {
      const y = countY(at(countDomain, i)) + 4;
      const text = options.formatVolumeAxis(at(volumeDomain, i));
      const node = chartLabel(canvas, text, width, y, "ct-number", "end");
      node.dataset.tone = tokenTone(volumeToken);
      return node;
    });
    margin.left = widestText(counts) + COMPOSED_AXIS_GAP;
    if (showVolume) margin.right = widestText(volumes) + COMPOSED_AXIS_GAP;
    const right = width - margin.right;
    const inner = right - margin.left;
    for (const i of steps) gridLine(canvas, margin.left, countY(at(countDomain, i)), inner);
    const slot = inner / buckets.length;
    const centre = (i: number): number => margin.left + slot * (i + 0.5);
    const columns = options.barMode === "grouped" ? Math.max(1, shown.length) : 1;
    const size = Math.max(
      1,
      Math.min(options.maxBarSize, (slot * 0.8 - options.barGap * (columns - 1)) / columns),
    );
    const groups = buckets.map((b, i) => {
      const group = chartSvg("g", { class: "ct-item ct-soft" }, canvas);
      const bar = (x: number, value: number, base: number, tone: string, cap: boolean): void => {
        if (value <= 0) return;
        const tall = countY(countDomain[0]) - countY(value);
        const radius = cap ? 3 : 0;
        const d = roundedBarPath(x, base - tall, size, base, radius);
        chartSvg("path", { class: "ct-bar", d }, group).dataset.tone = tone;
      };
      const wide = columns * size + options.barGap * (columns - 1);
      const left = centre(i) - wide / 2;
      if (options.barMode === "single") {
        bar(left, total(b), bottom, "neutral", true);
      } else if (options.barMode === "grouped") {
        shown.forEach(({ token, t }, column) => {
          const x = left + column * (size + options.barGap);
          bar(x, b.counts[t]!, bottom, tokenTone(token), true);
        });
      } else {
        let base = bottom;
        const stack = shown.filter(({ t }) => b.counts[t]! > 0);
        stack.forEach(({ token, t }, idx) => {
          bar(left, b.counts[t]!, base, tokenTone(token), idx === stack.length - 1);
          base -= countY(countDomain[0]) - countY(b.counts[t]!) + options.stackGap;
        });
      }
      return group;
    });
    const line = volumeValues.map((value, i): ChartXY | null =>
      value === null ? null : [centre(i), volumeY(value)],
    );
    if (showVolume) {
      drawLineSeries(canvas, id, line, tokenTone(volumeToken), {
        curve: options.curve,
        connect: false,
        glow: options.glow,
        area: false,
        width,
        height,
        baseline: bottom,
      });
    }
    const every = Math.max(1, Math.ceil(56 / slot));
    const axisLabels: { node: SVGTextElement; cx: number }[] = [];
    for (let i = buckets.length - 1; i >= 0; i -= every) {
      const cx = centre(i);
      const node = chartLabel(
        canvas,
        shortDay(buckets[i]!.to),
        cx,
        height - 6,
        "ct-axis",
        "middle",
      );
      axisLabels.push({ node, cx });
    }
    const axisWidths = axisLabels.map(({ node }) => node.getComputedTextLength());
    for (let i = 0; i < axisLabels.length; i++) {
      const half = axisWidths[i]! / 2;
      if (axisLabels[i]!.cx + half > width)
        axisLabels[i]!.node.setAttribute("x", String(width - half));
    }
    const symbol = data.symbols[volumeToken] ?? "";
    const sum = buckets.reduce((all, b) => all + total(b), 0);
    const moved = sumRaw(buckets.flatMap((b) => b.volume ?? []));
    const figures = (count: number, volume: string | null): FpChartHead["figures"] => [
      { text: options.formatCount(count), unit: "transactions" },
      ...(showVolume
        ? [
            volume === null
              ? { text: "No row", unit: `${symbol} volume`, tone: tokenTone(volumeToken) }
              : {
                  text: options.formatVolume(volume, decimals),
                  amount: { raw: volume, decimals, symbol, token: volumeToken },
                  unit: "volume",
                  tone: tokenTone(volumeToken),
                },
          ]
        : []),
    ];
    const when = (b: (typeof buckets)[number]): string =>
      bucket > 1 ? `${shortDay(b.from)} to ${shortDay(b.to)}` : longDay(b.to);
    const busiest = buckets.reduce((a, b) => (total(b) > total(a) ? b : a));
    let prevActive = -1;
    const detailFor = (rowCounts: number[]): FpChartHead["detail"] =>
      shown.map(({ token, t }) => ({
        text: `${options.formatCount(rowCounts[t]!)} ${data.symbols[token]}`,
        tone: tokenTone(token),
      }));
    const periodCounts = tokens.map((_, t) => buckets.reduce((all, b) => all + b.counts[t]!, 0));
    return {
      height,
      inset: { start: margin.left, end: margin.right },
      head: {
        rest: {
          figures: figures(sum, moved),
          moment: period,
          detail: detailFor(periodCounts),
        },
        at: (i) => ({
          figures: figures(total(buckets[i]!), buckets[i]!.volume),
          moment: when(buckets[i]!),
          detail: detailFor(buckets[i]!.counts),
        }),
      },
      guide: { kind: "column", top: margin.top, bottom, width: Math.max(slot, 6) },
      stats: [
        [bucket > 1 ? "Busiest period" : "Busiest day", shortDay(busiest.to)],
        ["Busiest count", options.formatCount(total(busiest))],
        ["Daily average", options.formatCount(Math.round(sum / days))],
      ],
      note: bucket > 1 ? `${bucket} day totals` : undefined,
      summary: `${days} days to ${shortDay(end)}. ${groupedNumber(sum)} transactions shown and ${options.formatVolume(moved, decimals)} ${symbol} moved.`,
      legend: [
        ...tokens.map((token) => ({
          key: `count:${token}`,
          label: `${data.symbols[token]} transactions`,
          tone: tokenTone(token),
          hidden: options.hidden.includes(`count:${token}`),
        })),
        {
          key: "volume",
          label: `${symbol} volume, right axis`,
          tone: tokenTone(volumeToken),
          hidden: !showVolume,
        },
      ],
      scene: {
        rest: buckets.length - 1,
        points: buckets.map((b, i) => ({
          key: isoDay(b.to),
          x: centre(i),
          y: showVolume && line[i] ? line[i]![1] : countY(total(b)),
          title: when(b),
          drops:
            showVolume && line[i]
              ? [{ x: line[i]![0], y: line[i]![1], tone: tokenTone(volumeToken) }]
              : [],
          rows: [
            ...shown.map(({ token, t }) => ({
              text: `${options.formatCount(b.counts[t]!)} ${data.symbols[token]} transactions`,
              tone: tokenTone(token),
            })),
            { text: `${options.formatCount(total(b))} in total` },
            ...(showVolume
              ? [
                  {
                    text:
                      b.volume === null
                        ? `No ${symbol} row`
                        : `${options.formatVolume(b.volume, decimals)} ${symbol} volume`,
                    tone: tokenTone(volumeToken),
                  },
                ]
              : []),
          ],
        })),
        find: (x) =>
          Math.max(0, Math.min(buckets.length - 1, Math.floor((x - margin.left) / slot))),
        mark: (index) => {
          if (prevActive === index) return;
          if (prevActive >= 0) groups[prevActive]?.removeAttribute("data-active");
          if (index >= 0) groups[index]?.setAttribute("data-active", "");
          prevActive = index;
        },
      },
    };
  },
};

/**
 * Dual-axis chart pairing daily transaction count bars (stacked, grouped or
 * single) with one token's daily transfer volume line, range and zoom
 * controls, rolling readout figures and a legend popover.
 *
 * @event chart-hover - Fired when the hovered or focused day bucket changes. `detail.key` is the UTC day or null.
 * @event chart-select - Fired when a bucket is clicked or activated. `detail.key` is the UTC day.
 * @event chart-filter - Fired when range, volume token or bar mode changes. `detail.key` and `detail.value`.
 */
export class FpComposedChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-composed-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "range",
    "bars",
    "token",
    "bargap",
    "stackgap",
    "maxsize",
    "curve",
    "glow",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "symbols", reflect: false },
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the chart. @property */
  label: string = "Daily transactions and volume";
  /** Time window ending on the latest day. @property */
  range: FpComposedRange = "30d";
  /** Bar arrangement: stacked by token, grouped side by side or combined into one bar. @property */
  bars: FpComposedBarMode = "stacked";
  /** Token standard whose volume is plotted on the right axis. @property */
  token: string = "";
  /** Space in pixels between grouped bars. @property */
  bargap: number = 1;
  /** Space in pixels between stacked bar segments. @property */
  stackgap: number = 1;
  /** Maximum bar width in pixels. @property */
  maxsize: number = 18;
  /** Curve interpolation for the volume line. @property */
  curve: ChartCurve = "monotone";
  /** Adds a glow to the volume line. @property */
  glow: boolean = true;
  /** Plot height in pixels. @property */
  height: number = 260;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no daily rows. @property */
  empty: string = "No data yet";
  /** Map of tokenStandard to display symbol, as an object or JSON attribute. @property */
  symbols: Record<string, string> = {};
  /** Daily transaction and volume rows, as an array or JSON attribute. @property */
  data: FpDailyRow[] = [];

  /** Optional fixed y domain for transaction counts. */
  countDomain?: [number, number];
  /** Optional fixed y domain for volume. */
  volumeDomain?: [number, number];
  /** Custom count formatter. */
  formatCount: (value: number) => string = groupedNumber;
  /** Custom volume formatter. */
  formatVolume: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom left-axis tick formatter. */
  formatCountAxis: (value: number) => string = compactNumber;
  /** Custom right-axis tick formatter. */
  formatVolumeAxis: (value: number) => string = compactNumber;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<ComposedDataPayload, ComposedEngineOptions> | null = null;
  #syncing = false;

  /** Key of the bucket being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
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
    this.#handle.update({ data: this.#payload(), options: this.#options() });
  }

  #payload(): ComposedDataPayload {
    const rows = Array.isArray(this.data) ? this.data : [];
    const symbols =
      this.symbols && typeof this.symbols === "object" && !Array.isArray(this.symbols)
        ? this.symbols
        : {};
    return { rows, symbols };
  }

  #options(): Partial<ComposedEngineOptions> {
    return {
      label: this.label,
      range: this.range,
      barMode: this.bars,
      volumeToken: this.token,
      barGap: Number.isFinite(Number(this.bargap)) ? Number(this.bargap) : 1,
      stackGap: Number.isFinite(Number(this.stackgap)) ? Number(this.stackgap) : 1,
      maxBarSize: Number(this.maxsize) || 18,
      curve: this.curve,
      glow: this.glow,
      height: Number(this.height) || 260,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      countDomain: this.countDomain,
      volumeDomain: this.volumeDomain,
      formatCount: this.formatCount,
      formatVolume: this.formatVolume,
      formatCountAxis: this.formatCountAxis,
      formatVolumeAxis: this.formatVolumeAxis,
      tooltip: this.tooltip,
    };
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#handle = mountChartEngine(this, COMPOSED_DEFINITION, this.#payload(), this.#options());
  }

  #onFilter = (event: Event): void => {
    const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail;
    if (!detail?.key || !detail.value) return;
    this.#syncing = true;
    if (detail.key === "range") this.range = detail.value as FpComposedRange;
    else if (detail.key === "bars") this.bars = detail.value as FpComposedBarMode;
    else if (detail.key === "token") this.token = detail.value;
    this.#syncing = false;
  };
}

FpComposedChart.define();
