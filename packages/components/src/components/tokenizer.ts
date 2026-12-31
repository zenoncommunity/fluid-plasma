/**
 * Registers `<fp-token>` and `<fp-tokenizer>` and exports the corresponding element classes.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { emit } from "../runtime/events.ts";
import { FpFieldBase } from "../runtime/field-base.ts";
import { animateNode, flowParts, SPRING_EASING } from "../runtime/flow.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpOption } from "./option.ts";

FpIcon.provide([iconX]);

/** Supported token tone values for `fp-token`. */
export type FpTokenTone = "neutral" | "zen" | "quasar" | "plasma";
/** Supported token size values for `fp-token`. */
export type FpTokenSize = "s" | "m";

/**
 * A short value that can be taken away, such as a picked recipient or filter.
 *
 * Anatomy from `02.09 Token` in `design/fluid-plasma.figcraft`.
 *
 * @event remove - Fired when the remove button is pressed. Cancel it to keep the token.
 * @slot - The token text.
 */
export class FpToken extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-token";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["tone", "size", "removable", "disabled", "icon"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Fill of the token. @property */
  tone: FpTokenTone = "neutral";
  /** Height, 28 or 22 pixels. @property */
  size: FpTokenSize = "m";
  /** Adds a remove button. @property */
  removable: boolean = false;
  /** Dims the token and disables removal. @property */
  disabled: boolean = false;
  /** Icon before the text. @property */
  icon: string = "";

  #observer: MutationObserver | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#observer = new MutationObserver((records) => {
      if (
        records.some((record) =>
          [...record.addedNodes, ...record.removedNodes].some(
            (node) => !(node instanceof Element) || !node.hasAttribute("data-fp-part"),
          ),
        )
      ) {
        this.sync();
      }
    });
    this.#observer.observe(this, { childList: true });
    this.sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.sync();
  }

  /** The text without the remove button. */
  get label(): string {
    return (this.querySelector(':scope > [data-fp-part="text"]')?.textContent ?? "").trim();
  }

  /** Brings the parts up to date at once. */
  sync(): void {
    if (!this.isConnected) return;
    this.toggleAttribute("data-off", Boolean(this.disabled));
    const text = ensurePart(this, "span", "text");
    adoptChildren(this, () => text);
    if (this.icon) {
      const lead = ensureGlyph(this, "lead", this.icon);
      if (this.firstElementChild !== lead) this.prepend(lead);
    } else {
      removePart(this, "lead");
    }
    if (!this.removable) {
      removePart(this, "remove");
      return;
    }
    const remove = ensurePart(this, "button", "remove");
    remove.type = "button";
    remove.disabled = this.disabled;
    setAttr(remove, "aria-label", `Remove ${this.label}`);
    ensureGlyph(remove, "glyph", "x");
    if (this.lastElementChild !== remove) this.append(remove);
  }

  /** Springs the token in, for one added after the page is showing. */
  enter(): void {
    animateNode(
      this,
      [
        { transform: "translateX(24px) scale(.5, .8)", opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 340, easing: SPRING_EASING },
    );
  }

  /** Shrinks the token away, removes it and slides `around` into the gap. */
  leave(around: () => Element[] = () => [...(this.parentElement?.children ?? [])]): void {
    this.setAttribute("data-leaving", "");
    const gone = (): void => flowParts(around, () => this.remove());
    const out = animateNode(
      this,
      [
        { transform: "none", opacity: 1 },
        { transform: "scale(.4)", opacity: 0 },
      ],
      { duration: 160, easing: "ease-in", fill: "forwards" },
    );
    if (out) out.onfinish = gone;
    else this.remove();
  }

  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest('[data-fp-part="remove"]');
    if (!button || this.disabled || this.hasAttribute("data-leaving")) return;
    event.stopPropagation();
    if (emit(this, "remove", { cancelable: true, detail: { value: this.label } })) this.leave();
  };
}

FpToken.define();

/**
 * A field that turns typed values into tokens. Enter or a comma makes one. With
 * `fp-option` children it suggests values as the reader types.
 *
 * On an empty field, Backspace first marks the last token and then removes it.
 * The arrow keys move through suggestions and Escape closes them.
 *
 * Anatomy from `02.10 Tokenizer` in `design/fluid-plasma.figcraft`. Interaction
 * from `spikes/fluid-button/parts.js`.
 *
 * @event input - Fired as the reader types. `detail.query`.
 * @event change - Fired when a token is added or removed. `detail.value`.
 * @slot - Suggested values as `fp-option`s.
 */
