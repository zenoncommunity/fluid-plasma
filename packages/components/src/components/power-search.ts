/**
 * Registers `<fp-power-search>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretDown } from "@znn/fp-icons/icons/caret-down.ts";
import { iconFunnel } from "@znn/fp-icons/icons/funnel.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { FpFieldBase } from "../runtime/field-base.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpToken } from "./tokenizer.ts";

FpIcon.provide([iconCaretDown, iconFunnel, iconX]);

/** Searchable field and the comparisons allowed on it. */
export interface FpSearchField {
  /** Stable identifier for this entry. */
  key: string;
  /** Display text for this entry. */
  label: string;
  /** Comparison operators available for this field. */
  operators?: string[];
  /** Listed values. Without them the value is typed. */
  options?: string[];
  /** Value type used to choose a search editor. */
  type?: "text" | "number";
}

/** A field, comparison operator and value in a search query. */
export interface FpSearchFilter {
  /** Key of the field this entry applies to. */
  field: string;
  /** Comparison applied to the field value. */
  operator: string;
  /** Value associated with this entry. */
  value: string;
}

interface Draft extends FpSearchFilter {
  index: number;
}

const OPERATORS = ["is", "is not"];

/**
 * A search made of filters. Picking a field opens a small editor for its
 * comparison and value, and each applied filter becomes a token. The value is a
 * JSON array of filters.
 *
 * Arrow keys move through fields, Enter picks or applies, Escape cancels, and
 * Backspace on an empty search marks then removes the last filter. Pressing a
 * token edits it.
 *
 * Anatomy from `02.15 Power search` in `design/fluid-plasma.figcraft`.
 *
 * @event change - Fired when the filters change. `detail.value` and `detail.filters`.
 */
