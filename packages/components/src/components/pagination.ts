/**
 * Registers `<fp-page-button>` and `<fp-pagination>` and exports the corresponding element classes.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretLeft } from "@znn/fp-icons/icons/caret-left.ts";
import { iconCaretRight } from "@znn/fp-icons/icons/caret-right.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { mountLiquidMarker, type LiquidMarkerHandle } from "../runtime/motion/liquid-marker.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconCaretLeft, iconCaretRight]);

FpSpinner.define();

const PAGER_SLOTS = 5;
const PAGER_MARKS = {
  pages: { radius: 16, span: 56 },
  dots: { radius: 4, span: 24 },
};
const SELECTED = 'fp-page-button[selected] button, [data-fp-part="dot"][aria-checked="true"]';

/**
 * One round control of an `fp-pagination`: a page number, or the previous or
 * next arrow drawn with `<fp-icon>`.
 *
 * Anatomy from `06.03 Page button` in `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the button is activated.
 */
export class FpPageButton extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-page-button";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["content", "page", "label", "selected", "disabled"];

  /** What the button shows. @property */
  content: "number" | "previous" | "next" = "number";
  /** Page number shown and reported. @property */
  page: number = 1;
  /** Accessible name. Defaults to the action. @property */
  label: string = "";
  /** Marks the current page. @property */
  selected: boolean = false;
  /** Prevents activation. @property */
  disabled: boolean = false;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #build(): void {
    if (!this.isConnected) return;
    const button = ensurePart(this, "button", "control");
    button.type = "button";
    button.disabled = this.disabled;
    const names = { number: `Page ${this.page}`, previous: "Previous page", next: "Next page" };
    setAttr(button, "aria-label", this.label || names[this.content] || names.number);
    setAttr(button, "aria-current", this.selected ? "page" : null);
    if (this.content === "number") {
      removePart(button, "glyph");
      setText(ensurePart(button, "span", "number"), String(this.page));
      return;
    }
    removePart(button, "number");
    ensureGlyph(button, "glyph", this.content === "previous" ? "caret-left" : "caret-right");
  }
}

FpPageButton.define();

/**
 * Previous and next controls around one of four indicators: page numbers, a row
 * count, a page count, or dots. Leave `total` at -1 when the count is unknown and
 * set `end` on the last page. The dots are a radio group: arrow keys, Home and
 * End choose a page.
 *
 * Anatomy from `06.04 Pagination` in `design/fluid-plasma.figcraft`.
 *
 * @event page-change - Cancelable. `detail.page` is the requested page.
 */
