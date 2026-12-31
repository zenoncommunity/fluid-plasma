/**
 * Registers `<fp-treemap-chart>` and exports the corresponding element class.
 *
 * @module
 */

import { CHART_COMMON_DEFAULTS, mountChartEngine } from "../runtime/charts/engine.ts";
import {
  formatChartAmount,
  formatPercent,
  shareOf,
  sumRaw,
  tokenTone,
  truncateMiddle,
} from "../runtime/charts/format.ts";
import { chartHtml, chartLabel, chartSvg } from "../runtime/charts/scale.ts";
import { squarify, type ChartBounds } from "../runtime/charts/squarify.ts";
import {
  type FpChartCommonOptions,
  type FpChartDefinition,
  type FpChartHandle,
  type FpChartTone,
  type FpChartTooltip,
} from "../runtime/charts/types.ts";
import { emit } from "../runtime/events.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { FpAmount } from "./amount.ts";

FpAmount.define();

/** A treemap entry with a value or nested children. */
export interface FpTreeNode {
  /** Stable identifier for this entry. */
  key: string;
  /** Name identifying this entry. */
  name: string;
  /** Value associated with this entry. */
  value?: string;
  /** Nested entries in this branch. */
  children?: FpTreeNode[];
  /** Marks the aggregate of remaining entries. */
  other?: boolean;
}

/** How cells are grouped by color. */
export type FpTreemapColorBy = "none" | "rank" | "group";
/** Text shown inside each treemap cell. */
export type FpTreemapLabels = "name-value" | "name" | "none";

interface TreemapPayload {
  root: FpTreeNode;
  decimals: number;
  symbol: string;
  tokenStandard: string;
}

interface TreemapEngineOptions extends FpChartCommonOptions {
  sort: boolean;
  depth: 1 | 2;
  focusKey: string | null;
  gap: number;
  groupGap: number;
  groupPadding: number;
  radius: number;
  colorBy: FpTreemapColorBy;
  otherBelow: number;
  labels: FpTreemapLabels;
  truncate: number;
  height: number;
  formatValue(raw: string, decimals: number): string;
}

interface TreemapLeaf {
  node: FpTreeNode;
  box: ChartBounds;
  element: SVGGElement;
  parent: FpTreeNode;
}

const TREEMAP_PAD = 8;
const TREEMAP_HEADER = 18;
const TREEMAP_GROUP_TONES: FpChartTone[] = ["znn", "qsr", "alt1", "alt2"];

const treemapValueCache = new WeakMap<FpTreeNode, string>();

function treemapValueOf(node: FpTreeNode): string {
  if (node.value !== undefined) return node.value;
  let cached = treemapValueCache.get(node);
  if (cached === undefined) {
    cached = sumRaw((node.children ?? []).map(treemapValueOf));
    treemapValueCache.set(node, cached);
  }
  return cached;
}

function treemapChildrenOf(node: FpTreeNode, options: TreemapEngineOptions): FpTreeNode[] {
  let list = node.children ?? [];
  if (options.sort) {
    list = [...list].sort((a, b) =>
      BigInt(treemapValueOf(b)) > BigInt(treemapValueOf(a)) ? 1 : -1,
    );
  }
  if (!options.otherBelow) return list;
  const total = treemapValueOf(node);
  const small = list.filter((child) => shareOf(treemapValueOf(child), total) < options.otherBelow);
  if (small.length < 2 || small.length === list.length) return list;
  return [
    ...list.filter((child) => !small.includes(child)),
    {
      key: `${node.key}/other`,
      name: `Other (${small.length})`,
      children: small,
      other: true,
    },
  ];
}

function treemapPathTo(
  node: FpTreeNode,
  key: string,
  options: TreemapEngineOptions,
): FpTreeNode[] | null {
  if (node.key === key) return [node];
  for (const child of treemapChildrenOf(node, options)) {
    const rest = treemapPathTo(child, key, options);
    if (rest) return [node, ...rest];
  }
  return null;
}

