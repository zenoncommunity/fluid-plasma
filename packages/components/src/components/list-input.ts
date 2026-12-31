/**
 * Registers `<fp-list-input>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconList } from "@znn/fp-icons/icons/list.ts";
import { iconPlus } from "@znn/fp-icons/icons/plus.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { FpFieldBase } from "../runtime/field-base.ts";
import { flowParts, moveItem, rowAt } from "../runtime/flow.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import {
  ensureGlyph,
  ensurePart,
  orderParts,
  removePart,
  setAttr,
  setText,
} from "../runtime/parts.ts";

FpIcon.provide([iconList, iconPlus, iconX]);

/** Column definition and validation constraints for a list input. */
export interface FpListField {
  /** Stable identifier for this entry. */
  key: string;
  /** Display text for this entry. */
  label: string;
  /** Column width as a CSS length. Columns without one share the rest. */
  width?: string;
  /** Requires a value for form submission. */
  required?: boolean;
  /** Minimum accepted character count. */
  minlength?: number;
}

/** Validation error for a field in a list row. */
export interface FpListRowError {
  /** Row number, counted from zero. */
  row: number;
  /** Key of the field this entry applies to. */
  field: string;
  /** Validation feedback for this field. */
  message: string;
}

/** Input values indexed by field key for one list row. */
export type FpListRecord = Record<string, string>;

interface Row {
  id: number;
  data: FpListRecord;
}

const DEFAULT_FIELDS: FpListField[] = [{ key: "value", label: "Value" }];

/**
 * A list of records the reader can grow, trim and, with `reorderable`, reorder.
 * The value is a JSON array of records.
 *
 * On a reorder handle, Enter picks the row up, the arrow keys move it, Enter
 * drops it and Escape puts it back. The handle can also be dragged.
 *
 * Anatomy from `02.08 List input` in `design/fluid-plasma.figcraft`.
 *
 * @event input - Fired as the reader types. `detail.value`.
 * @event change - Fired when rows are edited, added, removed or moved. `detail.value`.
 */
