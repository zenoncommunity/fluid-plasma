/**
 * Registers `<fp-zts>` and exports the corresponding element class.
 *
 * @module
 */

import { svgNode } from "../runtime/chart.ts";
import { devWarn, FpBase } from "../runtime/fp-base.ts";
import { setAttr, setText } from "../runtime/parts.ts";
import { ZTS_ART, type ZtsArt, type ZtsDesign, type ZtsShape, type ZtsToken } from "./zts-art.ts";

const TOKENS: readonly ZtsToken[] = ["znn", "qsr", "zts"];
const GENERIC_SYMBOL = "P";

const SYMBOL = { x: "32", y: "43.25", "font-size": "34", "text-anchor": "middle" } as const;

function paint(node: SVGPathElement, shape: ZtsShape): void {
  setAttr(node, "d", shape.d);
  node.style.fill = shape.fill ?? "none";
  node.style.stroke = shape.stroke ?? "";
  setAttr(node, "stroke-width", shape.stroke ? String(shape.strokeWidth) : null);
  setAttr(node, "stroke-linecap", shape.stroke ? "round" : null);
  setAttr(node, "stroke-linejoin", shape.stroke ? "round" : null);
  setAttr(node, "fill-rule", shape.evenOdd ? "evenodd" : null);
  setAttr(node, "opacity", shape.opacity === undefined ? null : String(shape.opacity));
}

/**
 * A Zenon token mark: the ZNN, QSR or generic ZTS coin, or one of four staked
 * designs.
 *
 * Art from the `Coin` and `Staked` components in `design/fluid-plasma.figcraft`.
 */
export class FpZts extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-zts";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["token", "design", "size", "symbol", "share", "label"];

  /** `zts` stands for any other token. Only the coin draws it. @property */
  token: ZtsToken = "znn";
  /** The coin, or what a staked amount looks like. @property */
  design: ZtsDesign = "coin";
  /** `s` is 24px, `m` 40px, `l` 64px and `xl` 96px. @property */
  size: "s" | "m" | "l" | "xl" = "m";
  /** Letter on the `zts` coin. Empty draws the P of the art. @property */
  symbol: string = "";
  /** Part of the `ring` that is lit, from 0 to 1. Empty lights one twelfth. @property */
  share: string = "";
  /** Accessible name. Empty marks the mark as decoration. @property */
  label: string = "";

  #drawnKey = "";

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#drawnKey = "";
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #token(): ZtsToken {
    if (TOKENS.includes(this.token)) return this.token;
    devWarn(FpZts, `unknown token "${this.token}", showing zts`);
    return "zts";
  }

  #art(token: ZtsToken): ZtsArt {
    const designs = ZTS_ART[this.design];
    if (!designs) devWarn(FpZts, `unknown design "${this.design}", showing coin`);
    const art = designs?.[token];
    if (designs && !art) devWarn(FpZts, `the ${this.design} design has no ${token} art`);
    return art ?? ZTS_ART.coin[token]!;
  }

  #lit(count: number): number {
    if (this.share === "") return 1;
    const share = Number(this.share);
    if (!Number.isFinite(share)) return 1;
    const part = Math.min(1, Math.max(0, share));
    return part > 0 ? Math.max(1, Math.round(part * count)) : 0;
  }

  #shapes(art: ZtsArt): ZtsShape[] {
    const ring = art.ring;
    if (!ring) return [...art.shapes];
    const lit = this.#lit(ring.segments.length);
    const segments = ring.segments.flatMap((segment, i) => {
      const paints = i < lit ? ring.lit : ring.unlit;
      return segment.map((d, face) => ({ d, fill: paints[face] }));
    });
    return [...segments, ...art.shapes];
  }

  #build(): void {
    if (!this.isConnected) return;
    const token = this.#token();
    const art = this.#art(token);
    const letter = token === "zts" ? ([...this.symbol.trim()][0] ?? "") : "";
    const typed = letter !== "" && letter !== GENERIC_SYMBOL;
    let svg = this.querySelector<SVGSVGElement>(":scope > svg");
    if (!svg) {
      svg = svgNode("svg", "art");
      svg.setAttribute("aria-hidden", "true");
      this.append(svg);
      this.#drawnKey = "";
    }
    const lit = art.ring ? this.#lit(art.ring.segments.length) : -1;
    const drawKey = `${token}|${this.design}|${typed ? letter : ""}|${lit}`;
    if (this.#drawnKey !== drawKey) {
      setAttr(svg, "viewBox", art.viewBox);

      const shapes = this.#shapes(art);
      if (art.glyph && !typed) shapes.push(art.glyph);
      const paths = [...svg.querySelectorAll("path")];
      for (const extra of paths.splice(shapes.length)) extra.remove();
      while (paths.length < shapes.length) paths.push(svg.appendChild(svgNode("path", "shape")));
      shapes.forEach((shape, i) => paint(paths[i]!, shape));

      let text = svg.querySelector("text");
      if (art.glyph && typed) {
        if (!text) {
          text = svgNode("text", "symbol");
          for (const [name, value] of Object.entries(SYMBOL)) text.setAttribute(name, value);
        }
        text.style.fill = art.glyph.fill ?? "";
        setText(text, letter);
        if (text !== svg.lastElementChild) svg.append(text);
      } else {
        text?.remove();
      }
      this.#drawnKey = drawKey;
    }

    setAttr(this, "role", this.label ? "img" : null);
    setAttr(this, "aria-label", this.label || null);
    setAttr(this, "aria-hidden", this.label ? null : "true");
  }
}

FpZts.define();

/** Supported values of `FpZts.size`. */
export type FpZtsSize = FpZts["size"];
