/**
 * Registers `<fp-sparkline-chart>` and exports the corresponding element class.
 *
 * @module
 */

import { dayTime, shortDay } from "../runtime/charts/dates.ts";
import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import { compactNumber, formatChartAmount, toChartNumber } from "../runtime/charts/format.ts";
import {
  chartSvg,
  drawLineSeries,
  endBlob,
  linearScale,
  roundedBarPath,
  type ChartCurve,
  type ChartXY,
} from "../runtime/charts/scale.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
  type FpChartHandle,
  type FpChartTone,
  type FpChartTooltip,
} from "../runtime/charts/types.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";

/**
 * Compact sparkline for inline rows and cards. Value domain, nearest-index
 * reading, bar segments and spoken trend summary draw on Bklit UI (commit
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

export interface FpSparkPoint {
  /** Calendar date in UTC. */
  utcDay: string;
  /** Volume for this sample in base units. */
  volume: string | null;
}

/** Supported sparkline variant values for `fp-sparkline-chart`. */
export type FpSparklineVariant = "line" | "area" | "bar";

interface SparklinePayload {
  name: string;
  tone: FpChartTone;
  decimals: number;
  rows: FpSparkPoint[];
}

interface SparklineEngineOptions extends FpChartCommonOptions {
  variant: FpSparklineVariant;
  curve: ChartCurve;
  endDot: boolean;
  includeZero: boolean;
  yDomain?: [number, number];
  width: number | null;
  height: number;
  padding: number;
  glow: boolean;
  formatValue(raw: string, decimals: number): string;
}

function describeSparkTrend(values: readonly number[]): string {
  if (!values.length) return "No data";
  const first = values[0]!;
  const last = values[values.length - 1]!;
  const change = ((last - first) / Math.abs(first || 1)) * 100;
  return `${values.length} days, from ${compactNumber(first)} to ${compactNumber(last)}, ${change >= 0 ? "up" : "down"} ${Math.abs(Math.round(change))}%`;
}

function createSparkDefinition(
  card: boolean,
  name: string,
): FpChartDefinition<SparklinePayload, SparklineEngineOptions> {
  return {
    card,
    name,
    defaults: {
      ...CHART_COMMON_DEFAULTS,
      variant: "line",
      curve: "monotone",
      endDot: true,
      includeZero: false,
      width: null,
      height: 40,
      padding: 6,
      glow: true,
      formatValue: formatChartAmount,
    },
    isEmpty: (data) => data.rows.every((row) => row.volume === null),
    size: (options) => (options.width ? `${options.width}px` : ""),
    draw({ canvas, width, id, data, options }) {
      const { height, padding } = options;
      const values = data.rows.map((row) =>
        row.volume === null ? null : toChartNumber(row.volume, data.decimals),
      );
      const present = values.flatMap((value) => (value === null ? [] : [value]));
      let low = Math.min(...present);
      let high = Math.max(...present);
      if (options.includeZero || options.variant === "bar") {
        low = Math.min(low, 0);
        high = Math.max(high, 0);
      }
      [low, high] = options.yDomain ?? (low === high ? [low - 1, high + 1] : [low, high]);
      const count = values.length;
      const band = options.variant === "bar" ? (width - padding * 2) / count : 0;
      const x = band
        ? (i: number): number => padding + band * (i + 0.5)
        : linearScale(0, count - 1, padding, width - padding);
      const y = linearScale(low, high, height - padding, padding);
      const points = values.map((value, i): ChartXY | null =>
        value === null ? null : [x(i), y(value)],
      );
      let bars: SVGPathElement[] = [];
      const blobs = [];
      if (band) {
        const base = y(Math.min(Math.max(0, low), high));
        const size = Math.max(1, band - 2);
        bars = points.map((point, i) => {
          const d = point ? roundedBarPath(x(i) - size / 2, point[1], size, base, 2) : "";
          const bar = chartSvg("path", { class: "ct-item ct-bar", d }, canvas);
          bar.dataset.tone = data.tone;
          return bar;
        });
      } else {
        drawLineSeries(canvas, id, points, data.tone, {
          curve: options.curve,
          connect: false,
          glow: options.glow,
          area: options.variant === "area",
          width,
          height,
          baseline: height,
        });
        const last = points.findLast((point) => point !== null);
        if (options.endDot && last) {
          blobs.push(endBlob(canvas, last[0], last[1], 3.5, data.tone));
        }
      }
      let prevActive = -1;
      return {
        height,
        blobs,
        summary: `${data.name ? `${data.name} volume per day.` : "Volume per day."} ${describeSparkTrend(present)}.`,
        scene: {
          rest: count - 1,
          points: data.rows.map((row, i) => ({
            key: row.utcDay,
            x: x(i),
            y: points[i]?.[1] ?? height / 2,
            title: shortDay(dayTime(row.utcDay)),
            drops: points[i] && !band ? [{ x: x(i), y: points[i]![1], tone: data.tone }] : [],
            rows: [
              row.volume === null
                ? { text: "No data" }
                : {
                    text: `${options.formatValue(row.volume, data.decimals)}${data.name ? ` ${data.name}` : ""}`,
                    tone: data.tone,
                  },
            ],
          })),
          find: (px) =>
            Math.max(
              0,
              Math.min(
                count - 1,
                band
                  ? Math.floor((px - padding) / band)
                  : Math.round(((px - padding) / (width - padding * 2)) * (count - 1)),
              ),
            ),
          mark: (index) => {
            if (prevActive === index) return;
            if (prevActive >= 0) bars[prevActive]?.removeAttribute("data-active");
            if (index >= 0) bars[index]?.setAttribute("data-active", "");
            prevActive = index;
          },
        },
      };
    },
  };
}

