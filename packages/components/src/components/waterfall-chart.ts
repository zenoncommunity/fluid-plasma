/**
 * Registers `<fp-waterfall-chart>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconFunnel } from "@znn/fp-icons/icons/funnel.ts";
import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import {
  compactChartAmount,
  compactNumber,
  formatChartAmount,
  toChartNumber,
} from "../runtime/charts/format.ts";
import {
  chartLabel,
  chartSvg,
  gridLine,
  linearScale,
  roundedBarPath,
  ticksBetween,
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
import { FpAmount } from "./amount.ts";
import { FpIconButton } from "./icon-button.ts";
import { FpPopover } from "./popover.ts";

/**
 * Supply change waterfall chart with running BigInt totals, subtotals,
 * connector lines and narrow-screen row layout. Running-total layout draws on
 * Bklit UI (commit a71feb4cd05a830388902c2e16de6d6e0a2345ec).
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

FpIcon.provide([iconFunnel]);
FpAmount.define();
FpIconButton.define();
FpPopover.define();

/** Role of a step in the running supply total. */
export type FpSupplyStepType = "initial" | "gain" | "loss" | "subtotal" | "total";

/** Change or subtotal in a token supply waterfall. */
export interface FpSupplyStep {
  /** Stable identifier for this entry. */
  key: string;
  /** Display text for this entry. */
  label: string;
  /** Kind of entry to render. */
  type: FpSupplyStepType;
  /** Token amount applied at this step. */
  amount?: string;
}

/** How the waterfall chooses its vertical origin. */
export type FpWaterfallBaseline = "zero" | "auto";

interface WaterfallPayload {
  steps: FpSupplyStep[];
  symbol: string;
  tokenStandard: string;
  decimals: number;
}

interface WaterfallEngineOptions extends FpChartCommonOptions {
  connectors: boolean;
  valueLabels: boolean;
  baseline: FpWaterfallBaseline;
  gainTone: FpChartTone;
  lossTone: FpChartTone;
  totalTone: FpChartTone;
  radius: number;
  maxBarSize: number;
  height: number;
  formatValue(raw: string, decimals: number): string;
  formatAxis(value: number): string;
  formatLabel(raw: string, decimals: number): string;
}

interface ComputedWaterfallStep extends FpSupplyStep {
  start: string;
  end: string;
}

const WATERFALL_NARROW = 620;
const WATERFALL_ROW = 30;
const WATERFALL_AXIS_LEFT = 44;

function computeWaterfallSteps(steps: readonly FpSupplyStep[]): ComputedWaterfallStep[] {
  let running = 0n;
  return steps.map((step) => {
    if (step.type === "initial" || step.type === "subtotal" || step.type === "total") {
      if (step.amount !== undefined) running = BigInt(step.amount);
      return { ...step, start: "0", end: String(running) };
    }
    const start = running;
    const amount = BigInt(step.amount ?? "0");
    running += step.type === "loss" ? -amount : amount;
    return { ...step, start: String(start), end: String(running) };
  });
}

