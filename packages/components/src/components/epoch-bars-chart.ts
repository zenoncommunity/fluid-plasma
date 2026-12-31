/**
 * Registers `<fp-epoch-bars-chart>` and exports the corresponding element class.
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

export type { FpBarRow, FpBarShape };

const EPOCH_BARS_DEFINITION = createBarsChartDefinition("Momentums made, last 8 epochs", {
  period: "Last 8 epochs",
});

/**
 * Momentums produced by a pillar across recent epochs as rounded or raised
 * prism bars with value labels, rolling readout figures, missed/no-data stubs
 * and a highlighted current bar.
 *
 * @event chart-hover - Fired when the hovered or focused bar changes. `detail.key` is the bar key or null.
 * @event chart-select - Fired when a bar is clicked or activated with Enter or Space. `detail.key` is the bar key.
 */
export class FpEpochBarsChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-epoch-bars-chart";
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
    "values",
    "axis",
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
  label: string = "Momentums made, last 8 epochs";
  /** Name of the quantity counted. @property */
  unit: string = "momentums";
  /** Number of decimal places in raw integer values. @property */
  decimals: number = 0;
  /** Resting period description shown under the readout total. @property */
  period: string = "Last 8 epochs";
  /** Key of the current epoch bar to highlight. @property */
  highlight: string = "";
  /** Key of the selected bar that stays marked. @property */
  selected: string = "";
  /** Bar geometry: rounded flat bars or raised isometric prisms. @property */
  shape: FpBarShape = "rounded";
  /** Token colour family for the bars. @property */
  tone: FpChartTone = "znn";
  /** Shows numeric labels above each bar. @property */
  values: boolean = true;
  /** Shows the vertical y axis and gridlines. @property */
  axis: boolean = false;
  /** Maximum bar width in pixels. @property */
  maxsize: number = 42;
  /** Corner radius in pixels for rounded bars. @property */
  radius: number = 5;
  /** Plot height in pixels. @property */
  height: number = 208;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no bars. @property */
  empty: string = "No data yet";
  /** Bars in display order, as an array or JSON attribute. @property */
  data: FpBarRow[] = [];

  /** Custom value formatter for raw base-unit strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom axis tick formatter. */
  formatAxis: (value: number) => string = compactNumber;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<FpBarsData, FpBarsOptions> | null = null;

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
    this.#handle.update({ data: this.#barsData(), options: this.#options() });
  }

  #barsData(): FpBarsData {
    return {
      rows: Array.isArray(this.data) ? this.data : [],
      unit: this.unit || "momentums",
      decimals: Number(this.decimals) || 0,
    };
  }

  #options(): Partial<FpBarsOptions> {
    return {
      label: this.label,
      period: this.period || "Last 8 epochs",
      highlightKey: this.highlight || null,
      selectedKey: this.selected || null,
      shape: this.shape,
      tone: this.tone,
      valueLabels: this.values,
      axis: this.axis,
      maxBarSize: Number(this.maxsize) || 42,
      radius: Number.isFinite(Number(this.radius)) ? Number(this.radius) : 5,
      height: Number(this.height) || 208,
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
    this.#handle = mountChartEngine(this, EPOCH_BARS_DEFINITION, this.#barsData(), this.#options());
  }
}

FpEpochBarsChart.define();
