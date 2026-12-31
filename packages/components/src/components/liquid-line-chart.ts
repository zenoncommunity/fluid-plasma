/**
 * Registers `<fp-liquid-line-chart>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconArrowsOut } from "@znn/fp-icons/icons/arrows-out.ts";
import { iconFunnel } from "@znn/fp-icons/icons/funnel.ts";
import { iconMagnifyingGlassMinus } from "@znn/fp-icons/icons/magnifying-glass-minus.ts";
import { iconMagnifyingGlassPlus } from "@znn/fp-icons/icons/magnifying-glass-plus.ts";
import { dropletPath } from "../runtime/chart.ts";
import { presetFor, windowDays } from "../runtime/charts/controls.ts";
import { dayTime, longDay, monthName, shortDay } from "../runtime/charts/dates.ts";
import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import { compactNumber, formatPercent, groupedNumber } from "../runtime/charts/format.ts";
import {
  chartHtml,
  chartLabel,
  chartSvg,
  curvePath,
  drawLineSeries,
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
  type FpChartTone,
  type FpChartTooltip,
} from "../runtime/charts/types.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { bezier, clampRange, easeUnit, mix, smooth } from "../runtime/motion/motion-math.ts";
import { FpButtonGroup } from "./button-group.ts";
import { FpIconButton } from "./icon-button.ts";
import { FpOption } from "./option.ts";
import { FpPopover } from "./popover.ts";
import { FpSelect } from "./select.ts";
import { FpToggleButton, FpToggleGroup } from "./toggle-group.ts";

/**
 * Assemble and comet reveals, burst and flow data transitions, edge fade and
 * hover segment highlighting are ported from Bklit UI (commit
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

/**
 * The metaball neck between nearby blobs ports `examples/Paperjs.org/MetaBalls.html`
 * from Paper.js (commit 78e453f00956f7c6619ab37215e689ad14686f91), itself
 * ported from a script by SATO Hiroyuki.
 *
 * @license
 * The MIT License (MIT)
 *
 * Copyright (c) 2011 - 2026, Jürg Lehni & Jonathan Puckey
 * http://juerglehni.com/ & https://puckey.studio/
 *
 * All rights reserved.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of
 * this software and associated documentation files (the "Software"), to deal in
 * the Software without restriction, including without limitation the rights to
 * use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
 * the Software, and to permit persons to whom the Software is furnished to do so,
 * subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
 * FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
 * IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
 * CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

FpIcon.provide([iconArrowsOut, iconFunnel, iconMagnifyingGlassMinus, iconMagnifyingGlassPlus]);
FpButtonGroup.define();
FpIconButton.define();
FpOption.define();
FpPopover.define();
FpSelect.define();
FpToggleButton.define();
FpToggleGroup.define();

/** Daily count for a liquid line series. */
export interface FpLiquidRow {
  /** Calendar date in UTC. */
  utcDay: string;
  /** Number of items represented by this entry. */
  count: string;
}

/** Named sequence of daily counts plotted as a line. */
export interface FpLiquidSeries {
  /** Stable identifier for this entry. */
  key: string;
  /** Display text for this entry. */
  label: string;
  /** Color token used to distinguish this entry. */
  tone: FpChartTone;
  /** Ordered samples for this series. */
  rows: FpLiquidRow[];
}

/** Visible history window for the line chart. */
export type FpLiquidRange = "30d" | "90d" | "1y" | "all";
/** Animation used to reveal the line. */
export type FpLiquidEffect = "assemble" | "comet";
/** How the line fades along its path. */
export type FpLiquidGradient = "stroke" | "fade-edges";
/** Transition between series or ranges. */
export type FpLiquidChange = "burst" | "flow" | "none";

interface LiquidPayload {
  series: FpLiquidSeries[];
  run: number;
}

interface LiquidEngineOptions extends FpChartCommonOptions {
  range: FpLiquidRange;
  curve: ChartCurve;
  effect: FpLiquidEffect;
  gradient: FpLiquidGradient;
  density: number;
  spread: number;
  size: number;
  merge: number;
  change: FpLiquidChange;
  halo: boolean;
  glow: boolean;
  reveal: boolean;
  focusSegment: boolean;
  endDot: boolean;
  hidden: string[];
  replay: number;
  height: number;
  formatValue(value: number): string;
  formatAxis(value: number): string;
}

interface LiquidSample {
  x: number;
  y: number;
  s: number;
}

interface LiquidLineBody {
  x: number;
  y: number;
  r: number;
}

interface LiquidSeedBlob {
  u: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  pass: number;
  flight: number;
  life: number;
  sizeScale: number;
  r1: number;
  r2: number;
  r3: number;
  r4: number;
  seed: number;
}

interface LiquidTrack {
  key: string;
  points: ChartXY[];
  resting: { samples: LiquidSample[]; d: string };
  totalLength: number;
  strokes: SVGPathElement[];
  necks: SVGPathElement;
  drops: SVGPathElement[];
  rings: SVGPathElement[];
  seeds: LiquidSeedBlob[];
  headSlot: number;
  finish: number;
  endSeed: number;
}

interface LiquidMemory {
  signature: string;
  revealKey: string;
  range: FpLiquidRange;
  activeEffect: FpLiquidEffect;
  width: number;
  run: number;
  replay: number;
  shapes: Record<string, (share: number) => number>;
  born: number | null;
  changed: number | null;
  from: Record<string, (share: number) => number> | null;
}

const LIQUID_RANGES: [FpLiquidRange, string, number, string][] = [
  ["30d", "30D", 30, "Past 30 days"],
  ["90d", "90D", 90, "Past 90 days"],
  ["1y", "1Y", 365, "Past year"],
  ["all", "All", Number.POSITIVE_INFINITY, "All time"],
];
const LIQUID_SPANS = LIQUID_RANGES.map(([range, , days]): [FpLiquidRange, number] => [range, days]);
const liquidPickedDays = (range: FpLiquidRange): number =>
  LIQUID_SPANS.find(([key]) => key === range)?.[1] ?? 30;
