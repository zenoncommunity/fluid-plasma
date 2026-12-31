/**
 * Registers `<fp-icon-button>` and exports the corresponding element class.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpButton } from "./button.ts";

/**
 * A round button that shows only an icon. `label` is required: it becomes the
 * accessible name. `aria-label` or `aria-labelledby` on the host win over it.
 *
 * Anatomy from `01.04 Icon button` in `design/fluid-plasma.figcraft`.
 */
export class FpIconButton extends FpButton {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-icon-button";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [...FpButton.props, "label"];

  /** Accessible name for the button. @property */
  label: string = "";

  #customIcon: Element | null = null;

  /** Captures a custom icon child before the first light-DOM render. */
  override connectedCallback(): void {
    if (!this.#customIcon && !this.hasAttribute("hydrated")) {
      const child = this.firstElementChild;
      if (child && child.tagName !== "BUTTON" && child.tagName !== "A") {
        this.#customIcon = child;
      }
    }
    super.connectedCallback();
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return this.renderControl(this.icon ? html`<fp-icon name="${this.icon}"></fp-icon>` : nothing);
  }

  /** Keeps a slotted custom icon mounted inside the rendered button. */
  override updated(): void {
    super.updated();
    const control = this.element;
    if (!this.icon && this.#customIcon && control && this.#customIcon.parentElement !== control) {
      control.prepend(this.#customIcon);
    }
  }

  /** Returns the accessible label for the inner control. */
  protected override accessibleLabel(): string {
    return this.getAttribute("aria-label") ?? this.label;
  }

  /** Checks for text or labeling attributes that name this control. */
  protected override hasAccessibleName(): boolean {
    return Boolean(this.accessibleLabel().trim() || this.getAttribute("aria-labelledby"));
  }
}

FpIconButton.define();
