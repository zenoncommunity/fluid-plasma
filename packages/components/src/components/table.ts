/**
 * Registers `<fp-table>`, `<fp-table-head-cell>` and `<fp-table-row>` and exports the corresponding element classes.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconArrowDown } from "@znn/fp-icons/icons/arrow-down.ts";
import { iconArrowUp } from "@znn/fp-icons/icons/arrow-up.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpButton } from "./button.ts";

FpIcon.provide([iconArrowDown, iconArrowUp]);

FpButton.define();

const TABLE_BONE_ROWS = 4;
const TABLE_BONE_WIDTHS = [7.5, 6.75, 4.875, 4.125, 4.5];
const TABLE_FLUID = "minmax(0, 1fr)";
const TABLE_CHECK_TRACK = "1.125rem";
const TABLE_OBSERVED = ["selected", "column", "width", "align", "tone", "mono", "sort", "value"];

function ensureCheck(parent: Element, role: "cell" | "columnheader"): HTMLInputElement {
  const cell = ensurePart(parent, "div", "select");
  setAttr(cell, "role", role);
  if (cell !== parent.firstElementChild) parent.prepend(cell);
  const input = ensurePart(cell, "input", "check");
  input.type = "checkbox";
  return input;
}

/**
 * A column header of an `fp-table`. It also sets the width, alignment and type
 * of every cell in its column. A sortable header is a button with an
 * `<fp-icon>` arrow.
 *
 * Anatomy from `12.07 Table head cell` in `design/fluid-plasma.figcraft`.
 *
 * @slot - The header text.
 */
export class FpTableHeadCell extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-table-head-cell";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "column",
    "width",
    "align",
    "tone",
    "sort",
    "sortable",
    "mono",
  ];

  /** Key used in events and in the table's `hide` list. @property */
  column: string = "";
  /** CSS width of the column. Columns without one share the rest. @property */
  width: string = "";
  /** Side the column is aligned to. @property */
  align: "start" | "end" = "start";
  /** `muted` dims the column's cells. @property */
  tone: "" | "muted" = "";
  /** Current sort order. @property */
  sort: "" | "ascending" | "descending" = "";
  /** Lets the reader sort by this column. @property */
  sortable: boolean = false;
  /** Sets the column's cells in the code font. @property */
  mono: boolean = false;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #build(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", "columnheader");
    setAttr(this, "aria-sort", this.sort || null);
    const tag = this.sortable ? "button" : "span";
    let control = this.querySelector<HTMLElement>(':scope > [data-fp-part="control"]');
    if (control?.localName !== tag) {
      const next = document.createElement(tag);
      next.setAttribute("data-fp-part", "control");
      if (control) {
        next.append(...control.childNodes);
        control.replaceWith(next);
      }
      control = next;
    }
    if (control instanceof HTMLButtonElement) control.type = "button";
    const label = ensurePart(control, "span", "label");
    const loose = [...this.childNodes].filter((node) => node !== control);
    if (loose.some((node) => node.textContent?.trim())) label.replaceChildren(...loose);
    if (!control.isConnected) this.append(control);
    if (this.sort) {
      ensureGlyph(control, "arrow", this.sort === "ascending" ? "arrow-up" : "arrow-down");
    } else removePart(control, "arrow");
  }
}

FpTableHeadCell.define();

/**
 * A row of an `fp-table`. Each child element is one cell, in column order. Links
 * inside cells underline while the row is hovered.
 *
 * Anatomy from `12.08 Table row` in `design/fluid-plasma.figcraft`.
 *
 * @slot - One element per column.
 */
export class FpTableRow extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-table-row";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["value", "selected"];

  /** Identifies the row in selection events. @property */
  value: string = "";
  /** Whether the row is selected. @property */
  selected: boolean = false;

  #observer: MutationObserver | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver(() => this.#wrap());
    this.#observer.observe(this, { childList: true });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    setAttr(this, "role", "row");
    this.#wrap();
  }

  #wrap(): void {
    if (!this.isConnected) return;
    for (const node of [...this.childNodes]) {
      const element = node instanceof Element;
      if (element && node.hasAttribute("data-fp-part")) continue;
      if (!element && (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim())) continue;
      const cell = document.createElement("div");
      cell.setAttribute("data-fp-part", "cell");
      cell.setAttribute("role", "cell");
      node.replaceWith(cell);
      cell.append(node);
    }
    this.#observer?.takeRecords();
  }
}

FpTableRow.define();

