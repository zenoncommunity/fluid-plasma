/**
 * Registers `<fp-scatter-chart>` and exports the corresponding element class.
 *
 * @module
 */

import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import {
  compactNumber,
  formatChartAmount,
  groupedNumber,
  toChartNumber,
} from "../runtime/charts/format.ts";
import {
  chartLabel,
  chartSvg,
  gridLine,
  linearScale,
  ticksBetween,
} from "../runtime/charts/scale.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
  type FpChartFilter,
  type FpChartHandle,
  type FpChartTooltip,
} from "../runtime/charts/types.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { FpOption } from "./option.ts";
import { FpSelect } from "./select.ts";
import { FpToggleButton, FpToggleGroup } from "./toggle-group.ts";

/**
 * Pillar comparison scatter plot with linear scales, nearest-point reading,
 * seeded overlap jitter and a dedicated lane for unavailable rates. Layout and
 * scale logic draws on Bklit UI (commit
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

FpOption.define();
FpSelect.define();
FpToggleButton.define();
FpToggleGroup.define();

/** Exact ratio used to plot a pillar reward rate. */
export interface FpScatterRate {
  /** Dividend of the rate. */
  numerator: string;
  /** Divisor of the rate. */
  denominator: string;
}

/** Production, weight and reward metrics for a single pillar. */
export interface FpScatterPillar {
  /** Name identifying this entry. */
  name: string;
  /** Pillar weight used for comparison. */
  weight: string;
  /** Number of delegators backing the pillar. */
  delegatorCount: string;
  /** Number of momentums produced. */
  momentumCount: string;
  /** Whether the pillar is producing momentums. */
  producing: boolean;
  /** Annualized rate for delegators. */
  delegateRate?: FpScatterRate;
  /** Annualized rate for the pillar owner. */
  ownerRate?: FpScatterRate;
}

/** Pillar metric plotted on the horizontal axis. */
export type FpScatterXKey = "weight" | "delegatorCount" | "momentumCount";
/** Reward rate plotted on the vertical axis. */
export type FpScatterYKey = "delegateRate" | "ownerRate";
/** How the chart determines marker size. */
export type FpScatterSize = "fixed" | "delegatorCount";
/** Whether marker colors distinguish producing pillars. */
export type FpScatterColor = "one" | "producing";
/** Which pillar markers display names. */
export type FpScatterLabels = "none" | "selected" | "all";

interface ScatterPayload {
  pillars: FpScatterPillar[];
  decimals: number;
}

interface ScatterEngineOptions extends FpChartCommonOptions {
  x: FpScatterXKey;
  y: FpScatterYKey;
  xDomain?: [number, number];
  yDomain?: [number, number];
  size: FpScatterSize;
  color: FpScatterColor;
  labels: FpScatterLabels;
  dim: number;
  jitter: boolean;
  height: number;
  formatRate(percent: number): string;
  formatX(value: number): string;
}

const SCATTER_X_NAMES: Record<FpScatterXKey, string> = {
  weight: "Weight in ZNN",
  delegatorCount: "Delegators",
  momentumCount: "Momentums made",
};
const SCATTER_Y_NAMES: Record<FpScatterYKey, string> = {
  delegateRate: "Delegate APR",
  ownerRate: "Owner APR",
};
const SCATTER_REACH = 32;
const SCATTER_JITTER = { x: 8, y: 6 };
const SCATTER_HASH_MODULUS = 2_147_483_647;

const scatterPercentOf = (rate: FpScatterRate): number =>
  Number((BigInt(rate.numerator) * 1_000_000n) / BigInt(rate.denominator)) / 10_000;

function scatterMulMod(a: number, b: number): number {
  const high = Math.floor(b / 65_536);
  const low = b % 65_536;
  return (((a * high) % SCATTER_HASH_MODULUS) * 65_536 + a * low) % SCATTER_HASH_MODULUS;
}

