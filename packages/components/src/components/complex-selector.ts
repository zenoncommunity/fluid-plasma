/**
 * Registers `<fp-complex-selector>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretDown } from "@znn/fp-icons/icons/caret-down.ts";
import { iconCaretUp } from "@znn/fp-icons/icons/caret-up.ts";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { iconShieldCheck } from "@znn/fp-icons/icons/shield-check.ts";
import { FpFieldBase } from "../runtime/field-base.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconCaretDown, iconCaretUp, iconCheck, iconShieldCheck]);

const ACROSS_KEYS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
const DOWN_KEYS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

/** Selectable value and its visible label. */
export interface FpSelectorOption {
  /** Value associated with this entry. */
  value: string;
  /** Display text for this entry. */
  label: string;
  /** How the pick reads in the closed field. Defaults to the label. */
  summary?: string;
  /** Prevents user interaction. */
  disabled?: boolean;
}

/** Named group of choices in the complex selector. */
export interface FpSelectorGroup {
  /** Name identifying this entry. */
  name: string;
  /** Display text for this entry. */
  label: string;
  /** Choices belonging to this group. */
  options: FpSelectorOption[];
}

/**
 * One field for a choice made of several parts, such as which token pays and
 * how. Its panel holds one row of choices per part.
 *
 * Arrow Left and Arrow Right pick within a part, Arrow Up and Arrow Down move
 * between parts, and Escape closes. The value reads like `token=znn&plasma=fused`.
 *
 * Anatomy from `02.13 Complex selector` in `design/fluid-plasma.figcraft`.
 *
 * @event change - Fired when a part changes. `detail.value` and `detail.picks`.
 * @event selector-toggle - Fired when the panel opens or closes. `detail.open`.
 */