const liquidTotalDays = (data: LiquidPayload): number =>
  Math.max(0, ...data.series.map((series) => series.rows.length));
function liquidShownRange(
  options: LiquidEngineOptions,
  data: LiquidPayload,
  total = liquidTotalDays(data),
): FpLiquidRange | "" {
  const days = windowDays(options.zoom, liquidPickedDays(options.range), total);
  return presetFor(LIQUID_SPANS, options.range, days, total);
}
const LIQUID_STEPS = 4;
const LIQUID_AXIS_GAP = 8;
const LIQUID_END_ROOM = 14;
const LIQUID_END_RADIUS = 5;
const LIQUID_UNIT = "blocks";
const LIQUID_MOST_BLOBS = 96;
const LIQUID_HALO_SCALE = 2.2;
const LIQUID_REVEAL_LEAD = 0.18;
const LIQUID_REVEAL_SECONDS = 1.1;
const LIQUID_REVEAL_EASE = bezier(0.85, 0, 0.15, 1);
const LIQUID_INVERSE_EASE = bezier(0, 0.85, 1, 0.15);
const LIQUID_FLIGHT_MIN = 0.34;
const LIQUID_FLIGHT_MAX = 0.76;
const LIQUID_LIFE_MIN = 0.1;
const LIQUID_LIFE_MAX = 0.32;
const LIQUID_COMET_LIFE_MAX = 1.35;
const LIQUID_MORPH_SECONDS = 1.25;
const LIQUID_MORPH_STAGGER = 0.35;
const LIQUID_MORPH_SWEEP_SHARE = 0.55;
const LIQUID_NECK_HANDLE = 2.4;
const LIQUID_NECK_SPREAD = 0.55;
const LIQUID_NECK_THINNEST = 0.14;
const LIQUID_SPECK = 0.45;
const LIQUID_SEGMENT_DAYS = 3;
const LIQUID_VEL_STEP = 0.016;

const liquidMemories = new WeakMap<SVGSVGElement, LiquidMemory>();
const liquidOpenTables = new WeakSet<SVGSVGElement>();

function liquidFlatten(points: ChartXY[], curve: ChartCurve): LiquidSample[] {
  const flat: ChartXY[] = [points[0]!];
  if (curve === "monotone" && points.length > 1) {
    const numbers = (curvePath(points, curve).match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    for (let i = 2; i + 5 < numbers.length; i += 6) {
      const [x0, y0] = flat[flat.length - 1]!;
      const [ax, ay, bx, by, x1, y1] = numbers.slice(i, i + 6) as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      for (let step = 1; step <= 6; step++) {
        const t = step / 6;
        const u = 1 - t;
        const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
        flat.push([
          k[0] * x0 + k[1] * ax + k[2] * bx + k[3] * x1,
          k[0] * y0 + k[1] * ay + k[2] * by + k[3] * y1,
        ]);
      }
    }
  } else {
    for (let i = 1; i < points.length; i++) {
      if (curve === "step") {
        const middle = (points[i - 1]![0] + points[i]![0]) / 2;
        flat.push([middle, points[i - 1]![1]], [middle, points[i]![1]]);
      }
      flat.push(points[i]!);
    }
  }
  let s = 0;
  return flat.map(([x, y], i) => {
    if (i) s += Math.hypot(x - flat[i - 1]![0], y - flat[i - 1]![1]);
    return { x, y, s };
  });
}

function liquidAlong(
  samples: LiquidSample[],
  s: number,
): { x: number; y: number; tx: number; ty: number } {
  let low = 1;
  let high = samples.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (samples[middle]!.s < s) low = middle + 1;
    else high = middle;
  }
  const a = samples[low - 1]!;
  const b = samples[low]!;
  const length = b.s - a.s || 1;
  const t = Math.min(1, Math.max(0, (s - a.s) / length));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    tx: (b.x - a.x) / length,
    ty: (b.y - a.y) / length,
  };
}

function liquidShapeOf(points: ChartXY[]): (share: number) => number {
  const left = points[0]![0];
  const span = points[points.length - 1]![0] - left || 1;
  return (share) => {
    const x = left + share * span;
    const next = points.findIndex((point) => point[0] >= x);
    if (next <= 0) return points[next < 0 ? points.length - 1 : 0]![1];
    const [x0, y0] = points[next - 1]!;
    const [x1, y1] = points[next]!;
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1);
  };
}

