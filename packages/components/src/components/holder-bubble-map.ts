/**
 * Registers `<fp-holder-bubble-map>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconArrowsOut } from "@znn/fp-icons/icons/arrows-out.ts";
import { iconMagnifyingGlassMinus } from "@znn/fp-icons/icons/magnifying-glass-minus.ts";
import { iconMagnifyingGlassPlus } from "@znn/fp-icons/icons/magnifying-glass-plus.ts";
import { dropletPath } from "../runtime/chart.ts";
import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import { formatChartAmount, formatPercent, shareOf, sumRaw } from "../runtime/charts/format.ts";
import { packSiblings, type PackCircle } from "../runtime/charts/pack.ts";
import { chartHtml, chartSvg } from "../runtime/charts/scale.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
  type FpChartHandle,
  type FpChartReadPoint,
  type FpChartTooltip,
} from "../runtime/charts/types.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { FpButtonGroup } from "./button-group.ts";
import { type FpHolder, type FpHolderGroup } from "./holders-treemap-chart.ts";
import { FpIconButton } from "./icon-button.ts";

FpIcon.provide([iconArrowsOut, iconMagnifyingGlassMinus, iconMagnifyingGlassPlus]);
FpButtonGroup.define();
FpIconButton.define();

/** Connection between two holders in the bubble map. */
export interface FpHolderLink {
  /** Source holder of the connection. */
  from: string;
  /** Destination holder of the connection. */
  to: string;
}

interface BubblePayload {
  symbol: string;
  decimals: number;
  groups: FpHolderGroup[];
  others?: FpHolder[];
  links?: FpHolderLink[];
}

interface BubbleEngineOptions extends FpChartCommonOptions {
  links: boolean;
  formatValue(raw: string, decimals: number): string;
}

interface BubbleItem {
  address: string;
  balance: string;
  share: number;
  rank: number;
  group: number;
}

interface PlacedBubble extends BubbleItem {
  x: number;
  y: number;
  radius: number;
  drawn: number;
  time: number;
  seed: number;
}

const BUBBLE_STEP = 1.8;
const BUBBLE_CLOSEST = 8;
const BUBBLE_DRAG = 4;
const BUBBLE_SLACK = 8;
const BUBBLE_GAP = 3;
const BUBBLE_RING = 4;
const BUBBLE_LABEL_RADIUS = 17;
const BUBBLE_TOOLS = 48;
const BUBBLE_TRIM = 0.6;
const BUBBLE_COUNT_FMT = new Intl.NumberFormat("en-US");

function bubbleHash(text: string): number {
  let value = 2_166_136_261;
  for (let i = 0; i < text.length; i++) {
    value = Math.imul(value ^ text.charCodeAt(i), 16_777_619);
  }
  return value >>> 0;
}

function bubbleFormOf(address: string): {
  time: number;
  seed: number;
  area: number;
  reach: number;
} {
  const code = bubbleHash(address);
  const seed = (code % 6283) / 1000;
  const time = ((code >>> 13) % 2000) / 100;
  const path = dropletPath(0, 0, 100, time, seed);
  const points = [...path.matchAll(/(?:M|C\S+ \S+ )(-?[\d.]+),(-?[\d.]+)/g)].map(
    (match) => [Number(match[1]) / 100, Number(match[2]) / 100] as const,
  );
  let twice = 0;
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]!;
    twice += x * ny - nx * y;
  });
  return {
    seed,
    time,
    area: Math.abs(twice) / 2 / Math.PI,
    reach: Math.max(...points.map(([x, y]) => Math.hypot(x, y))),
  };
}

const bubbleOutline = (bubble: PlacedBubble, extra = 0, scale = 1): string =>
  dropletPath(0, 0, bubble.drawn * scale + extra, bubble.time, bubble.seed);

const bubbleListedOf = (data: BubblePayload, group: FpHolderGroup): FpHolder[] =>
  "holders" in group ? group.holders : (data.others ?? []);

const bubbleGroupBalance = (group: FpHolderGroup): string =>
  "holders" in group ? sumRaw(group.holders.map((holder) => holder.balance)) : group.balance;

