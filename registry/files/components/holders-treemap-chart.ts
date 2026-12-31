/**
 * Registers `<fp-holders-treemap-chart>` and exports the corresponding element class.
 *
 * @module
 */

import { formatChartAmount, formatPercent, shareOf, sumRaw } from "../runtime/charts/format.ts";
import { chartHtml } from "../runtime/charts/scale.ts";
import { squarify } from "../runtime/charts/squarify.ts";
import { type FpChartTooltip } from "../runtime/charts/types.ts";
import { emit } from "../runtime/events.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";

/** Address and token balance represented by one treemap cell. */
export interface FpHolder {
  /** Zenon address of the holder. */
  address: string;
  /** Token balance in base units. */
  balance: string;
}

/** A group of individual holders or an aggregate balance and count. */
export type FpHolderGroup = {
  /** Stable identifier for this entry. */
  key: string;
  /** Name identifying this entry. */
  name: string;
} & (
  | {
      /** Individual holders in this group. */
      holders: FpHolder[];
    }
  | {
      /** Token balance in base units. */
      balance: string;
      /** Number of items represented by this entry. */
      count: number;
    }
);

interface HoldersCell {
  key: string;
  address: string | null;
  balance: string;
  text: string;
  title: string;
}

const HOLDERS_COUNT_FORMAT = new Intl.NumberFormat("en-US");
const HOLDERS_CHAR_WIDTH = 6.7;
const HOLDERS_LABEL_PAD = 12;
const HOLDERS_LABEL_HEIGHT = 22;
const HOLDERS_BUBBLE_GAP = 8;
const HOLDERS_STACKED_REM = 22;

let holdersSerial = 0;

function holdersGroupBalance(group: FpHolderGroup): string {
  return "holders" in group ? sumRaw(group.holders.map((holder) => holder.balance)) : group.balance;
}

function holdersCellsOf(group: FpHolderGroup, total: string, foldAfter: number): HoldersCell[] {
  const share = (balance: string): string => formatPercent(shareOf(balance, total));
  if (!("holders" in group)) {
    return [
      {
        key: group.key,
        address: null,
        balance: group.balance,
        text: `${HOLDERS_COUNT_FORMAT.format(group.count)} holders`,
        title: `${group.name}, ${HOLDERS_COUNT_FORMAT.format(group.count)} holders`,
      },
    ];
  }
  const sorted = [...group.holders].sort((a, b) =>
    BigInt(b.balance) > BigInt(a.balance) ? 1 : -1,
  );
  const folded = foldAfter > 0 && sorted.length > foldAfter + 1 ? sorted.slice(foldAfter) : [];
  const cells = sorted.slice(0, sorted.length - folded.length).map((holder): HoldersCell => ({
    key: holder.address,
    address: holder.address,
    balance: holder.balance,
    text: share(holder.balance),
    title: holder.address,
  }));
  if (folded.length) {
    cells.push({
      key: `${group.key}-more`,
      address: null,
      balance: sumRaw(folded.map((holder) => holder.balance)),
      text: `${folded.length} more`,
      title: `${folded.length} more in ${group.name}`,
    });
  }
  return cells;
}

/**
 * Three-column squarified token holder treemap grouped by rank, with clickable
 * holder links, roving tabindex inside each group, hover/focus tooltip and
 * stacked narrow-screen layout.
 *
 * @event chart-hover - Fired when a holder cell is hovered or focused. `detail.key` is the cell key or null.
 * @event chart-select - Fired when a holder link is activated. `detail.key` is the account address.
 */
