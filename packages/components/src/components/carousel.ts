/**
 * Registers `<fp-carousel>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretLeft } from "@znn/fp-icons/icons/caret-left.ts";
import { iconCaretRight } from "@znn/fp-icons/icons/caret-right.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import {
  createDragSpring,
  createVelocityTracker,
  type DragSpring,
  type VelocityTracker,
} from "../runtime/drag-spring.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { prefersReducedMotion, watchReducedMotion } from "../runtime/motion/motion-env.ts";
import { ensureGlyph, ensurePart, setAttr } from "../runtime/parts.ts";

FpIcon.provide([iconCaretLeft, iconCaretRight]);

const STIFFNESS = 120;
const DAMPING = 19;
/** Most extra space, in px, that opens between slides while they move. */
const SPREAD = 22;
const GAP = 12;
const SLOP = 4;

interface Drag {
  id: number;
  from: number;
  start: number;
  moved: boolean;
  track: VelocityTracker;
}

/**
 * Slides on a sprung track. Drag, use the arrows or the keyboard; the cards
 * lean with their speed.
 *
 * Anatomy from `10.05 Carousel` in `design/fluid-plasma.figcraft`; motion from
 * `spikes/fluid-button/parts.js`.
 *
 * @event change - Fired when the position changes. `detail.index`.
 * @slot - One element per slide.
 */
