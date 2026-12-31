/**
 * Registers `<fp-pillar-reel>` and exports the corresponding element class.
 *
 * @module
 */

import { drawShapes } from "../runtime/art.ts";
import { svgNode } from "../runtime/chart.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import {
  createVisibilityLoop,
  prefersReducedMotion,
  watchReducedMotion,
  type VisibilityLoop,
} from "../runtime/motion/motion-env.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FLOOR_ART, PILLAR_ART } from "./pillar-reel-art.ts";
import { FpZts } from "./zts.ts";

FpZts.define();

/** Pillar identity and ranking for one turn of the reel. */
export interface FpReelPillar {
  /** Name identifying this entry. */
  readonly name: string;
  /** Pillar weight used for comparison. */
  readonly weight: number;
  /** Epoch number for this sample. */
  readonly epoch: string;
  /** Pillar position in the ranking. */
  readonly rank: number;
}

const SLOTS = [0, 1, -1, 2, -2, 3, -3];
const TRAILS = ["far", "mid", "near", "soft"] as const;
const MOMENTUM_SECONDS = 10;
const ROLL_SPEED = 8;
const PULL_CARDS = 0.1;
const PULL_SECONDS = 0.12;
const SPIN_UP_SECONDS = 0.3;
const LANDING_CARDS = 3;
const LANDING_POWER = 2.5;
const STEP_SECONDS = 0.45;
const STEP_POWER = 3;
const DETENT_CARDS = 0.125;
const DETENT_SECONDS = 0.22;

const FACE_WIDTH = 220;
const FACE_HEIGHT = 300;
const FIGURE_WIDTH = 105.4;
const GLOW_CARD_WIDTH = 84;
const ROLLING_CORNER_SCALE = [117 / FACE_WIDTH, 246 / FACE_HEIGHT] as const;

const LANDED_TWO = [0, 1] as const;
const LANDED_X_STOPS = [0, 1, 2, 3] as const;
const LANDED_X_VALS = [0, 176, 284, 392] as const;
const LANDED_W_VALS = [220, 84] as const;
const LANDED_H_VALS = [300, 216] as const;
const LANDED_TOP_VALS = [22, 64] as const;
const LANDED_OPACITY_STOPS = [0, 1, 2] as const;
const LANDED_OPACITY_VALS = [1, 1, 0] as const;
const LANDED_PILLAR_VALS = [105.4, 39] as const;
const LANDED_DROP_VALS = [21.7, 50.5] as const;

const ROLLED_TWO = [0.5, 1.5] as const;
const ROLLED_X_STOPS = [0, 0.5, 1.5, 2.5, 3.5] as const;
const ROLLED_X_VALS = [0, 83, 216, 316, 416] as const;
const ROLLED_W_VALS = [150, 84] as const;
const ROLLED_H_VALS = [276, 216] as const;
const ROLLED_TOP_VALS = [34, 64] as const;
const ROLLED_OPACITY_STOPS = [0.5, 1.5, 2.5, 3.5] as const;
const ROLLED_OPACITY_VALS = [0.8, 0.5, 0.3, 0] as const;
const ROLLED_PILLAR_VALS = [90.7, 50.8] as const;
const ROLLED_DROP_VALS = [51.9, 54.9] as const;

type Motion =
  | {
      readonly kind: "spin";
      readonly from: number;
      readonly speed: number;
      readonly blend: number;
      readonly pull: boolean;
      elapsed: number;
    }
  | {
      readonly kind: "land";
      readonly from: number;
      readonly to: number;
      readonly rest: number;
      readonly duration: number;
      readonly power: number;
      readonly blend: number;
      readonly rolled: boolean;
      elapsed: number;
    }
  | { readonly kind: "settle"; readonly from: number; readonly to: number; elapsed: number };

const mod = (value: number, by: number): number => ((value % by) + by) % by;

function along(at: number, stops: readonly number[], values: readonly number[]): number {
  if (at <= stops[0]!) return values[0]!;
  for (let i = 1; i < stops.length; i++) {
    if (at <= stops[i]!) {
      const prev = stops[i - 1]!;
      const part = (at - prev) / (stops[i]! - prev);
      return values[i - 1]! + (values[i]! - values[i - 1]!) * part;
    }
  }
  return values[values.length - 1]!;
}