export class FpPowerSearch extends FpFieldBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-power-search";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "placeholder",
    { name: "fields", reflect: false },
    "disabled",
    "required",
    "optional",
    "open",
  ];

  /** Fields that can be filtered, as an array or a JSON attribute. @property */
  fields: FpSearchField[] = [];
  /** Hint in the search field. @property */
  placeholder: string = "Filter";
  /** Whether the field list or the editor shows. @property */
  open: boolean = false;

  #query = "";
  #active = 0;
  #draft: Draft | null = null;
  #closing = false;
  #cachedValue: string | null = null;
  #cachedFilters: FpSearchFilter[] = [];

  /** The applied filters. */
  get filters(): FpSearchFilter[] {
    if (this.#cachedValue !== this.value) {
      this.#cachedValue = this.value;
      try {
        const parsed: unknown = JSON.parse(this.value || "[]");
        this.#cachedFilters = Array.isArray(parsed) ? (parsed as FpSearchFilter[]) : [];
      } catch {
        this.#cachedFilters = [];
      }
    }
    return this.#cachedFilters.map((filter) => ({ ...filter }));
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("input", this.#onInput, true);
    this.addEventListener("change", this.#holdNative, true);
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("focusin", this.#onFocusIn);
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.addEventListener("pointermove", this.#onPointerMove);
    this.addEventListener("remove", this.#onRemove);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("input", this.#onInput, true);
    this.removeEventListener("change", this.#holdNative, true);
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("focusin", this.#onFocusIn);
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.removeEventListener("pointermove", this.#onPointerMove);
    this.removeEventListener("remove", this.#onRemove);
    this.open = false;
    this.#draft = null;
  }

  /** Opens the field list. */
  show(): void {
    if (this.off || this.open) return;
    this.open = true;
    this.#active = 0;
    this.sync();
  }

  /** Closes the field list or the editor. */
  hide(): void {
    if (!this.open && !this.#draft) return;
    this.open = false;
    this.#draft = null;
    this.sync();
  }

  /** Closes any active popup for this field. */
  protected override dismiss(): void {
    for (const token of this.#tokens()) token.removeAttribute("data-armed");
    this.hide();
  }

  /** Restores the field’s initial state. */
  protected override restore(): void {
    this.#query = "";
    const input = this.#input();
    if (input) input.value = "";
    this.hide();
  }

  get #known(): FpSearchField[] {
    return Array.isArray(this.fields) ? this.fields : [];
  }

  #field(key: string): FpSearchField | undefined {
    return this.#known.find((field) => field.key === key);
  }

  #input(): HTMLInputElement | null {
    return this.querySelector<HTMLInputElement>('[data-fp-part="input"]');
  }

  #tokens(): FpToken[] {
    return [...this.querySelectorAll<FpToken>(FpToken.tagName)];
  }

  #matches(): FpSearchField[] {
    const needle = this.#query.trim().toLowerCase();
    return this.#known.filter((field) => field.label.toLowerCase().includes(needle));
  }

  #describe(filter: FpSearchFilter): string {
    const label = this.#field(filter.field)?.label ?? filter.field;
    return `${label} ${filter.operator} ${filter.value}`;
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    const id = `${this.uid}-control`;
    this.syncLabel(id);
    const field = ensurePart(this, "div", "field");
    ensureGlyph(field, "lead", "funnel");
    const input = ensurePart(field, "input", "input");
    const filters = this.filters;
    this.#syncTokens(field, input, filters);
    if (filters.length && !this.off) {
      const clear = ensurePart(field, "button", "clear");
      clear.type = "button";
      setAttr(clear, "aria-label", "Remove all filters");
      ensureGlyph(clear, "glyph", "x");
      if (field.lastElementChild !== clear) field.append(clear);
    } else {
      removePart(field, "clear");
    }

    const { panel } = this.ensureLayer();
    panel.id = `${this.uid}-panel`;
    const matches = this.open ? this.#matches() : [];
    this.#active = Math.min(Math.max(0, this.#active), Math.max(0, matches.length - 1));
    const editing = this.open && this.#draft !== null;
    if (this.open) {
      panel.dataset.view = editing ? "editor" : matches.length ? "fields" : "none";
      if (editing) this.#syncEditor(panel);
      else this.#syncList(panel, matches);
    }

    const describedBy = this.syncMessage();
    input.id = id;
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.disabled = this.off;
    input.placeholder = this.off && filters.length ? "" : this.placeholder;
    const listing = this.open && !editing && matches.length > 0;
    setAttr(input, "role", "combobox");
    setAttr(input, "aria-autocomplete", "list");
    setAttr(input, "aria-controls", panel.id);
    setAttr(input, "aria-expanded", String(this.open));
    setAttr(input, "aria-describedby", describedBy);
    setAttr(input, "aria-label", this.label ? null : this.placeholder);
    setAttr(input, "aria-activedescendant", listing ? `${this.uid}-item-${this.#active}` : null);

    this.setState(this.open ? "open" : "closed");
    this.pour(this.open, field, 22);
    this.submit({
      value: filters.length ? this.value : null,
      anchor: input,
      missing: filters.length ? "" : "Add a filter",
    });
  }

  #syncTokens(field: HTMLElement, input: HTMLInputElement, filters: FpSearchFilter[]): void {
    const tokens = this.#tokens();
    while (tokens.length > filters.length) tokens.pop()!.remove();
    filters.forEach((filter, index) => {
      let token = tokens[index];
      if (!token) {
        token = document.createElement(FpToken.tagName) as FpToken;
        token.removable = true;
        field.insertBefore(token, input);
      }
      token.dataset.index = String(index);
      token.disabled = this.off;
      let text = token.querySelector<HTMLElement>(':scope > [data-fp-part="text"]');
      if (!text) {
        token.sync();
        text = token.querySelector<HTMLElement>(':scope > [data-fp-part="text"]')!;
      }
      let edit = text.querySelector("button");
      if (!edit) {
        edit = document.createElement("button");
        edit.type = "button";
        edit.setAttribute("data-fp-part", "edit");
        text.replaceChildren(edit);
      }
      setText(edit, this.#describe(filter));
      edit.disabled = this.off;
      token.sync();
    });
  }

  #syncList(panel: HTMLElement, matches: FpSearchField[]): void {
    removePart(panel, "editor");
    const heading = ensurePart(panel, "span", "heading");
    heading.id = `${this.uid}-heading`;
    setText(heading, "Filter by");
    heading.hidden = !matches.length;
    const list = ensurePart(panel, "div", "list");
    setAttr(list, "role", "listbox");
    setAttr(list, "aria-labelledby", heading.id);
    list.hidden = !matches.length;
    while (list.childElementCount > matches.length) list.lastElementChild!.remove();
    matches.forEach((match, index) => {
      let item = list.children[index] as HTMLElement | undefined;
      if (!item) {
        item = document.createElement("div");
        item.setAttribute("data-fp-part", "item");
        item.setAttribute("role", "option");
        list.append(item);
      }
      item.id = `${this.uid}-item-${index}`;
      item.dataset.key = match.key;
      setText(item, match.label);
      setAttr(item, "aria-selected", String(index === this.#active));
    });
    if (matches.length) removePart(panel, "empty");
    else setText(ensurePart(panel, "p", "empty"), "No matching field");
  }

  #syncEditor(panel: HTMLElement): void {
    for (const part of ["heading", "list", "empty"]) removePart(panel, part);
    const draft = this.#draft!;
    const field = this.#field(draft.field)!;
    const editor = ensurePart(panel, "div", "editor");
    setAttr(editor, "role", "group");
    setAttr(editor, "aria-label", `Filter by ${field.label}`);
    if (editor.dataset.key !== `${draft.index}:${draft.field}`) {
      editor.dataset.key = `${draft.index}:${draft.field}`;
      editor.replaceChildren(...this.#editorParts(draft, field));
    }
  }

  #editorParts(draft: Draft, field: FpSearchField): HTMLElement[] {
    const select = (name: string, label: string, options: [string, string][], value: string) => {
      const wrap = document.createElement("span");
      wrap.setAttribute("data-fp-part", "choice");
      const node = document.createElement("select");
      node.name = name;
      node.setAttribute("aria-label", label);
      node.append(...options.map(([key, text]) => new Option(text, key)));
      node.value = value;
      wrap.append(node);
      ensureGlyph(wrap, "glyph", "caret-down");
      return wrap;
    };
    const parts = document.createElement("div");
    parts.setAttribute("data-fp-part", "parts");
    parts.append(
      select(
        "field",
        "Field",
        this.#known.map((known) => [known.key, known.label]),
        draft.field,
      ),
      select(
        "operator",
        "Comparison",
        (field.operators ?? OPERATORS).map((operator) => [operator, operator]),
        draft.operator,
      ),
    );
    if (field.options) {
      parts.append(
        select(
          "value",
          "Value",
          field.options.map((option) => [option, option]),
          draft.value,
        ),
      );
    } else {
      const input = document.createElement("input");
      input.name = "value";
      input.setAttribute("aria-label", "Value");
      input.inputMode = field.type === "number" ? "decimal" : "text";
      input.autocomplete = "off";
      input.value = draft.value;
      parts.append(input);
    }
    const actions = document.createElement("div");
    actions.setAttribute("data-fp-part", "actions");
    for (const [part, text] of [
      ["cancel", "Cancel"],
      ["apply", "Apply"],
    ]) {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("data-fp-part", part);
      button.textContent = text;
      actions.append(button);
    }
    return [parts, actions];
  }

  #edit(key: string, index = -1): void {
    const field = this.#field(key);
    if (!field || this.off) return;
    const current = this.filters[index];
    const same = current?.field === key;
    this.#draft = {
      index,
      field: key,
      operator: same ? current.operator : (field.operators ?? OPERATORS)[0],
      value: same ? current.value : (field.options?.[0] ?? ""),
    };
    this.open = true;
    this.sync();
    this.focusWhenShown(this.querySelector<HTMLElement>('[data-fp-part="parts"] [name="value"]'));
  }

  #store(filters: FpSearchFilter[]): void {
    this.value = filters.length ? JSON.stringify(filters) : "";
    this.sync();
    this.announce("change", { value: this.value, filters: this.filters });
  }

  #close(): void {
    const input = this.#input();
    this.#draft = null;
    this.open = false;
    this.sync();
    this.#closing = true;
    try {
      input?.focus();
    } finally {
      this.#closing = false;
    }
  }

  #apply(): void {
    const draft = this.#draft;
    if (!draft) return;
    const value = draft.value.trim();
    if (!value) {
      this.querySelector<HTMLElement>('[data-fp-part="parts"] [name="value"]')?.focus();
      return;
    }
    const next = { field: draft.field, operator: draft.operator, value };
    const filters = this.filters;
    if (draft.index < 0) filters.push(next);
    else filters[draft.index] = next;
    this.#query = "";
    const input = this.#input();
    if (input) input.value = "";
    this.#close();
    this.#store(filters);
  }

  #holdNative = (event: Event): void => {
    const target = event.target as HTMLInputElement;
    if (target === this.#input() || target.closest('[data-fp-part="editor"]')) {
      event.stopPropagation();
      if (target.name && this.#draft) this.#read(target);
    }
  };

  #read(target: HTMLInputElement | HTMLSelectElement): void {
    const draft = this.#draft!;
    if (target.name === "field") {
      this.#edit(target.value, draft.index);
      this.focusWhenShown(this.querySelector<HTMLElement>('[name="field"]'));
    } else if (target.name === "operator") {
      draft.operator = target.value;
    } else {
      draft.value = target.value;
    }
  }

  #onInput = (event: Event): void => {
    const target = event.target as HTMLInputElement;
    if (target.closest('[data-fp-part="editor"]')) {
      event.stopPropagation();
      if (target.name !== "field" && this.#draft) this.#read(target);
      return;
    }
    if (target !== this.#input()) return;
    event.stopPropagation();
    this.#query = target.value;
    this.#active = 0;
    this.#draft = null;
    this.open = true;
    this.sync();
  };

  #onFocusIn = (event: Event): void => {
    if (this.#closing || event.target !== this.#input() || this.#draft || !this.#known.length) {
      return;
    }
    this.show();
  };

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-fp-part="apply"]')) {
      this.#apply();
    } else if (target.closest('[data-fp-part="cancel"]')) {
      this.#close();
    } else if (target.closest('[data-fp-part="clear"]')) {
      this.#store([]);
      this.#input()?.focus();
    } else if (target.closest('[data-fp-part="edit"]')) {
      const index = Number(target.closest<FpToken>(FpToken.tagName)!.dataset.index);
      this.#edit(this.filters[index].field, index);
    } else if (target.closest('[data-fp-part="item"]')) {
      this.#edit(target.closest<HTMLElement>('[data-fp-part="item"]')!.dataset.key!);
    } else if (target.matches('[data-fp-part="field"], [data-fp-part="input"]') && !this.off) {
      this.#draft = null;
      this.#input()?.focus();
      this.show();
    }
  };

  #onPointerDown = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-fp-part="item"]')) event.preventDefault();
  };

  #onPointerMove = (event: Event): void => {
    const item = (event.target as Element).closest<HTMLElement>('[data-fp-part="item"]');
    if (!item) return;
    const index = [...item.parentElement!.children].indexOf(item);
    if (index === this.#active) return;
    this.#active = index;
    this.sync();
  };

  #onRemove = (event: Event): void => {
    const token = event.target as FpToken;
    if (token.localName !== FpToken.tagName) return;
    event.preventDefault();
    event.stopPropagation();
    const index = Number(token.dataset.index);
    this.#input()?.focus();
    this.#draft = null;
    this.#store(this.filters.filter((_, at) => at !== index));
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement;
    const input = this.#input();
    if (event.key === "Escape" && this.open) {
      event.preventDefault();
      event.stopPropagation();
      this.#close();
      return;
    }
    if (target.closest('[data-fp-part="editor"]')) {
      if (event.key === "Enter" && target.localName !== "button") {
        event.preventDefault();
        this.#apply();
      }
      return;
    }
    if (!input || target !== input || this.off) return;
    const matches = this.#matches();
    const last = this.#tokens().at(-1);
    if (event.key !== "Backspace") last?.removeAttribute("data-armed");
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!this.open) {
        this.show();
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : matches.length - 1;
      this.#active = (this.#active + step) % Math.max(1, matches.length);
      this.sync();
    } else if (event.key === "Enter" && this.open) {
      event.preventDefault();
      const match = matches[this.#active];
      if (match) this.#edit(match.key);
    } else if (event.key === "Backspace" && !input.value && last) {
      event.preventDefault();
      if (last.hasAttribute("data-armed")) {
        this.#store(this.filters.slice(0, -1));
      } else {
        last.setAttribute("data-armed", "");
      }
    } else if (event.key === "Tab") {
      this.hide();
    }
  };
}

FpPowerSearch.define();
