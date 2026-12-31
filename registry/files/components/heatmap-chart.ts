/**
 * Registers `<fp-heatmap-chart>` and exports the corresponding element class.
 *
 * @module
 */

import {
  CHART_DAY_MS,
  dayTime,
  isoDay,
  longDay,
  monthName,
  shortDay,
} from "../runtime/charts/dates.ts";
import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import { groupedNumber, sumRaw } from "../runtime/charts/format.ts";
import { chartHtml, chartLabel, chartSvg } from "../runtime/charts/scale.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
  type FpChartHandle,
  type FpChartHead,
  type FpChartTooltip,
} from "../runtime/charts/types.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";

/**
 * Daily activity calendar heatmap. Week columns, month anchors, level mapping
 * and column separators draw on Bklit UI (commit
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

export interface FpHeatmapRow {
  /** Calendar date in UTC. */
  utcDay: string;
  /** Value associated with this entry. */
  value: string;
}

/** Mapping from sample values to color intensity. */
export type FpHeatmapScale = "linear" | "quantile" | "thresholds";
/** Calendar boundaries marked between cells. */
export type FpHeatmapSeparators = "none" | "month" | "quarter";
/** Strategy for fitting history into a narrow viewport. */
export type FpHeatmapNarrow = "recent" | "scroll" | "bin";
/** Token palette for the heatmap cells. */
export type FpHeatmapTone = "znn" | "qsr";

interface HeatmapPayload {
  rows: FpHeatmapRow[];
  unit: string;
}

interface HeatmapEngineOptions extends FpChartCommonOptions {
  weekStartDay: number;
  scale: FpHeatmapScale;
  thresholds: number[];
  tone: FpHeatmapTone;
  levelColors?: string[];
  legend: boolean;
  separators: FpHeatmapSeparators;
  gap: number;
  radius: number;
  maxCell: number;
  narrow: FpHeatmapNarrow;
  formatValue(value: number): string;
}

const HEATMAP_LEFT = 30;
const HEATMAP_TOP = 18;
const HEATMAP_MIN_CELL = 9;
const HEATMAP_SCROLL_CELL = 12;
const HEATMAP_SEPARATION = 6;
const HEATMAP_MONTH_ROOM = 30;
const HEATMAP_BIN_COLUMNS = 13;
const HEATMAP_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function heatmapLevelOf(
  values: number[],
  options: HeatmapEngineOptions,
): (value: number) => number {
  const max = Math.max(1, ...values);
  const nonzero = values.filter((value) => value > 0).sort((a, b) => a - b);
  const quartiles = [0.25, 0.5, 0.75].map(
    (at) => nonzero[Math.floor(at * (nonzero.length - 1))] ?? 0,
  );
  return (value) => {
    if (value <= 0) return 0;
    if (options.scale === "quantile") return 1 + quartiles.filter((q) => value > q).length;
    if (options.scale === "thresholds") {
      return Math.max(1, Math.min(4, options.thresholds.filter((t) => value >= t).length));
    }
    return Math.min(4, Math.ceil((value / max) * 4));
  };
}