const reelClamp = (value: number): number => Math.min(1, Math.max(0, value));

const reelSmooth = (value: number): number => {
  const part = reelClamp(value);
  return part * part * (3 - 2 * part);
};

const fixed = (value: number): number => Math.round(value * 1000) / 1000;

const toRem = (value: number): string => `${Math.round(value * 100) / 1600}rem`;

function setStyle(
  el: HTMLElement | SVGElement,
  name: "transform" | "opacity" | "visibility",
  value: string,
): void {
  if (el.style[name] !== value) el.style[name] = value;
}

function setVar(el: HTMLElement, name: string, value: string): void {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}

interface Card {
  readonly root: HTMLLIElement;
  readonly lit: HTMLElement;
  readonly face: HTMLElement;
  readonly stage: HTMLElement;
  readonly glow: HTMLElement;
  readonly figure: HTMLElement;
  readonly pillar: SVGElement;
}

const part = <T extends Element = HTMLElement>(parent: Element, name: string): T =>
  parent.querySelector<T>(`[data-fp-part="${name}"]`)!;

function art(parent: Element, part: string, source: typeof PILLAR_ART): SVGElement {
  let svg = parent.querySelector<SVGElement>(`:scope > svg[data-fp-part="${part}"]`);
  if (svg) return svg;
  svg = parent.appendChild(svgNode("svg", part));
  svg.setAttribute("viewBox", `0 0 ${source.width} ${source.height}`);
  svg.setAttribute("aria-hidden", "true");
  drawShapes(svg, source.shapes);
  return svg;
}

/**
 * The pillars producing momentums, one card each. It rolls while the next one
 * is being chosen and lands on the one producing.
 *
 * Art and layout from `Producer card reel` in `design/primitives`. The roll pulls
 * back, spins up, decelerates and settles past a detent, moving only transforms
 * and opacity. It holds a still frame under reduced motion and pauses while off
 * screen.
 */
