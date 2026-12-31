/**
 * Registers `<fp-link>` and exports the corresponding element class.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpIcon } from "@znn/fp-icons";
import { iconLink } from "@znn/fp-icons/icons/link.ts";
import { FpBase } from "../runtime/fp-base.ts";

FpIcon.provide([iconLink]);

/**
 * A text link. `inline` sits in a sentence, `standalone` stands on its own and
 * `external` ends in a link icon.
 *
 * Anatomy from `01.08 Link` in `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the link is activated.
 * @cssprop --fp-link-fg - Text color at rest.
 * @cssprop --fp-link-hover - Text color on hover.
 * @cssprop --fp-link-visited - Text color of a visited link.
 */
export class FpLink extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-link";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["href", "type", "target", "rel", "disabled"];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "a";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["focus", "blur"];

  /** URL the link points to. @property */
  href: string = "";
  /** How the link sits on the page. @property */
  type: "inline" | "standalone" | "external" = "inline";
  /** Browsing context for the link. @property */
  target: string = "";
  /** Relationship of the linked page. `_blank` links default to `noreferrer`. @property */
  rel: string = "";
  /** Prevents activation. @property */
  disabled: boolean = false;

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const content = html`<span data-fp-part="label">${this.text}</span>${
        this.type === "external" ? html`<fp-icon name="link"></fp-icon>` : nothing
      }`;
    if (this.disabled) return html`<a role="link" aria-disabled="true">${content}</a>`;
    if (!this.href) return html`<a>${content}</a>`;
    return html`<a href="${this.href}">${content}</a>`;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    const link = this.element;
    if (!link) return;
    const rel = this.rel || (this.target === "_blank" ? "noreferrer" : "");
    for (const [name, value] of [
      ["target", this.disabled ? "" : this.target],
      ["rel", this.disabled ? "" : rel],
    ] as const) {
      if (value) link.setAttribute(name, value);
      else link.removeAttribute(name);
    }
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.text.trim()) this.warnMissingAccessibleName();
  }
}

FpLink.define();

/** Supported values of `FpLink.type`. */
export type FpLinkType = FpLink["type"];
