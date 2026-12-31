/**
 * Registers `<fp-option>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";

/** Selectable item, separator or group heading. */
export type FpOptionType = "item" | "divider" | "title";

/** One row of an `fp-select` menu. A selected row shows a check mark. */
export class FpOption extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-option";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["value", "type", "disabled", "selected"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Value submitted when this option is selected. */
  value: string = "";
  /** Row role within the list of options. */
  type: FpOptionType = "item";
  /** Prevents user interaction. */
  disabled: boolean = false;
  /** Whether the option is selected. */
  selected: boolean = false;

  /** Trimmed text of the option. */
  get label(): string {
    return (this.textContent ?? "").trim();
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.tabIndex = -1;
    this._syncSemantics();
  }

  /** Prepares component state before Elena updates the DOM. */
  override willUpdate(): void {
    this._syncSemantics();
  }

  /** Returns true for a selectable row rather than a title or divider. */
  isItem(): boolean {
    return this.type === "item";
  }

  /** Reflects the row role and selection in ARIA attributes. */
  private _syncSemantics(): void {
    if (this.type === "divider") {
      this.setAttribute("role", "separator");
      this.removeAttribute("aria-selected");
      this.removeAttribute("aria-disabled");
      return;
    }
    if (this.type === "title") {
      this.setAttribute("role", "presentation");
      this.removeAttribute("aria-selected");
      this.removeAttribute("aria-disabled");
      return;
    }
    this.setAttribute("role", "option");
    this.setAttribute("aria-selected", this.selected ? "true" : "false");
    this.setAttribute("aria-disabled", this.disabled ? "true" : "false");
  }
}

FpOption.define();
