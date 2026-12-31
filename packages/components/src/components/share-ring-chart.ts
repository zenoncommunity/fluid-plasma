/**
 * Registers `<fp-share-ring-chart>` and exports the corresponding element class.
 *
 * @module
 */

import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import { formatChartAmount, formatPercent, shareOf, tokenTone } from "../runtime/charts/format.ts";
import { chartLabel, chartSvg } from "../runtime/charts/scale.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
  type FpChartHandle,
  type FpChartTooltip,
} from "../runtime/charts/types.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";

/**
 * Polar arc geometry and track/progress ring layout, drawing on Bklit UI
 * (commit a71feb4cd05a830388902c2e16de6d6e0a2345ec).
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

export interface FpShareRingData {
  /** Zenon token standard identifying the asset. */
  tokenStandard: string;
  /** Ticker shown alongside the amount. */
  symbol: string;
  /** Number of fractional digits in one whole token. */
  decimals: number;
  /** Amount represented by the highlighted arc. */
  part: string;
  /** Amount represented by the full ring. */
  total: string;
  /** Label for the highlighted share. */
  partLabel: string;
  /** Label for the remaining share. */
  restLabel: string;
}

/** Viewing angle of the share ring. */
export type FpRingPerspective = "isometric" | "flat";
/** Shape of the ends of the highlighted arc. */
export type FpRingCap = "butt" | "round";
/** Metric displayed inside the ring. */
export type FpRingCentre = "share" | "amount";

interface ShareRingOptions extends FpChartCommonOptions {
  size: number;
  thickness: number;
  segments: number;
  cap: FpRingCap;
  centre: FpRingCentre;
  perspective: FpRingPerspective;
  formatValue(raw: string, decimals: number): string;
}

const RING_TAU = Math.PI * 2;
const RING_SEGMENT_GAP = 0.05;
const RING_ISO_TILT = 0.55;

const ringPolar = (angle: number, radius: number, tilt = 1, dz = 0): { x: number; y: number } => ({
  x: radius * Math.sin(angle),
  y: -radius * Math.cos(angle) * tilt + dz,
});

function ringArcPath(radius: number, start: number, end: number): string {
  if (end - start >= RING_TAU - 1e-6) {
    return `M0,${-radius}A${radius},${radius},0,1,1,0,${radius}A${radius},${radius},0,1,1,0,${-radius}`;
  }
  const a = ringPolar(start, radius);
  const b = ringPolar(end, radius);
  return `M${a.x},${a.y}A${radius},${radius},0,${end - start > Math.PI ? 1 : 0},1,${b.x},${b.y}`;
}

function ringIsoTopPath(rInner: number, rOuter: number, start: number, end: number): string {
  const span = end - start;
  if (span >= RING_TAU - 1e-6) {
    const ryO = rOuter * RING_ISO_TILT;
    const ryI = rInner * RING_ISO_TILT;
    return [
      `M0,${-ryO}A${rOuter},${ryO},0,1,1,0,${ryO}A${rOuter},${ryO},0,1,1,0,${-ryO}Z`,
      `M0,${-ryI}A${rInner},${ryI},0,1,0,0,${ryI}A${rInner},${ryI},0,1,0,0,${-ryI}Z`,
    ].join("");
  }
  const large = span > Math.PI ? 1 : 0;
  const o0 = ringPolar(start, rOuter, RING_ISO_TILT);
  const o1 = ringPolar(end, rOuter, RING_ISO_TILT);
  const i1 = ringPolar(end, rInner, RING_ISO_TILT);
  const i0 = ringPolar(start, rInner, RING_ISO_TILT);
  return `M${o0.x},${o0.y}A${rOuter},${rOuter * RING_ISO_TILT},0,${large},1,${o1.x},${o1.y}L${i1.x},${i1.y}A${rInner},${rInner * RING_ISO_TILT},0,${large},0,${i0.x},${i0.y}Z`;
}

function ringIsoWallPath(radius: number, start: number, end: number, depth: number): string {
  const span = end - start;
  if (span <= 1e-4) return "";
  const large = span > Math.PI ? 1 : 0;
  const ry = radius * RING_ISO_TILT;
  const t0 = ringPolar(start, radius, RING_ISO_TILT, 0);
  const t1 = ringPolar(end, radius, RING_ISO_TILT, 0);
  const b1 = ringPolar(end, radius, RING_ISO_TILT, depth);
  const b0 = ringPolar(start, radius, RING_ISO_TILT, depth);
  return `M${t0.x},${t0.y}A${radius},${ry},0,${large},1,${t1.x},${t1.y}L${b1.x},${b1.y}A${radius},${ry},0,${large},0,${b0.x},${b0.y}Z`;
}

function ringClipRange(
  start: number,
  end: number,
  low: number,
  high: number,
): [number, number] | null {
  const a = Math.max(start, low);
  const b = Math.min(end, high);
  return b - a > 1e-4 ? [a, b] : null;
}

