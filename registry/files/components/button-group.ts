/**
 * Registers `<fp-button-group>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";

/**
 * Related buttons read as one control. `attached` joins them in one ink body,
 * `dispersed` keeps them apart.
 *
 * Anatomy from `01.05 Button group` in `design/fluid-plasma.figcraft`.
 *
 * @slot - `fp-button` and `fp-icon-button` elements.
 */
export class FpButtonGroup extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-button-group";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label", "orientation", "variant"];

  /** Accessible name of the group. @property */
  label: string = "Actions";
  /** Direction of the row. @property */
  orientation: "horizontal" | "vertical" = "horizontal";
  /** One joined body, or separate buttons. @property */
  variant: "attached" | "dispersed" = "attached";

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#sync();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #sync(): void {
    setAttr(this, "role", "group");
    setAttr(this, "aria-label", this.getAttribute("aria-labelledby") ? null : this.label);
  }
}

FpButtonGroup.define();
