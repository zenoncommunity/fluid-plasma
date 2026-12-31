/**
 * Registers `<fp-momentum>` and exports the corresponding element class.
 *
 * @module
 */

import { drawShapes, ensureArt } from "../runtime/art.ts";
import { devWarn, FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";
import { MOMENTUM_ART, type FpMomentumType } from "./momentum-art.ts";

const KINDS: Readonly<Record<FpMomentumType, string>> = {
  momentum: "Momentum",
  anchor: "Anchor",
  contract: "Contract",
  account: "Account block",
  link: "Link",
};

const DEFAULT_STATE: Readonly<Record<FpMomentumType, string>> = {
  momentum: "empty",
  anchor: "attested",
  contract: "solid",
  account: "send",
  link: "received",
};

/**
 * One cube of the Network of Momentum, or a connector between them. `type` says
 * what it is and `state` how it stands.
 *
 * Art from the `Momentum`, `Anchor`, `Contract`, `Block` and `Link` components
 * in `design/primitives`.
 */
export class FpMomentum extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-momentum";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["type", "state", "label"];

  /** What is drawn. `account` is a block on an account chain. @property */
  type: FpMomentumType = "momentum";
  /**
   * `momentum`: `empty`, `light`, `medium`, `full`, `live`, `next`. `anchor`:
   * `attested`, `pending`. `contract`: `solid`, `usage`, `draft`. `account`:
   * `send`, `receive`, `in-transit`, `unconfirmed`, `contract-call`,
   * `contract-receive`, `failed`, `legacy`. `link`: `received`, `in-transit`,
   * `sequence`, `confirm`. Empty takes the first. @property
   */
  state: string = "";
  /** Accessible name. Empty names it from the type and state. @property */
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

  #type(): FpMomentumType {
    if (Object.hasOwn(MOMENTUM_ART, this.type)) return this.type;
    devWarn(FpMomentum, `unknown type "${this.type}", showing momentum`);
    return "momentum";
  }

  #state(type: FpMomentumType): string {
    if (!this.state) return DEFAULT_STATE[type];
    if (Object.hasOwn(MOMENTUM_ART[type], this.state)) return this.state;
    devWarn(FpMomentum, `${type} has no state "${this.state}", showing ${DEFAULT_STATE[type]}`);
    return DEFAULT_STATE[type];
  }

  #build(): void {
    if (!this.isConnected) return;
    const type = this.#type();
    const state = this.#state(type);
    const art = MOMENTUM_ART[type][state]!;
    const drawKey = `${type}|${state}`;
    if (this.#drawnKey !== drawKey || !this.querySelector(":scope > svg")) {
      drawShapes(ensureArt(this, `0 0 ${art.width} ${art.height}`), art.shapes);
      this.style.setProperty("--_width", `${art.width / 16}rem`);
      this.#drawnKey = drawKey;
    }
    setAttr(this, "role", "img");
    setAttr(this, "aria-label", this.label || `${KINDS[type]}, ${state.replaceAll("-", " ")}`);
  }
}

FpMomentum.define();
