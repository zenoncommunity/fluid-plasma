/**
 * Registers `<fp-time-series-chart>` and exports the corresponding element class.
 *
 * @module
 */

import {
  CHART_HEIGHT,
  dropletPath,
  Follower,
  FpChartBase,
  safeNumber,
  svgNode,
} from "../runtime/chart.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import { spring, stepSpring } from "../runtime/motion/motion-math.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpSpinner.define();

/** Key and display label for a line in the time series chart. */
export interface FpTimeSeries {
  /** Property to read from each time point. */
  key: string;
  /** Display text for this entry. */
  label: string;
}

/** A labeled sample with one value per series key. */
export interface FpTimePoint {
  /** Display text for this entry. */
  label: string;
  /** Sample value indexed by a series key. */
  [key: string]: string | number;
}

const SERIES_TOP = 10;
const SERIES_BOTTOM = 8;
const MARKER_RADIUS = 4.5;

type XY = [number, number];

/** Cubic path through the points that never overshoots between neighbours. */
function monotonePath(points: XY[], from: number, to: number): string {
  if (to <= from) return "";
  const slope = (a: XY, b: XY): number => (b[1] - a[1]) / (b[0] - a[0] || 1);
  const tangent = points.map((point, i) => {
    const before = i > 0 ? slope(points[i - 1], point) : null;
    const after = i < points.length - 1 ? slope(point, points[i + 1]) : null;
    if (before === null) return after ?? 0;
    if (after === null) return before;
    if (before * after <= 0) return 0;
    return (2 * before * after) / (before + after);
  });
  let path = `M${points[from][0]},${points[from][1]}`;
  for (let i = from; i < to; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const third = (x1 - x0) / 3;
    path += `C${x0 + third},${y0 + tangent[i] * third} ${x1 - third},${y1 - tangent[i + 1] * third} ${x1},${y1}`;
  }
  return path;
}

/**
 * Values over time as SVG lines on an ink panel. The last `incomplete` steps
 * are dashed. Scrubbing with the pointer or the arrow keys reads one moment:
 * a crosshair, a value bubble and a liquid drop on each line.
 *
 * Anatomy from `12.14 Time series chart` in `design/fluid-plasma.figcraft`.
 * Interaction follows Bklit UI's line chart (MIT, uixmat).
 */
