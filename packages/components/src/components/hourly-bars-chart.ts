/**
 * Registers `<fp-hourly-bars-chart>` and exports the corresponding element class.
 *
 * @module
 */

import {
  createBarsChartDefinition,
  type FpBarRow,
  type FpBarShape,
  type FpBarsData,
  type FpBarsOptions,
} from "../runtime/charts/bars-renderer.ts";
import { mountChartEngine } from "../runtime/charts/engine.ts";
import { compactNumber, formatChartAmount } from "../runtime/charts/format.ts";
import {
  type FpChartHandle,
  type FpChartTone,
  type FpChartTooltip,
} from "../runtime/charts/types.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { FpOption } from "./option.ts";
import { FpSelect } from "./select.ts";
import { FpToggleButton, FpToggleGroup } from "./toggle-group.ts";

FpOption.define();
FpSelect.define();
FpToggleButton.define();
FpToggleGroup.define();

/** A numeric sample or a labeled bar for an hourly bucket. */
export type FpHourlyDatum = FpBarRow | number;
/** Number of hours represented by one bar. */
export type FpHourlyBucket = "1" | "2";

const HOURLY_BARS_DEFINITION = createBarsChartDefinition("Account blocks, last 24 hours", {
  shape: "prism",
  axis: true,
  labelEvery: 2,
  maxBarSize: 32,
  height: 240,
  period: "Last 24 hours",
  bucket: "2",
});

function bucketHourlyCounts(counts: readonly number[], bucket: number): FpBarRow[] {
  const step = bucket === 1 ? 1 : 2;
  const length = Math.ceil(counts.length / step);
  return Array.from({ length }, (_, i) => {
    const value = counts.slice(i * step, (i + 1) * step).reduce((sum, c) => sum + c, 0);
    const ago = counts.length - (i + 1) * step;
    return {
      key: `h${i * step}`,
      label: ago <= 0 ? "now" : `${ago}h ago`,
      title: ago <= 0 ? `Last ${step}h` : `${ago + step}h to ${ago}h ago`,
      value: String(value),
    };
  });
}

/**
 * Account blocks over the last 24 hours as raised isometric prisms or rounded
 * bars, with built-in 1-hour and 2-hour span grouping, rolling readout figures
 * and a highlighted latest bar.
 *
 * @event chart-hover - Fired when the hovered or focused bar changes. `detail.key` is the bar key or null.
 * @event chart-select - Fired when a bar is clicked or activated with Enter or Space. `detail.key` is the bar key.
 * @event chart-filter - Fired when the bar span toggle switches between 1H and 2H. `detail.key` and `detail.value`.
 */
export class FpHourlyBarsChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-hourly-bars-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "unit",
    "decimals",
    "period",
    "highlight",
    "selected",
    "shape",
    "tone",
    "bucket",
    "values",
    "axis",
    "every",
    "maxsize",
    "radius",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the chart. @property */
  label: string = "Account blocks, last 24 hours";
  /** Name of the quantity counted. @property */
  unit: string = "account blocks";
  /** Number of decimal places in raw integer values. @property */
  decimals: number = 0;
  /** Resting period description shown under the readout total. @property */
  period: string = "Last 24 hours";
  /** Key of the current bar to highlight; defaults to the last bar when omitted. @property */
  highlight: string = "";
  /** Key of the selected bar that stays marked. @property */
  selected: string = "";
  /** Bar geometry: raised isometric prisms or rounded flat bars. @property */
  shape: FpBarShape = "prism";
  /** Token colour family for the bars. @property */
  tone: FpChartTone = "znn";
  /** Bar span in hours when `data` is hourly counts: `1` or `2`. @property */
  bucket: FpHourlyBucket = "2";
  /** Shows numeric labels above each bar. @property */
  values: boolean = true;
  /** Shows the vertical y axis and gridlines. @property */
  axis: boolean = true;
  /** Interval between x-axis time labels. @property */
  every: number = 2;
  /** Maximum bar width in pixels. @property */
  maxsize: number = 32;
  /** Corner radius in pixels for rounded bars. @property */
  radius: number = 5;
  /** Plot height in pixels. @property */
  height: number = 240;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no bars. @property */
  empty: string = "No data yet";
  /** Hourly counts (`number[]`) or pre-bucketed `FpBarRow[]`, as an array or JSON attribute. @property */
  data: FpHourlyDatum[] = [];

  /** Custom value formatter for raw base-unit strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom axis tick formatter. */
  formatAxis: (value: number) => string = compactNumber;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<FpBarsData, FpBarsOptions> | null = null;
  #syncing = false;

  /** Key of the bar being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** Moves the active reading to the bar with the given key, or clears it with null. */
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
    this.#handle.update({ data: this.#barsData(), options: this.#options() });
  }

  #isNumericSeries(): boolean {
    return Array.isArray(this.data) && this.data.length > 0 && typeof this.data[0] === "number";
  }

  #rows(): FpBarRow[] {
    if (!Array.isArray(this.data) || this.data.length === 0) return [];
    if (this.#isNumericSeries()) {
      return bucketHourlyCounts(this.data as number[], Number(this.bucket) === 1 ? 1 : 2);
    }
    return this.data as FpBarRow[];
  }

  #barsData(): FpBarsData {
    return {
      rows: this.#rows(),
      unit: this.unit || "account blocks",
      decimals: Number(this.decimals) || 0,
    };
  }

  #options(): Partial<FpBarsOptions> {
    const rows = this.#rows();
    const highlightKey = this.highlight || (rows.length ? rows[rows.length - 1]!.key : null);
    return {
      label: this.label,
      period: this.period || "Last 24 hours",
      highlightKey,
      selectedKey: this.selected || null,
      shape: this.shape,
      tone: this.tone,
      bucket: this.#isNumericSeries() ? (String(this.bucket) === "1" ? "1" : "2") : undefined,
      valueLabels: this.values,
      axis: this.axis,
      labelEvery: Math.max(1, Number(this.every) || 2),
      maxBarSize: Number(this.maxsize) || 32,
      radius: Number.isFinite(Number(this.radius)) ? Number(this.radius) : 5,
      height: Number(this.height) || 240,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      formatValue: this.formatValue,
      formatAxis: this.formatAxis,
      tooltip: this.tooltip,
    };
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#handle = mountChartEngine(
      this,
      HOURLY_BARS_DEFINITION,
      this.#barsData(),
      this.#options(),
    );
  }

  #onFilter = (event: Event): void => {
    const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail;
    if (detail?.key !== "bucket" || !detail.value) return;
    this.#syncing = true;
    this.bucket = detail.value === "1" ? "1" : "2";
    this.#syncing = false;
    this.#handle?.update({ data: this.#barsData(), options: this.#options() });
  };
}

FpHourlyBarsChart.define();