export class FpComplexSelector extends FpFieldBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-complex-selector";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "placeholder",
    { name: "groups", reflect: false },
    "icon",
    "loading",
    "disabled",
    "required",
    "optional",
    "open",
  ];

  /** Parts of the choice, as an array or a JSON attribute. @property */
  groups: FpSelectorGroup[] = [];
  /** Text shown while nothing is picked. @property */
  placeholder: string = "Choose";
  /** Icon at the start of the field. @property */
  icon: string = "shield-check";
  /** Shows a spinner while the parts load. @property */
  loading: boolean = false;
  /** Whether the panel shows. @property */
  open: boolean = false;

  #groupsRef: FpSelectorGroup[] | null = null;

  /** The picked value of each part. */
  get picks(): Record<string, string> {
    return Object.fromEntries(new URLSearchParams(this.value));
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.open = false;
  }

  /** Opens the panel and focuses the picked choice. */
  show(): void {
    if (this.off || this.loading || this.open) return;
    this.open = true;
    this.sync();
    this.focusWhenShown(this.querySelector<HTMLElement>('[role="radio"][tabindex="0"]'));
    this.announce("selector-toggle", { open: true });
  }

  /** Closes the panel, returning focus to the field when asked. */
  hide(returnFocus: boolean = false): void {
    if (!this.open) return;
    this.open = false;
    this.sync();
    if (returnFocus) this.#field()?.focus();
    this.announce("selector-toggle", { open: false });
  }

  /** Closes any active popup for this field. */
  protected override dismiss(): void {
    this.hide();
  }

  /** Restores the field’s initial state. */
  protected override restore(): void {
    this.hide();
  }

  #field(): HTMLButtonElement | null {
    return this.querySelector<HTMLButtonElement>(':scope > [data-fp-part="field"]');
  }

  get #parts(): FpSelectorGroup[] {
    return Array.isArray(this.groups) ? this.groups : [];
  }

  #summary(picks: Record<string, string>): string {
    return this.#parts
      .map((group) => group.options.find((option) => option.value === picks[group.name]))
      .filter((option) => option !== undefined)
      .map((option) => option.summary ?? option.label)
      .join(", ");
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    const picks = this.picks;
    const id = `${this.uid}-control`;
    const label = this.syncLabel(id);
    const field = ensurePart(this, "button", "field");
    field.type = "button";
    field.id = id;
    field.disabled = this.off;
    ensureGlyph(field, "lead", this.icon);
    const value = ensurePart(field, "span", "value");
    value.id = `${this.uid}-value`;
    const summary = this.#summary(picks);
    setText(value, this.loading ? "Loading" : summary || this.placeholder);
    value.toggleAttribute("data-empty", this.loading || !summary);
    const trail = ensurePart(field, "span", "trail");
    if (this.loading) {
      removePart(trail, "glyph");
      if (!trail.querySelector(FpSpinner.tagName)) {
        const spinner = document.createElement(FpSpinner.tagName) as FpSpinner;
        spinner.variant = "moon";
        spinner.size = "s";
        trail.append(spinner);
      }
    } else {
      trail.querySelector(FpSpinner.tagName)?.remove();
      ensureGlyph(trail, "glyph", this.open ? "caret-up" : "caret-down");
    }

    const { panel } = this.ensureLayer();
    panel.id = `${this.uid}-panel`;
    setAttr(panel, "role", "dialog");
    setAttr(panel, "aria-label", this.label || this.getAttribute("aria-label") || "Choices");
    this.#syncGroups(panel, picks);

    const describedBy = this.syncMessage();
    setAttr(field, "aria-haspopup", "dialog");
    setAttr(field, "aria-controls", panel.id);
    setAttr(field, "aria-expanded", String(this.open));
    setAttr(field, "aria-busy", this.loading ? "true" : null);
    setAttr(field, "aria-describedby", describedBy);
    setAttr(field, "aria-labelledby", label ? `${label.id} ${value.id}` : null);
    setAttr(field, "aria-label", label ? null : this.getAttribute("aria-label"));

    this.setState(this.open ? "open" : "closed");
    if (this.open) panel.style.inlineSize = `${field.offsetWidth}px`;
    this.pour(this.open, field, 22);
    const complete = this.#parts.every((group) => picks[group.name]);
    this.submit({
      value: this.value || null,
      anchor: field,
      missing: this.value && complete ? "" : "Choose every part",
    });
  }

  #syncGroups(panel: HTMLElement, picks: Record<string, string>): void {
    const parts = this.#parts;
    if (this.#groupsRef !== parts) {
      this.#groupsRef = parts;
      const signature = JSON.stringify(parts);
      if (panel.dataset.signature !== signature) {
        panel.dataset.signature = signature;
        panel.replaceChildren(
          ...parts.flatMap((group, index) => {
            const heading = document.createElement("span");
            heading.setAttribute("data-fp-part", "heading");
            heading.id = `${this.uid}-group-${index}`;
            heading.textContent = group.label;
            const row = document.createElement("div");
            row.setAttribute("data-fp-part", "choices");
            row.setAttribute("role", "radiogroup");
            row.setAttribute("aria-labelledby", heading.id);
            row.dataset.group = group.name;
            row.append(
              ...group.options.map((option) => {
                const button = document.createElement("button");
                button.type = "button";
                button.setAttribute("role", "radio");
                button.dataset.value = option.value;
                button.disabled = Boolean(option.disabled);
                const text = document.createElement("span");
                text.textContent = option.label;
                button.append(text);
                return button;
              }),
            );
            return [heading, row];
          }),
        );
      }
    }
    for (const row of panel.querySelectorAll<HTMLElement>('[role="radiogroup"]')) {
      const choices = [...row.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
      const checked = choices.find((choice) => choice.dataset.value === picks[row.dataset.group!]);
      const tabbed = checked ?? choices.find((choice) => !choice.disabled);
      for (const choice of choices) {
        setAttr(choice, "aria-checked", String(choice === checked));
        choice.tabIndex = choice === tabbed ? 0 : -1;
        if (choice === checked) {
          const glyph = ensureGlyph(choice, "check", "check");
          if (choice.firstElementChild !== glyph) choice.prepend(glyph);
        } else {
          removePart(choice, "check");
        }
      }
    }
  }

  #pick(choice: HTMLButtonElement): void {
    const group = choice.parentElement!.dataset.group!;
    const picks = { ...this.picks, [group]: choice.dataset.value! };
    const value = new URLSearchParams(
      this.#parts.filter((part) => picks[part.name]).map((part) => [part.name, picks[part.name]]),
    ).toString();
    if (value === this.value) return;
    this.value = value;
    this.sync();
    this.announce("change", { value, picks: this.picks });
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    const choice = target.closest<HTMLButtonElement>('[role="radio"]');
    if (choice) {
      this.#pick(choice);
      return;
    }
    if (!this.#field()?.contains(target)) return;
    if (this.open) this.hide();
    else this.show();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLButtonElement;
    if (event.key === "Escape" && this.open) {
      event.preventDefault();
      event.stopPropagation();
      this.hide(true);
      return;
    }
    if (event.key === "ArrowDown" && target === this.#field()) {
      event.preventDefault();
      this.show();
      return;
    }
    if (target.getAttribute("role") !== "radio") return;
    const row = target.parentElement!;
    const rows = [...row.parentElement!.querySelectorAll<HTMLElement>('[role="radiogroup"]')];
    const across = ACROSS_KEYS[event.key];
    const down = DOWN_KEYS[event.key];
    if (across) {
      event.preventDefault();
      const choices = [...row.querySelectorAll<HTMLButtonElement>('[role="radio"]:enabled')];
      const next = choices[(choices.indexOf(target) + across + choices.length) % choices.length];
      this.#pick(next);
      next.focus();
    } else if (down) {
      event.preventDefault();
      const next = rows[(rows.indexOf(row) + down + rows.length) % rows.length];
      next.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus();
    }
  };
}

FpComplexSelector.define();
