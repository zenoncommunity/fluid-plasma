/**
 * Registers `<fp-label>` and exports the corresponding element class.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpBase } from "../runtime/fp-base.ts";

/**
 * A form label. Renders a native `<label>`, so `for` points it at any
 * control on the page by id.
 *
 * @attr {boolean} optional - Appends a muted "Optional".
 * @attr {boolean} visually-hidden - Keeps the label for assistive technology and hides it on screen.
 */
export class FpLabel extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-label";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["for", "tone", "required", "clip"];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "label";

  /** Id of the control this label names. @property */
  for: string = "";
  /** Text color role. @property */
  tone: "default" | "strong" | "muted" | "inactive" | "inverse" = "muted";
  /** Appends a required marker. @property */
  required: boolean = false;
  /** Truncates to one line with an ellipsis. @property */
  clip: boolean = false;

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return html`<label ${this.for ? html`for="${this.for}"` : nothing}>${this.text}</label>`;
  }
}

FpLabel.define();

/** Supported values of `FpLabel.tone`. */
export type FpLabelTone = FpLabel["tone"];
