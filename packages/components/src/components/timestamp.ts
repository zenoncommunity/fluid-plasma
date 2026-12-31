/**
 * Registers `<fp-timestamp>` and exports the corresponding element class.
 *
 * @module
 */

import { shortDay, utcDay } from "../runtime/date.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { ensurePart, setAttr, setText } from "../runtime/parts.ts";
import { FpTooltip } from "./tooltip.ts";

/** How a timestamp is displayed. */
export type FpTimestampFormat = "relative" | "datetime" | "date" | "time";

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["day", 86_400],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
];
const COPIED_MS = 1500;

const relative = new Intl.RelativeTimeFormat("en", { numeric: "always" });
interface RelativeClock {
  pause(): void;
  refresh(): void;
}

const liveTimestamps = new Set<RelativeClock>();
let timestampVisibilityListening = false;

function onTimestampVisibilityChange(): void {
  if (document.hidden) {
    for (const ts of liveTimestamps) ts.pause();
    return;
  }
  for (const ts of liveTimestamps) ts.refresh();
}

function trackRelativeTimestamp(ts: RelativeClock, active: boolean): void {
  if (active) {
    liveTimestamps.add(ts);
    if (!timestampVisibilityListening && typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onTimestampVisibilityChange);
      timestampVisibilityListening = true;
    }
    return;
  }
  liveTimestamps.delete(ts);
  if (
    liveTimestamps.size === 0 &&
    timestampVisibilityListening &&
    typeof document !== "undefined"
  ) {
    document.removeEventListener("visibilitychange", onTimestampVisibilityChange);
    timestampVisibilityListening = false;
  }
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** The whole moment, such as `14 Dec 2026, 14:30:05 UTC`. */
function exactMoment(date: Date): string {
  const day = utcDay(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const clock = [date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()].map(pad).join(":");
  return `${shortDay(day)}, ${clock} UTC`;
}

/**
 * A moment as a `<time>`, relative to now or written out in UTC. Hover or focus
 * shows the exact time; with `copy`, pressing it copies that moment.
 *
 * Anatomy from `04.06 Timestamp` in `design/fluid-plasma.figcraft`.
 *
 * @event copy-value - Fired after the moment is copied. `detail.value`.
 */
export class FpTimestamp extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-timestamp";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["value", "format", "copy", "plain"];

  /** The moment, as an ISO 8601 string. @property */
  value: string = "";
  /** How the moment reads. @property */
  format: FpTimestampFormat = "relative";
  /** Pressing the timestamp copies it. @property */
  copy: boolean = false;
  /** Leaves out the tooltip with the exact time. @property */
  plain: boolean = false;

  #timer = 0;
  #copied = 0;
  #timeEl: HTMLTimeElement | null = null;
  #parsedMs = Number.NaN;
  readonly #clock: RelativeClock = {
    pause: () => this.#pauseRelative(),
    refresh: () => this.#refreshRelative(),
  };

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    trackRelativeTimestamp(this.#clock, false);
    window.clearTimeout(this.#timer);
    this.#timer = 0;
    window.clearTimeout(this.#copied);
    this.#copied = 0;
    this.#timeEl = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #pauseRelative(): void {
    window.clearTimeout(this.#timer);
    this.#timer = 0;
  }

  #refreshRelative(): void {
    if (!this.isConnected || this.format !== "relative" || Number.isNaN(this.#parsedMs)) return;
    if (this.#timeEl?.isConnected) {
      setText(this.#timeEl, this.#relativeText(this.#parsedMs));
    }
    this.#schedule(this.#parsedMs);
  }

  #sync(): void {
    if (!this.isConnected) return;
    window.clearTimeout(this.#timer);
    this.#timer = 0;
    const date = new Date(this.value);
    const ms = date.getTime();
    const known = !Number.isNaN(ms);
    this.#parsedMs = ms;
    const exact = known ? exactMoment(date) : "Unknown time";
    const host = this.plain
      ? ensurePart(this, "span", "bare")
      : this.#tooltip(this.#copied ? "Copied" : exact);
    this.querySelector(`:scope > [data-fp-part="${this.plain ? "tip" : "bare"}"]`)?.remove();
    const trigger = this.copy
      ? ensurePart(host, "button", "trigger")
      : ensurePart(host, "span", "trigger");
    if (trigger instanceof HTMLButtonElement) trigger.type = "button";
    setAttr(trigger, "tabindex", this.copy || this.plain ? null : "0");
    const time = ensurePart(trigger, "time", "time");
    this.#timeEl = time;
    setAttr(time, "datetime", known ? date.toISOString() : null);
    setText(time, known ? this.#text(date) : "Unknown time");
    if (this.copy) {
      setAttr(trigger, "aria-label", known ? `Copy ${exact}` : null);
    } else {
      trigger.removeAttribute("aria-label");
    }
    const isRelative = known && this.format === "relative";
    trackRelativeTimestamp(this.#clock, isRelative);
    if (isRelative) this.#schedule(ms);
  }

  #tooltip(content: string): HTMLElement {
    const found = this.querySelector<FpTooltip>(':scope > [data-fp-part="tip"]');
    const tip = found ?? (document.createElement(FpTooltip.tagName) as FpTooltip);
    setAttr(tip, "content", content);
    if (!found) {
      tip.setAttribute("data-fp-part", "tip");
      tip.arrow = false;
      this.append(tip);
    }
    return tip;
  }

  #relativeText(ms: number): string {
    const seconds = Math.round((ms - Date.now()) / 1000);
    const [unit, size] = UNITS.find(([, size]) => Math.abs(seconds) >= size) ?? UNITS.at(-1)!;
    return relative.format(Math.trunc(seconds / size) || (seconds <= 0 ? -0 : 0), unit);
  }

  #text(date: Date): string {
    if (this.format === "relative") return this.#relativeText(date.getTime());
    const day = utcDay(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const minutes = `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
    if (this.format === "date") return shortDay(day);
    if (this.format === "time") return `${minutes}:${pad(date.getUTCSeconds())}`;
    return `${shortDay(day)}, ${minutes}`;
  }

  #schedule(ms: number): void {
    window.clearTimeout(this.#timer);
    this.#timer = 0;
    if (typeof document !== "undefined" && document.hidden) return;
    const age = Math.abs(Date.now() - ms) / 1000;
    const wait = age < 60 ? 1000 : age < 3600 ? 15_000 : 600_000;
    this.#timer = window.setTimeout(() => {
      this.#timer = 0;
      this.#refreshRelative();
    }, wait);
  }

  #onClick = (): void => {
    const date = new Date(this.value);
    if (!this.copy || Number.isNaN(date.getTime())) return;
    const value = date.toISOString();
    void navigator.clipboard?.writeText(value).then(
      () => {
        if (!this.isConnected) return;
        window.clearTimeout(this.#copied);
        this.#copied = window.setTimeout(() => {
          this.#copied = 0;
          this.#sync();
        }, COPIED_MS);
        this.#sync();
        emit(this, "copy-value", { detail: { value } });
      },
      () => {},
    );
  };
}

FpTimestamp.define();