const TREEMAP_DEFINITION: FpChartDefinition<TreemapPayload, TreemapEngineOptions> = {
  name: "Treemap",
  title: "Treemap",
  defaults: {
    ...CHART_COMMON_DEFAULTS,
    sort: true,
    depth: 2,
    focusKey: null,
    gap: 2,
    groupGap: 8,
    groupPadding: 0,
    radius: 6,
    colorBy: "rank",
    otherBelow: 0.025,
    labels: "name-value",
    truncate: 6,
    height: 280,
    formatValue: formatChartAmount,
  },
  isEmpty: (data) => BigInt(treemapValueOf(data.root)) === 0n,
  readout: true,
  toolbar(change) {
    const element = chartHtml("nav", "ct-crumbs");
    element.setAttribute("aria-label", "Treemap level");
    return {
      element,
      sync(options, data) {
        const path = (options.focusKey && treemapPathTo(data.root, options.focusKey, options)) || [
          data.root,
        ];
        element.replaceChildren();
        element.hidden = options.loading || Boolean(options.error) || path.length < 2;
        path.forEach((node, i) => {
          const button = chartHtml("button", "", element, node.name);
          button.type = "button";
          if (i === path.length - 1) button.setAttribute("aria-current", "location");
          button.addEventListener("click", () => {
            const focusKey = i === 0 ? null : node.key;
            emit(element, "chart-focus", { detail: { key: focusKey } });
            change({ focusKey });
            element.parentElement?.querySelector<HTMLElement>('[data-fp-part="plot"]')?.focus();
          });
        });
      },
    };
  },
  draw({ canvas, width, data, options, change, emit: fire }) {
    const height = width < 420 ? options.height + 40 : options.height;
    const path = (options.focusKey && treemapPathTo(data.root, options.focusKey, options)) || [
      data.root,
    ];
    const focus = path[path.length - 1]!;
    const total = treemapValueOf(focus);
    const leaves: TreemapLeaf[] = [];
    const inset = (box: ChartBounds, gap: number): ChartBounds => ({
      x: box.x,
      y: box.y,
      width: Math.max(1, box.width - gap),
      height: Math.max(1, box.height - gap),
    });
    const layout = (list: FpTreeNode[], frame: ChartBounds, gap: number): ChartBounds[] =>
      squarify(
        list.map((child) => shareOf(treemapValueOf(child), total) || 1e-6),
        { ...frame, width: frame.width + gap, height: frame.height + gap },
      ).map((box) => inset(box, gap));
    const pendingLabels: { nodes: SVGTextElement[]; maxWidth: number }[] = [];
    const cell = (
      node: FpTreeNode,
      box: ChartBounds,
      parent: FpTreeNode,
      tone: FpChartTone,
      rank: number,
    ): void => {
      const element = chartSvg("g", { class: "ct-item ct-cell" }, canvas);
      element.dataset.tone = node.other ? "neutral" : tone;
      const rect = chartSvg("rect", { class: "ct-tile", ...box }, element);
      rect.setAttribute("rx", String(Math.min(options.radius, box.width / 2, box.height / 2)));
      const mix = options.colorBy === "rank" ? Math.max(16, 52 - rank * 5) : 30;
      rect.style.setProperty("--_share", `${mix}%`);
      const name = node.name.startsWith("z1")
        ? truncateMiddle(node.name, options.truncate)
        : node.name;
      const lines: [string, string, number][] =
        options.labels === "none"
          ? []
          : [
              [name, "ct-tile-name", 18],
              ...(options.labels === "name-value"
                ? [
                    [formatPercent(shareOf(treemapValueOf(node), total)), "ct-tile-value", 34] as [
                      string,
                      string,
                      number,
                    ],
                  ]
                : []),
            ];
      const created: SVGTextElement[] = [];
      for (const [text, className, offset] of lines) {
        if (box.height < offset + 6) break;
        created.push(chartLabel(element, text, box.x + TREEMAP_PAD, box.y + offset, className));
      }
      if (created.length) {
        pendingLabels.push({ nodes: created, maxWidth: box.width - TREEMAP_PAD * 2 });
      }
      leaves.push({ node, box, element, parent });
    };
    const top = treemapChildrenOf(focus, options);
    const nested = options.depth === 2 && top.some((child) => child.children && !child.other);
    const frame = { x: 0, y: 0, width, height };
    const boxes = layout(top, frame, nested ? options.groupGap : options.gap);
    const groupTitles: { node: SVGTextElement; maxWidth: number }[] = [];
    top.forEach((child, i) => {
      const box = boxes[i]!;
      const tone =
        options.colorBy === "group"
          ? TREEMAP_GROUP_TONES[i % TREEMAP_GROUP_TONES.length]!
          : tokenTone(data.tokenStandard);
      if (!nested || !child.children || child.other) {
        cell(child, box, focus, tone, i);
        return;
      }
      const pad = options.groupPadding;
      const header = box.height > TREEMAP_HEADER * 2 ? TREEMAP_HEADER : 0;
      if (header) {
        const title = chartLabel(canvas, child.name, box.x + pad + 2, box.y + 12, "ct-tile-name");
        groupTitles.push({ node: title, maxWidth: box.width - 4 });
      }
      const inner = {
        x: box.x + pad,
        y: box.y + header + pad,
        width: Math.max(1, box.width - pad * 2),
        height: Math.max(1, box.height - header - pad * 2),
      };
      const list = treemapChildrenOf(child, options);
      layout(list, inner, options.gap).forEach((part, j) => cell(list[j]!, part, child, tone, j));
    });
    const titleWidths = groupTitles.map(({ node }) => node.getComputedTextLength());
    const labelWidths = pendingLabels.map(({ nodes }) =>
      nodes.map((node) => node.getComputedTextLength()),
    );
    for (let i = 0; i < groupTitles.length; i++) {
      if (titleWidths[i]! > groupTitles[i]!.maxWidth) groupTitles[i]!.node.remove();
    }
    for (let i = 0; i < pendingLabels.length; i++) {
      const { nodes, maxWidth } = pendingLabels[i]!;
      const widths = labelWidths[i]!;
      let overflowed = false;
      for (let j = 0; j < nodes.length; j++) {
        if (overflowed || widths[j]! > maxWidth) {
          nodes[j]!.remove();
          overflowed = true;
        }
      }
    }
    const go = (focusKey: string | null): void => {
      fire("chart-focus", focusKey);
      change({ focusKey });
    };
    let prevActive = -1;
    const largest = [...top].sort((a, b) =>
      BigInt(treemapValueOf(b)) > BigInt(treemapValueOf(a)) ? 1 : -1,
    )[0]!;
    return {
      height,
      head: {
        rest: {
          figures: [
            {
              text: options.formatValue(total, data.decimals),
              amount: {
                raw: total,
                decimals: data.decimals,
                symbol: data.symbol,
                token: data.tokenStandard,
              },
            },
          ],
          moment: focus.name,
        },
      },
      stats: [
        [nested ? "Groups" : "Entries", String(top.length)],
        ["Largest share", formatPercent(shareOf(treemapValueOf(largest), total))],
      ],
      summary: `${focus.name}: ${options.formatValue(total, data.decimals)} ${data.symbol} across ${top.length} entries. ${largest.name} is the largest at ${formatPercent(shareOf(treemapValueOf(largest), total))}.`,
      scene: {
        points: leaves.map(({ node, box, parent }) => ({
          key: node.key,
          x: box.x + box.width / 2,
          y: box.y + box.height / 2,
          title: node.name.startsWith("z1")
            ? truncateMiddle(node.name, options.truncate)
            : node.name,
          rows: [
            {
              text: `${options.formatValue(treemapValueOf(node), data.decimals)} ${data.symbol}`,
              tone: node.other ? "neutral" : tokenTone(data.tokenStandard),
            },
            {
              text: `${formatPercent(shareOf(treemapValueOf(node), total))} of ${focus.name.toLowerCase()}`,
            },
            ...(parent === focus ? [] : [{ text: parent.name }]),
            ...(node.children ? [{ text: "Press Enter to open" }] : []),
          ],
        })),
        find: (x, y) =>
          leaves.findIndex(
            ({ box }) =>
              x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height,
          ),
        mark: (index) => {
          if (prevActive === index) return;
          if (prevActive >= 0) leaves[prevActive]?.element.removeAttribute("data-active");
          if (index >= 0) leaves[index]?.element.setAttribute("data-active", "");
          prevActive = index;
        },
        choose(index) {
          const { node, parent } = leaves[index]!;
          if (node.children) go(node.key);
          else if (parent !== focus) go(parent.key);
          else return false;
          return true;
        },
        back() {
          if (path.length < 2) return false;
          go(path.length === 2 ? null : path[path.length - 2]!.key);
          return true;
        },
      },
    };
  },
};

