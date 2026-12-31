/**
 * Registers `<fp-pillar-table-chart>` and exports the corresponding element class.
 *
 * @module
 */

import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import { compactChartAmount, formatChartAmount, shareOf } from "../runtime/charts/format.ts";
import { chartHtml, chartSvg, roundedBarPath } from "../runtime/charts/scale.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
  type FpChartHandle,
  type FpChartTone,
} from "../runtime/charts/types.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { mountLiquidProgress, type LiquidProgressHandle } from "../runtime/motion/liquid-drops.ts";
import { prefersReducedMotion, watchReducedMotion } from "../runtime/motion/motion-env.ts";

/** Expected and actual production during one epoch. */
export interface FpPillarEpochRow {
  /** Epoch number for this sample. */
  epoch: number;
  /** Momentums the pillar produced. */
  producedMomentums: string | null;
  /** Momentums the pillar was expected to produce. */
  expectedMomentums: string | null;
}

/** Pillar weight and production history for one table row. */
export interface FpPillarRow {
  /** Name identifying this entry. */
  name: string;
  /** Pillar weight used for comparison. */
  weight: string;
  /** Production history by epoch. */
  epochs: FpPillarEpochRow[];
}

interface PillarStripOptions extends FpChartCommonOptions {
  tone: FpChartTone;
  gap: number;
  radius: number;
  height: number;
  formatEpoch(row: FpPillarEpochRow): string;
}

interface PillarWeight {
  value: string;
  max: string;
  decimals: number;
}

interface PillarWeightOptions extends FpChartCommonOptions {
  tone: FpChartTone;
  height: number;
  formatWeight(raw: string, decimals: number): string;
  formatCell(raw: string, decimals: number): string;
}

interface PillarWeightLiquid {
  show(plot: HTMLElement, share: number, tone: FpChartTone): void;
  enter(): void;
  replay(): void;
  dispose(): void;
}

interface PillarTableLine {
  element: HTMLTableRowElement;
  text: HTMLElement;
  bar: HTMLElement;
  liquid: PillarWeightLiquid;
  meter: FpChartHandle<PillarWeight, PillarWeightOptions>;
  strip: FpChartHandle<FpPillarEpochRow[], PillarStripOptions>;
  raw: string;
}

const PILLAR_STAGGER_MS = 70;

function defaultFormatEpoch(row: FpPillarEpochRow): string {
  if (row.producedMomentums === null) return "No observation";
  return row.producedMomentums === "0"
    ? `Missed all ${row.expectedMomentums} momentums`
    : `${row.producedMomentums} of ${row.expectedMomentums} momentums`;
}

function createStripDefinition(
  pillar: string,
): FpChartDefinition<FpPillarEpochRow[], PillarStripOptions> {
  return {
    name: `${pillar}, momentums in the last 8 epochs`,
    defaults: {
      ...CHART_COMMON_DEFAULTS,
      tone: "znn",
      gap: 4,
      radius: 1,
      height: 20,
      formatEpoch: defaultFormatEpoch,
    },
    isEmpty: (rows) => rows.length === 0,
    draw({ canvas, width, data: rows, options }) {
      const { height, gap } = options;
      const size = Math.max(2, (width - gap * (rows.length - 1)) / rows.length);
      const bars = rows.map((row, i) => {
        const x = i * (size + gap);
        const group = chartSvg("g", { class: "ct-item" }, canvas);
        group.dataset.tone = options.tone;
        const produced = row.producedMomentums === null ? null : Number(row.producedMomentums);
        const share =
          produced === null || !row.expectedMomentums
            ? null
            : Math.min(1, shareOf(row.producedMomentums!, row.expectedMomentums));
        const tall = share === null || share === 0 ? 2 : Math.max(2, share * height);
        if (share === null) {
          chartSvg("rect", { class: "ct-nodata", x, y: height - 2, width: size, height: 2 }, group);
        } else if (share === 0) {
          chartSvg("rect", { class: "ct-missed", x, y: height - 2, width: size, height: 2 }, group);
        } else {
          const d = roundedBarPath(x, height - tall, size, height, options.radius, true);
          chartSvg("path", { class: "ct-bar", d }, group);
        }
        return { group, x: x + size / 2, y: height - tall };
      });
      let prevActive = -1;
      return {
        height,
        summary: rows.map((row) => `Epoch ${row.epoch}: ${options.formatEpoch(row)}`).join(". "),
        scene: {
          rest: rows.length - 1,
          points: rows.map((row, i) => ({
            key: String(row.epoch),
            x: bars[i]!.x,
            y: bars[i]!.y,
            title: `Epoch ${row.epoch}`,
            rows: [
              {
                text: options.formatEpoch(row),
                tone: row.producedMomentums === "0" ? "loss" : "znn",
              },
            ],
          })),
          find: (px) => Math.max(0, Math.min(rows.length - 1, Math.floor(px / (size + gap)))),
          mark: (index) => {
            if (prevActive === index) return;
            if (prevActive >= 0) bars[prevActive]?.group.removeAttribute("data-active");
            if (index >= 0) bars[index]?.group.setAttribute("data-active", "");
            prevActive = index;
          },
        },
      };
    },
  };
}

