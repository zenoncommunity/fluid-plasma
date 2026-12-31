/**
 * Registers `<fp-transfer-list>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconList } from "@znn/fp-icons/icons/list.ts";
import { iconMagnifyingGlass } from "@znn/fp-icons/icons/magnifying-glass.ts";
import { iconPlus } from "@znn/fp-icons/icons/plus.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { FpFieldBase } from "../runtime/field-base.ts";
import { flowParts, moveItem, rowAt } from "../runtime/flow.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconList, iconMagnifyingGlass, iconPlus, iconX]);

/** Selectable entry that can move between lists. */
export interface FpTransferItem {
  /** Value associated with this entry. */
  value: string;
  /** Display text for this entry. */
  label: string;
  /** Prevents user interaction. */
  disabled?: boolean;
}

type Side = "chosen" | "available";

/**
 * Two lists and the moves between them, for picking which things show and in
 * what order. The value is the chosen items, comma separated.
 *
 * Arrow Up and Arrow Down move between rows. With `reorderable`, pressing a
 * handle picks its row up, the arrow keys move it, Enter drops it and Escape
 * puts it back. The columns stack when the panel is narrow.
 *
 * Anatomy from `02.14 Transfer list` in `design/fluid-plasma.figcraft`.
 *
 * @event change - Fired when items move or reorder. `detail.value`.
 */
