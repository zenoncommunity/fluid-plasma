/**
 * Registers `<fp-momentum-stack>` and exports the corresponding element class.
 *
 * @module
 */

import { drawShapes, ensureArt } from "../runtime/art.ts";
import { svgNode } from "../runtime/chart.ts";
import { devWarn, FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";
import { MOMENTUM_ART, type MomentumPart } from "./momentum-art.ts";
import {
  SHADOW_ART,
  STACK_LAYOUT,
  STACK_PRESETS,
  USAGE_ART,
  type FpMomentumStackShadow,
  type FpMomentumStackState,
  type FpMomentumStackUsage,
} from "./momentum-stack-art.ts";

const USAGE_NAMES: Readonly<Record<FpMomentumStackUsage, string>> = {
  "all-plasma": "all plasma",
  "mostly-plasma": "mostly plasma",
  "mostly-pow": "mostly PoW",
  "all-pow": "all PoW",
};

type Layer = [name: string, part: MomentumPart | undefined, top: number];

/**
 * A momentum with what stands on and under it: its shadow, its anchor, the
 * split between plasma and proof of work, and a contract.
 *
 * Composed from the parts as the `Stack` art in `design/primitives` is.
 */
export class FpMomentumStack extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-momentum-stack";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["state", "usage", "shadow", "label"];

  /** Which layers there are and how each stands. @property */
  state: FpMomentumStackState = "momentum";
  /** Plasma against proof of work. Empty follows `state`. @property */
  usage: FpMomentumStackUsage | "none" | "" = "";
  /** The flat shape under the stack. Empty follows `state`. @property */
  shadow: FpMomentumStackShadow | "none" | "" = "";
  /** Accessible name. Empty names it from the layers. @property */
  label: string = "";

  #drawnSvg: SVGSVGElement | null = null;
  #drawnParts: (MomentumPart | undefined)[] = [];

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#drawnSvg = null;
    this.#drawnParts = [];
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #state(): FpMomentumStackState {
    if (Object.hasOwn(STACK_PRESETS, this.state)) return this.state;
    devWarn(FpMomentumStack, `unknown state "${this.state}", showing momentum`);
    return "momentum";
  }

  #pick<K extends string>(
    attribute: string,
    value: K | "none" | "",
    art: Readonly<Record<K, MomentumPart>>,
    preset: K | undefined,
  ): K | undefined {
    if (value === "none") return undefined;
    if (value === "") return preset;
    if (Object.hasOwn(art, value)) return value;
    devWarn(FpMomentumStack, `unknown ${attribute} "${value}"`);
    return preset;
  }

  #build(): void {
    if (!this.isConnected) return;
    const state = this.#state();
    const preset = STACK_PRESETS[state];
    const usage = this.#pick("usage", this.usage, USAGE_ART, preset.usage);
    const shadow = this.#pick("shadow", this.shadow, SHADOW_ART, preset.shadow);
    const base = preset.anchor ? STACK_LAYOUT.momentum.anchored : STACK_LAYOUT.momentum.free;
    const layers: Layer[] = [
      ["shadow", shadow && SHADOW_ART[shadow], STACK_LAYOUT.shadow],
      [
        "anchor",
        preset.anchor ? MOMENTUM_ART.anchor[preset.anchor] : undefined,
        STACK_LAYOUT.anchor,
      ],
      ["momentum", MOMENTUM_ART.momentum[preset.momentum], base],
      ["usage", usage && USAGE_ART[usage], base],
      [
        "contract",
        preset.contract ? MOMENTUM_ART.contract[preset.contract] : undefined,
        base + STACK_LAYOUT.contract,
      ],
    ];

    const svg = ensureArt(this, `0 0 ${STACK_LAYOUT.width} ${STACK_LAYOUT.height}`);
    const fresh = this.#drawnSvg !== svg;
    layers.forEach(([name, part, top], index) => {
      let group = svg.querySelector(`:scope > g[data-fp-part="${name}"]`);
      const created = !group;
      if (!group) group = svg.appendChild(svgNode("g", name));
      setAttr(group, "transform", `translate(0 ${top})`);
      if (fresh || created || this.#drawnParts[index] !== part) {
        drawShapes(group, part?.shapes ?? []);
        this.#drawnParts[index] = part;
      }
    });
    this.#drawnSvg = svg;

    const name = [
      "Momentum stack",
      state,
      usage && USAGE_NAMES[usage],
      shadow !== preset.shadow && `${shadow?.replaceAll("-", " ") ?? "no"} shadow`,
    ];
    setAttr(this, "role", "img");
    setAttr(this, "aria-label", this.label || name.filter(Boolean).join(", "));
  }
}

FpMomentumStack.define();