function scatterJitterUnit(index: number, axis: 0 | 1): number {
  let state = (index * 104_729 + axis * 15_485_863 + 1) % SCATTER_HASH_MODULUS;
  for (let round = 0; round < 4; round++) {
    state = (scatterMulMod(state, state) + 1_013_904_223) % SCATTER_HASH_MODULUS;
    state = scatterMulMod(state, 48_271);
  }
  return (state / (SCATTER_HASH_MODULUS - 1)) * 2 - 1;
}

const scatterAxisFilter = <T extends "x" | "y">(
  key: T,
  label: string,
  side: "start" | "end",
  choices: [string, string][],
): FpChartFilter<ScatterPayload, ScatterEngineOptions> => ({
  key,
  label,
  side,
  choices: () => choices,
  value: (options) => options[key],
  patch: (value) => ({ [key]: value }) as Partial<ScatterEngineOptions>,
});

const SCATTER_DEFINITION: FpChartDefinition<ScatterPayload, ScatterEngineOptions> = {
  name: "Pillar comparison",
  title: "Pillar comparison",
  defaults: {
    ...CHART_COMMON_DEFAULTS,
    x: "weight",
    y: "delegateRate",
    size: "fixed",
    color: "one",
    labels: "selected",
    dim: 0.4,
    jitter: false,
    height: 300,
    formatRate: (value) => `${value.toFixed(2)}%`,
    formatX: compactNumber,
  },
  isEmpty: (data) => data.pillars.length === 0,
  filters: [
    scatterAxisFilter("x", "Horizontal axis", "start", [
      ["weight", "Weight"],
      ["delegatorCount", "Delegators"],
      ["momentumCount", "Momentums"],
    ]),
    scatterAxisFilter("y", "Vertical axis", "end", [
      ["delegateRate", "Delegate APR"],
      ["ownerRate", "Owner APR"],
    ]),
  ],
  draw({ canvas, width, data, options }) {
    const { height } = options;
    const items = data.pillars
      .map((pillar) => {
        const rate = pillar[options.y];
        const x =
          options.x === "weight"
            ? toChartNumber(pillar.weight, data.decimals)
            : Number(pillar[options.x]);
        return { pillar, x, y: rate ? scatterPercentOf(rate) : null };
      })
      .sort((a, b) => a.x - b.x);
    const rates = items.flatMap((item) => (item.y === null ? [] : [item.y]));
    const missing = items.length - rates.length;
    const margin = { top: 24, right: 10, bottom: missing ? 64 : 40, left: 40 };
    const bottom = height - margin.bottom;
    const right = width - margin.right;
    const yMin = rates.length ? Math.min(...rates) : 0;
    const yMax = rates.length ? Math.max(...rates) : 10;
    const yTicks = options.yDomain ?? ticksBetween(yMin, yMax, 4);
    const peak = Math.max(1, ...items.map((item) => item.x));
    const xTicks = options.xDomain ?? ticksBetween(0, peak, width < 420 ? 3 : 6);
    const x = linearScale(xTicks[0]!, xTicks[xTicks.length - 1]!, margin.left, right);
    const y = linearScale(yTicks[0]!, yTicks[yTicks.length - 1]!, bottom, margin.top);
    chartLabel(canvas, SCATTER_Y_NAMES[options.y], 0, 10);
    for (const tick of yTicks) {
      gridLine(canvas, margin.left, y(tick), right - margin.left);
      chartLabel(canvas, `${+tick.toFixed(2)}%`, 0, y(tick) + 4, "ct-number");
    }
    const lane = bottom + 20;
    if (missing) chartLabel(canvas, "No APR", 0, lane + 4);
    xTicks.forEach((tick, i) => {
      const anchor = i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle";
      const py = height - 22;
      chartLabel(canvas, options.formatX(tick), x(tick), py, "ct-number", anchor);
    });
    chartLabel(canvas, SCATTER_X_NAMES[options.x], right, height - 6, "ct-axis", "end");
    canvas.style.setProperty("--ct-dim", String(options.dim));
    const most = Math.max(1, ...items.map((item) => Number(item.pillar.delegatorCount)));
    const places = items.map((item, i) => {
      const shift = options.jitter
        ? {
            x: scatterJitterUnit(i, 0) * SCATTER_JITTER.x,
            y: scatterJitterUnit(i, 1) * SCATTER_JITTER.y,
          }
        : { x: 0, y: 0 };
      const r =
        options.size === "fixed"
          ? 4.5
          : 3 + Math.sqrt(Number(item.pillar.delegatorCount) / most) * 9;
      return {
        x: x(item.x) + shift.x,
        y: item.y === null ? lane + shift.y / 2 : y(item.y) + shift.y,
        r,
        tone: options.color === "producing" && !item.pillar.producing ? "neutral" : "znn",
      } as const;
    });
    const dots = items.map((item, i) => {
      const { x: cx, y: cy, r, tone } = places[i]!;
      const dot = chartSvg(
        "circle",
        { class: item.y === null ? "ct-item ct-dot ct-hollow" : "ct-item ct-dot", cx, cy, r },
        canvas,
      );
      dot.dataset.tone = tone;
      return dot;
    });
    const taken: DOMRect[] = [];
    items.forEach((item, i) => {
      const wanted =
        options.labels === "all" ||
        (options.labels === "selected" && item.pillar.name === options.selectedKey);
      if (!wanted) return;
      const { x: cx, y: cy, r } = places[i]!;
      const node = chartLabel(canvas, item.pillar.name, cx, cy - r - 4, "ct-node-name", "middle");
      const half = node.getComputedTextLength() / 2;
      if (cx + half > width) node.setAttribute("x", String(width - half));
      if (cx - half < 0) node.setAttribute("x", String(half));
      const box = node.getBBox();
      const clash = taken.some(
        (other) =>
          box.x < other.x + other.width &&
          box.x + box.width > other.x &&
          box.y < other.y + other.height &&
          box.y + box.height > other.y,
      );
      if (clash) node.remove();
      else taken.push(box);
    });
    const rate = (value: number | null): string =>
      value === null
        ? "APR not computable"
        : `${options.formatRate(value)} ${SCATTER_Y_NAMES[options.y]}`;
    const best = items.reduce((a, b) => ((b.y ?? -1) > (a.y ?? -1) ? b : a));
    let prevActive = -1;
    return {
      height,
      summary: `${items.length} pillars. ${best.pillar.name} has the highest ${SCATTER_Y_NAMES[options.y]} at ${options.formatRate(best.y ?? 0)}. ${missing} with no APR.`,
      scene: {
        points: items.map((item, i) => ({
          key: item.pillar.name,
          x: places[i]!.x,
          y: places[i]!.y,
          title: item.pillar.name,
          drops: [{ x: places[i]!.x, y: places[i]!.y, tone: places[i]!.tone }],
          rows: [
            { text: rate(item.y), tone: places[i]!.tone },
            { text: `${formatChartAmount(item.pillar.weight, data.decimals)} ZNN weight` },
            { text: `${groupedNumber(Number(item.pillar.delegatorCount))} delegators` },
            ...(options.x === "momentumCount"
              ? [{ text: `${groupedNumber(Number(item.pillar.momentumCount))} momentums` }]
              : []),
          ],
        })),
        find(px, py) {
          let nearest = -1;
          let distance = SCATTER_REACH * SCATTER_REACH;
          places.forEach((place, i) => {
            const next = (place.x - px) ** 2 + (place.y - py) ** 2;
            if (next < distance) {
              distance = next;
              nearest = i;
            }
          });
          return nearest;
        },
        mark: (index) => {
          if (prevActive === index) return;
          if (prevActive >= 0) dots[prevActive]?.removeAttribute("data-active");
          if (index >= 0) dots[index]?.setAttribute("data-active", "");
          prevActive = index;
        },
      },
    };
  },
};

