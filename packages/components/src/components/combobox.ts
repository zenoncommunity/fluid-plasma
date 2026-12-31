/**
 * Registers `<fp-combobox>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretDown } from "@znn/fp-icons/icons/caret-down.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { Anchored } from "../runtime/anchored.ts";
import { emit } from "../runtime/events.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { internals, setFormValue, setValidity } from "../runtime/internals.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpOption } from "./option.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconCaretDown, iconX]);

let comboboxes = 0;

/**
 * A text field that filters a list of `fp-option`s. The list pours from the
 * field as a liquid drop.
 *
 * Arrow keys move through matches, Enter picks, Escape closes and then clears.
 * With `multiple`, picks become chips and Backspace removes the last.
 *
 * Anatomy from `02.12 Combobox` in `design/fluid-plasma.figcraft`.
 *
 * @event input - Fired as the reader types. `detail.query`.
 * @event change - Fired when the picked value changes. `detail.value`.
 * @event combobox-toggle - Fired when the list opens or closes. `detail.open`.
 * @slot - The options.
 */
export class FpCombobox extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-combobox";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "placeholder",
    "disabled",
    "required",
    "optional",
    "loading",
    "multiple",
    "open",
  ];
  /** Opts this custom element into native form association. */
  static formAssociated: boolean = true;

  /** Name sent with the form. @property */
  name: string = "";
  /** Picked value; comma separated with `multiple`. @property */
  value: string = "";
  /** Visible label above the field. @property */
  label: string = "";
  /** Hint shown below the field. @property */
  help: string = "";
  /** Error message; marks the field invalid while set. @property */
  error: string = "";
  /** Hint shown while empty. @property */
  placeholder: string = "";
  /** Prevents interaction and leaves the value out of the form. @property */
  disabled: boolean = false;
  /** Requires a pick before the form submits. @property */
  required: boolean = false;
  /** Marks the field as optional beside its label. @property */
  optional: boolean = false;
  /** Shows a spinner while options load. @property */
  loading: boolean = false;
  /** Picks any number of options. @property */
  multiple: boolean = false;
  /** Whether the list shows. @property */
  open: boolean = false;

  #id = `fp-combobox-${++comboboxes}`;
  #query = "";
  #active = -1;
  #anchored: Anchored | null = null;
  #wasOpen = false;
  #default: string | null = null;
  #formDisabled = false;
  #observer: MutationObserver | null = null;
  #shown: string | null = null;
  #listeningOutside = false;
  #lastActive: FpOption | undefined = undefined;

  /** Form that owns this control, if any. */
  get form(): HTMLFormElement | null {
    return internals(this)?.form ?? null;
  }

  /** Picked values. */
  get values(): string[] {
    const values = this.value.split(",").filter(Boolean);
    return this.multiple ? values : this.value ? [this.value] : [];
  }

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (name === "value" && this.#default !== null) this.#default = newValue ?? "";
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.#default ??= this.getAttribute("value") ?? this.value;
    super.connectedCallback();
    this.addEventListener("input", this.#onInput, true);
    this.addEventListener("change", this.#holdNative, true);
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.addEventListener("pointermove", this.#onPointerMove);
    this.addEventListener("focusout", this.#onFocusOut);
    this.#observer = new MutationObserver((records) => {
      if (
        records.some((record) =>
          [...record.addedNodes, ...record.removedNodes].some(
            (node) => !(node instanceof Element) || !node.hasAttribute("data-fp-part"),
          ),
        )
      ) {
        this.#sync();
      }
    });
    this.#observer.observe(this, { childList: true });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("input", this.#onInput, true);
    this.removeEventListener("change", this.#holdNative, true);
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.removeEventListener("pointermove", this.#onPointerMove);
    this.removeEventListener("focusout", this.#onFocusOut);
    this.#setOutsideListener(false);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#anchored?.dispose();
    this.#anchored = null;
    this.#wasOpen = false;
    this.#lastActive = undefined;
    this.open = false;
  }

  #setOutsideListener(on: boolean): void {
    if (on === this.#listeningOutside) return;
    this.#listeningOutside = on;
    if (on) document.addEventListener("pointerdown", this.#onOutside, true);
    else document.removeEventListener("pointerdown", this.#onOutside, true);
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.label && !this.getAttribute("aria-label")) this.warnMissingAccessibleName();
  }

  /** Restores the initial field state when its form resets. */
  formResetCallback(): void {
    this.value = this.#default ?? "";
    this.#query = "";
    this.#shown = null;
    this.hide();
    this.#sync();
  }

  /** Applies the disabled state inherited from the form or fieldset. */
  formDisabledCallback(disabled: boolean): void {
    this.#formDisabled = disabled;
    this.#sync();
  }

  /** Opens the list. */
  show(): void {
    if (this.#off || this.open) return;
    this.open = true;
    this.#active = -1;
    this.#sync();
    emit(this, "combobox-toggle", { detail: { open: true } });
  }

  /** Closes the list. */
  hide(): void {
    if (!this.open) return;
    this.open = false;
    this.#sync();
    emit(this, "combobox-toggle", { detail: { open: false } });
  }

  get #off(): boolean {
    return this.disabled || this.#formDisabled;
  }

  #input(): HTMLInputElement | null {
    return this.querySelector<HTMLInputElement>('[data-fp-part="input"]');
  }

  #options(): FpOption[] {
    return [...this.querySelectorAll<FpOption>(FpOption.tagName)].filter((option) =>
      option.isItem?.(),
    );
  }

  #matches(): FpOption[] {
    return this.#options().filter((option) => !option.hidden);
  }

  #key(option: FpOption): string {
    return option.getAttribute("value") ?? option.label;
  }

  #sync(): void {
    if (!this.isConnected) return;
    const id = this.#id;
    const row = ensurePart(this, "div", "label-row");
    if (this.firstElementChild !== row) this.prepend(row);
    const label = ensurePart(row, "label", "label");
    label.id = `${id}-label`;
    label.htmlFor = `${id}-input`;
    setText(label, this.label);
    if (this.optional) setText(ensurePart(row, "span", "optional"), "Optional");
    else removePart(row, "optional");

    const field = ensurePart(this, "div", "field");
    const chips = ensurePart(field, "span", "chips");
    const input = ensurePart(field, "input", "input");
    const busy = ensurePart(field, "span", "busy");
    const caret = ensurePart(field, "span", "caret");
    ensureGlyph(caret, "glyph", "caret-down");

    const layer = ensurePart(this, "div", "layer");
    layer.setAttribute("popover", "manual");
    const panel = ensurePart(layer, "div", "panel");
    const list = ensurePart(panel, "div", "list");
    const empty = ensurePart(panel, "p", "empty");
    list.id = `${id}-list`;
    setAttr(list, "role", "listbox");
    setAttr(list, "aria-labelledby", label.id);
    setAttr(list, "aria-multiselectable", this.multiple ? "true" : null);
    for (const option of this.querySelectorAll(`:scope > ${FpOption.tagName}`)) list.append(option);

    const message = ensurePart(this, "p", "message");
    message.id = `${id}-message`;
    setText(message, this.error || this.help);
    message.toggleAttribute("data-error", Boolean(this.error));
    if (this.lastElementChild !== message) this.append(message);

    const options = this.#options();
    const labelMap = new Map<string, string>();
    for (const option of options) labelMap.set(this.#key(option), option.label);
    const values = this.values;
    const valueSet = new Set(values);
    this.#syncChips(chips, values, labelMap);
    input.id = `${id}-input`;
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.disabled = this.#off;
    input.placeholder = values.length && this.multiple ? "" : this.placeholder;
    setAttr(input, "role", "combobox");
    setAttr(input, "aria-autocomplete", "list");
    setAttr(input, "aria-controls", list.id);
    setAttr(input, "aria-expanded", String(this.open));
    setAttr(input, "aria-describedby", this.error || this.help ? message.id : null);
    setAttr(input, "aria-invalid", this.error ? "true" : null);
    setAttr(input, "aria-required", this.required ? "true" : null);
    setAttr(input, "aria-label", this.label ? null : this.getAttribute("aria-label"));

    const committed = this.multiple ? "" : values[0] ? (labelMap.get(values[0]) ?? values[0]) : "";
    if (this.#shown !== committed) {
      this.#shown = committed;
      this.#query = "";
      input.value = committed;
    }

    if (this.loading) {
      if (!busy.querySelector(FpSpinner.tagName)) {
        const spinner = document.createElement(FpSpinner.tagName);
        spinner.setAttribute("variant", "moon");
        spinner.setAttribute("size", "s");
        busy.replaceChildren(spinner);
      }
    } else if (busy.hasChildNodes()) {
      busy.replaceChildren();
    }
    caret.hidden = this.loading;

    const needle = this.#query.trim().toLowerCase();
    const matches: FpOption[] = [];
    for (let i = 0; i < options.length; i++) {
      const option = options[i]!;
      const hidden = Boolean(needle) && !option.label.toLowerCase().includes(needle);
      if (option.hidden !== hidden) option.hidden = hidden;
      if (!option.id) option.id = `${id}-option-${i + 1}`;
      const selected = valueSet.has(this.#key(option));
      if (option.selected !== selected) option.selected = selected;
      setAttr(option, "aria-selected", String(selected));
      if (!this.loading && !hidden) matches.push(option);
    }
    list.hidden = !matches.length;
    setText(empty, matches.length ? "" : this.loading ? "Loading" : "No results");

    if (this.open && needle && this.#active < 0) this.#active = 0;
    this.#active = Math.min(this.#active, matches.length - 1);
    const active = this.open ? matches[this.#active] : undefined;
    for (const option of options) option.toggleAttribute("data-active", option === active);
    setAttr(input, "aria-activedescendant", active?.id ?? null);
    if (active && active !== this.#lastActive) active.scrollIntoView({ block: "nearest" });
    this.#lastActive = active;

    this.setState(this.open ? "open" : "closed");
    this.toggleAttribute("data-off", this.#off);
    this.#setOutsideListener(this.open);
    this.#syncLayer(layer, panel, field);
    this.#syncForm(input, values);
  }

  #syncChips(chips: HTMLElement, values: string[], labelMap: Map<string, string>): void {
    const wanted = this.multiple ? values : [];
    const have = [...chips.children].map((chip) => (chip as HTMLElement).dataset.value);
    if (have.join("\n") !== wanted.join("\n")) {
      chips.replaceChildren(
        ...wanted.map((value) => {
          const chip = document.createElement("span");
          chip.dataset.value = value;
          const remove = document.createElement("button");
          remove.type = "button";
          remove.dataset.remove = value;
          ensureGlyph(remove, "glyph", "x");
          chip.append(document.createElement("span"), remove);
          return chip;
        }),
      );
    }
    for (const chip of chips.children as HTMLCollectionOf<HTMLElement>) {
      const val = chip.dataset.value!;
      const text = labelMap.get(val) ?? val;
      setText(chip.firstElementChild!, text);
      const remove = chip.querySelector("button")!;
      remove.disabled = this.#off;
      setAttr(remove, "aria-label", `Remove ${text}`);
    }
  }

  #syncLayer(layer: HTMLElement, panel: HTMLElement, field: HTMLElement): void {
    if (!this.open && !this.#wasOpen) return;
    this.#anchored ??= new Anchored({
      host: this,
      layer,
      panel,
      trigger: field,
      variant: "fall",
      corner: 22,
      gap: 8,
      placement: () => "bottom",
    });
    if (this.open) panel.style.inlineSize = `${field.offsetWidth}px`;
    if (this.open && !this.#wasOpen) {
      this.#wasOpen = true;
      this.#anchored.show();
    } else if (!this.open && this.#wasOpen) {
      this.#wasOpen = false;
      this.#anchored.hide();
    } else if (this.open) {
      this.#anchored.place();
    }
  }

  #syncForm(anchor: HTMLElement, values: string[]): void {
    if (this.#off || !values.length) setFormValue(this, null);
    else if (this.multiple) {
      const data = new FormData();
      if (this.name) for (const value of values) data.append(this.name, value);
      setFormValue(this, data, this.value);
    } else setFormValue(this, this.value);

    if (this.#off) setValidity(this, {});
    else if (this.error) setValidity(this, { customError: true }, this.error, anchor);
    else if (this.required && !values.length) {
      setValidity(this, { valueMissing: true }, "Choose an option", anchor);
    } else setValidity(this, {});
  }

  #commit(value: string): void {
    if (value === this.value) return;
    this.value = value;
    this.#sync();
    emit(this, "change", { detail: { value } });
  }

  #pick(option: FpOption): void {
    if (option.disabled || option.hasAttribute("disabled")) return;
    const key = this.#key(option);
    this.#query = "";
    this.#shown = null;
    if (this.multiple) {
      const values = this.values;
      const next = values.includes(key)
        ? values.filter((value) => value !== key)
        : [...values, key];
      const input = this.#input();
      if (input) input.value = "";
      this.#commit(next.join(","));
      this.#sync();
      return;
    }
    this.open = false;
    emit(this, "combobox-toggle", { detail: { open: false } });
    this.#commit(key);
    this.#sync();
  }

  #revert(): void {
    this.#shown = null;
    this.#query = "";
    const input = this.#input();
    if (input && this.multiple) input.value = "";
    this.#sync();
  }

  #holdNative = (event: Event): void => {
    if (event.target === this.#input()) event.stopPropagation();
  };

  #onInput = (event: Event): void => {
    const input = this.#input();
    if (!input || event.target !== input) return;
    event.stopPropagation();
    this.#query = input.value;
    this.#active = 0;
    if (!this.multiple && !input.value && this.value) {
      this.#shown = "";
      this.#commit("");
    }
    if (this.open) this.#sync();
    else this.show();
    emit(this, "input", { detail: { query: this.#query } });
  };

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    const remove = target.closest<HTMLButtonElement>("button[data-remove]");
    if (remove) {
      this.#commit(this.values.filter((value) => value !== remove.dataset.remove).join(","));
      this.#input()?.focus();
      return;
    }
    const option = target.closest<FpOption>("fp-option");
    if (option) {
      this.#pick(option);
      return;
    }
    if (target.closest('[data-fp-part="field"]') && !this.#off) {
      this.#input()?.focus();
      this.show();
    }
  };

  #onPointerDown = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-fp-part="layer"]')) event.preventDefault();
  };

  #onPointerMove = (event: Event): void => {
    const option = (event.target as Element).closest<FpOption>("fp-option");
    if (!option || !this.open) return;
    const index = this.#matches().indexOf(option);
    if (index < 0 || index === this.#active) return;
    this.#active = index;
    this.#sync();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const input = this.#input();
    if (!input || event.target !== input || this.#off) return;
    const matches = this.#matches();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const down = event.key === "ArrowDown";
      if (!this.open) this.show();
      const count = this.#matches().length;
      if (!count) return;
      if (this.#active < 0) this.#active = down ? 0 : count - 1;
      else this.#active = (this.#active + (down ? 1 : count - 1)) % count;
      this.#sync();
    } else if (event.key === "Enter") {
      const option = this.open ? matches[this.#active] : undefined;
      if (!option) return;
      event.preventDefault();
      this.#pick(option);
    } else if (event.key === "Escape") {
      if (this.open) {
        event.preventDefault();
        event.stopPropagation();
        this.hide();
        this.#revert();
      } else if (this.value) {
        event.preventDefault();
        this.#shown = null;
        this.#commit("");
        this.#revert();
      }
    } else if (event.key === "Backspace" && this.multiple && !input.value) {
      const values = this.values;
      if (!values.length) return;
      event.preventDefault();
      this.#commit(values.slice(0, -1).join(","));
    } else if (event.key === "Tab") {
      this.hide();
    }
  };

  #onFocusOut = (event: FocusEvent): void => {
    if (event.relatedTarget && this.contains(event.relatedTarget as Node)) return;
    if (!this.open && !this.#query) return;
    this.hide();
    this.#revert();
  };

  #onOutside = (event: Event): void => {
    if (this.open && !event.composedPath().includes(this)) {
      this.hide();
      this.#revert();
    }
  };
}

FpCombobox.define();
