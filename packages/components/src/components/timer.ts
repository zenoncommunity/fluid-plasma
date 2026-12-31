/**
 * Registers `<fp-timer>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { iconPause } from "@znn/fp-icons/icons/pause.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import { ensureGlyph, ensurePart, removePart, setAttr } from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconCheck, iconPause]);

/** Supported timer size values for `fp-timer`. */
export type FpTimerSize = "s" | "m" | "l";

const TICK_MS = 250;
const ROLL = "cubic-bezier(.3, 1.45, .5, 1)";

interface TimerClock {
  tick(): void;
  hide(): void;
  show(): void;
}

const activeTimers = new Set<TimerClock>();
let sharedInterval = 0;
let visibilityListening = false;

function onTimerVisibility(): void {
  if (document.hidden) {
    if (sharedInterval) {
      window.clearInterval(sharedInterval);
      sharedInterval = 0;
    }
    for (const timer of activeTimers) timer.hide();
    return;
  }
  for (const timer of activeTimers) timer.show();
  if (activeTimers.size && !sharedInterval) {
    sharedInterval = window.setInterval(tickActiveTimers, TICK_MS);
  }
}

function tickActiveTimers(): void {
  for (const timer of [...activeTimers]) timer.tick();
}

function registerTimer(timer: TimerClock): void {
  activeTimers.add(timer);
  if (!visibilityListening && typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onTimerVisibility);
    visibilityListening = true;
  }
  if (typeof document !== "undefined" && document.hidden) {
    timer.hide();
  } else if (!sharedInterval) {
    sharedInterval = window.setInterval(tickActiveTimers, TICK_MS);
  }
}