export class FpPagination extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-pagination";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "page",
    "size",
    "total",
    "variant",
    "controls",
    "label",
    "loading",
    "end",
  ];

  /** Current page, from 1. @property */
  page: number = 1;
  /** Rows per page. @property */
  size: number = 10;
  /** Total rows. 0 is empty and -1 is unknown. @property */
  total: number = -1;
  /** What sits between the arrows. @property */
  variant: "pages" | "count" | "compact" | "dots" = "pages";
  /** `simple` swaps the page numbers for the row count. @property */
  controls: "full" | "simple" = "full";
  /** Accessible name of the navigation. @property */
  label: string = "Pagination";
  /** Holds every control while a page loads. @property */
  loading: boolean = false;
  /** Marks the last page when the total is unknown. @property */
  end: boolean = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.#resize = new ResizeObserver(() => this.#queueMark());
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.#resize?.disconnect();
    this.#resize = null;
    this.#observingResize = false;
    cancelAnimationFrame(this.#frame);
    this.#dropMarker();
  }

  #marker: LiquidMarkerHandle | null = null;
  #resize: ResizeObserver | null = null;
  #observingResize = false;
  #frame = 0;
  #marked = 0;
  #radius = 0;
  #place = "";

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
    this.#queueMark();
  }

  #queueMark(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = requestAnimationFrame(() => this.#mark());
  }

  #dropMarker(): void {
    this.#marker?.dispose();
    this.#marker = null;
    this.#marked = 0;
    this.#place = "";
    this.removeAttribute("data-liquid");
  }

  /** Centre of a page control, measured inside this element. */
  #spot(control: Element): { x: number; y: number } {
    const box = control.getBoundingClientRect();
    const own = this.getBoundingClientRect();
    return { x: box.left - own.left + box.width / 2, y: box.top - own.top + box.height / 2 };
  }

  #mark(): void {
    const control = this.querySelector(SELECTED);
    if (!control?.getClientRects().length) return this.#dropMarker();
    const dot = control.getAttribute("data-fp-part") === "dot";
    const shape = PAGER_MARKS[dot ? "dots" : "pages"];
    if (this.#radius !== shape.radius) this.#dropMarker();
    this.#radius = shape.radius;
    const { x, y } = this.#spot(control);
    const place = `${x} ${y}`;
    const previous = this.#marked;
    if (previous === this.page && place === this.#place) return;
    this.#marker ??= mountLiquidMarker(this, shape);
    this.toggleAttribute("data-liquid", true);
    this.#marked = this.page;
    this.#place = place;
    if (!previous || previous === this.page) return this.#marker.jump(x, x, y);
    const old = this.querySelector(
      dot ? `[data-page="${previous}"]` : `fp-page-button[page="${previous}"] button`,
    );
    let from = old ? this.#spot(old).x : this.#marker.left;
    if (Math.abs(from - x) < 8) from = x - Math.sign(this.page - previous) * 40;
    this.#marker.jump(from, from, y);
    this.#marker.move(x, x, y);
  }

  /** Number of pages, or 0 when empty or unknown. */
  get pages(): number {
    return this.total > 0 ? Math.ceil(this.total / Math.max(1, this.size)) : 0;
  }

  #shown(): FpPagination["variant"] {
    if (this.variant === "count" || this.variant === "compact" || this.variant === "dots") {
      return this.variant;
    }
    return this.controls === "simple" ? "count" : "pages";
  }

  #range(first: number, last: number, total: number): string {
    return total < 0 ? `${first} to ${last}` : `${first} to ${last} of ${total}`;
  }

  #summary(): { text: string; widest: string } {
    if (this.total === 0) return { text: "No results", widest: "" };
    const pages = this.pages;
    if (this.#shown() === "compact") {
      return pages
        ? { text: `Page ${this.page} of ${pages}`, widest: `Page ${pages} of ${pages}` }
        : { text: `Page ${this.page}`, widest: "" };
    }
    const size = Math.max(1, this.size);
    const first = (this.page - 1) * size + 1;
    const last = this.page * size;
    if (this.total < 0) return { text: this.#range(first, last, -1), widest: "" };
    return {
      text: this.#range(first, Math.min(last, this.total), this.total),
      widest: this.#range(this.total, this.total, this.total),
    };
  }

  #numbers(): number[] {
    const pages = this.pages;
    const run = (from: number, length: number) =>
      Array.from({ length }, (_, index) => from + index);
    if (pages <= PAGER_SLOTS) return run(1, pages);
    if (this.page <= 2) return [1, 2, 3, pages];
    if (this.page >= pages - 1) return [1, ...run(pages - 2, 3)];
    return [1, this.page, pages];
  }

  #keys(): string[] {
    const shown = this.#shown();
    if (!this.pages || shown === "count" || shown === "compact") {
      return ["previous", "summary", "next"];
    }
    if (shown === "dots") return ["previous", "dots", "next"];
    const keys = ["previous"];
    let before = 0;
    for (const page of this.#numbers()) {
      if (page - before > 1) keys.push(`gap-${page}`);
      keys.push(String(page));
      before = page;
    }
    keys.push("next");
    return keys;
  }

  #part(key: string): string {
    if (key.startsWith("gap")) return "gap";
    return key === "summary" || key === "dots" ? key : "item";
  }

  #create(key: string): HTMLElement {
    if (key.startsWith("gap")) {
      const gap = document.createElement("span");
      gap.textContent = "…";
      gap.setAttribute("aria-hidden", "true");
      return gap;
    }
    if (key === "summary") return document.createElement("span");
    if (key === "dots") {
      const group = document.createElement("div");
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-label", "Pages");
      return group;
    }
    const button = document.createElement("fp-page-button");
    button.setAttribute("content", /^\d+$/.test(key) ? "number" : key);
    if (/^\d+$/.test(key)) button.setAttribute("page", key);
    return button;
  }

  #fillSummary(node: HTMLElement): void {
    const { text, widest } = this.#summary();
    setText(ensurePart(node, "span", "text"), text);
    setAttr(node, "data-widest", widest || null);
    const spinner = node.querySelector("fp-spinner");
    if (!this.loading) spinner?.remove();
    else if (!spinner) {
      const next = document.createElement("fp-spinner");
      next.setAttribute("size", "s");
      next.setAttribute("tone", "current");
      node.append(next);
    }
  }

  #fillDots(group: HTMLElement): void {
    const pages = this.pages;
    while (group.children.length > pages) group.lastElementChild!.remove();
    while (group.children.length < pages) {
      const page = group.children.length + 1;
      const dot = document.createElement("button");
      dot.type = "button";
      dot.setAttribute("data-fp-part", "dot");
      dot.setAttribute("role", "radio");
      dot.setAttribute("data-page", String(page));
      dot.setAttribute("aria-label", `Page ${page}`);
      group.append(dot);
    }
    const stop = this.page >= 1 && this.page <= pages ? this.page : 1;
    [...group.children].forEach((dot, index) => {
      setAttr(dot, "aria-checked", String(index + 1 === this.page));
      setAttr(dot, "tabindex", index + 1 === stop ? "0" : "-1");
      setAttr(dot, "aria-disabled", this.loading ? "true" : null);
    });
  }

  #build(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", "navigation");
    setAttr(this, "aria-label", this.label);
    setAttr(this, "aria-busy", this.loading ? "true" : null);
    const list = ensurePart(this, "div", "controls");
    setAttr(ensurePart(this, "span", "status"), "role", "status");
    const shown = this.#shown();
    const needsMarker = this.pages > 0 && (shown === "pages" || shown === "dots");
    if (needsMarker && !this.#observingResize && this.#resize) {
      this.#resize.observe(this);
      this.#resize.observe(list);
      this.#observingResize = true;
    } else if (!needsMarker && this.#observingResize) {
      this.#resize?.disconnect();
      this.#observingResize = false;
    }
    const digits = String(this.pages).length;
    this.style.setProperty("--_digits", String(digits));
    const active = document.activeElement as HTMLElement | null;
    const held = active && list.contains(active) ? active : null;
    const current = new Map(
      [...list.children].map((node) => [node.getAttribute("data-key") ?? "", node as HTMLElement]),
    );
    const nodes = this.#keys().map((key) => {
      const node = current.get(key) ?? this.#create(key);
      node.setAttribute("data-key", key);
      node.setAttribute("data-fp-part", this.#part(key));
      return node;
    });
    const same =
      nodes.length === list.children.length &&
      nodes.every((node, index) => list.children[index] === node);
    if (!same) list.replaceChildren(...nodes);
    const last = this.total < 0 ? this.end : this.page >= this.pages;
    for (const node of nodes) {
      const key = node.getAttribute("data-key")!;
      if (key === "summary") this.#fillSummary(node);
      if (key === "dots") this.#fillDots(node);
      if (node.localName !== "fp-page-button") continue;
      const off =
        this.loading ||
        this.total === 0 ||
        (key === "previous" && this.page <= 1) ||
        (key === "next" && last);
      node.toggleAttribute("disabled", off);
      node.toggleAttribute("selected", key === String(this.page));
    }
    if (held) this.#refocus(list, held);
  }

  #refocus(list: HTMLElement, held: HTMLElement): void {
    const gone = !held.isConnected;
    if (!gone && !held.closest("fp-page-button")?.hasAttribute("disabled")) {
      held.focus();
      return;
    }
    queueMicrotask(() => {
      const next =
        list.querySelector<HTMLButtonElement>(SELECTED) ??
        list.querySelector<HTMLButtonElement>("fp-page-button:not([disabled]) button");
      next?.focus();
    });
  }

  /** Requests a page, clamped to the range. */
  go(page: number): void {
    const max = this.pages || Number.POSITIVE_INFINITY;
    const next = Math.min(Math.max(1, page), max);
    if (next === this.page || this.loading) return;
    if (!emit(this, "page-change", { cancelable: true, detail: { page: next } })) return;
    this.page = next;
    const status = this.querySelector(':scope > [data-fp-part="status"]');
    if (status) setText(status, this.pages ? `Page ${next} of ${this.pages}` : `Page ${next}`);
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    const dot = target.closest('[data-fp-part="dot"]');
    if (dot) return this.go(Number(dot.getAttribute("data-page")));
    const button = target.closest("fp-page-button");
    if (!button || button.hasAttribute("disabled")) return;
    const content = button.getAttribute("content");
    if (content === "previous") this.go(this.page - 1);
    else if (content === "next") this.go(this.page + 1);
    else this.go(Number(button.getAttribute("page")));
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (!(event.target as Element).closest('[data-fp-part="dot"]')) return;
    const key = event.key;
    if (
      key !== "Home" &&
      key !== "End" &&
      key !== "ArrowRight" &&
      key !== "ArrowLeft" &&
      key !== "ArrowDown" &&
      key !== "ArrowUp"
    ) {
      return;
    }
    const pages = this.pages;
    let target: number;
    if (key === "Home") target = 1;
    else if (key === "End") target = pages;
    else {
      const forward =
        key === "ArrowRight" || key === "ArrowLeft"
          ? getComputedStyle(this).direction === "rtl"
            ? -1
            : 1
          : 1;
      const step =
        key === "ArrowRight"
          ? forward
          : key === "ArrowLeft"
            ? -forward
            : key === "ArrowDown"
              ? 1
              : -1;
      target = ((this.page - 1 + step + pages) % pages) + 1;
    }
    event.preventDefault();
    this.go(target);
    this.querySelector<HTMLElement>(`[data-page="${this.page}"]`)?.focus();
  };
}

FpPagination.define();

/** Supported values of `FpPageButton.content`. */
export type FpPageButtonContent = FpPageButton["content"];
/** Supported values of `FpPagination.controls`. */
export type FpPaginationControls = FpPagination["controls"];
/** Supported values of `FpPagination.variant`. */
export type FpPaginationVariant = FpPagination["variant"];