const SHARE_RING_DEFINITION: FpChartDefinition<FpShareRingData | null, ShareRingOptions> = {
  name: "Share ring",
  defaults: {
    ...CHART_COMMON_DEFAULTS,
    size: 176,
    thickness: 14,
    segments: 24,
    cap: "butt",
    centre: "share",
    perspective: "isometric",
    formatValue: formatChartAmount,
  },
  isEmpty: (data) => !data || BigInt(data.total || "0") === 0n,
  draw({ canvas, width, data, options }) {
    const ring = data!;
    const iso = options.perspective === "isometric";
    const size = Math.min(options.size, width);
    const radius = (size - options.thickness) / 2;
    const rOuter = radius + options.thickness / 2;
    const rInner = Math.max(4, radius - options.thickness / 2);
    const depth = Math.max(7, options.thickness * 0.65);
    const tilt = iso ? RING_ISO_TILT : 1;
    const height = iso ? Math.ceil(size * RING_ISO_TILT + depth + 54) : size;
    const exact = Math.min(1, shareOf(ring.part, ring.total));
    const share = exact === 0 && BigInt(ring.part) > 0n ? 1e-6 : exact;
    const rest = String(BigInt(ring.total) - BigInt(ring.part));
    const tone = tokenTone(ring.tokenStandard);
    const centre = { x: width / 2, y: iso ? Math.round(rOuter * RING_ISO_TILT + 8) : height / 2 };
    const group = chartSvg("g", { transform: `translate(${centre.x},${centre.y})` }, canvas);
    group.dataset.tone = tone;

    const track = chartSvg("g", { class: "ct-ring-rest" }, group);
    const filled = chartSvg("g", { class: "ct-ring-part" }, group);
    const count = Math.max(0, Math.round(options.segments));

    if (iso) {
      const slices: { start: number; end: number; partEnd: number | null }[] = [];
      if (count) {
        const step = RING_TAU / count;
        for (let i = 0; i < count; i++) {
          const start = i * step + RING_SEGMENT_GAP / 2;
          const end = (i + 1) * step - RING_SEGMENT_GAP / 2;
          const lit = Math.max(0, Math.min(1, share * count - i));
          slices.push({
            start,
            end,
            partEnd: lit > 0 ? start + Math.max(0.012, (end - start) * lit) : null,
          });
        }
      } else {
        slices.push({
          start: 0,
          end: RING_TAU,
          partEnd: share > 0 ? Math.max(0.012, share * RING_TAU) : null,
        });
      }
      const drawIsoArc = (
        start: number,
        end: number,
        topClass: string,
        sideClass: string,
        parent: Element,
      ): void => {
        const backRanges = [
          ringClipRange(start, end, 0, Math.PI / 2),
          ringClipRange(start, end, (3 * Math.PI) / 2, RING_TAU),
        ];
        for (const range of backRanges) {
          if (!range) continue;
          chartSvg(
            "path",
            { class: sideClass, d: ringIsoWallPath(rInner, range[0], range[1], depth) },
            parent,
          );
        }
        const frontRange = ringClipRange(start, end, Math.PI / 2, (3 * Math.PI) / 2);
        if (frontRange) {
          chartSvg(
            "path",
            { class: sideClass, d: ringIsoWallPath(rOuter, frontRange[0], frontRange[1], depth) },
            parent,
          );
        }
        chartSvg(
          "path",
          {
            class: topClass,
            d: ringIsoTopPath(rInner, rOuter, start, end),
            "fill-rule": "evenodd",
          },
          parent,
        );
      };
      for (const slice of slices) {
        drawIsoArc(slice.start, slice.end, "ct-ring-iso-track", "ct-ring-iso-track-side", track);
      }
      for (const slice of slices) {
        if (slice.partEnd !== null) {
          drawIsoArc(
            slice.start,
            slice.partEnd,
            "ct-ring-iso-value",
            "ct-ring-iso-value-side",
            filled,
          );
        }
      }
    } else {
      const arc = (className: string, start: number, end: number, parent: Element): void => {
        chartSvg(
          "path",
          {
            class: className,
            d: ringArcPath(radius, start, end),
            "stroke-width": options.thickness,
            "stroke-linecap": options.cap,
          },
          parent,
        );
      };
      if (count) {
        const step = RING_TAU / count;
        for (let i = 0; i < count; i++) {
          const start = i * step + RING_SEGMENT_GAP / 2;
          const end = (i + 1) * step - RING_SEGMENT_GAP / 2;
          arc("ct-ring-track", start, end, track);
          const lit = Math.max(0, Math.min(1, share * count - i));
          if (lit > 0) {
            arc("ct-ring-value", start, start + Math.max(0.012, (end - start) * lit), filled);
          }
        }
      } else {
        arc("ct-ring-track", 0, RING_TAU, track);
        if (share > 0) arc("ct-ring-value", 0, Math.max(0.012, share * RING_TAU), filled);
      }
    }

    const amount = `${options.formatValue(ring.part, ring.decimals)} ${ring.symbol}`;
    const head =
      options.centre === "share"
        ? formatPercent(share)
        : options.formatValue(ring.part, ring.decimals);
    const labelY = iso ? rOuter * RING_ISO_TILT + depth + 28 : 2;
    const main = chartLabel(group, head, 0, labelY, "ct-ring-head", "middle");
    const room = iso ? size : (radius - options.thickness / 2) * 2 - 8;
    if (main.getComputedTextLength() > room) {
      main.setAttribute("textLength", String(room));
      main.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
    const caption =
      options.centre === "share"
        ? ring.partLabel
        : `${ring.symbol} ${ring.partLabel.toLowerCase()}`;
    const under = chartLabel(group, caption, 0, labelY + 16, "ct-axis", "middle");
    if (under.getComputedTextLength() > room) under.textContent = ring.symbol;
    const middle = ringPolar(share * Math.PI, radius, tilt);
    const other = ringPolar(share * RING_TAU + (1 - share) * Math.PI, radius, tilt);
    return {
      height,
      summary: `${formatPercent(share)} of ${ring.symbol} supply is ${ring.partLabel.toLowerCase()}: ${amount} of ${options.formatValue(ring.total, ring.decimals)}.`,
      scene: {
        points: [
          {
            key: "part",
            x: centre.x + middle.x,
            y: centre.y + middle.y,
            title: ring.partLabel,
            rows: [{ text: amount, tone }, { text: formatPercent(share) }],
          },
          {
            key: "rest",
            x: centre.x + other.x,
            y: centre.y + other.y,
            title: ring.restLabel,
            rows: [
              { text: `${options.formatValue(rest, ring.decimals)} ${ring.symbol}` },
              { text: formatPercent(1 - share) },
            ],
          },
        ],
        find(x, y) {
          const dx = x - centre.x;
          const dy = (y - centre.y) / tilt;
          const distance = Math.hypot(dx, dy);
          if (distance > size / 2 + 8) return -1;
          if (distance < radius - options.thickness) return 0;
          const angle = (Math.atan2(dx, -dy) + RING_TAU) % RING_TAU;
          return angle <= Math.max(share * RING_TAU, 0.12) ? 0 : 1;
        },
        mark(index) {
          group.toggleAttribute("data-part", index === 0);
          group.toggleAttribute("data-rest", index === 1);
        },
      },
    };
  },
};

/**
 * Single share ring showing one part of a known token supply (such as staked
 * ZNN or fused QSR) in isometric or flat perspective, segmented or continuous.
 *
 * @event chart-hover - Fired when the hovered or focused ring portion changes. `detail.key` is `"part"`, `"rest"`, or null.
 * @event chart-select - Fired when a ring portion is clicked or activated. `detail.key` is `"part"` or `"rest"`.
 */
export class FpShareRingChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-share-ring-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "perspective",
    "segments",
    "thickness",
    "cap",
    "centre",
    "size",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the ring. Defaults to symbol + part label when empty. @property */
  label: string = "";
  /** Shows the ring at an isometric tilt or flat. @property */
  perspective: FpRingPerspective = "isometric";
  /** Number of divisions around the ring; zero draws a continuous arc. @property */
  segments: number = 24;
  /** Ring stroke or band thickness in pixels. @property */
  thickness: number = 14;
  /** Arc end cap shape in the flat perspective. @property */
  cap: FpRingCap = "butt";
  /** Centre readout mode: percentage share or formatted token amount. @property */
  centre: FpRingCentre = "share";
  /** Outer ring diameter in pixels. @property */
  size: number = 176;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when total supply is zero or missing. @property */
  empty: string = "No data yet";
  /** Share ring payload, as an object property or JSON attribute. @property */
  data: FpShareRingData | null = null;

  /** Custom value formatter for base-unit integer strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<FpShareRingData | null, ShareRingOptions> | null = null;

  /** Key of the ring portion being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** Moves the active reading to `"part"` or `"rest"`, or clears it with null. */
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
    this.#handle.update({ data: this.#ringData(), options: this.#options() });
  }

  #ringData(): FpShareRingData | null {
    return this.data && typeof this.data === "object" ? this.data : null;
  }

  #resolvedLabel(): string {
    if (this.label) return this.label;
    const d = this.#ringData();
    return d ? `${d.symbol} ${d.partLabel.toLowerCase()}` : "Share ring";
  }

  #options(): Partial<ShareRingOptions> {
    return {
      label: this.#resolvedLabel(),
      perspective: this.perspective,
      segments: Number.isFinite(Number(this.segments)) ? Number(this.segments) : 24,
      thickness: Number(this.thickness) || 14,
      cap: this.cap,
      centre: this.centre,
      size: Number(this.size) || 176,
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
    this.#handle = mountChartEngine(this, SHARE_RING_DEFINITION, this.#ringData(), this.#options());
  }
}

FpShareRingChart.define();
