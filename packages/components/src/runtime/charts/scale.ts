import { dropletPath } from "../chart.ts";
import { type FpChartBlob, type FpChartTone } from "./types.ts";

/**
 * Shared SVG geometry, scale ticks, line series, and bar path helpers.
 * Layout and geometry logic draws on Bklit UI (commit a71feb4cd05a830388902c2e16de6d6e0a2345ec).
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

export type ChartXY = [number, number];
/** Interpolation between consecutive points. */
export type ChartCurve = "monotone" | "linear" | "step";

export interface ChartSeriesStyle {
  curve: ChartCurve;
  connect: boolean;
  glow: boolean;
  area: boolean;
  width: number;
  height: number;
  baseline: number;
}

export const CHART_STILL_TIME_SEC = 0.6;

export function chartSvg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
  parent?: Element,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  parent?.append(node);
  return node;
}

export function chartHtml<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent?: Element,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

export function chartLabel(
  parent: Element,
  text: string,
  x: number,
  y: number,
  className = "ct-axis",
  anchor: "start" | "middle" | "end" = "start",
): SVGTextElement {
  const node = chartSvg("text", { class: className, x, y, "text-anchor": anchor }, parent);
  node.textContent = text;
  return node;
}

export function widestText(nodes: SVGTextElement[]): number {
  return Math.ceil(Math.max(0, ...nodes.map((node) => node.getComputedTextLength())));
}

export function shapeBlob({ node, halo, x, y, radius, seed }: FpChartBlob, at: number): void {
  node.setAttribute("d", dropletPath(x, y, radius, at, seed));
  halo.setAttribute("d", dropletPath(x, y, radius * 2.2, at * 0.6, seed + 2.1));
}

export function endBlob(
  parent: Element,
  x: number,
  y: number,
  radius: number,
  tone: FpChartTone,
  seed = 0,
): FpChartBlob {
  const halo = chartSvg("path", { class: "ct-end ct-halo" }, parent);
  const node = chartSvg("path", { class: "ct-end" }, parent);
  halo.dataset.tone = node.dataset.tone = tone;
  const blob: FpChartBlob = { node, halo, x, y, radius, seed };
  shapeBlob(blob, CHART_STILL_TIME_SEC);
  return blob;
}

export function niceStep(span: number, count: number): number {
  const rough = span / count || 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const unit = rough / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10) * power;
}

export function ticksBetween(min: number, max: number, count: number): number[] {
  const step = niceStep(max - min, count);
  const first = Math.floor(min / step) * step;
  const last = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round((last - first) / step) + 1 }, (_, i) => first + i * step);
}

export function stepDomain(min: number, max: number, steps: number): [number, number] {
  let step = niceStep(max - min || Math.abs(max) || 1, steps);
  let low = Math.floor(min / step) * step;
  while (low + step * steps < max) {
    step = niceStep(step * steps * 1.2, steps);
    low = Math.floor(min / step) * step;
  }
  return [low, low + step * steps];
}

export function linearScale(
  from: number,
  to: number,
  start: number,
  end: number,
): (value: number) => number {
  return (value) => start + ((value - from) / (to - from || 1)) * (end - start);
}

export function lineSegments(points: (ChartXY | null)[], connect: boolean): ChartXY[][] {
  if (connect) {
    const all = points.filter((point): point is ChartXY => point !== null);
    return all.length ? [all] : [];
  }
  const result: ChartXY[][] = [];
  let open: ChartXY[] = [];
  for (const point of points) {
    if (point) open.push(point);
    else if (open.length) {
      result.push(open);
      open = [];
    }
  }
  if (open.length) result.push(open);
  return result;
}

