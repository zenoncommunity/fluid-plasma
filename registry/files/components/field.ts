/**
 * Registers `<fp-field>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";

/**
 * Lays out a label, any control, and help or error text. Use it around
 * controls that don't carry their own label, such as native inputs,
 * fp-select or a group of checkboxes. Mark text with slot="help" or
 * slot="error". The label row follows `02.01 Input` in
 * `design/fluid-plasma.figcraft`.
 *
 * @attr {boolean} optional - Marks the field as optional beside its label.
 * @attr {boolean} hide-label - Keeps the label for assistive technology and hides it on screen.
 */
export class FpField extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-field";
}

FpField.define();