function collectBubbles(data: BubblePayload): { bubbles: BubbleItem[]; total: string } {
  const total = sumRaw(data.groups.map(bubbleGroupBalance));
  const bubbles = data.groups
    .flatMap((group, at) =>
      bubbleListedOf(data, group).map((holder) => ({
        ...holder,
        share: shareOf(holder.balance, total),
        rank: 0,
        group: Math.min(at, 2),
      })),
    )
    .filter((bubble) => BigInt(bubble.balance) > 0n)
    .sort((a, b) => {
      const difference = BigInt(b.balance) - BigInt(a.balance);
      return difference > 0n ? 1 : difference < 0n ? -1 : a.address.localeCompare(b.address);
    });
  bubbles.forEach((bubble, i) => (bubble.rank = i + 1));
  return { bubbles, total };
}

function arrangeBubbles(bubbles: BubbleItem[], width: number, height: number): PlacedBubble[] {
  const forms = bubbles.map((bubble) => bubbleFormOf(bubble.address));
  const weights = bubbles.map((bubble) => Math.sqrt(bubble.share) || 1e-3);
  const solve = (scale: number) => {
    const circles: PackCircle[] = weights.map((weight, i) => ({
      x: 0,
      y: 0,
      r: ((weight * scale) / Math.sqrt(forms[i]!.area)) * forms[i]!.reach + BUBBLE_GAP / 2,
    }));
    return { circles, outer: packSiblings(circles) };
  };
  const room = Math.min(width, height) / 2 - BUBBLE_RING - 2;
  const unit = solve(1000);
  let scale = (1000 * room) / unit.outer;
  let packed = solve(scale);
  if (packed.outer > room) {
    scale *= room / packed.outer;
    packed = solve(scale);
  }
  const fit = Math.min(1, room / packed.outer);
  return bubbles.map((bubble, i) => {
    const radius = weights[i]! * scale * fit;
    return {
      ...bubble,
      x: width / 2 + packed.circles[i]!.x * fit,
      y: height / 2 + packed.circles[i]!.y * fit,
      radius,
      drawn: radius / Math.sqrt(forms[i]!.area),
      time: forms[i]!.time,
      seed: forms[i]!.seed,
    };
  });
}

function bubbleSwatch(seed: string): SVGSVGElement {
  const mark = chartSvg("svg", {
    class: "hb-swatch",
    viewBox: "-12 -12 24 24",
    "aria-hidden": "true",
  });
  const form = bubbleFormOf(seed);
  chartSvg("path", { d: dropletPath(0, 0, 10, form.time, form.seed) }, mark);
  return mark;
}

function bubbleLegend(data: BubblePayload, total: string, linked: boolean): HTMLElement {
  const node = chartHtml("div", "hb-legend");
  data.groups.forEach((group, at) => {
    const entry = chartHtml("span", "ct-key hb-key", node);
    entry.dataset.group = String(Math.min(at, 2));
    entry.append(bubbleSwatch(`legend-${group.key}`));
    chartHtml("span", "", entry, group.name);
    if ("holders" in group) return;
    const shown = bubbleListedOf(data, group).length;
    const share = formatPercent(shareOf(group.balance, total));
    chartHtml(
      "span",
      "hb-count",
      entry,
      shown
        ? `${BUBBLE_COUNT_FMT.format(shown)} of ${BUBBLE_COUNT_FMT.format(group.count)} shown`
        : `${BUBBLE_COUNT_FMT.format(group.count)} holders, ${share}, not shown`,
    );
  });
  if (linked) {
    const entry = chartHtml("span", "ct-key hb-key", node);
    chartHtml("span", "hb-line", entry);
    chartHtml("span", "", entry, `${data.symbol} moved between holders`);
  }
  return node;
}

/**
 * Packed liquid-droplet holder bubble map sized by balance share, with
 * optional transfer links, zoom and pan controls, selection ring, keyboard
 * stepping by rank and a legend below.
 *
 * @event chart-hover - Fired when the hovered or focused holder changes. `detail.key` is the address or null.
 * @event chart-select - Fired when a holder bubble is clicked or activated with Enter or Space. `detail.key` is the address.
 */