function unregisterTimer(timer: TimerClock): void {
  activeTimers.delete(timer);
  if (activeTimers.size === 0) {
    window.clearInterval(sharedInterval);
    sharedInterval = 0;
    if (visibilityListening && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onTimerVisibility);
      visibilityListening = false;
    }
  }
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** Seconds as `mm:ss`, or `h:mm:ss` from one hour. */
export function formatClock(total: number): string {
  const seconds = Math.max(0, Math.floor(total));
  const hours = Math.floor(seconds / 3600);
  const rest = `${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
  return hours ? `${hours}:${rest}` : rest;
}

/**
 * A live timer that counts up, or counts down from `duration`. A liquid drop
 * turns while it runs.
 *
 * Anatomy from `04.07 Timer` in `design/fluid-plasma.figcraft`.
 *
 * @event timer-toggle - Fired when it pauses or resumes. `detail.paused`.
 * @event timer-complete - Fired once when it finishes. `detail.elapsed`.
 */
export class FpTimer extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-timer";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["duration", "start", "paused", "done", "size", "label"];

  /** Seconds to count down from. Zero counts up. @property */
  duration: number = 0;
  /** Seconds already elapsed when it appears, and after a reset. @property */
  start: number = 0;
  /** Holds the count. @property */
  paused: boolean = false;
  /** Stops the count and shows a check. @property */
  done: boolean = false;
  /** Text size. @property */
  size: FpTimerSize = "m";
  /** Accessible name. @property */
  label: string = "Timer";

  #banked: number | null = null;
  #since = 0;
  #shown = "";
  #hiddenTimeout = 0;
  #timeEl: HTMLElement | null = null;
  readonly #clock: TimerClock = {
    tick: () => this.#tick(),
    hide: () => this.#onHidden(),
    show: () => this.#onVisible(),
  };

  /** Seconds counted so far. */
  get elapsed(): number {
    const running = this.#since ? (performance.now() - this.#since) / 1000 : 0;
    const total = (this.#banked ?? Number(this.start)) + running;
    return Number(this.duration) > 0 ? Math.min(total, Number(this.duration)) : total;
  }

  /** True while the count advances. */
  get running(): boolean {
    return activeTimers.has(this.#clock);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#halt();
    this.#timeEl = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Holds the count. */
  pause(): void {
    if (this.paused || this.done) return;
    this.paused = true;
    this.#sync();
    emit(this, "timer-toggle", { detail: { paused: true } });
  }

  /** Continues a paused count. */
  resume(): void {
    if (!this.paused || this.done) return;
    this.paused = false;
    this.#sync();
    emit(this, "timer-toggle", { detail: { paused: false } });
  }

  /** Returns to `start` and counts again. */
  reset(): void {
    this.#halt();
    this.#banked = null;
    this.done = false;
    this.#sync();
  }

  /** Ends the count where it stands. */
  finish(): void {
    if (this.done) return;
    this.#halt();
    this.done = true;
    this.#sync();
    emit(this, "timer-complete", { detail: { elapsed: Math.floor(this.elapsed) } });
  }

  #onHidden(): void {
    window.clearTimeout(this.#hiddenTimeout);
    this.#hiddenTimeout = 0;
    const duration = Number(this.duration);
    if (this.done || duration <= 0) return;
    const remainingMs = Math.max(0, (duration - this.elapsed) * 1000);
    this.#hiddenTimeout = window.setTimeout(() => {
      this.#hiddenTimeout = 0;
      if (this.isConnected) this.#tick();
    }, remainingMs);
  }

  #onVisible(): void {
    window.clearTimeout(this.#hiddenTimeout);
    this.#hiddenTimeout = 0;
    if (this.isConnected) this.#tick();
  }

  #halt(): void {
    if (this.#since) {
      this.#banked = this.elapsed;
      this.#since = 0;
    }
    window.clearTimeout(this.#hiddenTimeout);
    this.#hiddenTimeout = 0;
    if (activeTimers.has(this.#clock)) unregisterTimer(this.#clock);
  }

  #sync(): void {
    if (!this.isConnected) return;
    if (this.paused || this.done) {
      this.#halt();
    } else if (!activeTimers.has(this.#clock)) {
      this.#since = performance.now();
      registerTimer(this.#clock);
    }
    this.#draw();
    this.#tick();
  }

  #tick(): void {
    const duration = Number(this.duration);
    if (!this.done && duration > 0 && this.elapsed >= duration) {
      this.finish();
      return;
    }
    const time = this.#timeEl?.isConnected
      ? this.#timeEl
      : (this.#timeEl = this.querySelector<HTMLElement>(':scope > [data-fp-part="time"]'));
    if (!time) return;
    const left = duration > 0 ? Math.ceil(duration - this.elapsed) : this.elapsed;
    const next = formatClock(left);
    if (next === this.#shown && time.childElementCount === next.length) return;
    const prev = this.#shown;
    const offset = duration > 0 ? -9 : 9;
    const animate = Boolean(prev) && !prefersReducedMotion() && !document.hidden;
    if (time.childElementCount !== next.length) {
      time.replaceChildren(
        ...[...next].map((char) => {
          const span = document.createElement("span");
          span.setAttribute("data-fp-part", "digit");
          span.textContent = char;
          return span;
        }),
      );
    } else {
      for (let i = 0; i < next.length; i++) {
        const cell = time.children[i] as HTMLElement;
        const char = next[i]!;
        if (cell.textContent === char) continue;
        cell.textContent = char;
        if (animate && char !== ":") {
          cell.animate(
            [
              { transform: `translateY(${offset}px)`, opacity: 0.2, filter: "blur(2px)" },
              { transform: "none", opacity: 1, filter: "none" },
            ],
            { duration: 220, easing: ROLL },
          );
        }
      }
    }
    this.#shown = next;
  }

  #draw(): void {
    const state = this.done ? "done" : this.paused ? "paused" : "running";
    this.setState(state);
    setAttr(this, "role", "timer");
    setAttr(this, "aria-label", `${this.label}, ${state}`);
    const mark = ensurePart(this, "span", "mark");
    setAttr(mark, "aria-hidden", "true");
    if (state === "running") {
      removePart(mark, "glyph");
      let spinner = mark.querySelector<FpSpinner>(FpSpinner.tagName);
      if (!spinner) {
        spinner = document.createElement(FpSpinner.tagName) as FpSpinner;
        spinner.variant = "moon";
        mark.append(spinner);
      }
      const nextSize = this.size === "l" ? "m" : "s";
      if (spinner.size !== nextSize) spinner.size = nextSize;
    } else {
      mark.querySelector(FpSpinner.tagName)?.remove();
      ensureGlyph(mark, "glyph", this.done ? "check" : "pause");
    }
    this.#timeEl = ensurePart(this, "span", "time");
  }
}

FpTimer.define();
