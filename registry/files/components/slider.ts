/**
 * Registers `<fp-slider>` and exports the corresponding element class.
 *
 * @module
 */

import { emit } from "../runtime/events.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { internals, setFormValue } from "../runtime/internals.ts";
import {
  createVisibilityLoop,
  prefersReducedMotion,
  readTokenRgb,
  watchReducedMotion,
  watchTheme,
  type Rgb,
  type VisibilityLoop,
} from "../runtime/motion/motion-env.ts";
import {
  DROP_HALO,
  DROP_PAD,
  DROP_RADIUS,
  DROP_TALL,
  drawDrops,
} from "../runtime/motion/slider-drops.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

const HOVER_REACH = 22;
const PAGE_STEPS = 10;
const REST_SECONDS = 4;
const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
  PageDown: -PAGE_STEPS,
  PageUp: PAGE_STEPS,
};

interface Thumb {
  x: number | null;
  velocity: number;
  halo: number;
}

let sliders = 0;

/**
 * A slider with one thumb, or two for a range. The thumbs are liquid drops
 * that stretch as they move and neck together when a range closes.
 *
 * Arrow keys step by one, Page keys by ten, Home and End jump to the ends.
 *
 * Anatomy from `02.16 Slider` in `design/fluid-plasma.figcraft`; motion from
 * `spikes/fluid-button/slider.js`.
 *
 * @event input - Fired on every change while dragging or keying.
 * @event change - Fired when a change is committed. `detail.value` and `detail.values`.
 */