export class FpTimeSeriesChart extends FpChartBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-time-series-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "incomplete",
    "loading",
    { name: "series", reflect: false },
    { name: "data", reflect: false },
  ];

  /** Lines to draw, as an array or a JSON attribute. Up to three. @property */
  series: FpTimeSeries[] = [];
  /** Moments in order, each with a `label` and one number per series key. @property */
  data: FpTimePoint[] = [];
  /** Number of final steps whose values are still settling. @property */
  incomplete: number = 0;

  #markers: Follower[] = [];
  #halo = spring(0);
  #bubbleX = spring(0);
  #points: XY[][] = [];
  #linesCache: FpTimeSeries[] = [];
  #crosshairEl: SVGElement | null = null;
  #markerPairs: [Element, Element][] = [];
  #bubbleEl: HTMLElement | null = null;
  #bubbleWidth = 0;
  #dirty = true;
  #width = 420;
  #shown = -1;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("pointermove", this.#onPointer);
    this.addEventListener("pointerdown", this.#onPointer);
    this.addEventListener("pointerleave", this.#onLeave);
    this.addEventListener("keydown", this.#onKey);
    this.addEventListener("focusin", this.#onFocus);
    this.addEventListener("focusout", this.#onBlur);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("pointermove", this.#onPointer);
    this.removeEventListener("pointerdown", this.#onPointer);
    this.removeEventListener("pointerleave", this.#onLeave);
    this.removeEventListener("keydown", this.#onKey);
    this.removeEventListener("focusin", this.#onFocus);
    this.removeEventListener("focusout", this.#onBlur);
    this.#crosshairEl = null;
    this.#markerPairs = [];
    this.#bubbleEl = null;
    this.#dirty = true;
    this.#shown = -1;
  }

  /** Returns the number of data points. */
  protected count(): number {
    return Array.isArray(this.data) && this.#lines().length ? this.data.length : 0;
  }

  #lines(): FpTimeSeries[] {
    if (!Array.isArray(this.series)) return [];
    return this.series
      .filter((line): line is FpTimeSeries => Boolean(line && typeof line.key === "string"))
      .slice(0, 3);
  }

  #momentLabel(index: number): string {
    return String(this.data[index]?.label ?? "");
  }

  #reading(index: number, line: FpTimeSeries): string {
    const value = safeNumber(this.data[index]?.[line.key]).toLocaleString("en-US");
    return `${value} ${line.label ?? line.key}`;
  }

  #legend(): void {
    const lines = this.#lines();
    if (!lines.length) {
      removePart(this, "legend");
      return;
    }
    const legend = ensurePart(this, "div", "legend");
    if (legend !== this.lastElementChild) this.append(legend);
    while (legend.childElementCount > lines.length) legend.lastElementChild!.remove();
    while (legend.childElementCount < lines.length) {
      const item = document.createElement("span");
      const swatch = document.createElement("span");
      swatch.setAttribute("data-fp-part", "swatch");
      item.append(swatch, document.createElement("span"));
      legend.append(item);
    }
    [...legend.children].forEach((item, i) => {
      setAttr(item, "data-series", String(i));
      setText(item.lastElementChild!, lines[i].label);
    });
  }

  /** Builds the plot at the available width. */
  protected draw(plot: HTMLElement, width: number): void {
    this.#dirty = true;
    this.#legend();
    this.#width = width;
    const ready = this.ready;
    setAttr(plot, "role", ready ? "slider" : null);
    setAttr(plot, "tabindex", ready ? "0" : null);
    setAttr(plot, "aria-label", ready ? `${this.label || "Chart"}, read values` : null);
    setAttr(plot, "aria-valuemin", ready ? "0" : null);
    setAttr(plot, "aria-valuemax", ready ? String(this.count() - 1) : null);
    if (!ready) {
      this.#linesCache = [];
      this.#crosshairEl = null;
      this.#markerPairs = [];
      this.#bubbleEl = null;
      return;
    }
    const lines = this.#lines();
    this.#linesCache = lines;
    let svg = plot.querySelector<SVGSVGElement>(":scope > svg");
    if (!svg) {
      svg = svgNode("svg", "canvas");
      svg.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 4; i++) svg.append(svgNode("rect", "grid"));
      svg.append(svgNode("g", "lines"), svgNode("rect", "crosshair"), svgNode("g", "markers"));
      plot.append(svg);
    }
    setAttr(svg, "viewBox", `0 0 ${width} ${CHART_HEIGHT}`);
    svg.querySelectorAll('[data-fp-part="grid"]').forEach((line, i) => {
      setAttr(line, "y", String(Math.round((i * (CHART_HEIGHT - 1)) / 3)));
      setAttr(line, "width", String(width));
      setAttr(line, "height", "1");
    });
    let max = 1;
    for (const point of this.data) {
      for (const line of lines) {
        const v = safeNumber(point?.[line.key]);
        if (v > max) max = v;
      }
    }
    const last = this.count() - 1;
    const room = CHART_HEIGHT - SERIES_TOP - SERIES_BOTTOM;
    this.#points = lines.map((line) =>
      this.data.map((point, i): XY => [
        last ? (i / last) * width : width / 2,
        CHART_HEIGHT - SERIES_BOTTOM - (Math.max(0, safeNumber(point?.[line.key])) / max) * room,
      ]),
    );
    const solidTo = Math.max(0, last - Math.max(0, this.incomplete || 0));
    const group = svg.querySelector('[data-fp-part="lines"]')!;
    group.replaceChildren(
      ...this.#points.flatMap((points, series) =>
        [
          { part: "line", d: monotonePath(points, 0, solidTo) },
          { part: "pending", d: monotonePath(points, solidTo, last) },
        ]
          .filter((path) => path.d)
          .map((path) => {
            const node = svgNode("path", path.part);
            node.setAttribute("d", path.d);
            node.setAttribute("data-series", String(series));
            return node;
          }),
      ),
    );
    this.#crosshairEl = svg.querySelector<SVGElement>('[data-fp-part="crosshair"]');
    const markers = svg.querySelector('[data-fp-part="markers"]')!;
    while (markers.childElementCount > lines.length) markers.lastElementChild!.remove();
    while (markers.childElementCount < lines.length) {
      const marker = svgNode("g", "marker");
      marker.append(svgNode("path", "halo"), svgNode("path", "bead"));
      markers.append(marker);
    }
    this.#markerPairs = [...markers.children].map((marker, i) => {
      setAttr(marker, "data-series", String(i));
      return [marker.children[0]!, marker.children[1]!];
    });
    this.#markers = lines.map((_, i) => this.#markers[i] ?? new Follower());
  }

  /** Paints a chart frame using the elapsed time. */
  protected paint(dt: number): void {
    const plot = this.plot;
    if (!plot) return;
    const active = this.ready ? this.index : -1;
    const changed = active !== this.#shown || this.#dirty;
    const lines = this.#linesCache;
    if (changed) {
      this.#dirty = false;
      const at = active < 0 ? this.count() - 1 : active;
      setAttr(plot, "aria-valuenow", this.ready ? String(at) : null);
      setAttr(
        plot,
        "aria-valuetext",
        this.ready
          ? `${this.#momentLabel(at)}: ${lines.map((line) => this.#reading(at, line)).join(", ")}`
          : null,
      );
    }
    const crosshair = this.#crosshairEl;
    if (active < 0) {
      removePart(plot, "bubble");
      this.#bubbleEl = null;
      crosshair?.removeAttribute("height");
      for (const [halo, bead] of this.#markerPairs) {
        halo.removeAttribute("d");
        bead.removeAttribute("d");
      }
      this.#halo.x = 0;
      this.#halo.v = 0;
      this.#halo.goal = 0;
      this.#shown = -1;
      return;
    }
    const still = prefersReducedMotion();
    const first = this.#shown < 0;
    const jump = still || first;
    this.#shown = active;
    this.#halo.goal = 1;
    if (still) {
      this.#halo.x = 1;
      this.#halo.v = 0;
    } else {
      if (first) {
        this.#halo.x = 0;
        this.#halo.v = 0;
      }
      stepSpring(this.#halo, 420, 28, dt);
    }
    let x = 0;
    const haloRadius = Math.max(0.01, MARKER_RADIUS * 2.2 * Math.max(0, this.#halo.x));
    for (let i = 0; i < this.#markerPairs.length; i++) {
      const follower = this.#markers[i]!;
      const [px, py] = this.#points[i]![active]!;
      follower.moveTo(px, py, jump);
      follower.step(dt);
      const { x: fx, y: fy } = follower;
      if (i === 0) x = fx.x;
      const [halo, bead] = this.#markerPairs[i]!;
      halo.setAttribute("d", dropletPath(fx.x, fy.x, haloRadius, this.time * 0.6, i * 2.6 + 2.1));
      bead.setAttribute(
        "d",
        dropletPath(fx.x, fy.x, MARKER_RADIUS, this.time, i * 2.6, fx.v, fy.v),
      );
    }
    crosshair?.setAttribute("x", String(x - 0.5));
    if (changed || first) {
      crosshair?.setAttribute("width", "1");
      crosshair?.setAttribute("height", String(CHART_HEIGHT));
    }
    let bubble = this.#bubbleEl;
    if (changed || !bubble?.isConnected) {
      bubble = ensurePart(plot, "div", "bubble");
      this.#bubbleEl = bubble;
      setAttr(bubble, "aria-hidden", "true");
      setText(ensurePart(bubble, "span", "moment"), this.#momentLabel(active));
      lines.forEach((line, i) => {
        const row = ensurePart(bubble!, "span", `value-${i}`);
        setAttr(row, "data-series", String(i));
        setText(row, this.#reading(active, line));
      });
      this.#bubbleWidth = bubble.offsetWidth;
    }
    const room = this.#width - x - 12 >= this.#bubbleWidth;
    const bubbleGoal = room ? x + 12 : Math.max(0, x - 12 - this.#bubbleWidth);
    this.#bubbleX.goal = bubbleGoal;
    if (jump) {
      this.#bubbleX.x = bubbleGoal;
      this.#bubbleX.v = 0;
    } else {
      stepSpring(this.#bubbleX, 100, 20, dt);
    }
    bubble.style.insetInlineStart = `${this.#bubbleX.x}px`;
  }

  #onPointer = (event: PointerEvent): void => {
    const plot = this.plot;
    if (!plot || !this.ready || !event.composedPath().includes(plot)) return;
    const box = plot.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (event.clientX - box.left) / (box.width || 1)));
    this.point(Math.round(share * (this.count() - 1)));
  };

  #onLeave = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") this.point(-1);
  };

  #onFocus = (event: FocusEvent): void => {
    if (event.target === this.plot && this.index < 0) this.point(this.count() - 1);
  };

  #onBlur = (): void => {
    this.point(-1);
  };

  #onKey = (event: KeyboardEvent): void => {
    if (event.target !== this.plot || !this.ready) return;
    if (event.key === "Escape") {
      this.point(-1);
      return;
    }
    const from = this.index < 0 ? this.count() - 1 : this.index;
    const to = {
      ArrowLeft: from - 1,
      ArrowDown: from - 1,
      ArrowRight: from + 1,
      ArrowUp: from + 1,
      Home: 0,
      End: this.count() - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    this.point(Math.min(this.count() - 1, Math.max(0, to)));
  };
}

FpTimeSeriesChart.define();