export class FpTokenizer extends FpFieldBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-tokenizer";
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
    "open",
  ];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Hint shown while there are no tokens. @property */
  placeholder: string = "";
  /** Whether suggestions show. @property */
  open: boolean = false;

  #query = "";
  #active = 0;
  #lastActive: FpOption | undefined = undefined;

  /** The tokens in order. */
  get values(): string[] {
    return this.value.split(",").filter(Boolean);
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
    for (const token of this.querySelectorAll(`${FpToken.tagName}[data-leaving]`)) token.remove();
    this.#lastActive = undefined;
    this.open = false;
  }

  /** Adds a token unless it is empty or already there. */
  add(text: string): boolean {
    const value = text.trim().replaceAll(",", "");
    if (!value || this.off || this.values.includes(value)) return false;
    flowParts(
      () => this.#flowing(),
      () => this.#store([...this.values, value]),
    );
    this.#tokens().at(-1)?.enter();
    this.#say(`${this.#labelOf(value)} added`);
    this.announce("change", { value: this.value });
    return true;
  }

  /** Takes one token away. */
  discard(value: string): void {
    if (this.off || !this.values.includes(value)) return;
    const token = this.#tokens().find((node) => node.dataset.value === value);
    const text = this.#labelOf(value);
    token?.leave(() => this.#flowing());
    this.#store(this.values.filter((entry) => entry !== value));
    this.#say(`${text} removed`);
    this.announce("change", { value: this.value });
  }

  /** Removes every token. */
  clear(): void {
    if (this.off || !this.value) return;
    this.#store([]);
    this.#say("All removed");
    this.announce("change", { value: this.value });
  }

  /** Opens the suggestions. */
  show(): void {
    if (this.off || this.open) return;
    this.open = true;
    this.#active = 0;
    this.sync();
  }

  /** Closes the suggestions. */
  hide(): void {
    if (!this.open) return;
    this.open = false;
    this.sync();
  }

  /** Closes any active popup for this field. */
  protected override dismiss(): void {
    this.#disarm();
    this.hide();
  }

  /** Restores the field’s initial state. */
  protected override restore(): void {
    this.#query = "";
    const input = this.#input();
    if (input) input.value = "";
    this.hide();
  }

  #store(values: string[]): void {
    this.value = values.join(",");
    this.sync();
  }

  #say(text: string): void {
    const live = this.querySelector('[data-fp-part="live"]');
    if (live) live.textContent = text;
  }

  #input(): HTMLInputElement | null {
    return this.querySelector<HTMLInputElement>('[data-fp-part="input"]');
  }

  #tokens(): FpToken[] {
    return [...this.querySelectorAll<FpToken>(`${FpToken.tagName}:not([data-leaving])`)];
  }

  #flowing(): Element[] {
    return [...(this.querySelector(':scope > [data-fp-part="field"]')?.children ?? [])];
  }

  #options(): FpOption[] {
    return [...this.querySelectorAll<FpOption>(FpOption.tagName)];
  }

  #key(option: FpOption): string {
    return option.getAttribute("value") ?? option.label;
  }

  #labelOf(value: string): string {
    return this.#options().find((option) => this.#key(option) === value)?.label ?? value;
  }

  #matches(): FpOption[] {
    return this.#options().filter((option) => !option.hidden);
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    const id = `${this.uid}-control`;
    const label = this.syncLabel(id);
    const field = ensurePart(this, "div", "field");
    const input = ensurePart(field, "input", "input");
    const values = this.values;
    this.#syncTokens(field, input, values);

    if (values.length && !this.off) {
      const clear = ensurePart(field, "button", "clear");
      clear.type = "button";
      setAttr(clear, "aria-label", "Remove all");
      ensureGlyph(clear, "glyph", "x");
      if (field.lastElementChild !== clear) field.append(clear);
    } else {
      removePart(field, "clear");
    }

    const { panel } = this.ensureLayer();
    const list = ensurePart(panel, "div", "list");
    const empty = ensurePart(panel, "p", "empty");
    list.id = `${this.uid}-list`;
    setAttr(list, "role", "listbox");
    setAttr(list, "aria-labelledby", label?.id ?? null);
    for (const option of this.querySelectorAll(`:scope > ${FpOption.tagName}`)) list.append(option);
    const options = this.#options();
    const valueSet = new Set(values);
    const needle = this.#query.trim().toLowerCase();
    const matches: FpOption[] = [];
    for (let index = 0; index < options.length; index++) {
      const option = options[index]!;
      const hidden =
        valueSet.has(this.#key(option)) || !option.label.toLowerCase().includes(needle);
      if (option.hidden !== hidden) option.hidden = hidden;
      if (!option.id) option.id = `${this.uid}-option-${index}`;
      if (!hidden) matches.push(option);
    }
    const none = !matches.length && needle !== "" && options.length > 0;
    list.hidden = !matches.length;
    setText(empty, none ? "No matches" : "");
    const showing = this.open && (matches.length > 0 || none);
    this.#active = Math.min(Math.max(0, this.#active), Math.max(0, matches.length - 1));
    const active = showing ? matches[this.#active] : undefined;
    for (const option of options) option.toggleAttribute("data-active", option === active);

    const live = ensurePart(this, "span", "live");
    setAttr(live, "aria-live", "polite");
    const describedBy = this.syncMessage();
    input.id = id;
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.disabled = this.off;
    input.placeholder = values.length ? "" : this.placeholder;
    setAttr(input, "role", "combobox");
    setAttr(input, "aria-autocomplete", "list");
    setAttr(input, "aria-controls", list.id);
    setAttr(input, "aria-expanded", String(showing));
    setAttr(input, "aria-describedby", describedBy);
    setAttr(input, "aria-invalid", this.error ? "true" : null);
    setAttr(input, "aria-label", this.label ? null : this.getAttribute("aria-label"));
    setAttr(input, "aria-activedescendant", active?.id ?? null);
    if (active && active !== this.#lastActive) active.scrollIntoView({ block: "nearest" });
    this.#lastActive = active;

    this.setState(showing ? "open" : "closed");
    if (showing) panel.style.inlineSize = `${field.offsetWidth}px`;
    this.pour(showing, field, 22);

    let formValue: FormData | null = null;
    if (!this.off && values.length) {
      formValue = new FormData();
      if (this.name) for (const value of values) formValue.append(this.name, value);
    }
    this.submit({
      value: formValue,
      anchor: input,
      missing: values.length ? "" : "Add at least one value",
    });
  }

  #syncTokens(field: HTMLElement, input: HTMLInputElement, values: string[]): void {
    const have = new Map(this.#tokens().map((token) => [token.dataset.value!, token]));
    let before: Element = input;
    for (const value of [...values].reverse()) {
      let token = have.get(value);
      have.delete(value);
      if (!token) {
        token = document.createElement(FpToken.tagName) as FpToken;
        token.dataset.value = value;
        token.removable = true;
        token.textContent = this.#labelOf(value);
      }
      let next = token.nextElementSibling;
      while (next?.hasAttribute("data-leaving")) next = next.nextElementSibling;
      if (next !== before) field.insertBefore(token, before);
      before = token;
      token.disabled = this.off;
      token.sync();
    }
    for (const token of have.values()) token.remove();
  }

  #disarm(): void {
    for (const token of this.#tokens()) token.removeAttribute("data-armed");
  }

  #take(text: string): void {
    this.add(text);
    this.#query = "";
    this.#active = 0;
    const input = this.#input();
    if (input) input.value = "";
    this.sync();
  }

  #holdNative = (event: Event): void => {
    if (event.target === this.#input()) event.stopPropagation();
  };

  #onInput = (event: Event): void => {
    const input = this.#input();
    if (!input || event.target !== input) return;
    event.stopPropagation();
    this.#disarm();
    if (input.value.includes(",")) {
      const parts = input.value.split(",");
      const rest = parts.pop()!;
      for (const part of parts) this.add(part);
      input.value = rest.trimStart();
    }
    this.#query = input.value;
    this.#active = 0;
    this.open = true;
    this.sync();
    this.announce("input", { query: this.#query });
  };

  #onFocusIn = (event: Event): void => {
    if (event.target === this.#input()) this.show();
  };

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-fp-part="clear"]')) {
      this.clear();
      this.#input()?.focus();
      return;
    }
    const option = target.closest<FpOption>(FpOption.tagName);
    if (option) {
      if (!option.disabled) this.#take(this.#key(option));
      return;
    }
    if (target.matches('[data-fp-part="field"], [data-fp-part="input"]') && !this.off) {
      this.#input()?.focus();
      this.show();
    }
  };

  #onPointerDown = (event: Event): void => {
    if ((event.target as Element).closest('[data-fp-part="layer"]')) event.preventDefault();
  };

  #onPointerMove = (event: Event): void => {
    const option = (event.target as Element).closest<FpOption>(FpOption.tagName);
    if (!option || !this.open) return;
    const index = this.#matches().indexOf(option);
    if (index < 0 || index === this.#active) return;
    this.#active = index;
    this.sync();
  };

  #onRemove = (event: Event): void => {
    const token = event.target as FpToken;
    if (token.localName !== FpToken.tagName) return;
    event.preventDefault();
    event.stopPropagation();
    this.#input()?.focus();
    this.discard(token.dataset.value!);
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const input = this.#input();
    if (!input || event.target !== input || this.off) return;
    const matches = this.open ? this.#matches() : [];
    const last = this.#tokens().at(-1);
    if (event.key !== "Backspace") this.#disarm();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!this.open) {
        this.show();
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : matches.length - 1;
      this.#active = (this.#active + step) % Math.max(1, matches.length);
      this.sync();
    } else if (event.key === "Enter") {
      const match = matches[this.#active];
      if (!match && !input.value.trim()) return;
      event.preventDefault();
      this.#take(match ? this.#key(match) : input.value);
    } else if (event.key === "Escape" && this.open) {
      event.preventDefault();
      event.stopPropagation();
      this.hide();
    } else if (event.key === "Backspace" && !input.value && last) {
      event.preventDefault();
      if (last.hasAttribute("data-armed")) this.discard(last.dataset.value!);
      else {
        last.setAttribute("data-armed", "");
        this.#say(`Press Backspace again to remove ${last.label}`);
      }
    } else if (event.key === "Tab") {
      this.hide();
    }
  };
}

FpTokenizer.define();