const WATERFALL_DEFINITION: FpChartDefinition<WaterfallPayload, WaterfallEngineOptions> = {
  name: "Token supply changes",
  title: "Token supply changes",
  defaults: {
    ...CHART_COMMON_DEFAULTS,
    connectors: true,
    valueLabels: true,
    baseline: "auto",
    gainTone: "qsr",
    lossTone: "loss",
    totalTone: "neutral",
    radius: 4,
    maxBarSize: 48,
    height: 280,
    formatValue: formatChartAmount,
    formatAxis: compactNumber,
    formatLabel: compactChartAmount,
  },
  isEmpty: (data) => data.steps.length === 0,
  readout: true,
  card: false,
  legendPopover: true,
  draw({ canvas, width, data, options }) {
    const steps = computeWaterfallSteps(data.steps);
    const { decimals } = data;
    const number = (raw: string): number => toChartNumber(raw, decimals);
    const movement = (step: ComputedWaterfallStep): boolean =>
      step.type === "gain" || step.type === "loss";
    const tone = (step: ComputedWaterfallStep): FpChartTone =>
      step.type === "gain"
        ? options.gainTone
        : step.type === "loss"
          ? options.lossTone
          : options.totalTone;
    const amount = (step: ComputedWaterfallStep, format: typeof formatChartAmount): string =>
      movement(step)
        ? `${step.type === "loss" ? "-" : "+"}${format(step.amount ?? "0", decimals)}`
        : format(step.end, decimals);
    const levels = steps.flatMap((step) =>
      movement(step) ? [number(step.start), number(step.end)] : [number(step.end)],
    );
    const peak = Math.max(...levels);
    const least = Math.min(...levels);
    const low =
      options.baseline === "zero" ? Math.min(0, least) : least - (peak - least || peak) * 0.6;
    const ticks = ticksBetween(low, peak, 4);
    const floor = ticks[0]!;
    const top = ticks[ticks.length - 1]!;
    const narrow = width < WATERFALL_NARROW;
    const height = narrow ? steps.length * WATERFALL_ROW + 4 : options.height;
    const boxes: { x: number; y: number; width: number; height: number }[] = [];
    const span = (step: ComputedWaterfallStep): [number, number] => {
      const a = movement(step) ? number(step.start) : floor;
      const b = number(step.end);
      return [Math.min(a, b), Math.max(a, b)];
    };
    if (narrow) {
      const x = linearScale(floor, top, 96, width - 60);
      steps.forEach((step, i) => {
        const [from, to] = span(step);
        boxes.push({
          x: x(from),
          y: i * WATERFALL_ROW + 6,
          width: Math.max(2, x(to) - x(from)),
          height: 18,
        });
        chartLabel(canvas, step.label, 0, i * WATERFALL_ROW + 19);
        if (options.valueLabels) {
          chartLabel(
            canvas,
            amount(step, options.formatLabel),
            width,
            i * WATERFALL_ROW + 19,
            "ct-number",
            "end",
          );
        }
        if (options.connectors && i < steps.length - 1) {
          const px = x(number(step.end));
          const link = { class: "ct-connector", x1: px, x2: px, y1: i * WATERFALL_ROW + 24 };
          chartSvg("line", { ...link, y2: i * WATERFALL_ROW + 36 }, canvas);
        }
      });
    } else {
      const bottom = height - 36;
      const y = linearScale(floor, top, bottom, 22);
      const slot = (width - WATERFALL_AXIS_LEFT) / steps.length;
      const size = Math.min(options.maxBarSize, slot * 0.62);
      for (const tick of ticks) {
        gridLine(canvas, WATERFALL_AXIS_LEFT, y(tick), width - WATERFALL_AXIS_LEFT);
        chartLabel(canvas, options.formatAxis(tick), 0, y(tick) + 4, "ct-number");
      }
      steps.forEach((step, i) => {
        const [from, to] = span(step);
        const centre = WATERFALL_AXIS_LEFT + slot * (i + 0.5);
        const tall = Math.max(2, y(from) - y(to));
        boxes.push({ x: centre - size / 2, y: y(to), width: size, height: tall });
        if (options.valueLabels) {
          chartLabel(
            canvas,
            amount(step, options.formatLabel),
            centre,
            y(to) - 6,
            "ct-number",
            "middle",
          );
        }
        step.label.split(" ").forEach((word, line) => {
          chartLabel(canvas, word, centre, bottom + 16 + line * 13, "ct-axis", "middle");
        });
        if (options.connectors && i < steps.length - 1) {
          const py = y(number(step.end));
          const link = { class: "ct-connector", y1: py, y2: py, x1: centre + size / 2 };
          chartSvg("line", { ...link, x2: centre + slot - size / 2 }, canvas);
        }
      });
    }
    const bars = chartSvg("g", {}, canvas);
    const nodes = boxes.map((box, i) => {
      const node = chartSvg(
        "path",
        {
          class: "ct-item ct-bar",
          d: roundedBarPath(box.x, box.y, box.width, box.y + box.height, options.radius, true),
        },
        bars,
      );
      node.dataset.tone = tone(steps[i]!);
      return node;
    });
    const last = steps[steps.length - 1]!;
    const flow = (type: FpSupplyStepType): string =>
      String(
        steps.reduce(
          (sum, step) => sum + (step.type === type ? BigInt(step.amount ?? "0") : 0n),
          0n,
        ),
      );
    const moved = BigInt(last.end) - BigInt(steps[0]!.end);
    const size = String(moved < 0n ? -moved : moved);
    const held = (raw: string) => ({
      raw,
      decimals,
      symbol: data.symbol,
      token: data.tokenStandard,
    });
    const sign = moved > 0n ? "+" : moved < 0n ? "-" : "";
    let prevActive = -1;
    return {
      height,
      head: {
        rest: {
          figures: [
            {
              text: options.formatValue(last.end, decimals),
              amount: held(last.end),
              change: {
                direction: moved > 0n ? "up" : moved < 0n ? "down" : "flat",
                text: `${sign}${options.formatValue(size, decimals)} ${data.symbol}`,
              },
            },
          ],
          moment: "Change since the start",
        },
        at: (i) => ({
          figures: [
            movement(steps[i]!)
              ? {
                  text: amount(steps[i]!, options.formatValue),
                  unit: data.symbol,
                  tone: tone(steps[i]!),
                }
              : {
                  text: amount(steps[i]!, options.formatValue),
                  amount: held(steps[i]!.end),
                  tone: tone(steps[i]!),
                },
          ],
          moment: steps[i]!.label,
          detail: movement(steps[i]!)
            ? [
                {
                  text: `${options.formatValue(steps[i]!.end, decimals)} ${data.symbol} running total`,
                },
              ]
            : [],
        }),
      },
      stats: [
        [`${data.symbol} at start`, options.formatValue(steps[0]!.end, decimals)],
        [`${data.symbol} minted`, options.formatValue(flow("gain"), decimals)],
        [`${data.symbol} burned`, options.formatValue(flow("loss"), decimals)],
      ],
      note: floor > 0 ? `Axis starts at ${options.formatAxis(floor)} ${data.symbol}` : undefined,
      summary: `${data.symbol} supply. ${options.formatValue(flow("gain"), decimals)} minted and ${options.formatValue(flow("loss"), decimals)} burned, ending at ${options.formatValue(last.end, decimals)}.`,
      legend: [
        { key: "gain", label: "Minted", tone: options.gainTone },
        { key: "loss", label: "Burned", tone: options.lossTone },
        { key: "total", label: "Supply", tone: options.totalTone },
      ],
      scene: {
        points: steps.map((step, i) => ({
          key: step.key,
          x: boxes[i]!.x + boxes[i]!.width / 2,
          y: boxes[i]!.y,
          title: step.label,
          rows: [
            { text: `${amount(step, options.formatValue)} ${data.symbol}`, tone: tone(step) },
            ...(movement(step)
              ? [
                  {
                    text: `${options.formatValue(step.end, decimals)} ${data.symbol} running total`,
                  },
                ]
              : []),
          ],
        })),
        find(x, y) {
          const at = narrow
            ? Math.floor(y / WATERFALL_ROW)
            : Math.floor(
                (x - WATERFALL_AXIS_LEFT) / ((width - WATERFALL_AXIS_LEFT) / steps.length),
              );
          return at >= 0 && at < steps.length ? at : -1;
        },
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
 * Waterfall chart showing how opening token supply changes through mints,
 * burns and subtotals using exact base-unit BigInt sums, connector lines,
 * rolling readout figures and an automatic horizontal layout on narrow widths.
 *
 * @event chart-hover - Fired when the hovered or focused step changes. `detail.key` is the step key or null.
 * @event chart-select - Fired when a step bar is clicked or activated. `detail.key` is the step key.
 */
export class FpWaterfallChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-waterfall-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "symbol",
    "token",
    "decimals",
    "baseline",
    "connectors",
    "values",
    "gaintone",
    "losstone",
    "totaltone",
    "radius",
    "maxsize",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the chart. @property */
  label: string = "Token supply changes";
  /** Token ticker displayed beside values. @property */
  symbol: string = "";
  /** Token standard identifier for amount formatting. @property */
  token: string = "";
  /** Number of decimal places in raw integer amounts. @property */
  decimals: number = 8;
  /** Fits the vertical scale to the running balance or starts at zero. @property */
  baseline: FpWaterfallBaseline = "auto";
  /** Draws dashed connector lines linking each step's running balance. @property */
  connectors: boolean = true;
  /** Shows compact amount labels beside each bar. @property */
  values: boolean = true;
  /** Colour tone for positive gain steps. @property */
  gaintone: FpChartTone = "qsr";
  /** Colour tone for negative loss steps. @property */
  losstone: FpChartTone = "loss";
  /** Colour tone for initial, subtotal and total steps. @property */
  totaltone: FpChartTone = "neutral";
  /** Corner radius in pixels for bars. @property */
  radius: number = 4;
  /** Maximum bar thickness in pixels. @property */
  maxsize: number = 48;
  /** Plot height in pixels on wide viewports. @property */
  height: number = 280;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no steps. @property */
  empty: string = "No data yet";
  /** Ordered supply steps, as an array or JSON attribute. @property */
  data: FpSupplyStep[] = [];

  /** Custom full value formatter for base-unit strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom axis tick formatter. */
  formatAxis: (value: number) => string = compactNumber;
  /** Custom compact bar label formatter. */
  formatLabel: (raw: string, decimals: number) => string = compactChartAmount;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<WaterfallPayload, WaterfallEngineOptions> | null = null;

  /** Key of the step being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** Moves the active reading to the step with the given key, or clears it with null. */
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

  #payload(): WaterfallPayload {
    return {
      steps: Array.isArray(this.data) ? this.data : [],
      symbol: this.symbol,
      tokenStandard: this.token,
      decimals: Number.isFinite(Number(this.decimals)) ? Number(this.decimals) : 8,
    };
  }

  #options(): Partial<WaterfallEngineOptions> {
    return {
      label: this.label,
      baseline: this.baseline,
      connectors: this.connectors,
      valueLabels: this.values,
      gainTone: this.gaintone,
      lossTone: this.losstone,
      totalTone: this.totaltone,
      radius: Number.isFinite(Number(this.radius)) ? Number(this.radius) : 4,
      maxBarSize: Number(this.maxsize) || 48,
      height: Number(this.height) || 280,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      formatValue: this.formatValue,
      formatAxis: this.formatAxis,
      formatLabel: this.formatLabel,
      tooltip: this.tooltip,
    };
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#handle = mountChartEngine(this, WATERFALL_DEFINITION, this.#payload(), this.#options());
  }
}

FpWaterfallChart.define();