export class FpTransferList extends FpFieldBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-transfer-list";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    { name: "items", reflect: false },
    "chosen",
    "available",
    "placeholder",
    "reorderable",
    "disabled",
    "required",
    "optional",
  ];

  /** Everything that can be chosen, as an array or a JSON attribute. @property */
  items: FpTransferItem[] = [];
  /** Heading of the chosen list. @property */
  chosen: string = "Shown";
  /** Heading of the other list. @property */
  available: string = "Hidden";
  /** Hint in the filter field. @property */
  placeholder: string = "Filter";
  /** Adds a handle to each chosen row for moving it. @property */
  reorderable: boolean = false;

  #query = "";
  #held: { value: string; before: string } | null = null;
  #dragging = false;

  /** Chosen values in order. */
  get values(): string[] {
    const known = new Set(this.#all.map((item) => item.value));
    return this.value.split(",").filter((value) => known.has(value));
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("input", this.#onInput, true);
    this.addEventListener("change", this.#holdNative, true);
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("pointerdown", this.#onPointerDown);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("input", this.#onInput, true);
    this.removeEventListener("change", this.#holdNative, true);
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.#endDrag();
    this.#held = null;
  }

  /** Restores the field’s initial state. */
  protected override restore(): void {
    this.#query = "";
    this.#held = null;
    const input = this.#input();
    if (input) input.value = "";
  }

  /** Closes any active popup for this field. */
  protected override dismiss(): void {
    if (!this.#held) return;
    this.#held = null;
    this.sync();
  }

  get #all(): FpTransferItem[] {
    return Array.isArray(this.items) ? this.items : [];
  }

  #input(): HTMLInputElement | null {
    return this.querySelector<HTMLInputElement>('[data-fp-part="input"]');
  }

  #itemMap(): Map<string, FpTransferItem> {
    const map = new Map<string, FpTransferItem>();
    for (const item of this.#all) map.set(item.value, item);
    return map;
  }

  #visible(
    side: Side,
    values?: string[],
    itemMap?: Map<string, FpTransferItem>,
    chosenSet?: Set<string>,
  ): FpTransferItem[] {
    const all = this.#all;
    const byValue = itemMap ?? this.#itemMap();
    const list = values ?? this.value.split(",").filter((value) => byValue.has(value));
    const needle = this.#query.trim().toLowerCase();
    const out: FpTransferItem[] = [];
    if (side === "chosen") {
      for (const value of list) {
        const item = byValue.get(value);
        if (item && (!needle || item.label.toLowerCase().includes(needle))) out.push(item);
      }
    } else {
      const picked = chosenSet ?? new Set(list);
      for (const item of all) {
        if (!picked.has(item.value) && (!needle || item.label.toLowerCase().includes(needle))) {
          out.push(item);
        }
      }
    }
    return out;
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    const label = this.syncLabel(null);
    const panel = ensurePart(this, "div", "panel");
    setAttr(panel, "role", "group");
    setAttr(panel, "aria-labelledby", label?.id ?? null);
    setAttr(panel, "aria-label", label ? null : this.getAttribute("aria-label"));

    const search = ensurePart(panel, "label", "search");
    ensureGlyph(search, "glyph", "magnifying-glass");
    const input = ensurePart(search, "input", "input");
    input.type = "search";
    input.autocomplete = "off";
    input.disabled = this.off;
    input.placeholder = this.placeholder;
    setAttr(input, "aria-label", this.placeholder);

    const itemMap = this.#itemMap();
    const values = this.value.split(",").filter((value) => itemMap.has(value));
    const chosenSet = new Set(values);
    const columns = ensurePart(panel, "div", "columns");
    this.#syncColumn(columns, "chosen", this.chosen, "Clear all", values, itemMap, chosenSet);
    this.#syncColumn(columns, "available", this.available, "Add all", values, itemMap, chosenSet);
    this.toggleAttribute("data-reorderable", this.reorderable);

    if (this.reorderable) {
      setText(ensurePart(panel, "p", "hint"), "Arrow keys move the row, Enter drops it");
    } else {
      removePart(panel, "hint");
    }
    setAttr(panel, "aria-describedby", this.syncMessage());

    let formValue: FormData | null = null;
    if (!this.off && values.length) {
      formValue = new FormData();
      if (this.name) for (const value of values) formValue.append(this.name, value);
    }
    this.submit({
      value: formValue,
      anchor: input,
      missing: values.length ? "" : "Choose at least one item",
    });
  }

  #syncColumn(
    columns: HTMLElement,
    side: Side,
    title: string,
    bulkText: string,
    values: string[],
    itemMap: Map<string, FpTransferItem>,
    chosenSet: Set<string>,
  ): void {
    const column = ensurePart(columns, "div", side);
    const head = ensurePart(column, "div", "head");
    const heading = ensurePart(head, "span", "title");
    heading.id = `${this.uid}-${side}`;
    setText(heading, title);
    const bulk = ensurePart(head, "button", "bulk");
    bulk.type = "button";
    setText(bulk, bulkText);
    setAttr(bulk, "aria-label", `${bulkText} ${side === "chosen" ? title : "hidden"}`);
    const items = this.#visible(side, values, itemMap, chosenSet);
    bulk.disabled = this.off || !items.some((item) => !item.disabled);

    const list = ensurePart(column, "ul", "list");
    setAttr(list, "aria-labelledby", heading.id);
    const existing = new Map(
      ([...list.children] as HTMLElement[]).map((row) => [row.dataset.value!, row]),
    );
    items.forEach((item, index) => {
      let row = existing.get(item.value);
      existing.delete(item.value);
      if (!row) {
        row = document.createElement("li");
        row.dataset.value = item.value;
      }
      if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null);
      this.#fillRow(row, side, item);
    });
    for (const row of existing.values()) row.remove();

    if (items.length) removePart(column, "empty");
    else {
      const nothing = this.#query ? "No matches" : `Nothing ${title.toLowerCase()}`;
      setText(ensurePart(column, "p", "empty"), nothing);
    }
  }

  #fillRow(row: HTMLElement, side: Side, item: FpTransferItem): void {
    const off = this.off || Boolean(item.disabled);
    const held = this.#held?.value === item.value;
    const sig = `${side}\0${item.label}\0${off ? 1 : 0}\0${held ? 1 : 0}\0${this.reorderable ? 1 : 0}\0${this.#query ? 1 : 0}`;
    if (row.dataset.sig === sig) return;
    row.dataset.sig = sig;
    setText(ensurePart(row, "span", "name"), item.label);
    const move = ensurePart(row, "button", "move");
    move.type = "button";
    move.disabled = off;
    setAttr(move, "aria-label", `${side === "chosen" ? "Remove" : "Add"} ${item.label}`);
    ensureGlyph(move, "glyph", side === "chosen" ? "x" : "plus");
    row.toggleAttribute("data-held", held);
    if (side === "chosen" && this.reorderable) {
      const handle = ensurePart(row, "button", "handle");
      handle.type = "button";
      handle.disabled = off || this.#query !== "";
      setAttr(handle, "aria-label", `Move ${item.label}`);
      setAttr(handle, "aria-pressed", String(held));
      ensureGlyph(handle, "glyph", "list");
    } else {
      removePart(row, "handle");
    }
  }

  #rows(side: Side): HTMLElement[] {
    return [
      ...this.querySelectorAll<HTMLElement>(
        `[data-fp-part="${side}"] > [data-fp-part="list"] > li`,
      ),
    ];
  }

  #store(values: string[]): void {
    flowParts(
      () => [...this.#rows("chosen"), ...this.#rows("available")],
      () => {
        this.value = values.join(",");
        this.sync();
      },
    );
  }

  #emitChange(): void {
    this.announce("change", { value: this.value });
  }

  /** Moves items into the chosen list, keeping the order given. */
  include(values: string[]): void {
    if (this.off) return;
    const fresh = values.filter((value) => !this.values.includes(value));
    if (!fresh.length) return;
    this.#store([...this.values, ...fresh]);
    this.#emitChange();
  }

  /** Moves items out of the chosen list. */
  exclude(values: string[]): void {
    if (this.off) return;
    const next = this.values.filter((value) => !values.includes(value));
    if (next.length === this.values.length) return;
    this.#store(next);
    this.#emitChange();
  }

  #handle(value: string): HTMLButtonElement | null {
    const row = this.#rows("chosen").find((node) => node.dataset.value === value);
    return row?.querySelector<HTMLButtonElement>('[data-fp-part="handle"]') ?? null;
  }

  #holdNative = (event: Event): void => {
    if (event.target === this.#input()) event.stopPropagation();
  };

  #onInput = (event: Event): void => {
    const input = this.#input();
    if (!input || event.target !== input) return;
    event.stopPropagation();
    this.#query = input.value;
    this.#held = null;
    this.sync();
  };

  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!button || button.disabled) return;
    const part = button.dataset.fpPart;
    const column = button.closest<HTMLElement>(
      '[data-fp-part="chosen"], [data-fp-part="available"]',
    );
    if (!column) return;
    const side = column.dataset.fpPart as Side;
    const row = button.closest<HTMLElement>("li");
    if (part === "handle") {
      if ((event as MouseEvent).detail === 0) this.#toggleHeld(row!.dataset.value!);
      return;
    }
    const values =
      part === "bulk"
        ? this.#visible(side)
            .filter((item) => !item.disabled)
            .map((item) => item.value)
        : [row!.dataset.value!];
    const index = row ? this.#rows(side).indexOf(row) : -1;
    if (side === "chosen") this.exclude(values);
    else this.include(values);
    if (index < 0) return;
    const rows = this.#rows(side);
    const next = rows[Math.min(index, rows.length - 1)];
    const target =
      next?.querySelector<HTMLElement>('[data-fp-part="move"]') ??
      this.querySelector<HTMLElement>('[data-fp-part="list"] [data-fp-part="move"]');
    target?.focus();
  };

  #toggleHeld(value: string): void {
    const dropped = this.#held?.value === value;
    const moved = dropped && this.#held!.before !== this.value;
    this.#held = dropped ? null : { value, before: this.value };
    this.sync();
    if (moved) this.#emitChange();
  }

  #onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLElement>("li");
    if (!row) return;
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const held = this.#held;
    if (held) {
      if (step) {
        event.preventDefault();
        const values = this.values;
        const from = values.indexOf(held.value);
        const to = from + step;
        if (to < 0 || to >= values.length) return;
        this.#held = null;
        this.#store(moveItem(values, from, to));
        this.#held = held;
        this.sync();
        this.#handle(held.value)?.focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.#held = null;
        this.#store(held.before.split(","));
        this.#handle(held.value)?.focus();
      }
      return;
    }
    if (!step) return;
    event.preventDefault();
    const rows = [...row.parentElement!.children] as HTMLElement[];
    const next = rows[rows.indexOf(row) + step];
    next?.querySelector<HTMLElement>(`[data-fp-part="${target.dataset.fpPart}"]`)?.focus();
  };

  #onPointerDown = (event: PointerEvent): void => {
    const handle = (event.target as Element).closest<HTMLButtonElement>('[data-fp-part="handle"]');
    if (!handle || handle.disabled || event.button) return;
    event.preventDefault();
    const value = handle.closest<HTMLElement>("li")!.dataset.value!;
    this.#held = { value, before: this.value };
    this.#dragging = true;
    this.sync();
    handle.focus();
    window.addEventListener("pointermove", this.#onDrag);
    window.addEventListener("pointerup", this.#onDrop);
    window.addEventListener("pointercancel", this.#onDrop);
  };

  #onDrag = (event: PointerEvent): void => {
    const held = this.#held;
    if (!held) return;
    const values = this.values;
    const from = values.indexOf(held.value);
    const to = rowAt(this.#rows("chosen"), event.clientY);
    if (to === from) return;
    this.#store(moveItem(values, from, to));
  };

  #onDrop = (): void => {
    const held = this.#held;
    this.#endDrag();
    if (!held) return;
    this.#held = null;
    this.sync();
    if (held.before !== this.value) this.#emitChange();
  };

  #endDrag(): void {
    if (!this.#dragging) return;
    this.#dragging = false;
    window.removeEventListener("pointermove", this.#onDrag);
    window.removeEventListener("pointerup", this.#onDrop);
    window.removeEventListener("pointercancel", this.#onDrop);
  }
}

FpTransferList.define();
