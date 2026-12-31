/**
 * Registers `<fp-meter>` and exports the corresponding element class.
 *
 * @module
 */

import { drawShapes, ensureArt, type ArtShape } from "../runtime/art.ts";
import { svgNode } from "../runtime/chart.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { mountLiquidProgress, type LiquidProgressHandle } from "../runtime/motion/liquid-drops.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { BOLT_ART } from "./meter-bolt-art.ts";

/**
 * A measured amount within a known range, such as plasma. It turns to a warning
 * color at or below `low`. Without a reading it stops being a meter and becomes
 * a named group that says why.
 *
 * Anatomy from `09.06 Meter` in `design/fluid-plasma.figcraft`. The bolt from
 * the `Plasma fill` art in `design/primitives`.
 */
export class FpMeter extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-meter";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "value",
    "min",
    "max",
    "low",
    "loading",
    "unavailable",
    "appearance",
  ];

  /** What is measured. @property */
  label: string = "";
  /** The reading. @property */
  value: number = 0;
  /** Bottom of the range. @property */
  min: number = 0;
  /** Top of the range. @property */
  max: number = 100;
  /** Readings at or below this, and above `min`, are low. @property */
  low: number = 10;
  /** The reading is on its way. @property */
  loading: boolean = false;
  /** The reading could not be taken. @property */
  unavailable: boolean = false;
  /** A level track, or a plasma bolt that fills from the bottom. @property */
  appearance: "track" | "bolt" = "track";

  #liquid: LiquidProgressHandle | null = null;
  #liquidCanvas: HTMLCanvasElement | null = null;
  #liquidState = "";
  #boltSvg: SVGSVGElement | null = null;
  #boltLit: boolean | null = null;

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    this.#disposeLiquid();
    this.#boltSvg = null;
    this.#boltLit = null;
    super.disconnectedCallback();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #disposeLiquid(): void {
    this.#liquid?.dispose();
    this.#liquidCanvas?.remove();
    this.#liquid = null;
    this.#liquidCanvas = null;
    this.#liquidState = "";
  }

  #build(): void {
    if (!this.isConnected) return;
    const span = Math.max(0, this.max - this.min);
    const value = Math.min(this.max, Math.max(this.min, this.value || 0));
    const ratio = span ? (value - this.min) / span : 0;
    const state = this.loading
      ? "loading"
      : this.unavailable
        ? "unavailable"
        : value <= this.min
          ? "empty"
          : value >= this.max
            ? "full"
            : value <= this.low
              ? "low"
              : "normal";
    const reading =
      state === "loading"
        ? "Loading"
        : state === "unavailable"
          ? "Unavailable"
          : `${value.toLocaleString("en-US")} of ${this.max.toLocaleString("en-US")}`;
    const measured = state !== "loading" && state !== "unavailable";
    this.setState(state);
    setAttr(this, "role", measured ? "meter" : "group");
    setAttr(this, "aria-label", measured ? this.label : `${this.label}: ${reading}`);
    setAttr(this, "aria-valuemin", measured ? String(this.min) : null);
    setAttr(this, "aria-valuemax", measured ? String(this.max) : null);
    setAttr(this, "aria-valuenow", measured ? String(value) : null);
    setAttr(this, "aria-valuetext", measured ? reading : null);
    setAttr(this, "aria-busy", this.loading ? "true" : null);
    const head = ensurePart(this, "span", "head");
    setText(ensurePart(head, "span", "label"), this.label);
    setText(ensurePart(head, "span", "reading"), reading);
    if (this.appearance === "bolt") {
      this.#disposeLiquid();
      removePart(this, "track");
      this.#bolt(measured ? ratio : 0);
      return;
    }
    this.querySelector(":scope > svg")?.remove();
    this.#boltSvg = null;
    this.#boltLit = null;
    const track = ensurePart(this, "span", "track");
    const fill = ensurePart(track, "span", "fill");
    const width = measured ? `${ratio * 100}%` : "";
    if (fill.style.inlineSize !== width) fill.style.inlineSize = width;
    const liquidValue = state === "loading" ? null : ratio;
    if (state === "unavailable") {
      this.#disposeLiquid();
      return;
    }
    if (!this.#liquidCanvas?.isConnected) {
      this.#disposeLiquid();
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      track.append(canvas);
      this.#liquidCanvas = canvas;
      this.#liquid = mountLiquidProgress(canvas, {
        variant: "channel",
        value: liquidValue,
        settle: true,
      });
    } else {
      if (this.#liquidState !== state) this.#liquid?.recolour();
      if (this.#liquid && this.#liquid.value !== liquidValue) this.#liquid.setValue(liquidValue);
    }
    this.#liquidState = state;
  }

  #bolt(ratio: number): void {
    const { width, height, fill } = BOLT_ART;
    const svg = ensureArt(this, `0 0 ${width} ${height}`);
    const fresh = this.#boltSvg !== svg;
    const hasLit = ratio > 0;
    const cut = fill.bottom - ratio * (fill.bottom - fill.top);
    const layer = (name: string, tag: "g" | "svg", shapes: readonly ArtShape[], draw: boolean) => {
      let node = svg.querySelector(`:scope > [data-fp-part="${name}"]`);
      const created = !node;
      if (!node) node = svg.appendChild(svgNode(tag, name));
      if (created || draw) drawShapes(node, shapes);
      return node;
    };
    const litChanged = fresh || this.#boltLit !== hasLit;
    const lit = (name: string, shapes: readonly ArtShape[]) => {
      const window = layer(name, "svg", hasLit ? shapes : [], litChanged);
      setAttr(window, "y", String(cut));
      setAttr(window, "width", String(width));
      setAttr(window, "height", String(height - cut));
      setAttr(window, "viewBox", `0 ${cut} ${width} ${height - cut}`);
    };
    layer("sides", "g", BOLT_ART.sides, fresh);
    lit("lit-sides", BOLT_ART.litSides);
    layer("face", "g", [BOLT_ART.face], fresh);
    lit("lit-face", [BOLT_ART.litFace]);
    layer("outline", "g", [BOLT_ART.outline], fresh);
    this.#boltSvg = svg;
    this.#boltLit = hasLit;
  }
}

FpMeter.define();