function liquidNeck(a: LiquidLineBody, b: LiquidLineBody, reach: number): string {
  const ra = a.r * 0.86;
  const rb = b.r * 0.86;
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const most = (ra + rb) * reach;
  if (!ra || !rb || d >= most || d <= Math.abs(ra - rb)) return "";
  const v = LIQUID_NECK_SPREAD * (1 - smooth((ra + rb) * 0.9, most, d));
  if (v < LIQUID_NECK_THINNEST) return "";
  const touching = d < ra + rb;
  const ua = touching ? Math.acos((ra * ra + d * d - rb * rb) / (2 * ra * d)) : 0;
  const ub = touching ? Math.acos((rb * rb + d * d - ra * ra) / (2 * rb * d)) : 0;
  const base = Math.atan2(b.y - a.y, b.x - a.x);
  const spread = Math.acos((ra - rb) / d);
  const angles = [
    base + ua + (spread - ua) * v,
    base - ua - (spread - ua) * v,
    base + Math.PI - ub - (Math.PI - ub - spread) * v,
    base - Math.PI + ub + (Math.PI - ub - spread) * v,
  ] as const;
  const at = (body: LiquidLineBody, angle: number, r: number): ChartXY => [
    body.x + Math.cos(angle) * r,
    body.y + Math.sin(angle) * r,
  ];
  const p1 = at(a, angles[0], ra);
  const p2 = at(a, angles[1], ra);
  const p3 = at(b, angles[2], rb);
  const p4 = at(b, angles[3], rb);
  const handle =
    Math.min(v * LIQUID_NECK_HANDLE, Math.hypot(p3[0] - p1[0], p3[1] - p1[1]) / (ra + rb)) *
    Math.min(1, (d * 2) / (ra + rb));
  const pull = (from: ChartXY, angle: number, r: number): string =>
    `${(from[0] + Math.cos(angle) * r * handle).toFixed(2)},${(from[1] + Math.sin(angle) * r * handle).toFixed(2)}`;
  const point = (p: ChartXY): string => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
  const quarter = Math.PI / 2;
  return `M${point(p1)}C${pull(p1, angles[0] - quarter, ra)} ${pull(p3, angles[2] + quarter, rb)} ${point(p3)}L${point(p4)}C${pull(p4, angles[3] - quarter, rb)} ${pull(p2, angles[1] + quarter, ra)} ${point(p2)}Z`;
}

