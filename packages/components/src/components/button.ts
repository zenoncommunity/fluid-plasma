/**
 * Registers `<fp-button>` and exports the corresponding element class.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpBase } from "../runtime/fp-base.ts";
import {
  mountBlobSpinner,
  type BlobSpinnerHandle,
  type BlobSpinnerTone,
} from "../runtime/motion/blob-spinner.ts";
import { setAttr } from "../runtime/parts.ts";

const NAME_ATTRIBUTES = ["aria-label", "aria-labelledby"];
const STATE_ATTRIBUTES = ["aria-controls", "aria-expanded", "aria-pressed"];
const FORWARDED_ATTRIBUTES = [...NAME_ATTRIBUTES, ...STATE_ATTRIBUTES];

/**
 * A button. Renders a native `<button>`, so it submits and resets forms
 * without extra wiring. With `href` it renders a link instead.
 *
 * `aria-label`, `aria-labelledby`, `aria-controls`, `aria-expanded` and
 * `aria-pressed` on the host are forwarded to the native control.
 *
 * Anatomy from `01.02 Button` and `01.03 Nested button` in
 * `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the button is activated.
 * @cssprop --fp-button-radius - Corner radius.
 */
export class FpButton extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-button";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "variant",
    "size",
    "type",
    "name",
    "value",
    "icon",
    "trailing",
    "href",
    "disabled",
    "loading",
  ];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "button, a";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["focus", "blur"];

  /** Host attributes that trigger attributeChangedCallback. */
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, ...FORWARDED_ATTRIBUTES];
  }

  /** Visual emphasis. Use one primary per view. @property */
  variant: "primary" | "secondary" | "destructive" | "outline" | "ghost" | "nested" = "primary";
  /** Height: 32px, then 40px, 48px and 56px at the smallest viewport. @property */
  size: "s" | "m" | "l" | "xl" = "m";
  /** Role inside a form. @property */
  type: "button" | "submit" | "reset" = "button";
  /** Name sent with the form when this button submits it. @property */
  name: string = "";
  /** Value sent with `name`. @property */
  value: string = "";
  /** Name of an fp-icon shown before the text. @property */
  icon: string = "";
  /** Name of an fp-icon shown after the text. @property */
  trailing: string = "";
  /** Renders a link to this URL instead of a button. @property */
  href: string = "";
  /** Prevents activation. @property */
  disabled: boolean = false;
  /** Shows a spinner and blocks activation while keeping the width. @property */
  loading: boolean = false;

  #spinner: BlobSpinnerHandle | null = null;
  #canvas: HTMLCanvasElement | null = null;
  #description = "";

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (FORWARDED_ATTRIBUTES.includes(name)) {
      if (oldValue === newValue) return;
      if (this.element) this.#syncForwarded();
      else this.requestUpdate();
      return;
    }
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#blockWhileInert, { capture: true });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#blockWhileInert, { capture: true });
    this.#disposeSpinner();
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return this.renderControl(html`
      ${this.icon ? html`<fp-icon name="${this.icon}"></fp-icon>` : nothing}
      ${this.text ? html`<span>${this.text}</span>` : nothing}
      ${this.trailing ? html`<fp-icon name="${this.trailing}"></fp-icon>` : nothing}
    `);
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#syncForwarded();
    this.#syncSpinner();
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.hasAccessibleName()) this.warnMissingAccessibleName();
  }

  /** Wraps the supplied content in the interactive control. */
  protected renderControl(content: unknown): ReturnType<typeof html> {
    const rendered = this.element;
    if (rendered) this.#description = rendered.getAttribute("aria-describedby") ?? "";
    if (this.href) {
      return this.disabled || this.loading
        ? html`<a
            role="link"
            aria-disabled="true"
            ${this.loading ? html`aria-busy="true"` : nothing}
          >
            ${content}
          </a>`
        : html`<a href="${this.href}">${content}</a>`;
    }
    return html`
      <button
        type="${this.type}"
        ${this.name ? html`name="${this.name}" value="${this.value}"` : nothing}
        ${this.disabled ? "disabled" : nothing}
        ${this.loading ? html`aria-busy="true"` : nothing}
      >
        ${content}
      </button>
    `;
  }

  /** Returns the accessible label for the inner control. */
  protected accessibleLabel(): string {
    return this.getAttribute("aria-label") ?? "";
  }

  /** Checks for text or labeling attributes that name this control. */
  protected hasAccessibleName(): boolean {
    return Boolean(
      this.text.trim() || this.accessibleLabel().trim() || this.getAttribute("aria-labelledby"),
    );
  }

  #syncForwarded(): void {
    const control = this.element;
    if (!control) return;
    for (const attribute of STATE_ATTRIBUTES) {
      setAttr(control, attribute, this.getAttribute(attribute) || null);
    }
    setAttr(control, "aria-label", this.accessibleLabel() || null);
    setAttr(control, "aria-labelledby", this.getAttribute("aria-labelledby") || null);
    setAttr(control, "aria-describedby", this.#description || null);
  }

  #spinnerTone(): BlobSpinnerTone {
    if (this.variant === "primary") return "on-accent";
    if (this.variant === "secondary" || this.variant === "nested") return "accent";
    return "current";
  }

  #syncSpinner(): void {
    const control = this.element;
    if (!this.loading || !control || !this.isConnected) {
      this.#disposeSpinner();
      return;
    }
    const size = this.size === "l" || this.size === "xl" ? 18 : 16;
    const mounted =
      this.#canvas?.parentElement === control && this.#canvas.hasAttribute("data-fp-motion");
    if (mounted) {
      this.#spinner?.update({ tone: this.#spinnerTone(), size });
      return;
    }
    this.#disposeSpinner();
    const canvas = document.createElement("canvas");
    canvas.setAttribute("data-fp-part", "spinner");
    canvas.setAttribute("aria-hidden", "true");
    control.append(canvas);
    this.#canvas = canvas;
    this.#spinner = mountBlobSpinner(canvas, { variant: "moon", tone: this.#spinnerTone(), size });
  }

  #disposeSpinner(): void {
    this.#spinner?.dispose();
    this.#spinner = null;
    this.#canvas?.remove();
    this.#canvas = null;
  }

  #blockWhileInert = (event: Event): void => {
    if (!this.loading && !(this.disabled && this.href)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
}

FpButton.define();

/** Supported values of `FpButton.variant`. */
export type FpButtonVariant = FpButton["variant"];
/** Supported values of `FpButton.size`. */
export type FpButtonSize = FpButton["size"];
/** Supported values of `FpButton.type`. */
export type FpButtonType = FpButton["type"];
