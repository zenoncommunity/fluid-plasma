/**
 * Registers `<fp-spinner>` and exports the corresponding element class.
 *
 * @module
 */

import { html } from "@elenajs/core";
import { FpBase } from "../runtime/fp-base.ts";
import {
  mountBlobSpinner,
  type BlobSpinnerHandle,
  type BlobSpinnerTone,
  type BlobSpinnerVariant,
} from "../runtime/motion/blob-spinner.ts";

const PIXELS = { s: 16, m: 24, l: 40, xl: 72 } as const;

/** Supported spinner size values for `fp-spinner`. */
export type FpSpinnerSize = keyof typeof PIXELS;
/** Supported spinner variant values for `fp-spinner`. */
export type FpSpinnerVariant = BlobSpinnerVariant;
/** Supported spinner tone values for `fp-spinner`. */
export type FpSpinnerTone = BlobSpinnerTone;

/**
 * A liquid loading indicator on a 2D canvas. It holds one still frame under
 * reduced motion.
 *
 * Anatomy from `09.03 Spinner` in `design/fluid-plasma.figcraft`.
 */
export class FpSpinner extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-spinner";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["variant", "size", "tone", "label"];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "canvas";

  /** One drop, a drop with a moon, or a Zen and Quasar pair. @property */
  variant: FpSpinnerVariant = "moon";
  /** 16, 24, 40 or 72 pixels. @property */
  size: FpSpinnerSize = "m";
  /** `current` paints in the surrounding text colour. @property */
  tone: FpSpinnerTone = "accent";
  /** Accessible name. @property */
  label: string = "Loading";

  #handle: BlobSpinnerHandle | null = null;

  /** True while the frame loop runs. */
  get animating(): boolean {
    return this.#handle?.animating ?? false;
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#handle?.dispose();
    this.#handle = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    const canvas = this.element as HTMLCanvasElement | null;
    if (!canvas || !this.isConnected) return;
    const options = {
      variant: this.variant,
      tone: this.tone,
      size: PIXELS[this.size] ?? PIXELS.m,
    };
    if (this.#handle) this.#handle.update(options);
    else this.#handle = mountBlobSpinner(canvas, options);
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return html`<canvas role="img" aria-label="${this.label}"></canvas>`;
  }
}

FpSpinner.define();