/**
 * Compact inline sparkline supporting line, filled area and bar variants with
 * optional liquid end blob, glow, zero baseline, fixed vertical domain and
 * keyboard/pointer value reading.
 *
 * @event chart-hover - Fired when the hovered or focused day changes. `detail.key` is the UTC day or null.
 * @event chart-select - Fired when a point is clicked or activated. `detail.key` is the UTC day.
 */
export class FpSparklineChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-sparkline-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "name",
    "tone",
    "decimals",
    "variant",
    "curve",
    "dots",
    "glow",
    "zero",
    "card",
    "width",
    "height",
    "padding",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "ydomain", reflect: false },
    { name: "data", reflect: false },
  ];

  /** Accessible name of the sparkline; defaults to `<name> volume per day`. @property */
  label: string = "";
  /** Token ticker or series name displayed in tooltips. @property */
  name: string = "";
  /** Colour tone for the sparkline mark. @property */
  tone: FpChartTone = "znn";
  /** Number of decimal places in raw integer values. @property */
  decimals: number = 8;
  /** Visual variant: line, filled area or vertical bars. @property */
  variant: FpSparklineVariant = "line";
  /** Curve interpolation for line and area variants. @property */
  curve: ChartCurve = "monotone";
  /** Draws a liquid end blob at the latest point. @property */
  dots: boolean = true;
  /** Adds a glow beneath the line. @property */
  glow: boolean = true;
  /** Extends the automatic vertical domain to include zero. @property */
  zero: boolean = false;
  /** Shows a floating tooltip bubble on hover or focus. @property */
  card: boolean = true;
  /** Fixed plot width in pixels; zero fills the available space. @property */
  width: number = 0;
  /** Plot height in pixels. @property */
  height: number = 40;
  /** Inset padding around marks in pixels. @property */
  padding: number = 6;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when all values are null or empty. @property */
  empty: string = "No data yet";
  /** Optional fixed `[min, max]` vertical domain, as an array or JSON attribute. @property */
  ydomain: [number, number] | null = null;
  /** Daily `{ utcDay, volume }` points, as an array or JSON attribute. @property */
  data: FpSparkPoint[] = [];

  /** Custom formatter for base-unit integer strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<SparklinePayload, SparklineEngineOptions> | null = null;
  #mountedFor = "";

  /** Key of the day being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** True while the droplet frame loop runs. */
  get animating(): boolean {
    return this.#handle?.animating ?? false;
  }

  /** Moves the active reading to the given UTC day, or clears it with null. */
  hover(key: string | null): void {
    this.#handle?.hover(key);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#mount();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#handle?.dispose();
    this.#handle = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.#handle || this.#mountedFor !== this.#mountKey()) {
      this.#handle?.dispose();
      this.#handle = null;
      this.#mount();
      return;
    }
    this.#handle.update({ data: this.#payload(), options: this.#options() });
  }

  #payload(): SparklinePayload {
    return {
      name: this.name,
      tone: this.tone,
      decimals: Number.isFinite(Number(this.decimals)) ? Number(this.decimals) : 8,
      rows: Array.isArray(this.data) ? this.data : [],
    };
  }

  #options(): Partial<SparklineEngineOptions> {
    const fixedWidth = Number(this.width);
    const domain =
      Array.isArray(this.ydomain) && this.ydomain.length === 2
        ? ([Number(this.ydomain[0]), Number(this.ydomain[1])] as [number, number])
        : undefined;
    return {
      label: this.label || undefined,
      variant: this.variant,
      curve: this.curve,
      endDot: this.dots,
      includeZero: this.zero,
      yDomain: domain,
      width: fixedWidth > 0 ? fixedWidth : null,
      height: Number(this.height) || 40,
      padding: Number.isFinite(Number(this.padding)) ? Number(this.padding) : 6,
      glow: this.glow,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      formatValue: this.formatValue,
      tooltip: this.tooltip,
    };
  }

  #mountKey(): string {
    return `${this.card} ${this.name}`;
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#mountedFor = this.#mountKey();
    this.#handle = mountChartEngine(
      this,
      createSparkDefinition(
        this.card,
        this.name ? `${this.name} volume per day` : "Volume per day",
      ),
      this.#payload(),
      this.#options(),
    );
  }
}

FpSparklineChart.define();