const HEATMAP_DEFINITION: FpChartDefinition<HeatmapPayload, HeatmapEngineOptions> = {
  name: "Network activity by day",
  title: "Network activity by day",
  defaults: {
    ...CHART_COMMON_DEFAULTS,
    weekStartDay: 0,
    scale: "linear",
    thresholds: [1, 150, 300, 450],
    tone: "znn",
    legend: true,
    separators: "none",
    gap: 2,
    radius: 3,
    maxCell: 16,
    narrow: "recent",
    formatValue: groupedNumber,
  },
  isEmpty: (data) => data.rows.length === 0,
  readout: true,
  card: false,
  footer(options) {
    if (!options.legend || options.loading || options.error) return null;
    const scale = chartHtml("div", "ct-scale");
    scale.dataset.tone = options.tone;
    chartHtml("span", "", scale, "Fewer");
    for (let level = 0; level <= 4; level++) {
      const swatch = chartHtml("span", "ct-swatch-level", scale);
      swatch.dataset.level = String(level);
      if (options.levelColors?.[level]) swatch.style.background = options.levelColors[level]!;
    }
    chartHtml("span", "", scale, "More");
    chartHtml("span", "ct-swatch-level ct-swatch-nodata", scale);
    chartHtml("span", "", scale, "No data");
    return scale;
  },
  draw({ canvas, width, data, options }) {
    const values = new Map(data.rows.map((row) => [dayTime(row.utcDay), row.value]));
    const times = [...values.keys()];
    const first = Math.min(...times);
    const last = Math.max(...times);
    const lead = (new Date(first).getUTCDay() - options.weekStartDay + 7) % 7;
    const origin = first - lead * CHART_DAY_MS;
    const weeks = Math.floor((last - origin) / (7 * CHART_DAY_MS)) + 1;
    const { gap } = options;
    const weekStarts = new Uint8Array(weeks);
    if (options.separators !== "none") {
      for (let week = 1; week < weeks; week++) {
        for (let d = 0; d < 7; d++) {
          const date = new Date(origin + (week * 7 + d) * CHART_DAY_MS);
          if (
            date.getUTCDate() === 1 &&
            (options.separators === "month" || date.getUTCMonth() % 3 === 0)
          ) {
            weekStarts[week] = 1;
            break;
          }
        }
      }
    }
    const suffixStarts = new Int32Array(weeks + 1);
    for (let week = weeks - 1; week >= 0; week--) {
      suffixStarts[week] = suffixStarts[week + 1]! + weekStarts[week]!;
    }
    const room = (from: number, cell: number): number => {
      const extra = (suffixStarts[from + 1] ?? 0) * HEATMAP_SEPARATION;
      return HEATMAP_LEFT + (weeks - from) * (cell + gap) - gap + extra;
    };
    const fits = room(0, HEATMAP_MIN_CELL) <= width;
    const mode = fits ? "full" : options.narrow;
    const cells: { key: string; value: string | null; title: string; time: number }[] = [];
    const place: { x: number; y: number }[] = [];
    let from = 0;
    let cell: number;
    let drawnWidth = width;
    let height: number;
    const weekX: number[] = [];
    const cellGrid = new Int32Array(weeks * 7).fill(-1);
    let pitch = 0;
    if (mode === "bin") {
      cell = Math.min(24, (width + gap) / HEATMAP_BIN_COLUMNS - gap);
      pitch = cell + gap;
      for (let week = 0; week < weeks; week++) {
        const start = Math.max(first, origin + week * 7 * CHART_DAY_MS);
        const end = Math.min(last, origin + (week * 7 + 6) * CHART_DAY_MS);
        const present: string[] = [];
        for (let time = start; time <= end; time += CHART_DAY_MS) {
          const value = values.get(time);
          if (value !== undefined) present.push(value);
        }
        cells.push({
          key: isoDay(start),
          time: start,
          value: present.length ? sumRaw(present) : null,
          title: `Week of ${shortDay(start)}`,
        });
        place.push({
          x: (week % HEATMAP_BIN_COLUMNS) * pitch,
          y: Math.floor(week / HEATMAP_BIN_COLUMNS) * pitch + 2,
        });
      }
      height = Math.ceil(weeks / HEATMAP_BIN_COLUMNS) * pitch + 4;
    } else {
      if (mode === "recent")
        while (room(from, HEATMAP_MIN_CELL) > width && from < weeks - 1) from++;
      if (mode === "scroll") {
        cell = HEATMAP_SCROLL_CELL;
        drawnWidth = Math.max(width, room(0, cell));
      } else {
        const fixed = room(from, 0) - (weeks - from) * gap + gap;
        cell = Math.min(options.maxCell, (width - fixed + gap) / (weeks - from) - gap);
      }
      pitch = cell + gap;
      let offset = 0;
      let labelled = -HEATMAP_MONTH_ROOM;
      for (let week = from; week < weeks; week++) {
        if (week > from && weekStarts[week]) offset += HEATMAP_SEPARATION;
        const x = HEATMAP_LEFT + (week - from) * pitch + offset;
        weekX.push(x);
        for (let d = 0; d < 7; d++) {
          const time = origin + (week * 7 + d) * CHART_DAY_MS;
          if (time < first || time > last) continue;
          if (new Date(time).getUTCDate() === 1 && x - labelled >= HEATMAP_MONTH_ROOM) {
            if (x + HEATMAP_MONTH_ROOM - 8 <= drawnWidth) {
              chartLabel(canvas, monthName(time), x, 10);
              labelled = x;
            }
          }
          cellGrid[(week - from) * 7 + d] = cells.length;
          cells.push({
            key: isoDay(time),
            time,
            value: values.get(time) ?? null,
            title: longDay(time),
          });
          place.push({ x, y: HEATMAP_TOP + d * pitch });
        }
      }
      for (const row of [1, 3, 5]) {
        const day = HEATMAP_WEEKDAYS[(options.weekStartDay + row) % 7]!;
        chartLabel(canvas, day, 0, HEATMAP_TOP + row * pitch + cell - 1);
      }
      height = HEATMAP_TOP + 7 * pitch;
    }
    const numbers = cells.map((item) => (item.value === null ? null : Number(item.value)));
    const level = heatmapLevelOf(
      numbers.flatMap((value) => (value === null ? [] : [value])),
      options,
    );
    const group = chartSvg("g", { class: "ct-days" }, canvas);
    group.dataset.tone = options.tone;
    const nodes = cells.map((_, i) => {
      const value = numbers[i]!;
      const node = chartSvg(
        "rect",
        {
          class: value === null ? "ct-day ct-day-nodata" : "ct-day",
          ...place[i]!,
          width: cell,
          height: cell,
          rx: Math.min(options.radius, cell / 2),
        },
        group,
      );
      if (value !== null) {
        const lv = level(value);
        node.dataset.level = String(lv);
        if (options.levelColors?.[lv]) node.style.fill = options.levelColors[lv]!;
      }
      return node;
    });
    const present = cells.filter((item) => item.value !== null);
    const total = present.reduce((sum, item) => sum + Number(item.value), 0);
    const peak = present.reduce((a, b) => (Number(b.value) > Number(a.value) ? b : a), present[0]!);
    const span = mode === "bin" ? 1 : 7;
    const down = mode === "bin" ? HEATMAP_BIN_COLUMNS : 1;
    const reading = (value: string | null): FpChartHead["figures"] =>
      value === null
        ? [{ text: "No data" }]
        : [{ text: options.formatValue(Number(value)), unit: data.unit, tone: options.tone }];
    const stats: [string, string][] = present.length
      ? [
          [
            mode === "bin" ? "Busiest week" : "Busiest day",
            options.formatValue(Number(peak.value)),
          ],
          ["Daily average", options.formatValue(Math.round(total / data.rows.length))],
          [
            mode === "bin" ? "Weeks with no data" : "Days with no data",
            String(cells.length - present.length),
          ],
        ]
      : [];
    let prevActive = -1;
    return {
      height,
      width: drawnWidth,
      head: {
        rest: {
          figures: [{ text: options.formatValue(total), unit: data.unit, tone: options.tone }],
          moment: `${longDay(cells[0]!.time)} to ${longDay(cells[cells.length - 1]!.time)}`,
        },
        at: (i) => ({ figures: reading(cells[i]!.value), moment: cells[i]!.title }),
      },
      stats,
      note:
        mode === "bin"
          ? "Weekly totals"
          : from > 0
            ? `Last ${weeks - from} weeks`
            : mode === "scroll"
              ? "Scroll for earlier weeks"
              : undefined,
      summary: present.length
        ? `${options.formatValue(total)} ${data.unit} from ${shortDay(cells[0]!.time)} to ${shortDay(cells[cells.length - 1]!.time)}. The busiest was ${peak.title} with ${options.formatValue(Number(peak.value))}. ${cells.length - present.length} with no data.`
        : "No data in this range.",
      scene: {
        rest: cells.length - 1,
        points: cells.map((item, i) => ({
          key: item.key,
          x: place[i]!.x + cell / 2,
          y: place[i]!.y,
          title: item.title,
          rows: [
            item.value === null
              ? { text: "No data" }
              : {
                  text: `${options.formatValue(Number(item.value))} ${data.unit}`,
                  tone: options.tone,
                },
          ],
        })),
        find: (x, y) => {
          const halfGap = gap / 2;
          if (mode === "bin") {
            const col = Math.floor((x + halfGap) / pitch);
            const row = Math.floor((y - 2 + halfGap) / pitch);
            if (col < 0 || col >= HEATMAP_BIN_COLUMNS || row < 0) return -1;
            const idx = row * HEATMAP_BIN_COLUMNS + col;
            if (idx < 0 || idx >= place.length) return -1;
            const at = place[idx]!;
            return x >= at.x - halfGap &&
              x < at.x + cell + halfGap &&
              y >= at.y - halfGap &&
              y < at.y + cell + halfGap
              ? idx
              : -1;
          }
          const d = Math.floor((y - HEATMAP_TOP + halfGap) / pitch);
          if (d < 0 || d >= 7) return -1;
          let lo = 0;
          let hi = weekX.length - 1;
          let w = -1;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const wx = weekX[mid]!;
            if (x < wx - halfGap) hi = mid - 1;
            else if (x >= wx + cell + halfGap) lo = mid + 1;
            else {
              w = mid;
              break;
            }
          }
          return w >= 0 ? cellGrid[w * 7 + d]! : -1;
        },
        step: (at, key) =>
          ({
            ArrowLeft: at - span,
            ArrowRight: at + span,
            ArrowUp: at - down,
            ArrowDown: at + down,
          })[key],
        mark: (index) => {
          if (prevActive === index) return;
          if (prevActive >= 0) nodes[prevActive]?.removeAttribute("data-active");
          if (index >= 0) nodes[index]?.setAttribute("data-active", "");
          prevActive = index;
        },
      },
    };
  },
};