export class FpSlider extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-slider";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "min",
    "max",
    "step",
    "label",
    "unit",
    "tone",
    "disabled",
  ];
  /** Opts this custom element into native form association. */
  static formAssociated: boolean = true;

  /** Name sent with the form. A range sends it twice. @property */
  name: string = "";
  /** One number, or two separated by a comma for a range. @property */
  value: string = "0";
  /** Lowest value. @property */
  min: string = "0";
  /** Highest value. @property */
  max: string = "100";
  /** Distance between values. @property */
  step: string = "1";
  /** Visible name of the slider. @property */
  label: string = "";
  /** Unit written after the value. @property */
  unit: string = "";
  /** Zen green or Quasar blue. @property */
  tone: "zen" | "quasar" = "zen";
  /** Prevents changes and leaves the value out of the form. @property */
  disabled: boolean = false;

  #id = `fp-slider-${++sliders}`;
  #seed = sliders * 1.9;
  #default: string | null = null;
  #formDisabled = false;
  #thumbs: Thumb[] = [];
  #active = -1;
  #hover = -1;
  #focused = -1;
  #pressed: number | null = null;
  #committed = "";
  #time = 0;
  #width = 0;
  #loop: VisibilityLoop | null = null;
  #idle = 0;
  #resize: ResizeObserver | null = null;
  #unwatch: (() => void)[] = [];
  #tone: Rgb = [0, 0, 0];
  #ring: Rgb = [0, 0, 0];
  #still = false;
  #railEl: HTMLElement | null = null;
  #fillEl: HTMLElement | null = null;
  #canvasEl: HTMLCanvasElement | null = null;
  #ctx: CanvasRenderingContext2D | null = null;
  #bubbleEl: HTMLElement | null = null;
  #thumbEls: HTMLElement[] = [];
  #cachedValues: number[] = [];
  #cachedBounds: [number, number] = [0, 100];
  #lastThumbLeft: number[] = [];
  #lastFillLeft = NaN;
  #lastFillWidth = NaN;
  #lastBubbleOn: boolean | null = null;
  #lastBubbleX = NaN;
  #drawThumbs: { x: number; velocity: number; halo: number }[] = [];

  /** The values as numbers, lowest first. */
  get values(): number[] {
    const [low, high] = this.#bounds();
    const given = String(this.value)
      .split(",")
      .slice(0, 2)
      .map((part) => Number(part.trim()));
    const numbers = given.map((n) => this.#snap(Number.isFinite(n) ? n : low, low, high));
    return numbers.sort((a, b) => a - b);
  }

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (name === "value" && this.#default !== null) this.#default = newValue ?? "0";
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.#default ??= this.getAttribute("value") ?? this.value;
    super.connectedCallback();
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.addEventListener("pointermove", this.#onPointerMove);
    this.addEventListener("pointerup", this.#onPointerUp);
    this.addEventListener("pointercancel", this.#onPointerUp);
    this.addEventListener("pointerleave", this.#onPointerLeave);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("focusin", this.#onFocusIn);
    this.addEventListener("focusout", this.#onFocusOut);
    this.#build();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.removeEventListener("pointermove", this.#onPointerMove);
    this.removeEventListener("pointerup", this.#onPointerUp);
    this.removeEventListener("pointercancel", this.#onPointerUp);
    this.removeEventListener("pointerleave", this.#onPointerLeave);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("focusin", this.#onFocusIn);
    this.removeEventListener("focusout", this.#onFocusOut);
    this.#loop?.dispose();
    this.#loop = null;
    this.#resize?.disconnect();
    this.#resize = null;
    for (const stop of this.#unwatch.splice(0)) stop();
    this.#active = this.#hover = this.#focused = -1;
    this.#pressed = null;
    this.#railEl = null;
    this.#fillEl = null;
    this.#canvasEl = null;
    this.#ctx = null;
    this.#bubbleEl = null;
    this.#thumbEls = [];
    this.#lastThumbLeft = [];
    this.#lastFillLeft = NaN;
    this.#lastFillWidth = NaN;
    this.#lastBubbleOn = null;
    this.#lastBubbleX = NaN;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.label && !this.getAttribute("aria-label")) this.warnMissingAccessibleName();
  }

  /** Restores the initial field state when its form resets. */
  formResetCallback(): void {
    this.value = this.#default ?? "0";
    this.#build();
  }

  /** Applies the disabled state inherited from the form or fieldset. */
  formDisabledCallback(disabled: boolean): void {
    this.#formDisabled = disabled;
    this.#build();
  }

  /** Form that owns this control, if any. */
  get form(): HTMLFormElement | null {
    return internals(this)?.form ?? null;
  }

  get #off(): boolean {
    return this.disabled || this.#formDisabled;
  }

  #bounds(): [number, number] {
    const low = Number(this.min) || 0;
    const high = Number(this.max);
    return [low, Number.isFinite(high) && high > low ? high : low + 100];
  }

  get #unitStep(): number {
    return Number(this.step) > 0 ? Number(this.step) : 1;
  }

  #snap(value: number, low: number, high: number): number {
    const step = this.#unitStep;
    const places = String(step).split(".")[1]?.length ?? 0;
    const origin = this.#bounds()[0];
    const snapped = Number((Math.round((value - origin) / step) * step + origin).toFixed(places));
    return Math.min(high, Math.max(low, snapped));
  }

  #write(value: number): string {
    return this.unit ? `${value} ${this.unit}` : String(value);
  }

  #rail(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > [data-fp-part="rail"]');
  }

  #nodes(): HTMLElement[] {
    return [
      ...this.querySelectorAll<HTMLElement>(':scope > [data-fp-part="rail"] > [role="slider"]'),
    ];
  }

  #build(): void {
    if (!this.isConnected) return;
    const head = ensurePart(this, "div", "head");
    const name = ensurePart(head, "span", "label");
    name.id = `${this.#id}-label`;
    setText(name, this.label);
    ensurePart(head, "output", "output");
    const rail = ensurePart(this, "div", "rail");
    ensurePart(rail, "div", "track");
    const fill = ensurePart(rail, "div", "fill");
    const canvas = ensurePart(rail, "canvas", "drops");
    canvas.setAttribute("aria-hidden", "true");
    const bubble = ensurePart(rail, "span", "bubble");
    bubble.setAttribute("aria-hidden", "true");

    this.#railEl = rail;
    this.#fillEl = fill;
    if (this.#canvasEl !== canvas) {
      this.#canvasEl = canvas;
      this.#ctx = canvas.getContext("2d");
    }
    this.#bubbleEl = bubble;
    this.#still = prefersReducedMotion();
    this.#cachedBounds = this.#bounds();
    this.#cachedValues = this.values;

    const count = this.#cachedValues.length;
    const thumbEls: HTMLElement[] = [];
    for (const index of [0, 1]) {
      if (index >= count) removePart(rail, `thumb-${index}`);
      else {
        const el = ensurePart(rail, "span", `thumb-${index}`);
        el.setAttribute("role", "slider");
        thumbEls.push(el);
      }
    }
    this.#thumbEls = thumbEls;
    if (this.#thumbs.length !== count) {
      this.#thumbs = Array.from({ length: count }, () => ({
        x: null,
        velocity: 0,
        halo: DROP_HALO.rest,
      }));
      this.#drawThumbs = Array.from({ length: count }, () => ({
        x: 0,
        velocity: 0,
        halo: DROP_HALO.rest,
      }));
      this.#lastThumbLeft = Array.from({ length: count }, () => NaN);
    }
    this.#say();

    if (!this.#resize) {
      this.#resize = new ResizeObserver(() => this.#measure());
      this.#resize.observe(rail);
      this.#unwatch.push(
        watchTheme(() => this.#recolour()),
        watchReducedMotion(() => {
          this.#still = prefersReducedMotion();
          this.#wake();
        }),
      );
      this.#loop = createVisibilityLoop(this, (dt) => this.#draw(dt));
    }
    this.#recolour();
    this.#measure();
  }

  #say(): void {
    const values = this.values;
    this.#cachedValues = values;
    this.#cachedBounds = this.#bounds();
    const range = values.length > 1;
    const [low, high] = this.#cachedBounds;
    const output = this.querySelector('[data-fp-part="output"]');
    if (output) {
      setText(
        output,
        range ? `${values[0]} to ${this.#write(values[1]!)}` : this.#write(values[0]!),
      );
    }
    const subject = this.label || this.getAttribute("aria-label") || "Value";
    this.#thumbEls.forEach((node, i) => {
      node.tabIndex = this.#off ? -1 : 0;
      setAttr(node, "aria-disabled", this.#off ? "true" : null);
      setAttr(node, "aria-label", range ? `${subject}, ${i ? "maximum" : "minimum"}` : subject);
      setAttr(node, "aria-valuemin", String(range && i ? values[0] : low));
      setAttr(node, "aria-valuemax", String(range && !i ? values[1] : high));
      setAttr(node, "aria-valuenow", String(values[i]));
      setAttr(node, "aria-valuetext", this.#write(values[i]!));
    });
    this.#send(values);
    this.toggleAttribute("data-off", this.#off);
  }

  #send(values: number[]): void {
    if (this.#off) {
      setFormValue(this, null);
    } else if (values.length > 1) {
      const data = new FormData();
      if (this.name) for (const value of values) data.append(this.name, String(value));
      setFormValue(this, data, values.join(","));
    } else {
      setFormValue(this, String(values[0]));
    }
  }

  #recolour(): void {
    const token = this.#off
      ? "--fp-text-inactive"
      : this.tone === "quasar"
        ? "--fp-accent-secondary-brand"
        : "--fp-accent-brand";
    this.#tone = readTokenRgb(token, this);
    this.#ring = readTokenRgb("--fp-focus-ring", this);
    this.#wake();
  }

  #measure(): void {
    const rail = this.#railEl;
    const canvas = this.#canvasEl;
    if (!rail || !canvas || !rail.clientWidth) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const wide = Math.round((rail.clientWidth + 2 * DROP_PAD) * dpr);
    const tall = Math.round(DROP_TALL * dpr);
    if (this.#width !== rail.clientWidth || canvas.width !== wide || canvas.height !== tall) {
      this.#width = rail.clientWidth;
      canvas.width = wide;
      canvas.height = tall;
      canvas.style.width = `${this.#width + 2 * DROP_PAD}px`;
      for (const thumb of this.#thumbs) thumb.x = null;
      this.#lastThumbLeft.fill(NaN);
      this.#lastFillLeft = NaN;
      this.#lastFillWidth = NaN;
    }
    this.#draw(0);
    this.#wake();
  }

  #at(value: number): number {
    const [low, high] = this.#cachedBounds;
    return ((value - low) / (high - low)) * this.#width;
  }

  #wake(): void {
    this.#idle = 0;
    this.#loop?.wake();
  }

  #draw(dt: number): boolean {
    const canvas = this.#canvasEl;
    const ctx = this.#ctx;
    if (!canvas || !ctx || !this.#width) return false;
    const still = this.#still;
    this.#time += dt;
    const values = this.#cachedValues;
    let moving = false;
    const nodes = this.#thumbEls;
    const [lowBound, highBound] = this.#cachedBounds;
    const span = highBound - lowBound;
    for (let i = 0; i < this.#thumbs.length; i++) {
      const thumb = this.#thumbs[i]!;
      const goal = ((values[i]! - lowBound) / span) * this.#width;
      const held = this.#active === i;
      if (thumb.x === null || still) {
        thumb.x = goal;
        thumb.velocity = 0;
      } else {
        const k = held ? 900 : 170;
        const c = held ? 52 : 19;
        for (let left = dt; left > 1e-6; left -= 1 / 240) {
          const h = Math.min(left, 1 / 240);
          thumb.velocity += (k * (goal - thumb.x) - c * thumb.velocity) * h;
          thumb.x += thumb.velocity * h;
        }
      }
      const mode = held ? "drag" : this.#hover === i || this.#focused === i ? "hover" : "rest";
      const halo = DROP_HALO[mode];
      thumb.halo = still || !dt ? halo : thumb.halo + (halo - thumb.halo) * Math.min(1, dt * 9);
      if (Math.abs(goal - thumb.x) > 0.05) moving = true;
      const node = nodes[i];
      if (node && this.#lastThumbLeft[i] !== thumb.x) {
        this.#lastThumbLeft[i] = thumb.x;
        node.style.left = `${thumb.x}px`;
      }
      const out = this.#drawThumbs[i]!;
      out.x = thumb.x;
      out.velocity = thumb.velocity;
      out.halo = thumb.halo;
    }

    const last = this.#thumbs.length - 1;
    const low = last > 0 ? this.#thumbs[0]!.x! : 0;
    const fillWidth = Math.max(0, this.#thumbs[last]!.x! - low);
    const fill = this.#fillEl;
    if (fill) {
      if (this.#lastFillLeft !== low) {
        this.#lastFillLeft = low;
        fill.style.left = `${low}px`;
      }
      if (this.#lastFillWidth !== fillWidth) {
        this.#lastFillWidth = fillWidth;
        fill.style.width = `${fillWidth}px`;
      }
    }
    const bubble = this.#bubbleEl;
    if (bubble) {
      const bubbleOn = this.#active >= 0;
      if (this.#lastBubbleOn !== bubbleOn) {
        this.#lastBubbleOn = bubbleOn;
        bubble.toggleAttribute("data-on", bubbleOn);
      }
      if (bubbleOn) {
        setText(bubble, String(values[this.#active]));
        const bx = this.#thumbs[this.#active]!.x!;
        if (this.#lastBubbleX !== bx) {
          this.#lastBubbleX = bx;
          bubble.style.left = `${bx}px`;
        }
      }
    }
    drawDrops(ctx, {
      thumbs: this.#drawThumbs,
      time: this.#time,
      seed: this.#seed,
      dpr: canvas.width / (this.#width + 2 * DROP_PAD),
      focused: this.#focused,
      still,
      disabled: this.#off,
      tone: this.#tone,
      focus: this.#ring,
    });
    this.#idle += dt;
    if (this.#off || still) return moving;
    return moving || this.#active >= 0 || this.#idle < REST_SECONDS;
  }

  #set(index: number, value: number): void {
    const values = this.values;
    const [min, max] = this.#bounds();
    const range = values.length > 1;
    const low = range && index ? values[0]! : min;
    const high = range && !index ? values[1]! : max;
    const next = this.#snap(value, low, high);
    if (next === values[index]) return;
    values[index] = next;
    this.value = values.join(",");
    this.#say();
    this.#wake();
    emit(this, "input", { detail: { value: this.value, values } });
  }

  #commit(): void {
    const value = this.values.join(",");
    if (value === this.#committed) return;
    this.#committed = value;
    emit(this, "change", { detail: { value, values: this.values } });
  }

  #x(event: PointerEvent): number {
    return event.clientX - (this.#rail()?.getBoundingClientRect().left ?? 0);
  }

  #valueAt(px: number): number {
    const [low, high] = this.#bounds();
    return low + (px / this.#width) * (high - low);
  }

  #nearest(px: number): number {
    const values = this.values;
    if (values.length < 2) return 0;
    const [a, b] = values.map((value) => this.#at(value)) as [number, number];
    return Math.abs(px - a) < Math.abs(px - b) || (a === b && px < a) ? 0 : 1;
  }

  #grab(index: number): void {
    this.#nodes()[index]?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
  }

  #onPointerDown = (event: PointerEvent): void => {
    const rail = this.#rail();
    if (!rail?.contains(event.target as Node) || event.button || this.#off) return;
    event.preventDefault();
    const px = this.#x(event);
    try {
      rail.setPointerCapture(event.pointerId);
    } catch {}
    const values = this.values;
    this.#committed = values.join(",");
    const stacked =
      values.length > 1 &&
      values[0] === values[1] &&
      Math.abs(px - this.#at(values[0]!)) < DROP_RADIUS * 2;
    this.#pressed = stacked ? px : null;
    this.#active = this.#nearest(px);
    if (!stacked) this.#set(this.#active, this.#valueAt(px));
    this.#grab(this.#active);
    this.#wake();
  };

  #onPointerMove = (event: PointerEvent): void => {
    if (this.#off) return;
    this.#wake();
    const px = this.#x(event);
    if (this.#active >= 0) {
      if (this.#pressed !== null) {
        if (Math.abs(px - this.#pressed) < 3) return;
        this.#active = px > this.#pressed ? 1 : 0;
        this.#grab(this.#active);
        this.#pressed = null;
      }
      this.#set(this.#active, this.#valueAt(px));
      return;
    }
    const nearest = this.#nearest(px);
    const near = Math.abs(px - (this.#thumbs[nearest]?.x ?? Infinity)) < HOVER_REACH;
    const nextHover = near ? nearest : -1;
    if (nextHover !== this.#hover) {
      this.#hover = nextHover;
    }
  };

  #onPointerUp = (): void => {
    if (this.#active < 0) return;
    this.#active = -1;
    this.#pressed = null;
    this.#wake();
    this.#commit();
  };

  #onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    this.#hover = -1;
    this.#wake();
  };

  #onFocusIn = (event: FocusEvent): void => {
    const index = this.#nodes().indexOf(event.target as HTMLElement);
    if (index < 0) return;
    this.#focused = (event.target as Element).matches(":focus-visible") ? index : -1;
    this.#wake();
  };

  #onFocusOut = (): void => {
    this.#focused = -1;
    this.#wake();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const index = this.#thumbEls.indexOf(event.target as HTMLElement);
    if (index < 0 || this.#off) return;
    const steps = KEY_STEPS[event.key];
    const [low, high] = this.#bounds();
    this.#committed = this.values.join(",");
    if (steps) this.#set(index, this.values[index]! + steps * this.#unitStep);
    else if (event.key === "Home") this.#set(index, low);
    else if (event.key === "End") this.#set(index, high);
    else return;
    event.preventDefault();
    this.#focused = index;
    this.#wake();
    this.#commit();
  };
}

FpSlider.define();
