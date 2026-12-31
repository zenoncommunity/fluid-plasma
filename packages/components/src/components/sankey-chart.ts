/**
 * Registers `<fp-sankey-chart>` and exports the corresponding element class.
 *
 * @module
 */

import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import { formatChartAmount, sumRaw, toChartNumber } from "../runtime/charts/format.ts";
import { chartLabel, chartSvg } from "../runtime/charts/scale.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
  type FpChartHandle,
  type FpChartReadPoint,
  type FpChartTooltip,
} from "../runtime/charts/types.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { FpAmount } from "./amount.ts";

/**
 * Sankey flow diagram with gradient ribbons and path/adjacent highlighting,
 * drawing on Bklit UI (commit a71feb4cd05a830388902c2e16de6d6e0a2345ec).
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

FpAmount.define();

/** Weighted connection between two Sankey nodes. */
export interface FpFlowLink {
  /** Starting node of the flow. */
  source: number;
  /** Destination node of the flow. */
  target: number;
  /** Magnitude of the flow between the nodes. */
  value: string;
}

/** Extent of highlighting around a selected flow. */
export type FpSankeyHighlight = "path" | "adjacent";

interface SankeyPayload {
  nodes: string[];
  links: FpFlowLink[];
  symbol: string;
  tokenStandard: string;
  decimals: number;
}

interface SankeyEngineOptions extends FpChartCommonOptions {
  nodeWidth: number;
  nodePadding: number;
  gradient: boolean;
  nodeLabels: boolean;
  valueLabels: boolean;
  highlight: FpSankeyHighlight;
  height: number;
  formatValue(raw: string, decimals: number): string;
}

interface SankeyNodeBox {
  name: string;
  column: number;
  raw: string;
  x: number;
  y: number;
  height: number;
}

const SANKEY_TOP = 20;

function computeSankeyLayout(
  data: SankeyPayload,
  width: number,
  height: number,
  nodeWidth: number,
  nodePadding: number,
): { nodes: SankeyNodeBox[]; ribbons: { y0: number; y1: number; width: number }[] } {
  const { links } = data;
  const column = data.nodes.map(() => 0);
  for (let pass = 0; pass < data.nodes.length; pass++) {
    for (const link of links) {
      column[link.target] = Math.max(column[link.target] ?? 0, (column[link.source] ?? 0) + 1);
    }
  }
  const columns = Math.max(0, ...column) + 1;
  const total = (i: number, side: "source" | "target"): string =>
    sumRaw(links.filter((link) => link[side] === i).map((link) => link.value));
  const raws = data.nodes.map((_, i) => {
    const out = total(i, "source");
    const into = total(i, "target");
    return BigInt(out) > BigInt(into) ? out : into;
  });
  const values = raws.map((raw) => toChartNumber(raw, data.decimals));
  const members = Array.from({ length: columns }, (_, c) =>
    data.nodes.map((_, i) => i).filter((i) => column[i] === c),
  );
  const scale = Math.max(
    0,
    Math.min(
      ...members.map((list) => {
        const sum = list.reduce((acc, i) => acc + values[i]!, 0);
        return sum > 0 ? (height - (list.length - 1) * nodePadding) / sum : Infinity;
      }),
    ),
  );
  const nodes: SankeyNodeBox[] = data.nodes.map((name, i) => ({
    name,
    column: column[i]!,
    raw: raws[i]!,
    x: (column[i]! / (columns - 1 || 1)) * (width - nodeWidth),
    y: 0,
    height: values[i]! * scale,
  }));
  for (const list of members) {
    const used =
      list.reduce((sum, i) => sum + nodes[i]!.height, 0) + (list.length - 1) * nodePadding;
    let y = (height - used) / 2;
    for (const i of list) {
      nodes[i]!.y = y;
      y += nodes[i]!.height + nodePadding;
    }
  }
  const ribbons = links.map((link) => ({
    y0: 0,
    y1: 0,
    width: toChartNumber(link.value, data.decimals) * scale,
  }));
  nodes.forEach((node, i) => {
    for (const [side, other, key] of [
      ["source", "target", "y0"],
      ["target", "source", "y1"],
    ] as const) {
      let y = node.y;
      links
        .map((link, index) => ({ link, index }))
        .filter(({ link }) => link[side] === i)
        .sort((a, b) => nodes[a.link[other]]!.y - nodes[b.link[other]]!.y)
        .forEach(({ index }) => {
          ribbons[index]![key] = y + ribbons[index]!.width / 2;
          y += ribbons[index]!.width;
        });
    }
  });
  return { nodes, ribbons };
}

function sankeyPathLinks(
  links: readonly FpFlowLink[],
  nodes: number[],
  direction: "source" | "target",
): number[] {
  const other = direction === "source" ? "target" : "source";
  return links.flatMap((link, i) =>
    nodes.includes(link[direction]) ? [i, ...sankeyPathLinks(links, [link[other]], direction)] : [],
  );
}

