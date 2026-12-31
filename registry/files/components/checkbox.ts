/**
 * Registers `<fp-checkbox>` and exports the corresponding element class.
 *
 * @module
 */

import type { html } from "@elenajs/core";
import { FpChoiceControl } from "../runtime/form-control.ts";

/** A checkbox with its label text. */
export class FpCheckbox extends FpChoiceControl {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-checkbox";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "name",
    "value",
    "checked",
    "indeterminate",
    "disabled",
    "required",
    "readonly",
    "error",
  ];

  /** Shows a mixed state; cleared when the user toggles. @property */
  indeterminate: boolean = false;

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return this.renderChoice({ type: "checkbox" });
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    super.updated();
    if (this.input) this.input.indeterminate = this.indeterminate;
  }

  /** Updates component state after reading the native input. */
  protected override pulled(): void {
    this.indeterminate = false;
  }
}

FpCheckbox.define();