export class FpHolderBubbleMap extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-holder-bubble-map";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "symbol",
    "decimals",
    "selected",
    "links",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "others", reflect: false },
    { name: "transfers", reflect: false },
    { name: "data", reflect: false },
  ];

  /** Accessible name of the bubble map; defaults to `<symbol> holder bubble map`. @property */
  label: string = "";
  /** Token ticker shown in tooltips and legend. @property */
  symbol: string = "ZNN";
  /** Number of decimal places in raw balance strings. @property */
  decimals: number = 8;
  /** Address of the currently selected holder drawn with a selection ring. @property */
  selected: string = "";
  /** Draws transfer link lines between visible holders when `transfers` are supplied. @property */
  links: boolean = true;
  /** Enables pointer, drag pan and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no positive-balance holders. @property */
  empty: string = "No data yet";
  /** Optional individual holders from the aggregate group, as an array or JSON attribute. @property */
  others: FpHolder[] = [];
  /** Optional pairs of connected holder addresses, as an array or JSON attribute. @property */
  transfers: FpHolderLink[] = [];
  /** Ranked holder groups, as an array or JSON attribute. @property */
  data: FpHolderGroup[] = [];

  /** Custom formatter for base-unit integer strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<BubblePayload, BubbleEngineOptions> | null = null;
  #abort: AbortController | null = null;
  #mountedSymbol = "";

  /** Address of the bubble being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** Moves the active reading to the given address, or clears it with null. */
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
    this.#dispose();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.#handle || this.#mountedSymbol !== this.symbol) {
      this.#dispose();
      this.#mount();
      return;
    }
    this.#handle.update({ data: this.#payload(), options: this.#options() });
  }

  #payload(): BubblePayload {
    return {
      symbol: this.symbol || "ZNN",
      decimals: Number.isFinite(Number(this.decimals)) ? Number(this.decimals) : 8,
      groups: Array.isArray(this.data) ? this.data : [],
      others: Array.isArray(this.others) ? this.others : [],
      links: Array.isArray(this.transfers) ? this.transfers : [],
    };
  }

  #options(): Partial<BubbleEngineOptions> {
    return {
      label: this.label || undefined,
      selectedKey: this.selected || null,
      links: this.links,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      formatValue: this.formatValue,
      tooltip: this.tooltip,
    };
  }

  #dispose(): void {
    this.#abort?.abort();
    this.#abort = null;
    this.#handle?.dispose();
    this.#handle = null;
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#mountedSymbol = this.symbol;
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    const view = { k: 1, x: 0.5, y: 0.5 };
    let size = { width: 0, height: 0 };
    let apply = (): void => {};
    let restore = (): void => {};
    let focus: [number, number] | null = null;
    let handle: FpChartHandle<BubblePayload, BubbleEngineOptions> | null = null;

    const group = document.createElement("fp-button-group");
    group.className = "ct-zoom hb-zoom";
    group.setAttribute("label", "Zoom");
    const button = (icon: string, label: string, run: () => void): HTMLElement => {
      const node = document.createElement("fp-icon-button");
      node.setAttribute("size", "s");
      node.setAttribute("icon", icon);
      node.setAttribute("label", label);
      node.addEventListener(
        "click",
        () => {
          if (!node.hasAttribute("disabled")) run();
        },
        { signal },
      );
      group.append(node);
      return node;
    };

    const clamp = (): void => {
      const half = 0.5 / view.k;
      view.x = Math.max(half, Math.min(1 - half, view.x));
      view.y = Math.max(half, Math.min(1 - half, view.y));
    };
    const zoomTo = (k: number, centre?: [number, number]): void => {
      view.k = Math.max(1, Math.min(BUBBLE_CLOSEST, k));
      if (centre && size.width) {
        view.x = centre[0] / size.width;
        view.y = centre[1] / size.height;
      }
      clamp();
      apply();
    };
    const fit = (): void => {
      view.x = view.y = 0.5;
      zoomTo(1);
    };
    const zoomOut = button("magnifying-glass-minus", "Zoom out", () =>
      zoomTo(view.k / BUBBLE_STEP),
    );
    const zoomFit = button("arrows-out", "Fit", fit);
    const zoomIn = button("magnifying-glass-plus", "Zoom in", () =>
      zoomTo(view.k * BUBBLE_STEP, view.k === 1 ? (focus ?? undefined) : undefined),
    );

    const definition: FpChartDefinition<BubblePayload, BubbleEngineOptions> = {
      name: `${this.symbol || "ZNN"} holder bubble map`,
      defaults: { ...CHART_COMMON_DEFAULTS, links: true, formatValue: formatChartAmount },
      isEmpty: (next) => collectBubbles(next).bubbles.length === 0,
      toolbar: () => ({
        element: group,
        sync(options, next) {
          group.hidden =
            options.loading || Boolean(options.error) || collectBubbles(next).bubbles.length === 0;
        },
      }),
      draw({ canvas, width, data: next, options }) {
        const side = Math.round(Math.max(300, Math.min(620, width * 0.9)));
        const height = side + BUBBLE_TOOLS;
        size = { width, height };
        const { bubbles, total } = collectBubbles(next);
        const placed = arrangeBubbles(bubbles, width, side);
        for (const bubble of placed) bubble.y += BUBBLE_TOOLS;
        const at = new Map(placed.map((bubble, i) => [bubble.address, i]));
        const links = options.links
          ? (next.links ?? []).flatMap(({ from, to }) => {
              const a = at.get(from);
              const b = at.get(to);
              return a === undefined || b === undefined || a === b ? [] : [[a, b] as const];
            })
          : [];
        const lineOf = ([a, b]: readonly [number, number]): Record<string, number> => ({
          x1: placed[a]!.x,
          y1: placed[a]!.y,
          x2: placed[b]!.x,
          y2: placed[b]!.y,
        });
        const trimmed = ([a, b]: readonly [number, number]): Record<string, number> => {
          const [from, to] = [placed[a]!, placed[b]!];
          const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
          const [ux, uy] = [(to.x - from.x) / length, (to.y - from.y) / length];
          return {
            x1: from.x + ux * from.radius * BUBBLE_TRIM,
            y1: from.y + uy * from.radius * BUBBLE_TRIM,
            x2: to.x - ux * to.radius * BUBBLE_TRIM,
            y2: to.y - uy * to.radius * BUBBLE_TRIM,
          };
        };

        const world = chartSvg("g", { class: "hb-world" }, canvas);
        const under = chartSvg("g", { class: "hb-links" }, world);
        for (const link of links) chartSvg("line", lineOf(link), under);
        const layer = chartSvg("g", { class: "hb-blobs" }, world);
        const nodes = placed.map((bubble) =>
          chartSvg(
            "path",
            {
              class: "hb-blob",
              "data-group": bubble.group,
              "data-address": bubble.address,
              transform: `translate(${bubble.x} ${bubble.y})`,
              d: bubbleOutline(bubble),
            },
            layer,
          ),
        );
        const over = chartSvg("g", { class: "hb-links hb-links-read" }, world);
        const ring = chartSvg("path", { class: "hb-ring" }, world);
        const labels = chartSvg("g", { class: "hb-labels" }, canvas);
        const texts = placed.map((bubble) => {
          const node = chartSvg(
            "text",
            {
              class: "hb-label",
              "data-group": bubble.group,
              "text-anchor": "middle",
              dy: "0.35em",
            },
            labels,
          );
          node.textContent = formatPercent(bubble.share);
          return node;
        });

        const points: FpChartReadPoint[] = placed.map((bubble) => ({
          key: bubble.address,
          x: bubble.x,
          y: bubble.y,
          title: bubble.address,
          rows: [
            { text: `${formatPercent(bubble.share, 2)} of supply` },
            { text: `${options.formatValue(bubble.balance, next.decimals)} ${next.symbol}` },
          ],
        }));

        const offset = (): [number, number] => [
          width / 2 - view.x * width * view.k,
          height / 2 - view.y * height * view.k,
        ];
        const screen = (bubble: PlacedBubble): [number, number] => {
          const [tx, ty] = offset();
          return [bubble.x * view.k + tx, bubble.y * view.k + ty];
        };
        restore = () => {
          points.forEach((point, i) => ([point.x, point.y] = screen(placed[i]!)));
        };
        apply = () => {
          const [tx, ty] = offset();
          world.style.transform = `translate(${tx}px, ${ty}px) scale(${view.k})`;
          placed.forEach((bubble, i) => {
            const [x, y] = screen(bubble);
            texts[i]!.style.transform = `translate(${x}px, ${y}px)`;
            texts[i]!.toggleAttribute("data-fits", bubble.radius * view.k >= BUBBLE_LABEL_RADIUS);
          });
          restore();
          canvas.parentElement!.toggleAttribute("data-zoomed", view.k > 1);
          zoomIn.toggleAttribute("disabled", view.k >= BUBBLE_CLOSEST);
          zoomOut.toggleAttribute("disabled", view.k <= 1);
          zoomFit.toggleAttribute("disabled", view.k <= 1);
        };
        apply();

        const selected = options.selectedKey === null ? undefined : at.get(options.selectedKey);
        if (selected !== undefined) {
          const bubble = placed[selected]!;
          ring.setAttribute("d", bubbleOutline(bubble, BUBBLE_RING));
          ring.setAttribute("transform", `translate(${bubble.x} ${bubble.y})`);
        }
        focus = placed.length ? [placed[selected ?? 0]!.x, placed[selected ?? 0]!.y] : null;

        const find = (x: number, y: number): number => {
          const [tx, ty] = offset();
          let best = -1;
          let near = BUBBLE_SLACK;
          placed.forEach((bubble, i) => {
            const [sx, sy] = [bubble.x * view.k + tx, bubble.y * view.k + ty];
            const distance = Math.hypot(sx - x, sy - y) - bubble.radius * view.k;
            if (distance < near) {
              best = i;
              near = distance;
            }
          });
          if (best >= 0) [points[best]!.x, points[best]!.y] = screen(placed[best]!);
          return best;
        };

        const last = placed.length - 1;
        const step = (from: number, key: string): number | undefined => {
          if (key === "+" || key === "=" || key === "-" || key === "0") {
            if (key === "0") fit();
            else {
              zoomTo(key === "-" ? view.k / BUBBLE_STEP : view.k * BUBBLE_STEP, [
                placed[from]!.x,
                placed[from]!.y,
              ]);
            }
            queueMicrotask(() => {
              const active = handle?.activeKey ?? null;
              handle?.hover(null);
              handle?.hover(active);
            });
            return from;
          }
          const to = {
            ArrowLeft: from - 1,
            ArrowUp: from - 1,
            ArrowRight: from + 1,
            ArrowDown: from + 1,
            Home: 0,
            End: last,
          }[key];
          if (to === undefined) return undefined;
          const nextIdx = Math.max(0, Math.min(last, to));
          restore();
          const [x, y] = screen(placed[nextIdx]!);
          if (x < 0 || x > width || y < 0 || y > height) {
            zoomTo(view.k, [placed[nextIdx]!.x, placed[nextIdx]!.y]);
          }
          return nextIdx;
        };

        return {
          height,
          summary: next.groups
            .map((item) => {
              const balance = bubbleGroupBalance(item);
              const share = formatPercent(shareOf(balance, total));
              return `${item.name} hold ${options.formatValue(balance, next.decimals)} ${next.symbol}, ${share}.`;
            })
            .join(" "),
          footer: bubbleLegend(next, total, links.length > 0),
          scene: {
            points,
            rest: selected ?? 0,
            find,
            step,
            mark(index) {
              if (index >= 0) focus = [placed[index]!.x, placed[index]!.y];
              const mine = links.filter(([a, b]) => a === index || b === index);
              const near = new Set(mine.flat());
              const reading = index >= 0 && handle?.activeKey === placed[index]!.address;
              world.toggleAttribute("data-dim", reading);
              nodes.forEach((node, i) => {
                node.toggleAttribute("data-active", i === index);
                node.toggleAttribute("data-linked", near.has(i));
              });
              texts.forEach((node, i) =>
                node.toggleAttribute("data-faded", reading && i !== index && !near.has(i)),
              );
              over.replaceChildren();
              for (const link of mine) chartSvg("line", trimmed(link), over);
            },
          },
        };
      },
    };

    handle = mountChartEngine(this, definition, this.#payload(), this.#options());
    this.#handle = handle;
    const plot = this.querySelector<HTMLElement>(".ct-plot")!;
    let drag: { x: number; y: number; moved: boolean } | null = null;
    let dragged = false;
    plot.addEventListener("focus", () => restore(), { signal });
    plot.addEventListener(
      "pointerdown",
      (event) => {
        dragged = false;
        if (view.k > 1 && event.button === 0)
          drag = { x: event.clientX, y: event.clientY, moved: false };
      },
      { signal },
    );
    plot.addEventListener(
      "pointermove",
      (event) => {
        if (!drag) return;
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (!drag.moved) {
          if (Math.hypot(dx, dy) < BUBBLE_DRAG) return;
          drag.moved = dragged = true;
          plot.setPointerCapture(event.pointerId);
          plot.setAttribute("data-dragging", "");
        }
        handle?.hover(null);
        drag.x = event.clientX;
        drag.y = event.clientY;
        view.x -= dx / (size.width * view.k);
        view.y -= dy / (size.height * view.k);
        clamp();
        apply();
      },
      { signal },
    );
    const drop = (): void => {
      drag = null;
      plot.removeAttribute("data-dragging");
    };
    plot.addEventListener("pointerup", drop, { signal });
    plot.addEventListener("pointercancel", drop, { signal });
    this.addEventListener(
      "click",
      (event) => {
        if (!dragged || !plot.contains(event.target as Node)) return;
        dragged = false;
        event.stopPropagation();
      },
      { capture: true, signal },
    );
  }
}

FpHolderBubbleMap.define();