export class FpCarousel extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-carousel";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label", "index"];

  /** Accessible name. @property */
  label: string = "Carousel";
  /** Position of the first slide in view, from 0. @property */
  index: number = 0;

  #move: DragSpring | null = null;
  #drag: Drag | null = null;
  #swallow = false;
  #observer: MutationObserver | null = null;
  #resize: ResizeObserver | null = null;
  #unwatch: (() => void) | null = null;
  #railEl: HTMLElement | null = null;
  #trackEl: HTMLElement | null = null;
  #marksEl: HTMLElement | null = null;
  #prevEl: HTMLButtonElement | null = null;
  #nextEl: HTMLButtonElement | null = null;
  #reducedMotion = false;
  #leaned = false;
  #dragMost = 0;
  #settled = -1;

  /** Number of positions the track can rest at. */
  get positions(): number {
    return Math.ceil(this.#most() / this.#stride() - 0.01) + 1;
  }

  /** Moves to a position. `velocity` carries a throw into the spring. */
  go(to: number, velocity?: number): void {
    const stride = this.#stride();
    const most = this.#most();
    const count = Math.ceil(most / stride - 0.01) + 1;
    const next = Math.max(0, Math.min(count - 1, Math.round(to)));
    const changed = next !== this.index;
    this.index = next;
    this.#settled = next;
    this.#spring().to(Math.min(next * stride, most), velocity);
    this.#marks(count);
    if (changed) emit(this, "change", { detail: { index: next } });
  }

  /** Advances to the next slide. */
  next(): void {
    this.go(this.index + 1);
  }

  /** Returns to the preceding slide. */
  previous(): void {
    this.go(this.index - 1);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick, true);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.addEventListener("pointermove", this.#onPointerMove);
    this.addEventListener("pointerup", this.#onPointerUp);
    this.addEventListener("pointercancel", this.#onPointerUp);
    this.addEventListener("focusin", this.#onFocusIn);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
    this.#resize = new ResizeObserver(() => this.#place());
    this.#reducedMotion = prefersReducedMotion();
    this.#unwatch = watchReducedMotion((reduced) => {
      this.#reducedMotion = reduced;
      this.#place();
    });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick, true);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.removeEventListener("pointermove", this.#onPointerMove);
    this.removeEventListener("pointerup", this.#onPointerUp);
    this.removeEventListener("pointercancel", this.#onPointerUp);
    this.removeEventListener("focusin", this.#onFocusIn);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#resize?.disconnect();
    this.#resize = null;
    this.#unwatch?.();
    this.#unwatch = null;
    this.#move?.stop();
    this.#move = null;
    this.#drag = null;
    this.#railEl = null;
    this.#trackEl = null;
    this.#marksEl = null;
    this.#prevEl = null;
    this.#nextEl = null;
    this.#leaned = false;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #slides(): HTMLElement[] {
    return [...(this.#trackEl?.children ?? [])] as HTMLElement[];
  }

  #stride(): number {
    const first = this.#trackEl?.firstElementChild as HTMLElement | null;
    return first?.offsetWidth ? first.offsetWidth + GAP : 1;
  }

  #most(): number {
    const rail = this.#railEl;
    const track = this.#trackEl;
    if (!rail || !track) return 0;
    const style = getComputedStyle(rail);
    const inner = rail.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return Math.max(0, track.scrollWidth - inner);
  }

  #spring(): DragSpring {
    this.#move ??= createDragSpring(
      (x, velocity) => {
        const track = this.#trackEl;
        if (!track) return;
        track.style.transform = `translateX(${-x}px)`;
        const pull = this.#reducedMotion ? 0 : Math.min(SPREAD, Math.abs(velocity) / 60);
        if (pull < 0.5) {
          if (this.#leaned) {
            this.#leaned = false;
            const children = track.children;
            for (let i = 0; i < children.length; i++) {
              (children[i] as HTMLElement).style.transform = "";
            }
          }
          return;
        }
        this.#leaned = true;
        const children = track.children;
        for (let i = 0; i < children.length; i++) {
          (children[i] as HTMLElement).style.transform = `translateX(${(i - this.index) * pull}px)`;
        }
      },
      STIFFNESS,
      DAMPING,
    );
    return this.#move;
  }

  #sync(): void {
    if (!this.isConnected) return;
    const rail = ensurePart(this, "div", "rail");
    const track = ensurePart(rail, "div", "track");
    this.#railEl = rail;
    this.#trackEl = track;
    adoptChildren(this, () => track);
    const controls = ensurePart(this, "div", "controls");
    const marks = ensurePart(controls, "div", "marks");
    this.#marksEl = marks;
    setAttr(marks, "role", "group");
    setAttr(marks, "aria-label", "Choose slide");
    const prev = ensurePart(controls, "button", "previous");
    prev.type = "button";
    setAttr(prev, "aria-label", "Previous slide");
    ensureGlyph(prev, "glyph", "caret-left");
    this.#prevEl = prev;
    const next = ensurePart(controls, "button", "next");
    next.type = "button";
    setAttr(next, "aria-label", "Next slide");
    ensureGlyph(next, "glyph", "caret-right");
    this.#nextEl = next;

    setAttr(this, "role", "region");
    setAttr(this, "aria-roledescription", "carousel");
    setAttr(this, "aria-label", this.label);
    rail.tabIndex = 0;
    setAttr(rail, "aria-label", `${this.label} slides`);
    setAttr(rail, "role", "group");
    const slides = this.#slides();
    slides.forEach((slide, i) => {
      setAttr(slide, "role", "group");
      setAttr(slide, "aria-roledescription", "slide");
      setAttr(slide, "aria-label", `${i + 1} of ${slides.length}`);
      this.#resize?.observe(slide);
    });
    this.#resize?.observe(rail);
    this.#observer?.takeRecords();
    if (this.#settled !== Number(this.index)) this.#place();
    else this.#marks();
  }

  #place(): void {
    if (!this.isConnected || this.#drag) return;
    const stride = this.#stride();
    const most = this.#most();
    const count = Math.ceil(most / stride - 0.01) + 1;
    this.index = Math.max(0, Math.min(count - 1, Math.round(Number(this.index) || 0)));
    this.#settled = this.index;
    this.#spring().jump(Math.min(this.index * stride, most));
    this.#marks(count);
  }

  #marks(count = this.positions): void {
    const marks = this.#marksEl;
    if (!marks) return;
    while (marks.children.length > count) marks.lastElementChild!.remove();
    while (marks.children.length < count) {
      const mark = document.createElement("button");
      mark.type = "button";
      mark.dataset.to = String(marks.children.length);
      mark.setAttribute("aria-label", `Go to position ${marks.children.length + 1}`);
      marks.append(mark);
    }
    const children = marks.children;
    for (let i = 0; i < children.length; i++) {
      setAttr(children[i]!, "aria-current", i === this.index ? "true" : null);
    }
    if (this.#prevEl) this.#prevEl.disabled = this.index <= 0;
    if (this.#nextEl) this.#nextEl.disabled = this.index >= count - 1;
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (this.#swallow && target.closest('[data-fp-part="track"]')) {
      this.#swallow = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const button = target.closest<HTMLButtonElement>("button");
    if (!button) return;
    if (button.getAttribute("data-fp-part") === "previous") this.previous();
    else if (button.getAttribute("data-fp-part") === "next") this.next();
    else if (button.dataset.to !== undefined) this.go(Number(button.dataset.to));
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const key = event.key;
    if (key !== "ArrowLeft" && key !== "ArrowRight" && key !== "Home" && key !== "End") return;
    if ((event.target as Element).closest("input, textarea, select")) return;
    let to: number;
    if (key === "ArrowLeft") to = this.index - 1;
    else if (key === "ArrowRight") to = this.index + 1;
    else if (key === "Home") to = 0;
    else to = this.positions - 1;
    event.preventDefault();
    this.go(to);
  };

  #onPointerDown = (event: PointerEvent): void => {
    const rail = this.#railEl;
    if (!rail?.contains(event.target as Node) || event.button) return;
    this.#swallow = false;
    this.#dragMost = this.#most();
    const move = this.#spring();
    move.jump(move.x);
    this.#drag = {
      id: event.pointerId,
      from: event.clientX + move.x,
      start: event.clientX,
      moved: false,
      track: createVelocityTracker(),
    };
  };

  #onPointerMove = (event: PointerEvent): void => {
    const drag = this.#drag;
    const rail = this.#railEl;
    if (!drag || !rail || event.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.abs(event.clientX - drag.start) <= SLOP) return;
      drag.moved = true;
      rail.setAttribute("data-held", "");
      try {
        rail.setPointerCapture(event.pointerId);
      } catch {}
    }
    const most = this.#dragMost;
    let x = drag.from - event.clientX;
    if (x < 0) x = -Math.sqrt(-x) * 3;
    if (x > most) x = most + Math.sqrt(x - most) * 3;
    drag.track.add(x);
    this.#spring().jump(x);
  };

  #onPointerUp = (): void => {
    const drag = this.#drag;
    if (!drag) return;
    this.#drag = null;
    this.#railEl?.removeAttribute("data-held");
    const move = this.#spring();
    if (!drag.moved) {
      this.go(this.index);
      return;
    }
    this.#swallow = true;
    const speed = drag.track.speed();
    this.go(Math.round((move.x + speed * 0.2) / this.#stride()), speed);
  };

  #onFocusIn = (event: FocusEvent): void => {
    const rail = this.#railEl;
    if (rail && rail.scrollLeft) rail.scrollLeft = 0;
    const slide = this.#slides().findIndex((node) => node.contains(event.target as Node));
    const inView = (event.target as Element).matches(":focus-visible");
    if (slide >= 0 && inView) this.go(slide);
  };
}

FpCarousel.define();