/**
 * Year-long daily activity calendar heatmap with distinct zero and no-data
 * cells, linear/quantile/threshold level scaling, month or quarter separators,
 * narrow-screen modes and keyboard navigation across days and weeks.
 *
 * @event chart-hover - Fired when the hovered or focused day cell changes. `detail.key` is the UTC day or null.
 * @event chart-select - Fired when a cell is clicked or activated. `detail.key` is the UTC day.
 */
export class FpHeatmapChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-heatmap-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "unit",
    "weekstart",
    "scale",
    "tone",
    "separators",
    "gap",
    "radius",
    "maxcell",
    "narrow",
    "legend",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "thresholds", reflect: false },
    { name: "colors", reflect: false },
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the chart. @property */
  label: string = "Network activity by day";
  /** Name of the quantity counted each day. @property */
  unit: string = "account blocks";
  /** First day of the week: `0` for Sunday or `1` for Monday. @property */
  weekstart: number = 0;
  /** How daily counts map to intensity levels. @property */
  scale: FpHeatmapScale = "linear";
  /** Token colour ramp for cells. @property */
  tone: FpHeatmapTone = "znn";
  /** Adds column spacing at month or quarter boundaries. @property */
  separators: FpHeatmapSeparators = "none";
  /** Gap in pixels between cells. @property */
  gap: number = 2;
  /** Corner radius in pixels for cells. @property */
  radius: number = 3;
  /** Maximum cell size in pixels. @property */
  maxcell: number = 16;
  /** Layout fallback when a full year does not fit the container width. @property */
  narrow: FpHeatmapNarrow = "recent";
  /** Shows the intensity scale key below the calendar. @property */
  legend: boolean = true;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no daily observations. @property */
  empty: string = "No data yet";
  /** Four ascending cutoff counts used when `scale` is `"thresholds"`. @property */
  thresholds: number[] = [1, 150, 300, 450];
  /** Optional array of five CSS token colour values for levels 0 through 4. @property */
  colors: string[] | null = null;
  /** Daily `{ utcDay, value }` rows, as an array or JSON attribute. @property */
  data: FpHeatmapRow[] = [];

  /** Custom numeric value formatter. */
  formatValue: (value: number) => string = groupedNumber;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<HeatmapPayload, HeatmapEngineOptions> | null = null;

  /** Key of the cell being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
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
    if (!this.#handle) {
      this.#mount();
      return;
    }
    this.#handle.update({ data: this.#payload(), options: this.#options() });
  }

  #payload(): HeatmapPayload {
    return {
      rows: Array.isArray(this.data) ? this.data : [],
      unit: this.unit || "account blocks",
    };
  }

  #options(): Partial<HeatmapEngineOptions> {
    return {
      label: this.label,
      weekStartDay: Number(this.weekstart) === 1 ? 1 : 0,
      scale: this.scale,
      thresholds: Array.isArray(this.thresholds) ? this.thresholds : [1, 150, 300, 450],
      tone: this.tone,
      levelColors: Array.isArray(this.colors) && this.colors.length >= 5 ? this.colors : undefined,
      legend: this.legend,
      separators: this.separators,
      gap: Number.isFinite(Number(this.gap)) ? Number(this.gap) : 2,
      radius: Number.isFinite(Number(this.radius)) ? Number(this.radius) : 3,
      maxCell: Number(this.maxcell) || 16,
      narrow: this.narrow,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      formatValue: this.formatValue,
      tooltip: this.tooltip,
    };
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#handle = mountChartEngine(this, HEATMAP_DEFINITION, this.#payload(), this.#options());
  }
}

FpHeatmapChart.define();