export class FpHoldersTreemapChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-holders-treemap-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "symbol",
    "decimals",
    "fold",
    "gap",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Accessible name of the figure; defaults to `Who holds <symbol>`. @property */
  label: string = "";
  /** Token ticker shown with amounts. @property */
  symbol: string = "ZNN";
  /** Number of decimal places in raw balance strings. @property */
  decimals: number = 8;
  /** Number of individual holders kept per group before folding remaining holders; zero shows all. @property */
  fold: number = 0;
  /** Space in pixels between cells. @property */
  gap: number = 2;
  /** Treemap height in pixels on wide viewports. @property */
  height: number = 180;
  /** Enables pointer and keyboard tooltips and selection. @property */
  interactive: boolean = true;
  /** Shows the loading message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when total balance is zero. @property */
  empty: string = "No data yet";
  /** Ranked holder groups, as an array or JSON attribute. @property */
  data: FpHolderGroup[] = [];

  /** Builds the link `href` for an individual holder address. */
  accountHref: (address: string) => string = (address) => `#account-${address}`;
  /** Custom formatter for base-unit integer strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #id = `fp-hm-${++holdersSerial}`;
  #abort: AbortController | null = null;
  #resize: ResizeObserver | null = null;
  #frame = 0;
  #map: HTMLElement | null = null;
  #summary: HTMLElement | null = null;
  #bubble: HTMLElement | null = null;
  #total = "0";
  #cells = new Map<string, HoldersCell>();
  #nodes = new Map<string, HTMLElement>();
  #bodies: { element: HTMLElement; cells: HoldersCell[] }[] = [];
  #active: HTMLElement | null = null;
  #armed: HTMLElement | null = null;
  #pointer = "";

  /** Key of the hovered or focused cell, or null. */
  get activeKey(): string | null {
    return this.#active?.dataset.key ?? null;
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#init();
    this.#render();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#dispose();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.isConnected) return;
    if (!this.#map) this.#init();
    this.#render();
  }

  #groups(): FpHolderGroup[] {
    return Array.isArray(this.data) ? this.data : [];
  }

  #amount(balance: string): string {
    const decimals = Number.isFinite(Number(this.decimals)) ? Number(this.decimals) : 8;
    return `${this.formatValue(balance, decimals)} ${this.symbol}`;
  }

  #tooltipFor(cell: HoldersCell): FpChartTooltip {
    const tip: FpChartTooltip = {
      title: cell.title,
      rows: [
        { text: this.#amount(cell.balance) },
        { text: `${formatPercent(shareOf(cell.balance, this.#total))} of supply` },
      ],
    };
    return this.tooltip?.(cell.key, tip) ?? tip;
  }

  #hide(): void {
    this.#bubble?.remove();
    this.#map?.removeAttribute("data-reading");
    if (!this.#active) return;
    this.#active.removeAttribute("data-active");
    this.#active = null;
    emit(this, "chart-hover", { detail: { key: null } });
  }

  #place(node: HTMLElement): void {
    if (!this.#map || !this.#bubble) return;
    const outer = this.#map.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const width = this.#bubble.offsetWidth;
    const height = this.#bubble.offsetHeight;
    const centre = box.left - outer.left + (box.width - width) / 2;
    const above = box.top - outer.top - height - HOLDERS_BUBBLE_GAP;
    const fits = box.top - height - HOLDERS_BUBBLE_GAP > 0;
    this.#bubble.style.insetInlineStart = `${Math.max(0, Math.min(outer.width - width, centre))}px`;
    this.#bubble.style.insetBlockStart = `${fits ? above : box.bottom - outer.top + HOLDERS_BUBBLE_GAP}px`;
  }

  #show(node: HTMLElement): void {
    if (!this.#map || !this.#bubble) return;
    const cell = this.#cells.get(node.dataset.key ?? "");
    if (!cell) return;
    const changed = this.#active !== node;
    this.#active?.removeAttribute("data-active");
    this.#active = node;
    node.setAttribute("data-active", "");
    this.#map.setAttribute("data-reading", "");
    const tip = this.#tooltipFor(cell);
    this.#bubble.replaceChildren();
    chartHtml("span", "ct-moment", this.#bubble, tip.title);
    for (const row of tip.rows) chartHtml("span", "ct-value", this.#bubble, row.text);
    this.#map.append(this.#bubble);
    this.#place(node);
    if (changed) emit(this, "chart-hover", { detail: { key: cell.key } });
  }

  #cellNode(cell: HoldersCell): HTMLElement {
    const tag = cell.address === null ? "div" : "a";
    let node = this.#nodes.get(cell.key);
    if (!node || node.localName !== tag) {
      node = chartHtml(tag, "hm-cell");
      node.dataset.key = cell.key;
      node.tabIndex = -1;
      chartHtml("span", "hm-label", node).setAttribute("aria-hidden", "true");
    }
    if (cell.address === null) node.setAttribute("role", "img");
    else {
      node.setAttribute("href", this.accountHref(cell.address));
      node.dataset.address = cell.address;
    }
    const tip = this.#tooltipFor(cell);
    node.setAttribute("aria-label", [tip.title, ...tip.rows.map((row) => row.text)].join(", "));
    return node;
  }

  #layout = (): void => {
    const gap = Number.isFinite(Number(this.gap)) ? Number(this.gap) : 2;
    for (const body of this.#bodies) {
      const width = body.element.clientWidth;
      const height = body.element.clientHeight;
      if (!width || !height) continue;
      const boxes = squarify(
        body.cells.map((cell) => shareOf(cell.balance, this.#total) || 1e-6),
        { x: 0, y: 0, width: width + gap, height: height + gap },
      );
      body.cells.forEach((cell, i) => {
        const node = this.#nodes.get(cell.key)!;
        const box = boxes[i]!;
        const inner = {
          width: Math.max(1, box.width - gap),
          height: Math.max(1, box.height - gap),
        };
        Object.assign(node.style, {
          insetInlineStart: `${box.x}px`,
          insetBlockStart: `${box.y}px`,
          inlineSize: `${inner.width}px`,
          blockSize: `${inner.height}px`,
        });
        const text =
          cell.address === null &&
          inner.width < cell.text.length * HOLDERS_CHAR_WIDTH + HOLDERS_LABEL_PAD
            ? cell.text.split(" ")[0]!
            : cell.text;
        const fits =
          inner.width >= text.length * HOLDERS_CHAR_WIDTH + HOLDERS_LABEL_PAD &&
          inner.height >= HOLDERS_LABEL_HEIGHT;
        node.firstElementChild!.textContent = fits ? text : "";
      });
    }
    if (this.#active) this.#place(this.#active);
  };

  #init(): void {
    if (this.#map) return;
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    this.setAttribute("role", "figure");
    this.#map = chartHtml("div", "hm-map", this);
    this.#map.setAttribute("data-fp-part", "plot");
    this.#summary = chartHtml("p", "ct-summary", this);
    this.#summary.setAttribute("data-fp-part", "summary");
    this.#bubble = chartHtml("div", "ct-bubble hm-bubble");
    this.#bubble.setAttribute("data-fp-part", "bubble");
    this.#bubble.setAttribute("aria-hidden", "true");

    const cellFrom = (event: Event): HTMLElement | null =>
      this.interactive ? (event.target as Element).closest<HTMLElement>(".hm-cell") : null;

    this.#map.addEventListener(
      "pointerdown",
      (event) => {
        this.#pointer = event.pointerType;
      },
      { signal },
    );
    this.#map.addEventListener(
      "pointerover",
      (event) => {
        const node = cellFrom(event);
        if (node && event.pointerType !== "touch") this.#show(node);
      },
      { signal },
    );
    this.#map.addEventListener(
      "pointerleave",
      (event) => {
        if (event.pointerType === "touch") return;
        const focused = this.#map?.querySelector<HTMLElement>(".hm-cell:focus-visible");
        if (focused) this.#show(focused);
        else this.#hide();
      },
      { signal },
    );
    this.#map.addEventListener(
      "focusin",
      (event) => {
        const node = cellFrom(event);
        if (node) this.#show(node);
      },
      { signal },
    );
    this.#map.addEventListener(
      "focusout",
      (event) => {
        if (this.#map?.contains(event.relatedTarget as Node | null)) return;
        this.#armed = null;
        this.#hide();
      },
      { signal },
    );
    this.#map.addEventListener(
      "click",
      (event) => {
        const node = cellFrom(event);
        const touched = this.#pointer === "touch";
        this.#pointer = "";
        if (!node) return;
        if (touched && this.#armed !== node) {
          event.preventDefault();
          this.#armed = node;
          this.#show(node);
          return;
        }
        if (node.dataset.address) {
          emit(this, "chart-select", { detail: { key: node.dataset.address } });
        }
      },
      { signal },
    );
    this.#map.addEventListener(
      "keydown",
      (event) => {
        const node = cellFrom(event);
        if (!node) return;
        if (event.key === "Escape") {
          this.#hide();
          return;
        }
        const list = [...node.parentElement!.children] as HTMLElement[];
        const from = list.indexOf(node);
        const to = {
          ArrowLeft: from - 1,
          ArrowUp: from - 1,
          ArrowRight: from + 1,
          ArrowDown: from + 1,
          Home: 0,
          End: list.length - 1,
        }[event.key];
        if (to === undefined) return;
        event.preventDefault();
        const next = list[Math.max(0, Math.min(list.length - 1, to))]!;
        node.tabIndex = -1;
        next.tabIndex = 0;
        next.focus();
      },
      { signal },
    );

    this.#resize = new ResizeObserver(() => {
      cancelAnimationFrame(this.#frame);
      this.#frame = requestAnimationFrame(this.#layout);
    });
    this.#resize.observe(this.#map);
  }

  #render(): void {
    if (!this.#map || !this.#summary || !this.#bubble) return;
    const groups = this.#groups();
    const focused = this.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.key
      : undefined;
    const shown = this.#active?.dataset.key;
    this.#active = null;
    this.#armed = null;
    this.#bubble.remove();
    this.#map.removeAttribute("data-reading");
    this.#total = sumRaw(groups.map(holdersGroupBalance));
    const state = this.loading
      ? "loading"
      : this.error
        ? "error"
        : BigInt(this.#total) === 0n
          ? "empty"
          : "ready";
    this.setState(state);
    this.setAttribute("aria-label", this.label || `Who holds ${this.symbol}`);
    if (state === "loading") this.setAttribute("aria-busy", "true");
    else this.removeAttribute("aria-busy");
    this.#map.replaceChildren();
    this.#bodies = [];
    this.#cells = new Map();
    const next = new Map<string, HTMLElement>();
    const height = Number(this.height) || 180;

    if (state !== "ready") {
      const text =
        state === "loading"
          ? "Loading"
          : state === "error"
            ? this.error
            : this.empty || "No data yet";
      const notice = chartHtml("p", "hm-notice", this.#map, text);
      notice.setAttribute("data-fp-part", "notice");
      notice.setAttribute("role", state === "error" ? "alert" : "status");
      notice.style.blockSize = `${height}px`;
      this.#summary.textContent = "";
      this.#nodes = next;
      return;
    }

    const fold = Number.isFinite(Number(this.fold)) ? Number(this.fold) : 0;
    const spoken: string[] = [];
    const columns: string[] = [];
    groups.forEach((group, i) => {
      const balance = holdersGroupBalance(group);
      const share = shareOf(balance, this.#total);
      const list = holdersCellsOf(group, this.#total, fold);
      const section = chartHtml("div", "hm-group", this.#map!);
      section.setAttribute("role", "group");
      section.dataset.rank = String(i);
      const head = chartHtml("div", "hm-head", section);
      head.id = `${this.#id}-group-${group.key}`;
      section.setAttribute("aria-labelledby", head.id);
      chartHtml("span", "hm-name", head, group.name);
      const figures = chartHtml("span", "hm-figures", head);
      chartHtml("span", "", figures, this.#amount(balance));
      chartHtml("span", "", figures, formatPercent(share));
      const body = chartHtml("div", "hm-body", section);
      body.style.setProperty("--_stacked", `${Math.max(5, share * HOLDERS_STACKED_REM)}rem`);
      list.forEach((cell) => {
        this.#cells.set(cell.key, cell);
        const node = this.#cellNode(cell);
        next.set(cell.key, node);
        body.append(node);
        if (cell.address === null && "holders" in group) node.dataset.fold = "";
        else delete node.dataset.fold;
      });
      const entry = list.find((cell) => cell.key === focused) ?? list[0];
      for (const cell of list) next.get(cell.key)!.tabIndex = cell === entry ? 0 : -1;
      this.#bodies.push({ element: body, cells: list });
      columns.push(`minmax(7.5rem, ${Math.max(share, 0.001) * 100}fr)`);
      spoken.push(`${group.name} hold ${this.#amount(balance)}, ${formatPercent(share)}.`);
    });
    this.#nodes = next;
    this.#map.style.setProperty("--_columns", columns.join(" "));
    this.#map.style.setProperty("--_height", `${height}px`);
    this.#summary.textContent = spoken.join(" ");
    this.#layout();
    if (focused) this.#nodes.get(focused)?.focus();
    else if (shown && this.#nodes.has(shown)) this.#show(this.#nodes.get(shown)!);
  }

  #dispose(): void {
    this.#abort?.abort();
    this.#abort = null;
    this.#resize?.disconnect();
    this.#resize = null;
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#map = null;
    this.#summary = null;
    this.#bubble = null;
    this.#active = null;
    this.#armed = null;
    this.#cells.clear();
    this.#nodes.clear();
    this.#bodies = [];
    this.replaceChildren();
  }
}

FpHoldersTreemapChart.define();