function liquidChance(index: number, salt: number): number {
  const value = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function liquidRevealPosition(
  effect: FpLiquidEffect,
  blob: LiquidSeedBlob,
  elapsed: number,
  spread: number,
): ChartXY {
  const t = elapsed - blob.pass;
  if (effect === "comet") {
    const dt = Math.max(0, t);
    const speed = mix(50, 190, blob.r1 * blob.r1) * (spread / 150);
    const gravity = -12;
    const drag = 0.9;
    const angle = blob.r3 * Math.PI * 2;
    const dx = mix(Math.cos(angle), -blob.tx, 0.93);
    const dy = mix(Math.sin(angle), -blob.ty, 0.93);
    const len = Math.hypot(dx, dy) || 1;
    const travel = (1 - Math.exp(-drag * dt)) / drag;
    return [
      blob.x + (dx / len) * speed * travel,
      blob.y + (dy / len) * speed * travel + 0.5 * gravity * dt * dt,
    ];
  }
  const k = clampRange((t + blob.flight) / blob.flight, 0, 1);
  const e = 1 - (1 - k) ** 2.1;
  const rem = 1 - e;
  const ox0 = mix(0.25, 1, blob.r3) * spread;
  const oy0 = -mix(-0.45, 1, blob.r4) * spread * 0.9;
  const angle = rem * mix(-2.4, 2.4, blob.r1);
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const ox = ox0 * ca - oy0 * sa;
  const oy = ox0 * sa + oy0 * ca;
  const driftX = Math.sin(elapsed * 3.1 + blob.r2 * 40) * 8 * rem;
  const driftY = Math.cos(elapsed * 2.6 + blob.r3 * 40) * 8 * rem;
  return [blob.x + ox * rem + driftX, blob.y + oy * rem + driftY];
}

function liquidMorphProgress(u: number, elapsed: number, mode: "burst" | "flow"): number {
  const delay = mode === "burst" ? Math.abs(u - 0.5) * 2 : u;
  const sweep = LIQUID_MORPH_STAGGER * LIQUID_MORPH_SWEEP_SHARE;
  const own = Math.max(1 - sweep, 0.05) * LIQUID_MORPH_SECONDS;
  const start = delay * sweep * LIQUID_MORPH_SECONDS;
  return clampRange((elapsed - start) / own, 0, 1);
}

function liquidMorphPosition(
  blob: LiquidSeedBlob,
  fromY: number,
  elapsed: number,
  mode: "burst" | "flow",
): { x: number; y: number; p: number; env: number } {
  const p = liquidMorphProgress(blob.u, elapsed, mode);
  const a = mode === "burst" ? 0.35 : 1;
  const c = mode === "burst" ? 1.4 : 1;
  const peakP = a / (a + c);
  const peak = peakP ** a * (1 - peakP) ** c;
  const env = p > 0 && p < 1 ? (p ** a * (1 - p) ** c) / peak : 0;
  const k = p * p * p * (p * (p * 6 - 15) + 10);
  const baseX = blob.x;
  const baseY = fromY + (blob.y - fromY) * k;
  const angle = blob.r3 * Math.PI * 2;
  const rx = Math.cos(angle);
  const ry = Math.sin(angle);
  const force = (mode === "burst" ? 56 : 22) * blob.r2;
  let ox: number;
  let oy: number;
  if (mode === "burst") {
    const sign = blob.r4 < 0.5 ? -1 : 1;
    const dx = mix(blob.nx * sign, rx, 0.35);
    const dy = mix(blob.ny * sign, ry, 0.35);
    const len = Math.hypot(dx, dy) || 1;
    ox = (dx / len) * force;
    oy = (dy / len) * force;
  } else {
    ox = rx * force * 0.45;
    oy = ry * force * 0.45;
  }
  const wobbleX = Math.sin(elapsed * 3.3 + blob.r2 * 40 + blob.u * 9) * 5;
  const wobbleY = Math.cos(elapsed * 2.7 + blob.r4 * 40 + blob.u * 7) * 5;
  return {
    x: baseX + (ox + wobbleX) * env,
    y: baseY + (oy + wobbleY) * env,
    p,
    env,
  };
}

function liquidDataTable(
  days: string[],
  series: { label: string; values: number[] }[],
  format: (value: number) => string,
): HTMLDetailsElement {
  const view = chartHtml("details", "ct-blobline-table");
  chartHtml("summary", "", view, "Show as table");
  const scroll = chartHtml("div", "ct-blobline-rows", view);
  scroll.tabIndex = 0;
  const table = chartHtml("table", "ct-table", scroll);
  chartHtml("caption", "ct-summary", table, "Account blocks per day by token, newest first");
  const head = chartHtml("tr", "", chartHtml("thead", "", table));
  for (const text of ["Day", ...series.map((s) => `${s.label} blocks`)]) {
    chartHtml("th", "", head, text).scope = "col";
  }
  const body = chartHtml("tbody", "", table);
  for (let i = days.length - 1; i >= 0; i--) {
    const row = chartHtml("tr", "", body);
    chartHtml("th", "", row, longDay(dayTime(days[i]!))).scope = "row";
    for (const item of series) chartHtml("td", "", row, format(item.values[i]!));
  }
  return view;
}

const LIQUID_LINE_DEFINITION: FpChartDefinition<LiquidPayload, LiquidEngineOptions> = {
  name: "Account blocks per day",
  title: "Account blocks per day",
  defaults: {
    ...CHART_COMMON_DEFAULTS,
    range: "30d",
    curve: "monotone",
    effect: "assemble",
    gradient: "stroke",
    density: 64,
    spread: 140,
    size: 3.4,
    merge: 2,
    change: "burst",
    halo: true,
    glow: true,
    reveal: true,
    focusSegment: true,
    endDot: true,
    hidden: [],
    replay: 0,
    height: 260,
    formatValue: groupedNumber,
    formatAxis: compactNumber,
  },
  isEmpty: (data) => data.series.every((series) => series.rows.length === 0),
  readout: true,
  card: false,
  legendPopover: true,
  toggle(key, options, data) {
    const hidden = options.hidden.includes(key)
      ? options.hidden.filter((item) => item !== key)
      : [...options.hidden, key];
    return hidden.length < data.series.length ? { hidden } : {};
  },
  filters: [
    {
      key: "range",
      label: "Range",
      side: "start",
      choices: () => LIQUID_RANGES.map(([range, text]) => [range, text]),
      value: liquidShownRange,
      patch: (range) => ({ range: range as FpLiquidRange }),
    },
  ],
  zoom: { total: liquidTotalDays, picked: (options) => liquidPickedDays(options.range) },
  draw({ canvas, width, id, data, options }) {
    const height = options.height;
    const total = liquidTotalDays(data);
    const daysCount = windowDays(options.zoom, liquidPickedDays(options.range), total);
    const preset = liquidShownRange(options, data, total);
    const period =
      LIQUID_RANGES.find(([range]) => range === preset)?.[3] ?? `Past ${daysCount} days`;
    const visible = data.series.filter((series) => !options.hidden.includes(series.key));
    const sliced = visible.map((series) => ({
      ...series,
      rows: series.rows.slice(-daysCount),
    }));
    const days = sliced[0]!.rows.map((row) => row.utcDay);
    const times = days.map((utcDay) => dayTime(utcDay));
    const allValues = sliced.map((series) => series.rows.map((row) => Number(row.count)));
    const maxVal = Math.max(...allValues.flat(), 1);
    const margin = { top: 16, right: LIQUID_END_ROOM, bottom: 24, left: 0 };
    const bottom = height - margin.bottom;
    const domain = stepDomain(0, maxVal, LIQUID_STEPS);
    const y = linearScale(domain[0], domain[1], bottom, margin.top);
    const rowY = (i: number): number => bottom - (i / LIQUID_STEPS) * (bottom - margin.top);
    const numbers = Array.from({ length: LIQUID_STEPS + 1 }, (_, i) =>
      chartLabel(
        canvas,
        options.formatAxis(domain[0] + ((domain[1] - domain[0]) * i) / LIQUID_STEPS),
        0,
        rowY(i) + 4,
        "ct-number",
      ),
    );
    margin.left = widestText(numbers) + LIQUID_AXIS_GAP;
    const right = width - margin.right;
    const span = right - margin.left || 1;
    const x =
      days.length > 1
        ? linearScale(times[0]!, times[times.length - 1]!, margin.left, right)
        : () => right;
    for (let i = 0; i <= LIQUID_STEPS; i++)
      gridLine(canvas, margin.left, rowY(i), right - margin.left);

    const defs = chartSvg("defs", {}, canvas);
    const clip = chartSvg("clipPath", { id: `${id}-front` }, defs);
    const front = chartSvg(
      "rect",
      { x: -16, y: -16, width: width + 32, height: height + 32 },
      clip,
    );
    const area = { maskUnits: "userSpaceOnUse", x: -24, y: -48, width: width + 48 };
    const mask = chartSvg("mask", { id: `${id}-segment`, ...area, height: height + 96 }, defs);
    const veil = { y: -48, height: height + 96, fill: "white" };
    const rest = chartSvg("rect", { ...veil, x: -24, width: width + 48 }, mask);
    const soft = chartSvg("linearGradient", { id: `${id}-soft`, x1: 0, x2: 1, y1: 0, y2: 0 }, defs);
    for (const [offset, opacity] of [
      [0, 0],
      [0.4, 1],
      [0.6, 1],
      [1, 0],
    ]) {
      chartSvg("stop", { offset, "stop-color": "white", "stop-opacity": opacity }, soft);
    }
    const reach =
      LIQUID_SEGMENT_DAYS * ((right - margin.left) / Math.max(1, days.length - 1)) * 2 +
      LIQUID_SEGMENT_DAYS * 24;
    const windowRect = chartSvg(
      "rect",
      { ...veil, class: "ct-blobline-window", x: -reach, width: reach, fill: `url(#${id}-soft)` },
      mask,
    );

    const fadeEdges = options.gradient === "fade-edges";
    if (fadeEdges) {
      const edgeGrad = chartSvg(
        "linearGradient",
        {
          id: `${id}-edge-grad`,
          gradientUnits: "userSpaceOnUse",
          x1: margin.left,
          x2: right,
          y1: 0,
          y2: 0,
        },
        defs,
      );
      for (const [offset, opacity] of [
        ["0%", 0],
        ["15%", 1],
        ["85%", 1],
        ["100%", 0],
      ]) {
        chartSvg("stop", { offset, "stop-color": "white", "stop-opacity": opacity }, edgeGrad);
      }
      const edgeMask = chartSvg(
        "mask",
        {
          id: `${id}-edges`,
          maskUnits: "userSpaceOnUse",
          x: -24,
          y: -24,
          width: width + 48,
          height: height + 48,
        },
        defs,
      );
      chartSvg(
        "rect",
        { x: margin.left, y: -24, width: span, height: height + 48, fill: `url(#${id}-edge-grad)` },
        edgeMask,
      );
    }

    const signature = sliced
      .map((series) => `${series.key}:${series.rows.map((r) => `${r.utcDay}:${r.count}`).join()}`)
      .join("|");
    const revealKey = `${options.effect}|${options.density}|${options.spread}|${options.size}|${options.merge}`;
    const shapes: Record<string, (share: number) => number> = {};
    const seriesPoints = sliced.map((series, si) => {
      const points = allValues[si]!.map((value, i): ChartXY => [x(times[i]!), y(value)]);
      shapes[series.key] = liquidShapeOf(points);
      return points;
    });
    let memory = liquidMemories.get(canvas);
    if (!memory || memory.run !== data.run || memory.replay !== options.replay) {
      const effect = options.effect;
      const maxLife = effect === "comet" ? LIQUID_COMET_LIFE_MAX : LIQUID_LIFE_MAX;
      const leadTime = effect === "comet" ? 0 : LIQUID_REVEAL_LEAD;
      memory = {
        signature,
        revealKey,
        range: options.range,
        activeEffect: effect,
        width,
        run: data.run,
        replay: options.replay,
        shapes,
        born: options.reveal ? null : -(leadTime + LIQUID_REVEAL_SECONDS + maxLife),
        changed: null,
        from: null,
      };
      liquidMemories.set(canvas, memory);
    } else {
      if (memory.range !== options.range) {
        memory.range = options.range;
        memory.signature = signature;
        memory.from = null;
        memory.changed = null;
        memory.activeEffect = "comet";
        memory.born = options.reveal ? null : -(LIQUID_REVEAL_SECONDS + LIQUID_COMET_LIFE_MAX);
      } else if (memory.signature !== signature) {
        const same = memory.width === width && options.change !== "none";
        memory.from = same ? memory.shapes : null;
        memory.changed = null;
        memory.signature = signature;
      } else if (memory.revealKey !== revealKey && options.reveal) {
        memory.activeEffect = options.effect;
        memory.born = null;
      }
      memory.revealKey = revealKey;
      memory.width = width;
      memory.shapes = shapes;
    }
    const state = memory;
    const effect = state.activeEffect;
    const emitMode = effect === "comet";
    const lead = emitMode ? 0 : LIQUID_REVEAL_LEAD;
    const maxLife = emitMode ? LIQUID_COMET_LIFE_MAX : LIQUID_LIFE_MAX;
    const revealEnd = lead + LIQUID_REVEAL_SECONDS + maxLife;

    const liquid = chartSvg("g", { class: "ct-blobline" }, canvas);
    const trace = chartSvg("g", { "clip-path": `url(#${id}-front)` }, liquid);
    if (fadeEdges) trace.setAttribute("mask", `url(#${id}-edges)`);

    const tracks: LiquidTrack[] = [];
    for (let si = sliced.length - 1; si >= 0; si--) {
      const series = sliced[si]!;
      const points = seriesPoints[si]!;

      const layer = chartSvg("g", {}, trace);
      layer.dataset.tone = series.tone;
      drawLineSeries(layer, `${id}-s${si}`, points, series.tone, {
        curve: options.curve,
        connect: true,
        glow: options.glow,
        area: false,
        width,
        height,
        baseline: bottom,
      });

      const strokes = [...layer.querySelectorAll<SVGPathElement>("path.ct-line, path.ct-glow")];
      const paint = `url(#${id}-s${si}-stroke)`;
      const swarmLayer = chartSvg("g", {}, liquid);
      swarmLayer.dataset.tone = series.tone;
      const halos = chartSvg("g", { class: "ct-blobline-halos" }, swarmLayer);
      const bodies = chartSvg("g", { class: "ct-blobline-bodies", fill: paint }, swarmLayer);
      const necks = chartSvg("path", {}, bodies);

      const resting = {
        samples: liquidFlatten(points, options.curve),
        d: curvePath(points, options.curve),
      };
      const totalLength = resting.samples[resting.samples.length - 1]!.s;
      const count =
        totalLength > 8
          ? Math.min(
              LIQUID_MOST_BLOBS,
              Math.max(16, Math.round(options.density * clampRange(width / 640, 0.55, 1.2))),
            )
          : 0;
      const saltBase = (si + 1) * 17;
      const seeds: LiquidSeedBlob[] = Array.from({ length: count }, (_, i) => {
        const s = ((i + 0.15 + liquidChance(i, saltBase + 1) * 0.7) / count) * totalLength;
        const spot = liquidAlong(resting.samples, s);
        const u = clampRange((spot.x - margin.left) / span, 0, 1);
        const r1 = liquidChance(i, saltBase + 2);
        const r2 = liquidChance(i, saltBase + 3);
        const r3 = liquidChance(i, saltBase + 4);
        const r4 = liquidChance(i, saltBase + 5);
        return {
          u,
          x: spot.x,
          y: spot.y,
          tx: spot.tx,
          ty: spot.ty,
          nx: -spot.ty,
          ny: spot.tx,
          pass: lead + LIQUID_INVERSE_EASE(u) * LIQUID_REVEAL_SECONDS,
          flight: mix(LIQUID_FLIGHT_MIN, LIQUID_FLIGHT_MAX, r1),
          life: emitMode
            ? mix(0.45, LIQUID_COMET_LIFE_MAX, r2)
            : mix(LIQUID_LIFE_MIN, LIQUID_LIFE_MAX, r2),
          sizeScale: mix(0.55, 1.25, r3 * r4),
          r1,
          r2,
          r3,
          r4,
          seed: i * 2.6 + si * 11,
        };
      });

      const slots = count + 2;
      const drops = Array.from({ length: slots }, () => chartSvg("path", {}, bodies));
      const rings = Array.from({ length: slots }, () =>
        chartSvg("path", { fill: paint }, options.halo ? halos : undefined),
      );
      tracks.push({
        key: series.key,
        points,
        resting,
        totalLength,
        strokes,
        necks,
        drops,
        rings,
        seeds,
        headSlot: count,
        finish: count + 1,
        endSeed: 4 + si * 2.6,
      });
    }

    let settled = false;

    const animate = (time: number, still: boolean): boolean => {
      if (still) {
        state.born = Number.NEGATIVE_INFINITY;
        state.from = null;
      }
      state.born ??= time;
      const elapsed = time - state.born;
      const revealing = !still && elapsed < revealEnd;
      if (settled && !revealing && !state.from) {
        return false;
      }

      let morphElapsed = 0;
      let morph = 1;
      if (state.from) {
        state.changed ??= time;
        morphElapsed = time - state.changed;
        morph = Math.min(1, morphElapsed / LIQUID_MORPH_SECONDS);
        if (morph >= 1) state.from = null;
      }
      const fromMap = state.from;
      const eased = morph * morph * morph * (morph * (morph * 6 - 15) + 10);
      const airborne = fromMap ? Math.sin(Math.PI * morph) : 0;
      trace.setAttribute("opacity", String(1 - airborne * 0.72));

      const linearFront = still ? 1 : clampRange((elapsed - lead) / LIQUID_REVEAL_SECONDS, 0, 1);
      const frontProgress = LIQUID_REVEAL_EASE(linearFront);
      const reached = margin.left + span * frontProgress;
      const clipping = revealing && linearFront < 1;
      front.setAttribute(
        "width",
        String(clipping ? (linearFront <= 0 ? 0 : reached + 16) : width + 32),
      );
      const clock = still ? 0.6 : time;

      for (const track of tracks) {
        const hide = (i: number): void => {
          track.drops[i]!.removeAttribute("d");
          track.rings[i]!.removeAttribute("d");
        };
        const from = fromMap?.[track.key] ?? null;
        const current = from
          ? track.points.map(([px, py]): ChartXY => {
              const share = (px - margin.left) / span;
              const before = from(share);
              return [px, before + (py - before) * eased];
            })
          : track.points;
        const d = from ? curvePath(current, options.curve) : track.resting.d;
        for (const stroke of track.strokes) {
          if (stroke.getAttribute("d") !== d) stroke.setAttribute("d", d);
        }

        const shown: LiquidLineBody[] = [];
        const drawBlob = (
          slot: number,
          body: LiquidLineBody,
          vx: number,
          vy: number,
          seed: number,
        ): void => {
          const outline = dropletPath(body.x, body.y, body.r, clock, seed, vx, vy);
          track.drops[slot]!.setAttribute("d", outline);
          if (options.halo) {
            track.rings[slot]!.setAttribute("d", outline);
            track.rings[slot]!.setAttribute(
              "transform",
              `matrix(${LIQUID_HALO_SCALE} 0 0 ${LIQUID_HALO_SCALE} ${body.x * (1 - LIQUID_HALO_SCALE)} ${body.y * (1 - LIQUID_HALO_SCALE)})`,
            );
          } else {
            track.rings[slot]!.removeAttribute("d");
          }
          shown.push(body);
        };

        if (revealing) {
          for (let i = 0; i < track.seeds.length; i++) {
            const blob = track.seeds[i]!;
            const t = elapsed - blob.pass;
            let r: number;
            if (emitMode) {
              if (t < 0 || t > blob.life) {
                hide(i);
                continue;
              }
              const fade = 1 - t / blob.life;
              r = options.size * blob.sizeScale * smooth(0, 0.08, t / blob.life) * fade * fade;
            } else {
              if (t < -blob.flight || t > blob.life) {
                hide(i);
                continue;
              }
              const k = clampRange((t + blob.flight) / blob.flight, 0, 1);
              const born = smooth(0, 0.25, k);
              const landed = t >= 0 ? 1 - easeUnit(t / blob.life) : 1;
              r = options.size * blob.sizeScale * born * landed;
            }
            if (r < LIQUID_SPECK) {
              hide(i);
              continue;
            }
            const [bx, by] = liquidRevealPosition(effect, blob, elapsed, options.spread);
            const [px, py] = liquidRevealPosition(
              effect,
              blob,
              elapsed - LIQUID_VEL_STEP,
              options.spread,
            );
            drawBlob(
              i,
              { x: bx, y: by, r },
              (bx - px) / LIQUID_VEL_STEP,
              (by - py) / LIQUID_VEL_STEP,
              blob.seed,
            );
          }
          if (emitMode && linearFront > 0 && linearFront < 1) {
            const next = track.resting.samples.findIndex((sample) => sample.x >= reached);
            const spot = liquidAlong(
              track.resting.samples,
              next < 0 ? track.totalLength : track.resting.samples[next]!.s,
            );
            drawBlob(
              track.headSlot,
              { x: spot.x, y: spot.y, r: options.size * 1.85 },
              spot.tx * 340,
              spot.ty * 340,
              9,
            );
          } else {
            hide(track.headSlot);
          }
        } else if (from && options.change !== "none") {
          hide(track.headSlot);
          const mode = options.change;
          for (let i = 0; i < track.seeds.length; i++) {
            const blob = track.seeds[i]!;
            const fromY = from(blob.u);
            const now = liquidMorphPosition(blob, fromY, morphElapsed, mode);
            if (now.p <= 0 || now.p >= 1) {
              hide(i);
              continue;
            }
            const r =
              options.size * blob.sizeScale * smooth(0, 0.16, now.p) * (1 - smooth(0.82, 1, now.p));
            if (r < LIQUID_SPECK) {
              hide(i);
              continue;
            }
            const prev = liquidMorphPosition(blob, fromY, morphElapsed - LIQUID_VEL_STEP, mode);
            drawBlob(
              i,
              { x: now.x, y: now.y, r },
              (now.x - prev.x) / LIQUID_VEL_STEP,
              (now.y - prev.y) / LIQUID_VEL_STEP,
              blob.seed,
            );
          }
        } else {
          for (let i = 0; i <= track.headSlot; i++) hide(i);
        }

        if (options.merge > 0 && shown.length > 1) {
          const reachOut = 1 + options.merge * 0.65;
          let joined = "";
          shown.sort((a, b) => a.x - b.x);
          for (let i = 0; i < shown.length; i++) {
            const a = shown[i]!;
            for (let j = i + 1; j < Math.min(shown.length, i + 6); j++) {
              const b = shown[j]!;
              if (b.x - a.x > (a.r + b.r) * reachOut) break;
              joined += liquidNeck(a, b, reachOut);
            }
          }
          if (joined) track.necks.setAttribute("d", joined);
          else track.necks.removeAttribute("d");
        } else {
          track.necks.removeAttribute("d");
        }

        const endPoint = current[current.length - 1];
        if (options.endDot && endPoint && !clipping && !fadeEdges) {
          const arrive = revealing
            ? smooth(
                lead + LIQUID_REVEAL_SECONDS - 0.08,
                lead + LIQUID_REVEAL_SECONDS + 0.14,
                elapsed,
              )
            : 1;
          const r = LIQUID_END_RADIUS * arrive;
          if (r >= LIQUID_SPECK) {
            const outline = dropletPath(endPoint[0], endPoint[1], r, clock, track.endSeed);
            track.drops[track.finish]!.setAttribute("d", outline);
            if (options.halo) {
              track.rings[track.finish]!.setAttribute("d", outline);
              track.rings[track.finish]!.setAttribute(
                "transform",
                `matrix(${LIQUID_HALO_SCALE} 0 0 ${LIQUID_HALO_SCALE} ${endPoint[0] * (1 - LIQUID_HALO_SCALE)} ${endPoint[1] * (1 - LIQUID_HALO_SCALE)})`,
              );
            } else {
              track.rings[track.finish]!.removeAttribute("d");
            }
          } else {
            hide(track.finish);
          }
        } else {
          hide(track.finish);
        }
      }

      settled = !revealing && !state.from;
      return !still && (revealing || !!state.from);
    };

    const changeFor = (vals: number[], i: number): FpChartFigure["change"] => {
      const moved = vals[i]! - vals[0]!;
      const share = vals[0] ? ` (${formatPercent(Math.abs(moved) / vals[0], 1)})` : "";
      return {
        direction: moved > 0 ? "up" : moved < 0 ? "down" : "flat",
        text: `${moved > 0 ? "+" : moved < 0 ? "-" : ""}${options.formatValue(Math.abs(moved))}${share}`,
      };
    };
    const headAt = (i: number, moment: string): FpChartHead => ({
      figures: sliced.map((series, si) => ({
        text: options.formatValue(allValues[si]![i]!),
        unit: `${series.label} ${LIQUID_UNIT}`,
        tone: series.tone,
        change: changeFor(allValues[si]!, i),
      })),
      moment,
    });

    const table = liquidDataTable(
      days,
      sliced.map((series, si) => ({ label: series.label, values: allValues[si]! })),
      options.formatValue,
    );
    table.open = liquidOpenTables.has(canvas);
    table.addEventListener("toggle", () => {
      if (table.open) liquidOpenTables.add(canvas);
      else liquidOpenTables.delete(canvas);
    });

    const ticks = Math.min(
      times.length,
      Math.max(2, Math.min(7, Math.floor((right - margin.left) / 80))),
    );
    for (let k = 0; k < ticks; k++) {
      const time = times[Math.round((k / Math.max(1, ticks - 1)) * (times.length - 1))]!;
      const text = times.length > 120 ? monthName(time) : shortDay(time);
      const anchor = k === 0 ? "start" : k === ticks - 1 ? "end" : "middle";
      chartLabel(canvas, text, x(time), height - 6, "ct-axis", anchor);
    }

    const summary = sliced
      .map((series, si) => {
        const vals = allValues[si]!;
        return `${series.label} went from ${options.formatValue(vals[0]!)} to ${options.formatValue(vals[vals.length - 1]!)}.`;
      })
      .join(" ");

    const stats: [string, string][] = sliced.flatMap((series, si): [string, string][] => {
      const vals = allValues[si]!;
      return [
        [`${series.label} high`, options.formatValue(Math.max(...vals))],
        [`${series.label} total`, options.formatValue(vals.reduce((sum, v) => sum + v, 0))],
      ];
    });

    return {
      height,
      animate,
      footer: table,
      inset: { start: margin.left, end: margin.right },
      head: {
        rest: headAt(days.length - 1, period),
        at: (i) => headAt(i, longDay(times[i]!)),
      },
      guide: { kind: "line", top: margin.top, bottom },
      stats,
      summary: `${summary} ${shortDay(times[0]!)} to ${shortDay(times[times.length - 1]!)}.`,
      legend: data.series.map((series) => ({
        key: series.key,
        label: `${series.label} blocks`,
        tone: series.tone,
        hidden: options.hidden.includes(series.key),
      })),
      scene: {
        rest: days.length - 1,
        points: days.map((utcDay, i) => ({
          key: utcDay,
          x: x(times[i]!),
          y: Math.min(...allValues.map((vals) => y(vals[i]!))),
          title: longDay(times[i]!),
          drops: sliced.map((series, si) => ({
            x: x(times[i]!),
            y: y(allValues[si]![i]!),
            tone: series.tone,
          })),
          rows: sliced.map((series, si) => ({
            text: `${options.formatValue(allValues[si]![i]!)} ${series.label} ${LIQUID_UNIT}`,
            tone: series.tone,
          })),
        })),
        find: (px) =>
          Math.max(
            0,
            Math.min(
              days.length - 1,
              Math.round(((px - margin.left) / (right - margin.left)) * (days.length - 1)),
            ),
          ),
        mark: (index) => {
          const reading = index >= 0 && options.focusSegment;
          rest.setAttribute("fill-opacity", reading ? "0.3" : "1");
          windowRect.setAttribute("fill-opacity", reading ? "1" : "0");
          liquid.toggleAttribute("data-focus", reading);
          if (reading) liquid.setAttribute("mask", `url(#${id}-segment)`);
          else liquid.removeAttribute("mask");
          if (reading) windowRect.setAttribute("x", String(x(times[index]!) - reach / 2));
        },
      },
    };
  },
};

/**
 * Multi-series daily line chart that assembles from bridging Fluid Plasma
 * liquid droplets on entrance, morphs with burst or flow transitions when data
 * changes, highlights a hover segment and provides a table alternative.
 *
 * @event chart-hover - Fired when the hovered or focused day changes. `detail.key` is the UTC day or null.
 * @event chart-select - Fired when a day is clicked or activated. `detail.key` is the UTC day.
 * @event chart-filter - Fired when the range control changes. `detail.key` and `detail.value`.
 */
export class FpLiquidLineChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-liquid-line-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "range",
    "curve",
    "effect",
    "gradient",
    "density",
    "spread",
    "size",
    "merge",
    "change",
    "halo",
    "glow",
    "reveal",
    "segment",
    "dots",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the chart. @property */
  label: string = "Account blocks per day";
  /** Time window ending on the latest day. @property */
  range: FpLiquidRange = "30d";
  /** Curve interpolation for each series line. @property */
  curve: ChartCurve = "monotone";
  /** Entrance animation style: droplets assemble onto the line or trail like a comet. @property */
  effect: FpLiquidEffect = "assemble";
  /** Colours the stroke ramp throughout or fades both ends. @property */
  gradient: FpLiquidGradient = "stroke";
  /** Base number of liquid droplets scaled by plot width. @property */
  density: number = 64;
  /** Distance in pixels droplets travel during the reveal. @property */
  spread: number = 140;
  /** Base droplet radius in pixels. @property */
  size: number = 3.4;
  /** Metaball bridge strength between nearby droplets; zero disables merging. @property */
  merge: number = 2;
  /** Transition animation when data updates. @property */
  change: FpLiquidChange = "burst";
  /** Adds soft halos around moving droplets. @property */
  halo: boolean = true;
  /** Adds a glow beneath each series line. @property */
  glow: boolean = true;
  /** Runs the liquid entrance reveal on first render. @property */
  reveal: boolean = true;
  /** Emphasises the line segment near the active reading. @property */
  segment: boolean = true;
  /** Draws a resting end blob on each line when edges do not fade. @property */
  dots: boolean = true;
  /** Plot height in pixels. @property */
  height: number = 260;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when all series are empty. @property */
  empty: string = "No data yet";
  /** Series array `{ key, label, tone, rows }`, as an array or JSON attribute. @property */
  data: FpLiquidSeries[] = [];

  /** Custom numeric value formatter. */
  formatValue: (value: number) => string = groupedNumber;
  /** Custom axis tick formatter. */
  formatAxis: (value: number) => string = compactNumber;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<LiquidPayload, LiquidEngineOptions> | null = null;
  #run = 0;
  #syncing = false;

  /** Key of the day being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** True while the droplet animation loop runs. */
  get animating(): boolean {
    return this.#handle?.animating ?? false;
  }

  /** Replays the liquid entrance animation. */
  replay(): void {
    this.#run += 1;
    this.#handle?.update({ data: this.#payload(), options: this.#options() });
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

  #payload(): LiquidPayload {
    return {
      series: Array.isArray(this.data) ? this.data : [],
      run: this.#run,
    };
  }

  #options(): Partial<LiquidEngineOptions> {
    return {
      label: this.label,
      range: this.range,
      curve: this.curve,
      effect: this.effect,
      gradient: this.gradient,
      density: Number(this.density) || 64,
      spread: Number(this.spread) || 140,
      size: Number(this.size) || 3.4,
      merge: Number.isFinite(Number(this.merge)) ? Number(this.merge) : 2,
      change: this.change,
      halo: this.halo,
      glow: this.glow,
      reveal: this.reveal,
      focusSegment: this.segment,
      endDot: this.dots,
      height: Number(this.height) || 260,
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
    this.#handle = mountChartEngine(this, LIQUID_LINE_DEFINITION, this.#payload(), this.#options());
  }

  #onFilter = (event: Event): void => {
    const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail;
    if (detail?.key !== "range" || !detail.value) return;
    this.#syncing = true;
    this.range = detail.value as FpLiquidRange;
    this.#syncing = false;
  };
}

FpLiquidLineChart.define();