const SANKEY_DEFINITION: FpChartDefinition<SankeyPayload, SankeyEngineOptions> = {
  name: "Bridge and account flows",
  title: "Bridge and account flows",
  defaults: {
    ...CHART_COMMON_DEFAULTS,
    nodeWidth: 10,
    nodePadding: 14,
    gradient: true,
    nodeLabels: true,
    valueLabels: false,
    highlight: "path",
    height: 320,
    formatValue: formatChartAmount,
  },
  isEmpty: (data) => data.links.length === 0 || data.nodes.length === 0,
  readout: true,
  draw({ canvas, width, id, data, options }) {
    const height = options.height;
    const { links, decimals, symbol } = data;
    const { nodes, ribbons } = computeSankeyLayout(
      data,
      width,
      height - SANKEY_TOP,
      options.nodeWidth,
      options.nodePadding,
    );
    const columns = Math.max(...nodes.map((node) => node.column));
    const plot = chartSvg("g", { transform: `translate(0,${SANKEY_TOP})` }, canvas);
    plot.dataset.tone = "znn";
    const defs = chartSvg("defs", {}, plot);
    const paths = links.map((link, i) => {
      const x0 = nodes[link.source]!.x + options.nodeWidth;
      const x1 = nodes[link.target]!.x;
      const middle = (x0 + x1) / 2;
      const { y0, y1, width: thickness } = ribbons[i]!;
      const gradient = chartSvg(
        "linearGradient",
        { id: `${id}-${i}`, gradientUnits: "userSpaceOnUse", x1: x0, x2: x1, y1: 0, y2: 0 },
        defs,
      );
      gradient.dataset.tone = "znn";
      chartSvg("stop", { class: "ct-stop-from", offset: 0 }, gradient);
      chartSvg("stop", { class: "ct-stop-to", offset: 1 }, gradient);
      const path = chartSvg(
        "path",
        {
          class: "ct-flow",
          d: `M${x0},${y0}C${middle},${y0} ${middle},${y1} ${x1},${y1}`,
          "stroke-width": Math.max(1, thickness),
        },
        plot,
      );
      path.dataset.tone = "znn";
      path.style.stroke = options.gradient ? `url(#${id}-${i})` : "var(--_mark)";
      return path;
    });
    for (const node of nodes) {
      const rect = chartSvg(
        "rect",
        {
          class: "ct-node",
          x: node.x,
          y: node.y,
          width: options.nodeWidth,
          height: node.height,
          rx: 3,
        },
        plot,
      );
      rect.dataset.tone = "znn";
      if (!options.nodeLabels) continue;
      const middle = node.column > 0 && node.column < columns;
      const last = node.column === columns;
      const value = options.valueLabels ? ` ${options.formatValue(node.raw, decimals)}` : "";
      chartLabel(
        plot,
        `${node.name}${value}`,
        middle
          ? node.x + options.nodeWidth / 2
          : last
            ? node.x - 6
            : node.x + options.nodeWidth + 6,
        middle ? node.y - 6 : node.y + node.height / 2 + 4,
        "ct-node-name",
        middle ? "middle" : last ? "end" : "start",
      );
    }
    const linkPoints: FpChartReadPoint[] = links.map((link, i) => ({
      key: `${data.nodes[link.source]} to ${data.nodes[link.target]}`,
      x: (nodes[link.source]!.x + options.nodeWidth + nodes[link.target]!.x) / 2,
      y: SANKEY_TOP + (ribbons[i]!.y0 + ribbons[i]!.y1) / 2,
      title: `${data.nodes[link.source]} to ${data.nodes[link.target]}`,
      rows: [{ text: `${options.formatValue(link.value, decimals)} ${symbol}`, tone: "znn" }],
    }));
    const nodePoints: FpChartReadPoint[] = nodes.map((node) => ({
      key: node.name,
      x: node.x + options.nodeWidth / 2,
      y: SANKEY_TOP + node.y + node.height / 2,
      title: node.name,
      rows: [{ text: `${options.formatValue(node.raw, decimals)} ${symbol} through`, tone: "znn" }],
    }));
    const entering = links.filter((link) => !links.some((other) => other.target === link.source));
    const largest = links.reduce((a, b) => (BigInt(b.value) > BigInt(a.value) ? b : a));
    const lit = (index: number): Set<number> => {
      if (index < 0) return new Set();
      const node = index - links.length;
      const pathMode = options.highlight === "path";
      if (node >= 0) {
        return new Set(
          pathMode
            ? [
                ...sankeyPathLinks(links, [node], "source"),
                ...sankeyPathLinks(links, [node], "target"),
              ]
            : links.flatMap((link, i) => (link.source === node || link.target === node ? [i] : [])),
        );
      }
      const link = links[index]!;
      return new Set(
        pathMode
          ? [
              index,
              ...sankeyPathLinks(links, [link.target], "source"),
              ...sankeyPathLinks(links, [link.source], "target"),
            ]
          : [index],
      );
    };
    const total = sumRaw(entering.map((link) => link.value));
    const entered = options.formatValue(total, decimals);
    const probe = canvas.createSVGPoint();
    let prevLit = new Set<number>();
    return {
      height,
      head: {
        rest: {
          figures: [
            {
              text: entered,
              amount: { raw: total, decimals, symbol, token: data.tokenStandard },
              tone: "znn",
            },
          ],
          moment: "Total entering",
        },
      },
      stats: [
        ["Largest flow", `${data.nodes[largest.source]} to ${data.nodes[largest.target]}`],
        ["Its amount", `${options.formatValue(largest.value, decimals)} ${symbol}`],
      ],
      summary: `${entered} ${symbol} enters. The largest flow is ${data.nodes[largest.source]} to ${data.nodes[largest.target]}.`,
      scene: {
        points: [...linkPoints, ...nodePoints],
        find(x, y) {
          const node = nodes.findIndex(
            (n) =>
              x >= n.x - 8 &&
              x <= n.x + options.nodeWidth + 8 &&
              y - SANKEY_TOP >= n.y &&
              y - SANKEY_TOP <= n.y + n.height,
          );
          if (node >= 0) return links.length + node;
          probe.x = x;
          probe.y = y - SANKEY_TOP;
          return paths.findIndex((path) => path.isPointInStroke(probe));
        },
        mark(index) {
          const next = lit(index);
          for (const i of prevLit) if (!next.has(i)) paths[i]?.removeAttribute("data-active");
          for (const i of next) if (!prevLit.has(i)) paths[i]?.setAttribute("data-active", "");
          prevLit = next;
        },
      },
    };
  },
};