function createWeightLiquid(host: HTMLElement): PillarWeightLiquid {
  let handle: LiquidProgressHandle | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let target = 0;
  let entered = false;
  let painted: FpChartTone | null = null;
  const flow = (): void => {
    if (!handle || handle.value === target) return;
    const falling = target < (handle.value ?? 0);
    handle.setValue(target);
    if (falling) handle.replay();
  };
  return {
    show(plot, share, tone) {
      target = share > 0 ? Math.max(share, 0.005) : 0;
      host.dataset.tone = tone;
      if (canvas?.parentElement !== plot) {
        handle?.dispose();
        canvas?.remove();
        canvas = chartHtml("canvas", "ct-liquid", plot);
        canvas.setAttribute("aria-hidden", "true");
        const value = prefersReducedMotion() ? target : 0;
        handle = mountLiquidProgress(canvas, { value, settle: true, contain: true });
      } else if (painted !== tone) handle?.recolour();
      painted = tone;
      if (entered) flow();
    },
    enter() {
      entered = true;
      flow();
    },
    replay() {
      handle?.replay();
    },
    dispose() {
      handle?.dispose();
      canvas?.remove();
      handle = null;
      canvas = null;
    },
  };
}

function createWeightDefinition(
  pillar: string,
  liquid: PillarWeightLiquid,
): FpChartDefinition<PillarWeight, PillarWeightOptions> {
  return {
    name: `${pillar} delegated weight`,
    defaults: {
      ...CHART_COMMON_DEFAULTS,
      interactive: false,
      tone: "znn",
      height: 10,
      formatWeight: formatChartAmount,
      formatCell: compactChartAmount,
    },
    isEmpty: () => false,
    draw({ canvas, data, options }) {
      const share = shareOf(data.value, data.max);
      liquid.show(canvas.parentElement!, share, options.tone);
      const text = `${options.formatWeight(data.value, data.decimals)} ZNN`;
      return {
        height: options.height,
        summary: `${text}, ${Math.round(share * 100)}% of the largest pillar.`,
        scene: {
          points: [{ key: "weight", x: 0, y: 0, title: pillar, rows: [{ text }] }],
          find: () => 0,
        },
      };
    },
  };
}

/**
 * Pillars comparison table pairing a liquid delegated-weight bar and an
 * eight-epoch momentum production strip in every row.
 *
 * @event chart-hover - Fired when an epoch bar in a row is hovered or focused. `detail.key` is the epoch number or null.
 * @event chart-select - Fired when an epoch bar is clicked or activated. `detail.key` is the epoch number.
 */