export class FpPillarReel extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-pillar-reel";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    { name: "pillars", reflect: false },
    "current",
    "rolling",
    "remaining",
    "label",
  ];

  /** The pillars in producing order, as an array or a JSON attribute. @property */
  pillars: FpReelPillar[] = [];
  /** Position in `pillars` of the one producing. @property */
  current: number = 0;
  /** Spins the reel. Removing it lands on `current`. @property */
  rolling: boolean = false;
  /** Seconds left of the ten in this momentum. Empty hides the ring. @property */
  remaining: string = "";
  /** Accessible name. @property */
  label: string = "Pillar reel";

  #loop: VisibilityLoop | null = null;
  #unwatch: (() => void) | null = null;
  #position: number | null = null;
  #motion: Motion | null = null;
  #target = 0;
  #lastCount = 0;
  #speed = 0;
  #blend = 0;
  #filled = new WeakMap<Element, string>();
  #shown = new Set<number>();
  #listEl: HTMLUListElement | null = null;
  #cards: Card[] = [];
  #chromeReady = false;
  #trailsBuilt = false;
  #choosingEl: HTMLElement | null = null;

  /** True while the frame loop runs. */
  get animating(): boolean {
    return this.#loop?.running ?? false;
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#stopLoop();
    this.#unwatch?.();
    this.#unwatch = null;
    this.#position = null;
    this.#motion = null;
    this.#lastCount = 0;
    this.#speed = 0;
    this.#blend = 0;
    this.#listEl = null;
    this.#cards = [];
    this.#chromeReady = false;
    this.#trailsBuilt = false;
    this.#choosingEl = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.isConnected) return;
    this.#unwatch ??= watchReducedMotion(() => this.updated());
    this.#move();
    this.#draw();
    if (this.#moving()) {
      this.#loop ??= createVisibilityLoop(this, (dt) => this.#tick(dt));
      this.#loop.wake();
    } else {
      this.#stopLoop();
    }
  }

  #stopLoop(): void {
    this.#loop?.dispose();
    this.#loop = null;
  }

  #count(): number {
    return Array.isArray(this.pillars) ? this.pillars.length : 0;
  }

  #moving(): boolean {
    return !prefersReducedMotion() && this.#count() > 0 && (this.rolling || this.#motion !== null);
  }

  #move(): void {
    const count = this.#count();
    if (!count) {
      this.#position = null;
      this.#motion = null;
      this.#target = 0;
      this.#lastCount = 0;
      return;
    }
    const current = mod(Math.trunc(Number(this.current) || 0), count);
    const still = prefersReducedMotion();
    const resized = this.#lastCount !== 0 && this.#lastCount !== count;
    const position = this.#position;
    const motion = this.#motion;
    if (still || position === null || (resized && motion?.kind !== "spin")) {
      const rolling = Boolean(this.rolling);
      this.#position = rolling ? current + 0.5 : current;
      this.#blend = rolling ? 1 : 0;
      this.#speed = rolling && !still ? ROLL_SPEED : 0;
      this.#motion =
        rolling && !still
          ? {
              kind: "spin",
              from: this.#position,
              speed: ROLL_SPEED,
              blend: 1,
              pull: false,
              elapsed: 0,
            }
          : null;
    } else if (this.rolling) {
      if (motion?.kind !== "spin") {
        this.#motion = {
          kind: "spin",
          from: position,
          speed: this.#speed,
          blend: this.#blend,
          pull: this.#speed === 0,
          elapsed: 0,
        };
      }
    } else if (motion?.kind !== "spin" && current !== this.#target) {
      if (motion?.kind === "land" && motion.rolled) {
        const by = current - this.#target;
        const { from, to, rest } = motion;
        this.#motion = { ...motion, from: from + by, to: to + by, rest: rest + by };
        this.#position = position + by;
      } else {
        const half = count / 2;
        const delta = mod(current - position + half, count) - half;
        const rest = Math.round(position + delta);
        this.#speed = 0;
        this.#motion = {
          kind: "land",
          from: position,
          to: rest + Math.sign(rest - position) * DETENT_CARDS,
          rest,
          duration: STEP_SECONDS,
          power: STEP_POWER,
          blend: this.#blend,
          rolled: false,
          elapsed: 0,
        };
      }
    }
    this.#target = current;
    this.#lastCount = count;
  }

  #land(): void {
    const from = this.#target + LANDING_CARDS + mod(this.#position!, 1);
    const to = this.#target - DETENT_CARDS;
    this.#motion = {
      kind: "land",
      from,
      to,
      rest: this.#target,
      duration: (LANDING_POWER * (from - to)) / ROLL_SPEED,
      power: LANDING_POWER,
      blend: this.#blend,
      rolled: true,
      elapsed: 0,
    };
    this.#position = from;
  }

  #advance(dt: number): void {
    const motion = this.#motion;
    if (!motion) return;
    motion.elapsed += dt;
    if (motion.kind === "spin") {
      const pull = motion.pull ? PULL_SECONDS : 0;
      const time = Math.max(0, motion.elapsed - pull);
      const up = reelClamp(time / SPIN_UP_SECONDS);
      const gain = ROLL_SPEED - motion.speed;
      const travelled =
        motion.speed * Math.min(time, SPIN_UP_SECONDS) +
        (gain * SPIN_UP_SECONDS * up ** 3) / 3 +
        ROLL_SPEED * Math.max(0, time - SPIN_UP_SECONDS);
      const back = motion.pull ? PULL_CARDS * (1 - (1 - reelClamp(motion.elapsed / pull)) ** 2) : 0;
      this.#position = motion.from + back - travelled;
      this.#speed = motion.elapsed < pull ? 0 : motion.speed + gain * up ** 2;
      this.#blend =
        motion.blend + (1 - motion.blend) * reelSmooth(motion.elapsed / (pull + SPIN_UP_SECONDS));
      if (!this.rolling && time >= SPIN_UP_SECONDS) this.#land();
    } else if (motion.kind === "land") {
      const done = reelClamp(motion.elapsed / motion.duration);
      const left = 1 - done;
      this.#position = motion.to + (motion.from - motion.to) * left ** motion.power;
      this.#speed = motion.rolled ? ROLL_SPEED * left ** (motion.power - 1) : 0;
      this.#blend = motion.blend * (1 - reelSmooth((done - 0.4) / 0.5));
      if (done === 1) {
        this.#motion = { kind: "settle", from: motion.to, to: motion.rest, elapsed: 0 };
      }
    } else {
      const done = reelClamp(motion.elapsed / DETENT_SECONDS);
      this.#position =
        motion.from + ((motion.to - motion.from) * (1 - Math.cos(Math.PI * done))) / 2;
      if (done === 1) {
        const count = this.#count();
        this.#position = count ? mod(motion.to, count) : motion.to;
        this.#motion = null;
      }
    }
  }

  #tick(dt: number): boolean {
    if (!this.#moving()) return false;
    this.#advance(dt);
    this.#draw();
    if (this.#moving()) return true;
    this.#stopLoop();
    return false;
  }

  #draw(): void {
    const count = this.#count();
    setAttr(this, "role", "group");
    setAttr(this, "aria-label", this.label);
    const motion = this.#motion;
    const state = !count
      ? "empty"
      : this.rolling || motion?.kind === "spin" || (motion?.kind === "land" && motion.rolled)
        ? "rolling"
        : motion
          ? "moving"
          : "landed";
    setAttr(this, "aria-busy", state === "rolling" ? "true" : null);
    this.setState(state);
    if (!count) {
      for (const name of ["halo", "above", "below", "cards", "choosing"]) removePart(this, name);
      this.#listEl = null;
      this.#cards = [];
      this.#chromeReady = false;
      this.#trailsBuilt = false;
      this.#choosingEl = null;
      return;
    }
    if (!this.#chromeReady || !this.#listEl?.isConnected) {
      setAttr(ensurePart(this, "span", "halo"), "aria-hidden", "true");
      this.#pointer("above");
      this.#pointer("below");
      const list = ensurePart(this, "ul", "cards");
      while (list.children.length < SLOTS.length) list.append(this.#card());
      this.#listEl = list;
      this.#cards = ([...list.children] as HTMLLIElement[]).map((root) => ({
        root,
        lit: part(root, "lit"),
        face: part(root, "face"),
        stage: part(root, "stage"),
        glow: part(root, "glow"),
        figure: part(root, "figure"),
        pillar: part<SVGElement>(root, "pillar"),
      }));
      this.#chromeReady = true;
      this.#trailsBuilt = Boolean(list.querySelector('[data-fp-part="smear"]'));
    }
    const list = this.#listEl!;
    setAttr(list, "aria-hidden", state === "landed" ? null : "true");
    if (state === "rolling") {
      if (!this.#choosingEl?.isConnected) {
        this.#choosingEl = ensurePart(this, "span", "choosing");
        setText(this.#choosingEl, "Choosing the next pillar");
      }
      if (!this.#trailsBuilt) {
        for (const { figure, pillar } of this.#cards) {
          const smear = ensurePart(figure, "span", "smear");
          for (const name of TRAILS) art(smear, name, PILLAR_ART);
          figure.insertBefore(smear, pillar);
        }
        this.#trailsBuilt = true;
      }
    } else if (this.#choosingEl) {
      this.#choosingEl.remove();
      this.#choosingEl = null;
    }

    const position = this.#position!;
    const blend = this.#blend;
    const resting = !this.#moving();
    const smear = resting ? 0 : fixed(reelClamp(this.#speed / ROLL_SPEED));
    const flip = this.matches(":dir(rtl)") ? -1 : 1;
    const base = Math.round(position);
    this.#shown.clear();
    const remaining = this.remaining;
    for (let s = 0; s < SLOTS.length; s++) {
      const slot = SLOTS[s]!;
      const card = this.#cards[slot + 3]!;
      const { root } = card;
      const offset = base + slot - position;
      const at = Math.abs(offset);
      const lx = along(at, LANDED_X_STOPS, LANDED_X_VALS);
      const lw = along(at, LANDED_TWO, LANDED_W_VALS);
      const lh = along(at, LANDED_TWO, LANDED_H_VALS);
      const lt = along(at, LANDED_TWO, LANDED_TOP_VALS);
      const lo = along(at, LANDED_OPACITY_STOPS, LANDED_OPACITY_VALS);
      const lp = along(at, LANDED_TWO, LANDED_PILLAR_VALS);
      const ld = along(at, LANDED_TWO, LANDED_DROP_VALS);
      let gx = lx;
      let gw = lw;
      let gh = lh;
      let gt = lt;
      let go = lo;
      let gp = lp;
      let gd = ld;
      if (blend !== 0) {
        gx += (along(at, ROLLED_X_STOPS, ROLLED_X_VALS) - lx) * blend;
        gw += (along(at, ROLLED_TWO, ROLLED_W_VALS) - lw) * blend;
        gh += (along(at, ROLLED_TWO, ROLLED_H_VALS) - lh) * blend;
        gt += (along(at, ROLLED_TWO, ROLLED_TOP_VALS) - lt) * blend;
        go += (along(at, ROLLED_OPACITY_STOPS, ROLLED_OPACITY_VALS) - lo) * blend;
        gp += (along(at, ROLLED_TWO, ROLLED_PILLAR_VALS) - lp) * blend;
        gd += (along(at, ROLLED_TWO, ROLLED_DROP_VALS) - ld) * blend;
      }
      const x = toRem(flip * Math.sign(offset) * gx);
      const sx = gw / FACE_WIDTH;
      const sy = gh / FACE_HEIGHT;
      setStyle(root, "transform", `translate(${x}, ${toRem(gt)}) scale(${sx}, ${sy})`);
      setStyle(card.face, "transform", `scale(${1 / sx}, ${1 / sy})`);
      const [cornerX, cornerY] = resting
        ? [sx, sy]
        : blend > 0.5
          ? ROLLING_CORNER_SCALE
          : [
              along(Math.abs(slot), LANDED_TWO, LANDED_W_VALS) / FACE_WIDTH,
              along(Math.abs(slot), LANDED_TWO, LANDED_H_VALS) / FACE_HEIGHT,
            ];
      setVar(root, "--_sx", String(cornerX));
      setVar(root, "--_sy", String(cornerY));
      const opacity = fixed(go);
      setStyle(root, "opacity", String(opacity));
      setStyle(root, "visibility", opacity > 0.01 ? "" : "hidden");
      const lit = fixed((1 - blend) * reelClamp(1 - at));
      setStyle(card.lit, "opacity", String(lit));
      setStyle(card.stage, "opacity", String(lit));
      setStyle(card.glow, "transform", `scale(${gw / GLOW_CARD_WIDTH})`);
      setStyle(card.glow, "opacity", String(fixed((1 - lit) * (0.18 + 0.12 * blend))));
      setStyle(card.figure, "transform", `translateY(${toRem(gd)}) scale(${gp / FIGURE_WIDTH})`);
      setStyle(card.figure, "opacity", String(fixed(1 - 0.45 * reelClamp(at) * (1 - blend))));
      setStyle(card.pillar, "opacity", String(fixed(1 - smear ** 2)));
      const trails = card.figure.firstElementChild as HTMLElement;
      if (trails !== (card.pillar as Element)) setStyle(trails, "opacity", String(smear));
      const main = state !== "rolling" && at < 0.5;
      setAttr(root, "data-role", state === "rolling" ? "rolling" : main ? "main" : "side");
      setAttr(root, "aria-current", state === "landed" && main ? "true" : null);
      const index = mod(base + slot, count);
      if (state === "landed") {
        const skip = opacity <= 0.01 || this.#shown.has(index);
        setAttr(root, "aria-hidden", skip ? "true" : null);
        if (!skip) this.#shown.add(index);
      }
      const pillar = this.pillars[index]!;
      const when = this.#when(slot);
      const key =
        state === "rolling"
          ? state
          : `${index}\0${main ? 1 : 0}\0${when}\0${remaining}\0${pillar.name}\0${pillar.weight}\0${pillar.epoch}\0${pillar.rank}`;
      if (this.#filled.get(root) === key) continue;
      this.#filled.set(root, key);
      this.#fill(card, pillar, when);
    }
  }

  #secondsLeft(): number | null {
    const left = Number(this.remaining);
    if (this.remaining === "" || !Number.isFinite(left)) return null;
    return Math.min(MOMENTUM_SECONDS, Math.max(0, left));
  }

  #when(slot: number): string {
    const left = this.#secondsLeft();
    if (left === null) return slot < 0 ? "Previous" : "Next";
    const turns = (Math.abs(slot) - 1) * MOMENTUM_SECONDS;
    if (slot < 0) return `${MOMENTUM_SECONDS - Math.ceil(left) + turns}s ago`;
    return `in ${Math.ceil(left) + turns}s`;
  }

  #pointer(edge: string): void {
    if (this.querySelector(`:scope > [data-fp-part="${edge}"]`)) return;
    const svg = svgNode("svg", edge);
    svg.setAttribute("viewBox", "-1.5 -1.5 17.4 12");
    svg.setAttribute("aria-hidden", "true");
    const path = svg.appendChild(svgNode("path", "shape"));
    path.setAttribute("d", edge === "above" ? "M0 0L7.2 9L14.4 0Z" : "M0 9L7.2 0L14.4 9Z");
    this.append(svg);
  }

  #card(): HTMLLIElement {
    const card = document.createElement("li");
    card.setAttribute("data-fp-part", "card");
    setAttr(ensurePart(card, "span", "lit"), "aria-hidden", "true");
    const face = ensurePart(card, "div", "face");
    const stage = ensurePart(face, "span", "stage");
    stage.setAttribute("aria-hidden", "true");
    art(stage, "floor", FLOOR_ART);
    ensurePart(stage, "span", "bloom");
    ensurePart(stage, "span", "shine");
    setAttr(ensurePart(face, "span", "glow"), "aria-hidden", "true");
    const figure = ensurePart(face, "span", "figure");
    figure.setAttribute("aria-hidden", "true");
    art(figure, "pillar", PILLAR_ART);
    return card;
  }

  #fill({ root, face }: Card, pillar: FpReelPillar, when: string): void {
    const main = root.dataset.role === "main";
    const side = ensurePart(face, "span", "side");
    side.hidden = main;
    setText(ensurePart(side, "span", "name"), pillar.name);
    setText(ensurePart(side, "span", "when"), when);
    const rank = ensurePart(face, "span", "rank");
    rank.hidden = !main || pillar.rank === undefined;
    setText(rank, `#${pillar.rank}`);
    const plate = ensurePart(face, "div", "plate");
    plate.hidden = !main;
    setText(ensurePart(plate, "span", "name"), pillar.name);
    setText(ensurePart(plate, "span", "status"), "Producing now");
    this.#ring(plate);
    const facts = ensurePart(plate, "dl", "facts");
    const weight = ensurePart(facts, "div", "weight");
    setText(ensurePart(weight, "dt", "term"), "Weight");
    const value = ensurePart(weight, "dd", "value");
    const coin = ensurePart(value, "span", "coin");
    if (!coin.firstElementChild) {
      const zts = document.createElement("fp-zts") as FpZts;
      zts.setAttribute("label", "ZNN");
      coin.append(zts);
    }
    setText(ensurePart(value, "span", "amount"), pillar.weight?.toLocaleString("en-US") ?? "");
    const epoch = ensurePart(facts, "div", "epoch");
    setText(ensurePart(epoch, "dt", "term"), "Epoch");
    setText(ensurePart(epoch, "dd", "value"), pillar.epoch ?? "");
  }

  #ring(plate: Element): void {
    const seconds = this.#secondsLeft();
    if (seconds === null) {
      removePart(plate, "ring");
      return;
    }
    const ring = ensurePart(plate, "span", "ring");
    setAttr(ring, "role", "img");
    setAttr(ring, "aria-label", `${Math.ceil(seconds)} seconds left`);
    if (!ring.firstElementChild) {
      const svg = ring.appendChild(svgNode("svg", "art"));
      svg.setAttribute("viewBox", "0 0 30 30");
      svg.setAttribute("aria-hidden", "true");
      for (const name of ["rail", "elapsed"]) {
        const circle = svg.appendChild(svgNode("circle", name));
        for (const [key, value] of Object.entries({ cx: 15, cy: 15, r: 13.5, pathLength: 100 })) {
          circle.setAttribute(key, String(value));
        }
      }
      ensurePart(ring, "span", "count").setAttribute("aria-hidden", "true");
    }
    const elapsed = Math.round((1 - seconds / MOMENTUM_SECONDS) * 100);
    const arc = ring.querySelector<SVGElement>('[data-fp-part="elapsed"]')!;
    arc.style.strokeDasharray = `${elapsed} 100`;
    arc.style.visibility = elapsed ? "" : "hidden";
    setText(ring.querySelector('[data-fp-part="count"]')!, String(Math.ceil(seconds)));
  }
}

FpPillarReel.define();