/**
 * A data table on an ink panel, built from `fp-table-head-cell` and
 * `fp-table-row` elements. The consumer orders the rows in response to
 * `table-sort`.
 *
 * Anatomy from `12.09 Table` in `design/fluid-plasma.figcraft`.
 *
 * @event table-sort - Cancelable. `detail.column` and `detail.direction`.
 * @event table-select - Fired when the selection changes. `detail.values`.
 * @event table-retry - Fired by the Retry button of the error state.
 * @slot - Head cells, then rows.
 */
export class FpTable extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-table";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "density",
    "hide",
    "empty",
    "error",
    "selectable",
    "loading",
    "wrap",
  ];

  /** Accessible name of the table. @property */
  label: string = "Table";
  /** Row height. @property */
  density: "default" | "compact" = "default";
  /** Column keys to leave out, separated by spaces. @property */
  hide: string = "";
  /** Message when there are no rows. @property */
  empty: string = "No rows yet";
  /** Replaces the rows with this message and a Retry button. @property */
  error: string = "";
  /** Adds a checkbox column. @property */
  selectable: boolean = false;
  /** Shows placeholder rows. @property */
  loading: boolean = false;
  /** Lets cell text wrap and rows grow. @property */
  wrap: boolean = false;

  #observer: MutationObserver | null = null;
  #resize: ResizeObserver | null = null;
  #frame = 0;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("change", this.#onChange);
    this.#observer = new MutationObserver((records) => {
      if (records.some((record) => this.#relevantMutation(record))) this.#sync();
    });
    this.#observer.observe(this, {
      childList: true,
      subtree: true,
      attributeFilter: TABLE_OBSERVED,
    });
    this.#resize = new ResizeObserver(() => {
      cancelAnimationFrame(this.#frame);
      this.#frame = requestAnimationFrame(() => this.#scrollable());
    });
    this.#resize.observe(this);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("change", this.#onChange);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#resize?.disconnect();
    this.#resize = null;
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #heads(): HTMLElement[] {
    return [
      ...this.querySelectorAll<HTMLElement>(':scope > [data-fp-part="head"] > fp-table-head-cell'),
    ];
  }

  #rows(): HTMLElement[] {
    return [...this.querySelectorAll<HTMLElement>(":scope > fp-table-row")];
  }

  /** Values of the selected rows. */
  get selection(): string[] {
    return this.#rows()
      .filter((row) => row.hasAttribute("selected"))
      .map((row) => row.getAttribute("value") ?? "");
  }

  #relevantMutation(record: MutationRecord): boolean {
    const target = record.target;
    if (record.type === "attributes") {
      if (!(target instanceof Element)) return false;
      if (target.localName === "fp-table-row") return target.parentElement === this;
      if (target.localName === "fp-table-head-cell") {
        return target.parentElement === this || target.parentElement?.parentElement === this;
      }
      return false;
    }
    if (target === this) return true;
    if (!(target instanceof Element)) return false;
    if (target.parentElement !== this) return false;
    return target.localName === "fp-table-row" || target.getAttribute("data-fp-part") === "head";
  }

  #scrollable(): void {
    if (!this.isConnected) return;
    setAttr(this, "tabindex", this.scrollWidth > this.clientWidth ? "0" : null);
  }

  #sync(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", "table");
    setAttr(this, "aria-label", this.label);
    setAttr(this, "aria-busy", this.loading ? "true" : null);
    const head = ensurePart(this, "div", "head");
    setAttr(head, "role", "row");
    if (head !== this.firstElementChild) this.prepend(head);
    const loose = this.querySelectorAll(":scope > fp-table-head-cell");
    if (loose.length) head.append(...loose);

    const heads = this.#heads();
    const rows = this.#rows();
    const hidden = new Set(this.hide.split(/\s+/).filter(Boolean));
    const shown = heads.map((cell) => !hidden.has(cell.getAttribute("column") ?? ""));
    const safeWidth = (raw: string | null): string =>
      raw && /^\d*\.?\d+(px|rem|em|ch|%)$/.test(raw.trim()) ? raw.trim() : TABLE_FLUID;
    const widths = heads
      .filter((_, index) => shown[index])
      .map((cell) => safeWidth(cell.getAttribute("width")));
    const tracks = this.selectable ? [TABLE_CHECK_TRACK, ...widths] : widths;
    this.#style("--_columns", tracks.join(" "));
    const fixed = tracks.map((track) => (track === TABLE_FLUID ? "8rem" : track));
    const gaps = `${Math.max(0, tracks.length - 1) * 0.75 + 1.5}rem`;
    this.#style("--_min", `calc(${[...fixed, gaps].join(" + ")})`);

    heads.forEach((cell, index) => cell.toggleAttribute("data-concealed", !shown[index]));
    for (const row of rows) {
      const cells = row.querySelectorAll(':scope > [data-fp-part="cell"]');
      cells.forEach((cell, index) => {
        const column = heads[index];
        cell.toggleAttribute("data-concealed", shown[index] === false);
        setAttr(cell, "data-align", column?.getAttribute("align") ?? null);
        setAttr(cell, "data-tone", column?.getAttribute("tone") || null);
        cell.toggleAttribute("data-mono", column?.hasAttribute("mono") ?? false);
      });
      this.#rowSelect(row);
    }
    this.#headSelect(head, rows);
    this.#skeleton(widths.length);
    this.#message(rows.length);
    this.#observer?.takeRecords();
  }

  #style(name: string, value: string): void {
    if (this.style.getPropertyValue(name) !== value) this.style.setProperty(name, value);
  }

  #rowSelect(row: HTMLElement): void {
    if (!this.selectable) {
      removePart(row, "select");
      return;
    }
    const input = ensureCheck(row, "cell");
    const selected = row.hasAttribute("selected");
    input.checked = selected;
    setAttr(input, "aria-label", `Select row ${row.getAttribute("value") ?? ""}`.trim());
  }

  #headSelect(head: HTMLElement, rows: HTMLElement[]): void {
    if (!this.selectable) {
      removePart(head, "select");
      return;
    }
    const input = ensureCheck(head, "columnheader");
    const count = rows.filter((row) => row.hasAttribute("selected")).length;
    input.checked = count > 0 && count === rows.length;
    input.indeterminate = count > 0 && count < rows.length;
    input.disabled = rows.length === 0 || this.loading;
    setAttr(input, "aria-label", "Select all rows");
  }

  #skeleton(columns: number): void {
    if (!this.loading) {
      removePart(this, "skeleton");
      return;
    }
    const skeleton = ensurePart(this, "div", "skeleton");
    setAttr(skeleton, "aria-hidden", "true");
    const offset = this.selectable ? 1 : 0;
    const shape = `${columns}:${offset}`;
    if (skeleton.dataset.shape === shape) return;
    skeleton.dataset.shape = shape;
    skeleton.replaceChildren(
      ...Array.from({ length: TABLE_BONE_ROWS }, () => {
        const row = document.createElement("div");
        for (let index = 0; index < offset + columns; index++) {
          const bone = document.createElement("span");
          if (index >= offset) {
            const width = TABLE_BONE_WIDTHS[(index - offset) % TABLE_BONE_WIDTHS.length];
            bone.style.inlineSize = `${width}rem`;
          }
          row.append(bone);
        }
        return row;
      }),
    );
  }

  #message(count: number): void {
    const failed = !this.loading && this.error !== "";
    this.toggleAttribute("data-failed", failed);
    if (this.loading || (!failed && count > 0)) {
      removePart(this, "message");
      return;
    }
    const message = ensurePart(this, "div", "message");
    setAttr(message, "role", "row");
    const cell = ensurePart(message, "div", "body");
    setAttr(cell, "role", "cell");
    const text = ensurePart(cell, "span", "text");
    setAttr(text, "role", failed ? "alert" : null);
    setText(text, failed ? this.error : this.empty);
    if (!failed) {
      removePart(cell, "retry");
      return;
    }
    if (cell.querySelector(':scope > [data-fp-part="retry"]')) return;
    const retry = document.createElement("fp-button");
    retry.setAttribute("data-fp-part", "retry");
    retry.setAttribute("variant", "nested");
    retry.setAttribute("size", "s");
    retry.textContent = "Retry";
    cell.append(retry);
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-fp-part="retry"]')) {
      emit(this, "table-retry");
      return;
    }
    const cell = target.closest<HTMLElement>("fp-table-head-cell");
    if (!cell?.hasAttribute("sortable") || cell.parentElement?.parentElement !== this) return;
    const direction = cell.getAttribute("sort") === "ascending" ? "descending" : "ascending";
    const column = cell.getAttribute("column") ?? "";
    if (!emit(this, "table-sort", { cancelable: true, detail: { column, direction } })) return;
    for (const other of this.#heads()) {
      setAttr(other, "sort", other === cell ? direction : null);
    }
  };

  #onChange = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    if (input.getAttribute("data-fp-part") !== "check") return;
    const row = input.closest("fp-table-row");
    for (const other of row ? [row] : this.#rows()) {
      other.toggleAttribute("selected", input.checked);
    }
    this.#sync();
    emit(this, "table-select", { detail: { values: this.selection } });
  };
}

FpTable.define();

/** Supported values of `FpTable.density`. */
export type FpTableDensity = FpTable["density"];
/** Supported values of `FpTableHeadCell.sort`. */
export type FpTableSort = FpTableHeadCell["sort"];
