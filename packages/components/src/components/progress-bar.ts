/**
 * Registers `<fp-progress-bar>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";
import { mountLiquidProgress, type LiquidProgressHandle } from "../runtime/motion/liquid-drops.ts";
import { prefersReducedMotion, watchReducedMotion } from "../runtime/motion/motion-env.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

/**
 * How far a task has run. `channel` fills a trough and `feed` sends drops into
 * a thread, both with the liquid controller. Paused, failed and reduced-motion
 * bars are drawn still.
 *
 * Anatomy from `09.07 Progress bar` in `design/fluid-plasma.figcraft`.
 */
export class FpProgressBar extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-progress-bar";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "value",
    "max",
    "variant",
    "size",
    "status",
    "indeterminate",
  ];

  /** What is running. @property */
  label: string = "";
  /** Work done so far. @property */
  value: number = 0;
  /** Work in total. @property */
  max: number = 100;
  /** Trough or thread. @property */
  variant: "channel" | "feed" = "channel";
  /** Height of the bar. @property */
  size: "m" | "s" = "m";
  /** Stops the liquid and colors the fill. @property */
  status: "" | "paused" | "failed" = "";
  /** The amount left is unknown. @property */
  indeterminate: boolean = false;

  #handle: LiquidProgressHandle | null = null;
  #canvas: HTMLCanvasElement | null = null;
  #variant = "";
  #unwatch: (() => void) | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#unwatch = watchReducedMotion(() => this.#build());
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#unwatch?.();
    this.#unwatch = null;
    this.#release();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #release(): void {
    this.#handle?.dispose();
    this.#canvas?.remove();
    this.#handle = null;
    this.#canvas = null;
    this.#variant = "";
  }

  #build(): void {
    if (!this.isConnected) return;
    const max = this.max > 0 ? this.max : 100;
    const ratio = Math.min(1, Math.max(0, (this.value || 0) / max));
    const unknown = this.indeterminate && !this.status;
    const state =
      this.status ||
      (unknown ? "indeterminate" : ratio >= 1 ? "complete" : ratio > 0 ? "running" : "start");
    const percent = `${Math.round(ratio * 100)}%`;
    this.setState(state);
    setAttr(this, "role", "progressbar");
    setAttr(this, "aria-label", this.label || "Progress");
    setAttr(this, "aria-valuemin", "0");
    setAttr(this, "aria-valuemax", "100");
    setAttr(this, "aria-valuenow", unknown ? null : String(Math.round(ratio * 100)));
    setAttr(this, "aria-valuetext", this.status ? `${this.status}, ${percent}` : null);
    const head = ensurePart(this, "span", "head");
    setText(ensurePart(head, "span", "label"), this.label);
    setText(ensurePart(head, "span", "percent"), unknown ? "" : percent);
    const track = ensurePart(this, "span", "track");
    setAttr(track, "aria-hidden", "true");

    if (this.status || prefersReducedMotion()) {
      this.#release();
      ensurePart(track, "span", "rail");
      const fill = ensurePart(track, "span", "fill");
      const width = unknown ? "" : percent;
      if (fill.style.inlineSize !== width) fill.style.inlineSize = width;
      return;
    }
    removePart(track, "rail");
    removePart(track, "fill");
    const value = unknown ? null : ratio;
    if (this.#handle && this.#variant === this.variant && this.#canvas?.parentElement === track) {
      if (this.#handle.value !== value) this.#handle.setValue(value);
      return;
    }
    this.#release();
    this.#canvas = document.createElement("canvas");
    this.#canvas.setAttribute("aria-hidden", "true");
    track.append(this.#canvas);
    this.#variant = this.variant;
    this.#handle = mountLiquidProgress(this.#canvas, {
      variant: this.variant,
      value,
      settle: true,
    });
  }
}

FpProgressBar.define();

/** Supported values of `FpProgressBar.variant`. */
export type FpProgressBarVariant = FpProgressBar["variant"];