export class FpPillarTableChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-pillar-table-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "tone",
    "gap",
    "radius",
    "decimals",
    "legend",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Accessible name of the table figure. @property */
  label: string = "Pillar table bars";
  /** Token colour family for the bars. @property */
  tone: FpChartTone = "znn";
  /** Gap in pixels between epoch bars. @property */
  gap: number = 4;
  /** Corner radius in pixels for epoch bars. @property */
  radius: number = 1;
  /** Number of decimal places in raw weight strings. @property */
  decimals: number = 8;
  /** Shows the key for produced, missed and missing epochs below the table. @property */
  legend: boolean = false;
  /** Enables pointer and keyboard readings on the epoch strips. @property */
  interactive: boolean = true;
  /** Shows the loading message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no pillar rows. @property */
  empty: string = "No data yet";
  /** Pillar rows with weight and recent epochs, as an array or JSON attribute. @property */
  data: FpPillarRow[] = [];

  /** Custom formatter for weight tooltips. */
  formatWeight: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom formatter for compact weight cell text. */
  formatCell: (raw: string, decimals: number) => string = compactChartAmount;
  /** Custom formatter for epoch tooltips. */
  formatEpoch: (row: FpPillarEpochRow) => string = defaultFormatEpoch;

  #lines = new Map<string, PillarTableLine>();
  #lineByBar = new WeakMap<Element, PillarTableLine>();
  #timers = new Set<number>();
  #observer: IntersectionObserver | null = null;
  #unwatch: (() => void) | null = null;
  #table: HTMLTableElement | null = null;
  #body: HTMLTableSectionElement | null = null;
  #scale: HTMLElement | null = null;
  #notice: HTMLElement | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#init();
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#dispose();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.isConnected) return;
    if (!this.#table) this.#init();
    this.#sync();
  }

  #rows(): FpPillarRow[] {
    return Array.isArray(this.data) ? this.data : [];
  }

  #init(): void {
    if (this.#table) return;
    this.setAttribute("role", "figure");
    this.setAttribute("aria-label", this.label || "Pillar table bars");
    this.#observer = new IntersectionObserver((entries) => {
      let order = 0;
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        this.#observer?.unobserve(target);
        const line = this.#lineByBar.get(target);
        if (line) this.#enter(line.liquid, order++ * PILLAR_STAGGER_MS);
      }
    });
    this.#unwatch = watchReducedMotion((reduced) => {
      if (reduced) for (const line of this.#lines.values()) line.liquid.enter();
    });
    this.#table = chartHtml("table", "ct-table", this);
    const head = chartHtml("tr", "", chartHtml("thead", "", this.#table));
    for (const text of ["Pillar", "Weight (ZNN)", "Last 8 epochs"]) {
      chartHtml("th", "", head, text).scope = "col";
    }
    this.#body = chartHtml("tbody", "", this.#table);
    this.#scale = chartHtml("div", "ct-scale", this);
    this.#scale.hidden = !this.legend;
    for (const [className, text] of [
      ["ct-made", "Produced"],
      ["ct-zero", "Missed the whole epoch"],
      ["ct-absent", "No observation"],
    ]) {
      const entry = chartHtml("span", "ct-key", this.#scale);
      chartHtml("span", `ct-swatch ${className}`, entry);
      chartHtml("span", "", entry, text);
    }
  }

  #enter(liquid: PillarWeightLiquid, delay: number): void {
    const timer = window.setTimeout(() => {
      this.#timers.delete(timer);
      liquid.enter();
    }, delay);
    this.#timers.add(timer);
  }

  #stripOptions(): Partial<PillarStripOptions> {
    return {
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      interactive: this.interactive,
      tone: this.tone,
      gap: Number.isFinite(Number(this.gap)) ? Number(this.gap) : 4,
      radius: Number.isFinite(Number(this.radius)) ? Number(this.radius) : 1,
      formatEpoch: this.formatEpoch,
    };
  }

  #weightOptions(): Partial<PillarWeightOptions> {
    return {
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      tone: this.tone,
      formatWeight: this.formatWeight,
      formatCell: this.formatCell,
    };
  }

  #drop(name: string): void {
    const line = this.#lines.get(name);
    if (!line) return;
    this.#observer?.unobserve(line.bar);
    line.meter.dispose();
    line.strip.dispose();
    line.liquid.dispose();
    line.element.remove();
    this.#lines.delete(name);
  }

  #sync(): void {
    if (!this.#table || !this.#body || !this.#scale) return;
    this.setAttribute("aria-label", this.label || "Pillar table bars");
    const rows = this.#rows();
    const state = this.loading
      ? "loading"
      : this.error
        ? "error"
        : rows.length === 0
          ? "empty"
          : "ready";
    this.setState(state);
    if (state === "loading") this.setAttribute("aria-busy", "true");
    else this.removeAttribute("aria-busy");

    if (state !== "ready") {
      for (const name of [...this.#lines.keys()]) this.#drop(name);
      this.#table.hidden = true;
      this.#scale.hidden = true;
      if (!this.#notice) this.#notice = chartHtml("p", "ct-table-notice", this);
      this.#notice.setAttribute("data-fp-part", "notice");
      this.#notice.setAttribute("role", state === "error" ? "alert" : "status");
      this.#notice.textContent =
        state === "loading"
          ? "Loading"
          : state === "error"
            ? this.error
            : this.empty || "No data yet";
      return;
    }

    this.#notice?.remove();
    this.#notice = null;
    this.#table.hidden = false;
    this.#scale.hidden = !this.legend;

    const decimals = Number(this.decimals) || 8;
    const names = new Set(rows.map((row) => row.name));
    for (const name of [...this.#lines.keys()]) if (!names.has(name)) this.#drop(name);
    const top = rows.reduce(
      (best, row) => (BigInt(row.weight) > BigInt(best) ? row.weight : best),
      "0",
    );
    const stripOpts = this.#stripOptions();
    const weightOpts = this.#weightOptions();
    rows.forEach((row, at) => {
      const weightData: PillarWeight = { value: row.weight, max: top, decimals };
      let line = this.#lines.get(row.name);
      if (line) {
        line.raw = row.weight;
        line.meter.update({ data: weightData, options: weightOpts });
        line.strip.update({ data: row.epochs, options: stripOpts });
      } else {
        const element = chartHtml("tr", "", this.#body!);
        chartHtml("th", "", element, row.name).scope = "row";
        const weight = chartHtml("div", "ct-weight", chartHtml("td", "", element));
        const bar = chartHtml("div", "ct-micro ct-weight-bar", weight);
        const text = chartHtml("span", "ct-weight-value", weight);
        const liquid = createWeightLiquid(bar);
        const meter = mountChartEngine(
          bar,
          createWeightDefinition(row.name, liquid),
          weightData,
          weightOpts,
        );
        const cell = chartHtml("div", "ct-micro ct-strip", chartHtml("td", "", element));
        const strip = mountChartEngine(
          cell,
          createStripDefinition(row.name),
          row.epochs,
          stripOpts,
        );
        element.addEventListener("pointerenter", () => liquid.replay());
        element.addEventListener("focusin", (event) => {
          if (!element.contains(event.relatedTarget as Node | null)) liquid.replay();
        });
        line = { element, text, bar, liquid, meter, strip, raw: row.weight };
        this.#lineByBar.set(bar, line);
        this.#observer?.observe(bar);
        this.#lines.set(row.name, line);
      }
      line.text.textContent = this.formatCell(line.raw, decimals);
      if (this.#body!.children[at] !== line.element) {
        this.#body!.insertBefore(line.element, this.#body!.children[at] ?? null);
      }
    });
  }

  #dispose(): void {
    this.#observer?.disconnect();
    this.#observer = null;
    this.#unwatch?.();
    this.#unwatch = null;
    for (const name of [...this.#lines.keys()]) this.#drop(name);
    for (const timer of this.#timers) window.clearTimeout(timer);
    this.#timers.clear();
    this.#table = null;
    this.#body = null;
    this.#scale = null;
    this.#notice = null;
    this.replaceChildren();
  }
}

FpPillarTableChart.define();
