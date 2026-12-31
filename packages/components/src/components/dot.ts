/**
 * Registers `<fp-dot>` and exports the corresponding element class.
 *
 * @module
 */

import { html } from "@elenajs/core";
import { FpBase } from "../runtime/fp-base.ts";
import { mountBlobSpinner, type BlobSpinnerHandle } from "../runtime/motion/blob-spinner.ts";
import { setAttr } from "../runtime/parts.ts";

const PIXELS = { s: 12, m: 16 } as const;

/** Supported dot size values for `fp-dot`. */
export type FpDotSize = keyof typeof PIXELS;

/**
 * A moving blob that says something is new. It holds one still frame under
 * reduced motion and pauses while off screen.
 */
export class FpDot extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-dot";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["size", "label"];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "canvas";

  /** `s` is 12px and `m` 16px. @property */
  size: FpDotSize = "s";
  /** Accessible name. Empty marks the dot as decoration. @property */
  label: string = "";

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
    setAttr(this, "role", this.label ? "img" : null);
    setAttr(this, "aria-label", this.label || null);
    setAttr(this, "aria-hidden", this.label ? null : "true");
    const canvas = this.element as HTMLCanvasElement | null;
    if (!canvas || !this.isConnected) return;
    const options = {
      variant: "droplet",
      tone: "accent",
      size: PIXELS[this.size] ?? PIXELS.s,
    } as const;
    if (this.#handle) this.#handle.update(options);
    else this.#handle = mountBlobSpinner(canvas, options);
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return html`<canvas aria-hidden="true"></canvas>`;
  }
}

FpDot.define();
