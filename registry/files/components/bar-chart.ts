/**
 * Registers `<fp-bar-chart>` and exports the corresponding element class.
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

/** One labeled bar and its numeric value. */
export interface FpBarDatum {
  /** Display text for this entry. */
  label: string;
  /** Value associated with this entry. */
  value: number;
}

const BAR_SHARE = 25 / 35;
const BAR_RADIUS = 6;
const BAR_HEADROOM = 10;
const BEAD_RADIUS = 6;
const BEAD_FLOAT = 12;

function barPath(x: number, y: number, width: number): string {
  const r = Math.min(BAR_RADIUS, width / 2, CHART_HEIGHT - y);
  const k = r * 0.36;
  const right = x + width;
  return `M${x},${CHART_HEIGHT}V${y + r}C${x},${y + k} ${x + k},${y} ${x + r},${y}H${right - r}C${right - k},${y} ${right},${y + k} ${right},${y + r}V${CHART_HEIGHT}Z`;
}

/**
 * Amounts by category as SVG bars on an ink panel. Pointing at a bar, or moving
 * to it with the arrow keys, names its value and floats a liquid drop on its
 * end.
 *
 * Anatomy from `12.13 Bar chart` in `design/fluid-plasma.figcraft`. Interaction
 * follows Bklit UI's bar chart (MIT, uixmat).
 */