/**
 * Squarified hierarchical treemap supporting one or two simultaneous levels,
 * drill-down navigation with breadcrumbs, an automatic Other bucket for small
 * siblings and address middle-truncation.
 *
 * @event chart-hover - Fired when the hovered or focused tile changes. `detail.key` is the node key or null.
 * @event chart-select - Fired when a leaf tile is clicked or activated. `detail.key` is the node key.
 * @event chart-focus - Fired when drilling into or out of a group. `detail.key` is the focused node key or null for root.
 */
export class FpTreemapChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-treemap-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "symbol",
    "token",
    "decimals",
    "sort",
    "depth",
    "focused",
    "gap",
    "groupgap",
    "grouppadding",
    "radius",
    "colorby",
    "otherbelow",
    "labels",
    "truncate",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the chart. @property */
  label: string = "Treemap";
  /** Token ticker shown with amounts. @property */
  symbol: string = "";
  /** Token standard identifier for colour tone and amount display. @property */
  token: string = "";
  /** Number of decimal places in raw integer values. @property */
  decimals: number = 8;
  /** Places larger siblings before smaller ones. @property */
  sort: boolean = true;
  /** Number of hierarchy levels shown together: `1` or `2`. @property */
  depth: 1 | 2 = 2;
  /** Key of the currently focused group node, or empty for root. @property */
  focused: string = "";
  /** Space in pixels between sibling tiles. @property */
  gap: number = 2;
  /** Space in pixels between top-level groups. @property */
  groupgap: number = 8;
  /** Inset padding in pixels inside each group. @property */
  grouppadding: number = 0;
  /** Corner radius in pixels for tiles. @property */
  radius: number = 6;
  /** How tiles are shaded: by rank, by group or one uniform tone. @property */
  colorby: FpTreemapColorBy = "rank";
  /** Minimum fraction below which small siblings fold into an Other group; zero disables folding. @property */
  otherbelow: number = 0.025;
  /** Which labels are drawn inside tiles that fit them. @property */
  labels: FpTreemapLabels = "name-value";
  /** Characters kept at each end of `z1…` addresses; zero keeps the full address. @property */
  truncate: number = 6;
  /** Plot height in pixels. @property */
  height: number = 280;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when total value is zero. @property */
  empty: string = "No data yet";
  /** Root `FpTreeNode` or array of child `FpTreeNode` entries, as a property or JSON attribute. @property */
  data: FpTreeNode | FpTreeNode[] | null = null;

  /** Custom value formatter for base-unit integer strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<TreemapPayload, TreemapEngineOptions> | null = null;
  #syncing = false;

  /** Key of the tile being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** Moves the active reading to the tile with the given key, or clears it with null. */
  hover(key: string | null): void {
    this.#handle?.hover(key);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.addEventListener("chart-focus", this.#onFocus);
    super.connectedCallback();
    this.#mount();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("chart-focus", this.#onFocus);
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

  #payload(): TreemapPayload {
    const emptyRoot: FpTreeNode = {
      key: "root",
      name: this.label || "All",
      value: "0",
      children: [],
    };
    let root = emptyRoot;
    if (Array.isArray(this.data)) {
      root = { key: "root", name: this.label || "All", children: this.data };
    } else if (this.data && typeof this.data === "object") {
      root = this.data;
    }
    return {
      root,
      symbol: this.symbol,
      tokenStandard: this.token,
      decimals: Number.isFinite(Number(this.decimals)) ? Number(this.decimals) : 8,
    };
  }

  #options(): Partial<TreemapEngineOptions> {
    return {
      label: this.label,
      sort: this.sort,
      depth: Number(this.depth) === 1 ? 1 : 2,
      focusKey: this.focused || null,
      gap: Number.isFinite(Number(this.gap)) ? Number(this.gap) : 2,
      groupGap: Number.isFinite(Number(this.groupgap)) ? Number(this.groupgap) : 8,
      groupPadding: Number.isFinite(Number(this.grouppadding)) ? Number(this.grouppadding) : 0,
      radius: Number.isFinite(Number(this.radius)) ? Number(this.radius) : 6,
      colorBy: this.colorby,
      otherBelow: Number.isFinite(Number(this.otherbelow)) ? Number(this.otherbelow) : 0.025,
      labels: this.labels,
      truncate: Number.isFinite(Number(this.truncate)) ? Number(this.truncate) : 6,
      height: Number(this.height) || 280,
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
    this.#handle = mountChartEngine(this, TREEMAP_DEFINITION, this.#payload(), this.#options());
  }

  #onFocus = (event: Event): void => {
    const detail = (event as CustomEvent<{ key?: string | null }>).detail;
    this.#syncing = true;
    this.focused = detail?.key ?? "";
    this.#syncing = false;
  };
}

FpTreemapChart.define();