export class FpListInput extends FpFieldBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-list-input";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    { name: "fields", reflect: false },
    { name: "errors", reflect: false },
    "action",
    "empty",
    "reorderable",
    "disabled",
    "required",
    "optional",
  ];

  /** Columns of each record, as an array or a JSON attribute. @property */
  fields: FpListField[] = [];
  /** Messages shown under their rows, as an array or a JSON attribute. @property */
  errors: FpListRowError[] = [];
  /** Label of the add button. @property */
  action: string = "Add item";
  /** Text shown while there are no rows. @property */
  empty: string = "Nothing added yet";
  /** Adds a handle to each row for moving it. @property */
  reorderable: boolean = false;

  #rows: Row[] = [];
  #seen: string | null = null;
  #next = 0;
  #held: { id: number; before: Row[] } | null = null;
  #dragging = false;

  /** The records as typed. */
  get records(): FpListRecord[] {
    return this.#rows.map((row) => ({ ...row.data }));
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("input", this.#onInput, true);
    this.addEventListener("change", this.#onChange, true);
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("pointerdown", this.#onPointerDown);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("input", this.#onInput, true);
    this.removeEventListener("change", this.#onChange, true);
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.#endDrag();
    this.#held = null;
  }

  /** Restores the field’s initial state. */
  protected override restore(): void {
    this.#seen = null;
    this.#held = null;
  }

  /** Closes any active popup for this field. */
  protected override dismiss(): void {
    if (!this.#held) return;
    this.#held = null;
    this.sync();
  }

  get #columns(): FpListField[] {
    return Array.isArray(this.fields) && this.fields.length ? this.fields : DEFAULT_FIELDS;
  }

  #read(): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(this.value || "[]");
    } catch {
      parsed = [];
    }
    this.#rows = (Array.isArray(parsed) ? parsed : []).map((data) => ({
      id: ++this.#next,
      data: { ...(data as FpListRecord) },
    }));
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    if (this.#seen !== this.value) {
      this.#seen = this.value;
      this.#read();
    }
    const columns = this.#columns;
    const label = this.syncLabel(null);

    let description: HTMLElement | null = null;
    if (this.help) {
      description = ensurePart(this, "p", "description");
      description.id = `${this.uid}-description`;
      setText(description, this.help);
    } else {
      removePart(this, "description");
    }

    const table = ensurePart(this, "div", "records");
    setAttr(table, "role", "group");
    setAttr(table, "aria-labelledby", label?.id ?? null);
    setAttr(table, "aria-label", label ? null : this.getAttribute("aria-label"));
    setAttr(table, "aria-describedby", description?.id ?? null);
    table.style.setProperty(
      "--fp-list-input-columns",
      columns.map((column) => column.width ?? "minmax(0, 1fr)").join(" "),
    );
    this.toggleAttribute("data-reorderable", this.reorderable);

    const head = ensurePart(table, "div", "columns");
    const columnKeys = columns.map((column) => column.key).join();
    if (head.dataset.keys !== columnKeys) {
      head.dataset.keys = columnKeys;
      head.replaceChildren(
        ...columns.map((column) => {
          const cell = document.createElement("span");
          cell.textContent = column.label;
          return cell;
        }),
      );
    }
    head.hidden = !this.#rows.length;
    const errors = Array.isArray(this.errors) ? this.errors : [];
    const errorsByRow = new Map<number, FpListRowError[]>();
    for (const err of errors) {
      let list = errorsByRow.get(err.row);
      if (!list) {
        list = [];
        errorsByRow.set(err.row, list);
      }
      list.push(err);
    }
    this.#syncRows(table, columns, errorsByRow);

    if (this.#rows.length) removePart(table, "empty");
    else setText(ensurePart(table, "p", "empty"), this.empty);

    const add = ensurePart(table, "button", "add");
    add.type = "button";
    add.disabled = this.off;
    ensureGlyph(add, "glyph", "plus");
    setText(ensurePart(add, "span", "text"), this.action);
    if (table.lastElementChild !== add) table.append(add);

    if (this.reorderable && this.#rows.length > 1) {
      setText(ensurePart(this, "p", "hint"), "Arrow keys move the row, Enter drops it");
    } else {
      removePart(this, "hint");
    }

    this.syncMessage();
    orderParts(this, ["label-row", "description", "records", "hint", "message"]);
    const message = this.querySelector<HTMLElement>(':scope > [data-fp-part="message"]')!;
    if (!this.error) setText(message, "");
    const described = [description?.id, this.error ? message.id : null].filter(Boolean).join(" ");
    setAttr(table, "aria-describedby", described || null);
    setAttr(table, "aria-invalid", this.error ? "true" : null);

    const data = this.#seen ?? JSON.stringify(this.records);
    const incomplete = this.#rows.some((row) =>
      columns.some((column) => {
        const typed = row.data[column.key] ?? "";
        if (column.required && !typed) return true;
        return Boolean(typed) && typed.length < (column.minlength ?? 0);
      }),
    );
    this.submit({
      value: this.#rows.length ? data : null,
      anchor: table.querySelector("input") ?? add,
      missing: this.#rows.length ? "" : "Add at least one item",
      invalid: incomplete ? "Complete every row" : (errors[0]?.message ?? ""),
    });
  }

  #syncRows(
    table: HTMLElement,
    columns: FpListField[],
    errorsByRow: Map<number, FpListRowError[]>,
  ): void {
    const existing = new Map(
      [...table.querySelectorAll<HTMLElement>(':scope > [data-fp-part="record"]')].map((node) => [
        Number(node.dataset.id),
        node,
      ]),
    );
    let after: Element = table.querySelector(':scope > [data-fp-part="columns"]')!;
    this.#rows.forEach((row, index) => {
      const node = existing.get(row.id) ?? this.#createRow(row.id);
      existing.delete(row.id);
      if (after.nextElementSibling !== node) after.after(node);
      after = node;
      this.#fillRow(node, row, index, columns, errorsByRow.get(index));
    });
    for (const node of existing.values()) node.remove();
  }

  #createRow(id: number): HTMLElement {
    const node = document.createElement("div");
    node.setAttribute("data-fp-part", "record");
    node.dataset.id = String(id);
    return node;
  }

  #fillRow(
    node: HTMLElement,
    row: Row,
    index: number,
    columns: FpListField[],
    rowErrors: FpListRowError[] | undefined,
  ): void {
    const number = index + 1;
    if (this.reorderable) {
      const handle = ensurePart(node, "button", "handle");
      handle.type = "button";
      handle.disabled = this.off;
      setAttr(handle, "aria-label", `Move row ${number}`);
      setAttr(handle, "aria-pressed", String(this.#held?.id === row.id));
      ensureGlyph(handle, "glyph", "list");
      if (node.firstElementChild !== handle) node.prepend(handle);
    } else {
      removePart(node, "handle");
    }
    const cells = ensurePart(node, "div", "cells");
    for (const column of columns) {
      let input = cells.querySelector<HTMLInputElement>(`input[data-key="${column.key}"]`);
      if (!input) {
        input = document.createElement("input");
        input.dataset.key = column.key;
        input.autocomplete = "off";
        input.spellcheck = false;
        cells.append(input);
      }
      const typed = row.data[column.key] ?? "";
      if (input.value !== typed) input.value = typed;
      input.disabled = this.off;
      setAttr(input, "aria-label", `${column.label}, row ${number}`);
      const problem = rowErrors?.find((error) => error.field === column.key);
      setAttr(input, "aria-invalid", problem ? "true" : null);
      setAttr(input, "aria-describedby", problem ? `${this.uid}-row-${row.id}` : null);
    }
    const remove = ensurePart(node, "button", "remove");
    remove.type = "button";
    remove.disabled = this.off;
    setAttr(remove, "aria-label", `Remove row ${number}`);
    ensureGlyph(remove, "glyph", "x");
    if (rowErrors?.length) {
      const note = ensurePart(node, "p", "row-error");
      note.id = `${this.uid}-row-${row.id}`;
      setText(note, rowErrors.map((error) => error.message).join(". "));
    } else {
      removePart(node, "row-error");
    }
  }

  #nodes(): HTMLElement[] {
    return [...this.querySelectorAll<HTMLElement>('[data-fp-part="record"]')];
  }

  #store(): void {
    this.value = JSON.stringify(this.records);
    this.#seen = this.value;
  }

  #emitChange(): void {
    this.announce("change", { value: this.value });
  }

  #rearrange(rows: Row[]): void {
    flowParts(
      () => this.#nodes(),
      () => {
        this.#rows = rows;
        this.#store();
        this.sync();
      },
    );
  }

  /** Appends an empty row and moves focus into it. */
  add(): void {
    if (this.off) return;
    this.#rows = [...this.#rows, { id: ++this.#next, data: {} }];
    this.#store();
    this.sync();
    this.#nodes().at(-1)?.querySelector("input")?.focus();
    this.#emitChange();
  }

  /** Removes the row at `index`. */
  removeAt(index: number): void {
    if (this.off || !this.#rows[index]) return;
    this.#rearrange(this.#rows.filter((_, at) => at !== index));
    const next = this.#nodes()[Math.min(index, this.#rows.length - 1)];
    const target =
      next?.querySelector<HTMLElement>('[data-fp-part="remove"]') ??
      this.querySelector<HTMLElement>('[data-fp-part="add"]');
    target?.focus();
    this.#emitChange();
  }

  #indexOf(node: Element): number {
    const id = Number(node.closest<HTMLElement>('[data-fp-part="record"]')?.dataset.id);
    return this.#rows.findIndex((row) => row.id === id);
  }

  #focusHandle(id: number): void {
    this.querySelector<HTMLElement>(
      `[data-fp-part="record"][data-id="${id}"] > [data-fp-part="handle"]`,
    )?.focus();
  }

  #onInput = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    if (!input.dataset?.key) return;
    event.stopPropagation();
    const row = this.#rows[this.#indexOf(input)];
    if (!row) return;
    row.data[input.dataset.key] = input.value;
    this.#store();
    const columns = this.#columns;
    const incomplete = this.#rows.some((item) =>
      columns.some((column) => {
        const typed = item.data[column.key] ?? "";
        if (column.required && !typed) return true;
        return Boolean(typed) && typed.length < (column.minlength ?? 0);
      }),
    );
    const errors = Array.isArray(this.errors) ? this.errors : [];
    this.submit({
      value: this.#rows.length ? this.value : null,
      anchor: input,
      missing: this.#rows.length ? "" : "Add at least one item",
      invalid: incomplete ? "Complete every row" : (errors[0]?.message ?? ""),
    });
    this.announce("input", { value: this.value });
  };

  #onChange = (event: Event): void => {
    if (!(event.target as HTMLInputElement).dataset?.key) return;
    event.stopPropagation();
    this.#emitChange();
  };

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-fp-part="add"]')) {
      this.add();
      return;
    }
    const remove = target.closest('[data-fp-part="remove"]');
    if (remove) {
      this.removeAt(this.#indexOf(remove));
      return;
    }
    const handle = target.closest('[data-fp-part="handle"]');
    if (handle && (event as MouseEvent).detail === 0) this.#toggleHeld(this.#indexOf(handle));
  };

  #toggleHeld(index: number): void {
    const row = this.#rows[index];
    if (!row) return;
    const dropped = this.#held?.id === row.id;
    const moved = dropped && this.#held!.before.indexOf(row) !== index;
    this.#held = dropped ? null : { id: row.id, before: this.#rows };
    this.sync();
    if (moved) this.#emitChange();
  }

  #onKeyDown = (event: KeyboardEvent): void => {
    const handle = (event.target as Element).closest('[data-fp-part="handle"]');
    if (!handle || !this.#held) return;
    const index = this.#indexOf(handle);
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const id = this.#held.id;
    if (step) {
      event.preventDefault();
      const to = index + step;
      if (to < 0 || to >= this.#rows.length) return;
      const held = this.#held;
      this.#held = null;
      this.#rearrange(moveItem(this.#rows, index, to));
      this.#held = held;
      this.sync();
      this.#focusHandle(id);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      const { before } = this.#held;
      this.#held = null;
      this.#rearrange(before);
      this.#focusHandle(id);
    }
  };

  #onPointerDown = (event: PointerEvent): void => {
    const handle = (event.target as Element).closest('[data-fp-part="handle"]');
    if (!handle || event.button || this.off) return;
    event.preventDefault();
    const row = this.#rows[this.#indexOf(handle)];
    if (!row) return;
    this.#held = { id: row.id, before: this.#rows };
    this.#dragging = true;
    this.sync();
    this.#focusHandle(row.id);
    window.addEventListener("pointermove", this.#onDrag);
    window.addEventListener("pointerup", this.#onDrop);
    window.addEventListener("pointercancel", this.#onDrop);
  };

  #onDrag = (event: PointerEvent): void => {
    if (!this.#held) return;
    const from = this.#rows.findIndex((row) => row.id === this.#held!.id);
    const to = rowAt(this.#nodes(), event.clientY);
    if (to === from) return;
    this.#rearrange(moveItem(this.#rows, from, to));
    this.#focusHandle(this.#held.id);
  };

  #onDrop = (): void => {
    const held = this.#held;
    this.#endDrag();
    if (!held) return;
    this.#held = null;
    this.sync();
    if (held.before !== this.#rows) this.#emitChange();
  };

  #endDrag(): void {
    if (!this.#dragging) return;
    this.#dragging = false;
    window.removeEventListener("pointermove", this.#onDrag);
    window.removeEventListener("pointerup", this.#onDrop);
    window.removeEventListener("pointercancel", this.#onDrop);
  }
}

FpListInput.define();