export class FpBarChart extends FpChartBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-bar-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "summary",
    "loading",
    { name: "data", reflect: false },
  ];

  /** Bars in order, as an array or a JSON attribute. @property */
  data: FpBarDatum[] = [];
  /** Shown beside the title while no bar is being read. @property */
  summary: string = "";

  #bead = new Follower();
  #bubble = new Follower();
  #halo = spring(0);
  #tops: number[] = [];
  #barsCache: SVGPathElement[] = [];
  #beadEl: SVGPathElement | null = null;
  #haloEl: SVGPathElement | null = null;
  #bubbleEl: HTMLElement | null = null;
  #bubbleHalf = 0;
  #plotWidth = 0;
  #dirty = true;
  #step = 0;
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
    this.#barsCache = [];
    this.#beadEl = null;
    this.#haloEl = null;
    this.#bubbleEl = null;
    this.#dirty = true;
    this.#shown = -1;
  }

  /** Returns the number of data points. */
  protected count(): number {
    return Array.isArray(this.data) ? this.data.length : 0;
  }

  #bars(): SVGPathElement[] {
    if (this.#barsCache.length && this.#barsCache[0]?.isConnected) return this.#barsCache;
    this.#barsCache = [...this.querySelectorAll<SVGPathElement>('[data-fp-part="bar"]')];
    return this.#barsCache;
  }

  #value(index: number): string {
    return safeNumber(this.data[index]?.value).toLocaleString("en-US");
  }

  #datumLabel(index: number): string {
    return String(this.data[index]?.label ?? "");
  }

  /** Builds the plot at the available width. */
  protected draw(plot: HTMLElement, width: number): void {
    this.#dirty = true;
    this.#plotWidth = width;
    if (!this.ready) {
      this.#barsCache = [];
      this.#beadEl = null;
      this.#haloEl = null;
      this.#bubbleEl = null;
      return;
    }
    let svg = plot.querySelector<SVGSVGElement>(":scope > svg");
    if (!svg) {
      svg = svgNode("svg", "canvas");
      for (let i = 0; i < 4; i++) svg.append(svgNode("rect", "grid"));
      svg.append(svgNode("g", "bars"), svgNode("path", "halo"), svgNode("path", "bead"));
      plot.append(svg);
    }
    this.#beadEl = svg.querySelector<SVGPathElement>('[data-fp-part="bead"]');
    this.#haloEl = svg.querySelector<SVGPathElement>('[data-fp-part="halo"]');
    setAttr(svg, "viewBox", `0 0 ${width} ${CHART_HEIGHT}`);
    svg.querySelectorAll('[data-fp-part="grid"]').forEach((line, i) => {
      setAttr(line, "y", String(Math.round((i * (CHART_HEIGHT - 1)) / 3)));
      setAttr(line, "width", String(width));
      setAttr(line, "height", "1");
    });
    const group = svg.querySelector('[data-fp-part="bars"]')!;
    while (group.childElementCount > this.count()) group.lastElementChild!.remove();
    while (group.childElementCount < this.count()) {
      const bar = svgNode("path", "bar");
      bar.setAttribute("role", "img");
      group.append(bar);
    }
    let max = 1;
    for (const datum of this.data) {
      const v = safeNumber(datum?.value);
      if (v > max) max = v;
    }
    this.#step = width / this.count();
    const barWidth = this.#step * BAR_SHARE;
    const tabbed = Math.max(0, this.index);
    this.#tops = this.data.map(
      (datum) =>
        CHART_HEIGHT -
        (Math.max(0, safeNumber(datum?.value)) / max) * (CHART_HEIGHT - BAR_HEADROOM),
    );
    this.#barsCache = [...group.children] as SVGPathElement[];
    this.#barsCache.forEach((bar, i) => {
      bar.setAttribute(
        "d",
        barPath(i * this.#step + (this.#step - barWidth) / 2, this.#tops[i], barWidth),
      );
      setAttr(bar, "tabindex", i === tabbed ? "0" : "-1");
      setAttr(bar, "aria-label", `${this.#datumLabel(i)}: ${this.#value(i)}`);
    });
  }

  /** Paints a chart frame using the elapsed time. */
  protected paint(dt: number): void {
    const plot = this.plot;
    if (!plot) return;
    const active = this.index;
    const changed = active !== this.#shown || this.#dirty;
    if (changed) {
      this.#dirty = false;
      this.setReadout(this.ready ? (active < 0 ? this.summary : this.#value(active)) : "");
      this.#bars().forEach((bar, i) => bar.toggleAttribute("data-active", i === active));
    }
    const bead = this.#beadEl ?? plot.querySelector<SVGPathElement>('[data-fp-part="bead"]');
    const halo = this.#haloEl ?? plot.querySelector<SVGPathElement>('[data-fp-part="halo"]');
    if (active < 0 || !this.ready) {
      removePart(plot, "bubble");
      this.#bubbleEl = null;
      bead?.removeAttribute("d");
      halo?.removeAttribute("d");
      this.#halo.x = 0;
      this.#halo.v = 0;
      this.#halo.goal = 0;
      this.#shown = -1;
      return;
    }
    const x = (active + 0.5) * this.#step;
    const y = this.#tops[active] - BEAD_FLOAT;
    const still = prefersReducedMotion();
    const first = this.#shown < 0;
    this.#bead.moveTo(x, y, still || first);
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
    this.#shown = active;
    this.#bead.step(dt, 120, 18);
    const { x: bx, y: by } = this.#bead;
    const bob = still ? 0 : Math.sin(this.time * 2.2) * 1.5;
    const r = Math.min(BEAD_RADIUS, this.#step * 0.3);
    const hr = Math.max(0.01, r * 2.1 * Math.max(0, this.#halo.x));
    bead?.setAttribute("d", dropletPath(bx.x, by.x + bob, r, this.time, 0, bx.v, by.v));
    halo?.setAttribute("d", dropletPath(bx.x, by.x + bob, hr, this.time * 0.6, 2.1));
    let bubble = this.#bubbleEl;
    if (changed || !bubble?.isConnected) {
      bubble = ensurePart(plot, "div", "bubble");
      this.#bubbleEl = bubble;
      setAttr(bubble, "aria-hidden", "true");
      setText(bubble, `${this.#datumLabel(active)}: ${this.#value(active)}`);
      this.#bubbleHalf = bubble.offsetWidth / 2;
      this.#plotWidth = plot.clientWidth || this.#plotWidth;
    }
    const half = this.#bubbleHalf;
    const width = this.#plotWidth;
    const bxGoal = Math.min(width - half, Math.max(half, x));
    const byGoal = Math.max(-16, y - 42);
    this.#bubble.moveTo(bxGoal, byGoal, still || first);
    this.#bubble.step(dt, 100, 20);
    bubble.style.insetInlineStart = `${this.#bubble.x.x}px`;
    bubble.style.insetBlockStart = `${this.#bubble.y.x}px`;
  }

  #focusBar(index: number): void {
    const bars = this.#bars();
    const target = bars[Math.min(bars.length - 1, Math.max(0, index))];
    if (!target) return;
    for (const bar of bars) bar.setAttribute("tabindex", bar === target ? "0" : "-1");
    target.focus();
  }

  #onPointer = (event: PointerEvent): void => {
    const plot = this.plot;
    if (!plot || !this.ready || this.#step <= 0 || !event.composedPath().includes(plot)) return;
    const x = event.clientX - plot.getBoundingClientRect().left;
    this.point(Math.max(0, Math.floor(x / this.#step)));
  };

  #onLeave = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") this.point(-1);
  };

  #onFocus = (event: FocusEvent): void => {
    const index = this.#bars().indexOf(event.target as SVGPathElement);
    if (index >= 0) this.point(index);
  };

  #onBlur = (event: FocusEvent): void => {
    if (!this.contains(event.relatedTarget as Node | null)) this.point(-1);
  };

  #onKey = (event: KeyboardEvent): void => {
    const from = this.#bars().indexOf(event.target as SVGPathElement);
    if (from < 0) return;
    if (event.key === "Escape") {
      this.point(-1);
      return;
    }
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
    this.#focusBar(to);
    this.point(Math.min(this.count() - 1, Math.max(0, to)));
  };
}

FpBarChart.define();
