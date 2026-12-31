/**
 * Registers `<fp-input>` and exports the corresponding element class.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpIcon } from "@znn/fp-icons";
import { iconInfo } from "@znn/fp-icons/icons/info.ts";
import { FpFormControl } from "../runtime/form-control.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import "./tooltip.ts";

FpIcon.provide([iconInfo]);

/**
 * A single-line text field with label, help and error text.
 *
 * @attr {boolean} hide-label - Keeps the label for assistive technology and hides it on screen.
 */
export class FpInput extends FpFormControl {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-input";
  /** Selector for the inner control managed by Elena. */
  static override element: string = "input";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "type",
    "label",
    "help",
    "error",
    "placeholder",
    "leading",
    "trailing",
    "disabled",
    "required",
    "readonly",
    "pattern",
    "min",
    "max",
    "step",
    "minlength",
    "maxlength",
    "autocomplete",
    "inputmode",
    "optional",
    "info",
    "size",
  ];

  /** Native input type, such as text, email, number or password. @property */
  type: string = "text";
  /** Hint shown while empty. @property */
  placeholder: string = "";
  /** Text shown inside the field before the value, such as a currency. @property */
  leading: string = "";
  /** Text shown inside the field after the value, such as a unit. @property */
  trailing: string = "";
  /** Shows the value but prevents editing. @property */
  readonly: boolean = false;
  /** Regular expression the value must match. @property */
  pattern: string = "";
  /** Minimum for number and date types. @property */
  min: string = "";
  /** Maximum for number and date types. @property */
  max: string = "";
  /** Step for number and date types. @property */
  step: string = "";
  /** Minimum number of characters. @property */
  minlength: string = "";
  /** Maximum number of characters. @property */
  maxlength: string = "";
  /** Autofill hint, such as email or one-time-code. @property */
  autocomplete: string = "";
  /** Virtual keyboard hint, such as numeric or decimal. @property */
  inputmode: string = "";

  /** Native control used for input and validation. */
  protected override get control(): HTMLInputElement | null {
    return this.element as HTMLInputElement | null;
  }

  /** Returns the accessible label for the inner control. */
  protected accessibleLabel(): string {
    return this.getAttribute("aria-label") ?? "";
  }

  /** Builds the leading or trailing adornment when content is available. */
  protected renderAffix(
    part: "leading" | "trailing",
    content: string,
  ): ReturnType<typeof html> | typeof nothing {
    return content ? html`<span class="affix" data-part="${part}">${content}</span>` : nothing;
  }

  /** Builds the trailing controls for the input. */
  protected renderEnd(): ReturnType<typeof html> | typeof nothing {
    return this.renderAffix("trailing", this.trailing);
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const id = this.controlId;
    const attr = (name: string, value: string) => (value ? html`${name}="${value}"` : nothing);
    return html`
      ${this.renderLabel()}
      <div class="field">
        ${this.renderAffix("leading", this.leading)}
        <input
          id="${id}"
          type="${this.type}"
          value="${this.defaultValue}"
          ${attr("name", this.name)}
          ${attr("placeholder", this.placeholder)}
          ${attr("pattern", this.pattern)}
          ${attr("min", this.min)}
          ${attr("max", this.max)}
          ${attr("step", this.step)}
          ${attr("minlength", this.minlength)}
          ${attr("maxlength", this.maxlength)}
          ${attr("autocomplete", this.autocomplete)}
          ${attr("inputmode", this.inputmode)}
          ${attr("aria-label", this.label ? "" : this.accessibleLabel())}
          ${attr("aria-describedby", this.describedBy)}
          ${this.error ? html`aria-invalid="true"` : nothing}
          ${this.disabled ? "disabled" : nothing}
          ${this.required ? "required" : nothing}
          ${this.readonly ? "readonly" : nothing}
        />
        ${this.renderEnd()}
      </div>
      ${this.renderMessage()}
    `;
  }
}

FpInput.define();