export function curvePath(points: ChartXY[], curve: ChartCurve): string {
  const [x, y] = points[0]!;
  if (points.length < 2) return `M${x},${y}h0.01`;
  let path = `M${x},${y}`;
  if (curve === "linear") {
    for (let i = 1; i < points.length; i++) path += `L${points[i]![0]},${points[i]![1]}`;
    return path;
  }
  if (curve === "step") {
    for (let i = 1; i < points.length; i++) {
      path += `H${(points[i - 1]![0] + points[i]![0]) / 2}V${points[i]![1]}H${points[i]![0]}`;
    }
    return path;
  }
  const slope = (a: ChartXY, b: ChartXY): number => (b[1] - a[1]) / (b[0] - a[0] || 1);
  const tangent = points.map((point, i) => {
    const before = i > 0 ? slope(points[i - 1]!, point) : null;
    const after = i < points.length - 1 ? slope(point, points[i + 1]!) : null;
    if (before === null) return after ?? 0;
    if (after === null) return before;
    if (before * after <= 0) return 0;
    return (2 * before * after) / (before + after);
  });
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const third = (x1 - x0) / 3;
    path += `C${x0 + third},${y0 + tangent[i]! * third} ${x1 - third},${y1 - tangent[i + 1]! * third} ${x1},${y1}`;
  }
  return path;
}

export function gridLine(parent: Element, x: number, y: number, width: number): void {
  chartSvg(
    "rect",
    { class: "ct-grid", "data-fp-part": "grid", x, y: Math.round(y), width, height: 1 },
    parent,
  );
}

export function drawLineSeries(
  canvas: SVGElement,
  id: string,
  points: (ChartXY | null)[],
  tone: FpChartTone,
  style: ChartSeriesStyle,
): void {
  const { width, height, baseline, curve } = style;
  const defs = chartSvg("defs", {}, canvas);
  const stroke = chartSvg(
    "linearGradient",
    { id: `${id}-stroke`, gradientUnits: "userSpaceOnUse", x1: 0, x2: width, y1: 0, y2: 0 },
    defs,
  );
  stroke.dataset.tone = tone;
  chartSvg("stop", { class: "ct-stop-from", offset: 0 }, stroke);
  chartSvg("stop", { class: "ct-stop-to", offset: 1 }, stroke);
  if (style.area) {
    const fade = chartSvg("linearGradient", { id: `${id}-fade`, x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
    fade.dataset.tone = tone;
    chartSvg("stop", { class: "ct-stop-fade", offset: 0 }, fade);
    chartSvg("stop", { class: "ct-stop-clear", offset: 1 }, fade);
  }
  if (style.glow) {
    const blur = chartSvg(
      "filter",
      {
        id: `${id}-blur`,
        filterUnits: "userSpaceOnUse",
        x: -16,
        y: -16,
        width: width + 32,
        height: height + 32,
      },
      defs,
    );
    chartSvg("feGaussianBlur", { stdDeviation: 4 }, blur);
  }
  for (const part of lineSegments(points, style.connect)) {
    const d = curvePath(part, curve);
    if (style.area && part.length > 1) {
      const closed = `${d}L${part[part.length - 1]![0]},${baseline}L${part[0]![0]},${baseline}Z`;
      chartSvg("path", { class: "ct-area", d: closed, fill: `url(#${id}-fade)` }, canvas);
    }
    if (style.glow) {
      chartSvg(
        "path",
        { class: "ct-glow", d, stroke: `url(#${id}-stroke)`, filter: `url(#${id}-blur)` },
        canvas,
      );
    }
    chartSvg("path", { class: "ct-line", d, stroke: `url(#${id}-stroke)` }, canvas);
  }
}

export function roundedBarPath(
  x: number,
  y: number,
  width: number,
  base: number,
  radius: number,
  roundBase = false,
): string {
  const r = Math.max(0, Math.min(radius, width / 2, (base - y) / (roundBase ? 2 : 1)));
  const k = r * 0.36;
  const right = x + width;
  const top = `V${y + r}C${x},${y + k} ${x + k},${y} ${x + r},${y}H${right - r}C${right - k},${y} ${right},${y + k} ${right},${y + r}`;
  if (!roundBase) return `M${x},${base}${top}V${base}Z`;
  return `M${x},${base - r}${top}V${base - r}C${right},${base - k} ${right - k},${base} ${right - r},${base}H${x + r}C${x + k},${base} ${x},${base - k} ${x},${base - r}Z`;
}
