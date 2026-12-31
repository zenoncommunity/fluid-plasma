/**
 * Registers `<fp-avatar>` and exports the corresponding element class.
 *
 * @module
 */

import { html } from "@elenajs/core";
import { FpBase } from "../runtime/fp-base.ts";

function initialsOf(label: string): string {
  const words = label.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].slice(0, 2);
  return `${words[0][0]}${words.at(-1)![0]}`;
}

/**
 * A person or entity picture. Shows the image, else the icon, else initials
 * from `label`, which is the accessible name. A failed image falls back.
 *
 * Anatomy from `11.09 Avatar` in `design/fluid-plasma.figcraft`.
 */
export class FpAvatar extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-avatar";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "image",
    "label",
    "initials",
    "icon",
    "size",
    "tone",
    "loading",
  ];

  /** Image URL. @property */
  image: string = "";
  /** Accessible name; initials derive from it. @property */
  label: string = "";
  /** Overrides the derived initials (max 2 characters). @property */
  initials: string = "";
  /** Icon name, shown instead of initials when there is no image. @property */
  icon: string = "";
  /** Diameter. @property */
  size: "xs" | "s" | "m" | "l" | "xl" = "m";
  /** Colour of the initials or icon. @property */
  tone: "neutral" | "zen" | "quasar" | "plasma" = "neutral";
  /** Shows an empty placeholder. @property */
  loading: boolean = false;

  #failed = "";

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("error", this.#onError, { capture: true });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("error", this.#onError, { capture: true });
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    if (this.loading) {
      return html`<span role="img" aria-label="${this.label}" aria-busy="true"></span>`;
    }
    if (this.image && this.#failed !== this.image) {
      return html`<img src="${this.image}" alt="${this.label}" loading="lazy" decoding="async" />`;
    }
    if (this.icon) {
      return html`<span role="img" aria-label="${this.label}" data-kind="icon"
        ><fp-icon name="${this.icon}"></fp-icon
      ></span>`;
    }
    const initials = (this.initials || initialsOf(this.label)).slice(0, 2);
    return html`<span role="img" aria-label="${this.label}">${initials}</span>`;
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.label.trim()) this.warnMissingAccessibleName();
  }

  #onError = (event: Event): void => {
    if (!(event.target instanceof HTMLImageElement)) return;
    this.#failed = this.image;
    this.requestUpdate();
  };
}

FpAvatar.define();

/** Supported values of `FpAvatar.size`. */
export type FpAvatarSize = FpAvatar["size"];
/** Supported values of `FpAvatar.tone`. */
export type FpAvatarTone = FpAvatar["tone"];