/**
 * Scatter chart comparing pillar APR against delegated weight, delegator count
 * or momentums produced, with built-in axis switchers, optional jitter and a
 * separate lane for pillars without a computable APR.
 *
 * @event chart-hover - Fired when the hovered or focused pillar changes. `detail.key` is the pillar name or null.
 * @event chart-select - Fired when a pillar point is clicked or activated. `detail.key` is the pillar name.
 * @event chart-filter - Fired when the horizontal or vertical axis measure changes. `detail.key` and `detail.value`.
 */
export class FpScatterChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-scatter-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "decimals",
    "x",
    "y",
    "size",
    "color",
    "labels",
    "dim",
    "jitter",
    "selected",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the chart. @property */
  label: string = "Pillar comparison";
  /** Number of decimal places in raw weight strings. @property */
  decimals: number = 8;
  /** Measure plotted on the horizontal axis. @property */
  x: FpScatterXKey = "weight";
  /** Annual percentage rate plotted on the vertical axis. @property */
  y: FpScatterYKey = "delegateRate";
  /** Uses fixed dots or scales dot size by delegator count. @property */
  size: FpScatterSize = "fixed";
  /** Uses one colour or distinguishes non-producing pillars. @property */
  color: FpScatterColor = "one";
  /** Which pillar names are drawn on the plot (colliding labels are omitted). @property */
  labels: FpScatterLabels = "selected";
  /** Opacity of inactive points while reading one point. @property */
  dim: number = 0.4;
  /** Applies deterministic jitter to separate overlapping points. @property */
  jitter: boolean = false;
  /** Pillar name currently selected. @property */
  selected: string = "";
  /** Plot height in pixels. @property */
  height: number = 300;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no pillars. @property */
  empty: string = "No data yet";
  /** Pillar entries to plot, as an array or JSON attribute. @property */
  data: FpScatterPillar[] = [];

  /** Optional fixed horizontal domain. */
  xDomain?: [number, number];
  /** Optional fixed vertical domain. */
  yDomain?: [number, number];
  /** Custom rate formatter. */
  formatRate: (percent: number) => string = (value) => `${value.toFixed(2)}%`;
  /** Custom horizontal tick formatter. */
  formatX: (value: number) => string = compactNumber;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<ScatterPayload, ScatterEngineOptions> | null = null;
  #syncing = false;

  /** Name of the pillar being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** Moves the active reading to the named pillar, or clears it with null. */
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

  #payload(): ScatterPayload {
    return {
      pillars: Array.isArray(this.data) ? this.data : [],
      decimals: Number.isFinite(Number(this.decimals)) ? Number(this.decimals) : 8,
    };
  }

  #options(): Partial<ScatterEngineOptions> {
    return {
      label: this.label,
      x: this.x,
      y: this.y,
      xDomain: this.xDomain,
      yDomain: this.yDomain,
      size: this.size,
      color: this.color,
      labels: this.labels,
      dim: Number.isFinite(Number(this.dim)) ? Number(this.dim) : 0.4,
      jitter: this.jitter,
      selectedKey: this.selected || null,
      height: Number(this.height) || 300,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      formatRate: this.formatRate,
      formatX: this.formatX,
      tooltip: this.tooltip,
    };
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#handle = mountChartEngine(this, SCATTER_DEFINITION, this.#payload(), this.#options());
  }

  #onFilter = (event: Event): void => {
    const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail;
    if (!detail?.key || !detail.value) return;
    this.#syncing = true;
    if (detail.key === "x") this.x = detail.value as FpScatterXKey;
    else if (detail.key === "y") this.y = detail.value as FpScatterYKey;
    this.#syncing = false;
  };
}

FpScatterChart.define();