/**
 * Sankey flow diagram tracing token amounts from source chains through
 * intermediate stops to destinations, with gradient ribbons, path or adjacent
 * hover highlighting and keyboard reading across links and nodes.
 *
 * @event chart-hover - Fired when the hovered or focused link or node changes. `detail.key` is its label or null.
 * @event chart-select - Fired when a link or node is clicked or activated. `detail.key` is its label.
 */
export class FpSankeyChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-sankey-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "symbol",
    "token",
    "decimals",
    "nodewidth",
    "nodepadding",
    "gradient",
    "nodelabels",
    "valuelabels",
    "highlight",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "nodes", reflect: false },
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the chart. @property */
  label: string = "Bridge and account flows";
  /** Token ticker displayed with amounts. @property */
  symbol: string = "";
  /** Token standard identifier for readout amount display. @property */
  token: string = "";
  /** Number of decimal places in raw link amounts. @property */
  decimals: number = 8;
  /** Width of each node bar in pixels. @property */
  nodewidth: number = 10;
  /** Vertical gap between nodes in pixels. @property */
  nodepadding: number = 14;
  /** Uses gradient strokes along each ribbon instead of a flat tone. @property */
  gradient: boolean = true;
  /** Shows node names beside each node bar. @property */
  nodelabels: boolean = true;
  /** Appends formatted node totals next to node names. @property */
  valuelabels: boolean = false;
  /** Emphasises the full connected path or only adjacent connections on hover. @property */
  highlight: FpSankeyHighlight = "path";
  /** Plot height in pixels. @property */
  height: number = 320;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no flow links. @property */
  empty: string = "No data yet";
  /** Ordered node labels indexed by `source` and `target`, as an array or JSON attribute. @property */
  nodes: string[] = [];
  /** Directed flow links `{ source, target, value }`, as an array or JSON attribute. @property */
  data: FpFlowLink[] = [];

  /** Custom formatter for base-unit integer strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<SankeyPayload, SankeyEngineOptions> | null = null;

  /** Key of the link or node being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** Moves the active reading to the named link or node, or clears it with null. */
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

  #payload(): SankeyPayload {
    return {
      nodes: Array.isArray(this.nodes) ? this.nodes : [],
      links: Array.isArray(this.data) ? this.data : [],
      symbol: this.symbol,
      tokenStandard: this.token,
      decimals: Number.isFinite(Number(this.decimals)) ? Number(this.decimals) : 8,
    };
  }

  #options(): Partial<SankeyEngineOptions> {
    return {
      label: this.label,
      nodeWidth: Number(this.nodewidth) || 10,
      nodePadding: Number.isFinite(Number(this.nodepadding)) ? Number(this.nodepadding) : 14,
      gradient: this.gradient,
      nodeLabels: this.nodelabels,
      valueLabels: this.valuelabels,
      highlight: this.highlight,
      height: Number(this.height) || 320,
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
    this.#handle = mountChartEngine(this, SANKEY_DEFINITION, this.#payload(), this.#options());
  }
}

FpSankeyChart.define();
