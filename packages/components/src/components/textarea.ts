/**
 * Registers `<fp-textarea>` and exports the corresponding element class.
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
 * A multi-line text field with label, help and error text.
 *
 * @attr {boolean} hide-label - Keeps the label for assistive technology and hides it on screen.
 */
export class FpTextarea extends FpFormControl {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-textarea";
  /** Selector for the inner control managed by Elena. */
  static override element: string = "textarea";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "placeholder",
    "rows",
    "resize",
    "disabled",
    "required",
    "readonly",
    "minlength",
    "maxlength",
    "optional",
    "info",
    "size",
  ];

  /** Hint shown while empty. @property */
  placeholder: string = "";
  /** Visible lines before scrolling. @property */
  rows: number = 3;
  /** `auto` grows with the content where the browser supports it. @property */
  resize: "vertical" | "none" | "auto" = "vertical";
  /** Shows the value but prevents editing. @property */
  readonly: boolean = false;
  /** Minimum number of characters. @property */
  minlength: string = "";
  /** Maximum number of characters. @property */
  maxlength: string = "";

  /** Native control used for input and validation. */
  protected override get control(): HTMLTextAreaElement | null {
    return this.element as HTMLTextAreaElement | null;
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const id = this.controlId;
    const attr = (name: string, value: string) => (value ? html`${name}="${value}"` : nothing);
    return html`
      ${this.renderLabel()}
      <div class="field">
        <textarea
          id="${id}"
          rows="${this.rows}"
          ${attr("name", this.name)}
          ${attr("placeholder", this.placeholder)}
          ${attr("minlength", this.minlength)}
          ${attr("maxlength", this.maxlength)}
          ${attr("aria-label", this.label ? "" : (this.getAttribute("aria-label") ?? ""))}
          ${attr("aria-describedby", this.describedBy)}
          ${this.error ? html`aria-invalid="true"` : nothing}
          ${this.disabled ? "disabled" : nothing}
          ${this.required ? "required" : nothing}
          ${this.readonly ? "readonly" : nothing}
        ></textarea>
      </div>
      ${this.renderMessage()}
    `;
  }
}

FpTextarea.define();

/** Supported values of `FpTextarea.resize`. */
export type FpTextareaResize = FpTextarea["resize"];
