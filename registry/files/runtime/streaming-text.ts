import { getMotionSpeed, prefersReducedMotion, watchReducedMotion } from "./motion/motion-env.ts";

/** Reveal pace for `createStreamingText` and `fp-markdown[speed]`. */
export type StreamingTextSpeed = "natural" | "fast" | "instant";

/** Configuration for streaming text. */
export interface StreamingTextOptions {
  /** Reveal pace. Defaults to `"natural"`. */
  speed?: StreamingTextSpeed;
  /** Element used to resolve `--fp-motion-fast`. Defaults to `document.documentElement`. */
  element?: Element;
  /** Characters already revealed, to resume a reveal instead of starting over. */
  revealed?: number;
  /** Called whenever the revealed text changes. */
  onUpdate: (text: string) => void;
}

/** Controls and live state for the streaming text. */
export interface StreamingTextHandle {
  /** Syncs target text and streaming flag, returning the current grapheme-safe slice. */
  update(targetText: string, streaming: boolean): string;
  /** Changes the reveal speed at runtime. */
  setSpeed(speed: StreamingTextSpeed): void;
  /** Cancels pending animation frames and removes listeners. */
  dispose(): void;
  /** Text revealed so far. */
  readonly text: string;
  /** Whether text is still being streamed. */
  readonly streaming: boolean;
}

const FALLBACK_TICK_MS = 50;
const FALLBACK_TICK_MS_FAST = 8;

const CHARS_PER_TICK: Record<StreamingTextSpeed, number> = {
  natural: 10,
  fast: 20,
  instant: Infinity,
};

const graphemeSegmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

function isLowSurrogate(codeUnit: number): boolean {
  return codeUnit >= 0xdc00 && codeUnit <= 0xdfff;
}

function parseDuration(value: string): number | null {
  const trimmed = value.trim();
  const ms = trimmed.match(/^([\d.]+)ms$/);
  if (ms) return parseFloat(ms[1]);
  const s = trimmed.match(/^([\d.]+)s$/);
  if (s) return parseFloat(s[1]) * 1000;
  return null;
}

function readTickMs(speed: StreamingTextSpeed, element?: Element): number {
  if (speed === "instant") return 0;
  if (typeof document !== "undefined" && typeof getComputedStyle === "function") {
    const host = element ?? document.documentElement;
    const raw = getComputedStyle(host).getPropertyValue("--fp-motion-fast");
    const base = parseDuration(raw);
    if (base != null) {
      return Math.max(4, Math.round(base / 10));
    }
  }
  return speed === "fast" ? FALLBACK_TICK_MS_FAST : FALLBACK_TICK_MS;
}

/**
 * Snaps a UTF-16 code-unit offset down to the start of the grapheme cluster it
 * falls inside, so slicing never splits surrogate pairs, flags or ZWJ emoji.
 * Falls back to checking low surrogates when `Intl.Segmenter` is unavailable.
 */
export function snapToGraphemeBoundary(text: string, offset: number): number {
  if (offset <= 0 || offset >= text.length) return offset;
  if (graphemeSegmenter) {
    return graphemeSegmenter.segment(text).containing(offset)?.index ?? offset;
  }
  return isLowSurrogate(text.charCodeAt(offset)) ? offset - 1 : offset;
}

/**
 * Smooths bursty streamed text into a steady grapheme-safe reveal using
 * `requestAnimationFrame`. Snaps immediately when `streaming` is false,
 * `speed` is `"instant"`, or reduced motion is preferred.
 *
 * Adapted from Meta Astryx's `useStreamingText` hook, https://github.com/meta/astryx.
 *
 * @license
 * MIT License
 *
 * Copyright (c) 2026 Meta Platforms, Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this
 * software and associated documentation files (the "Software"), to deal in the Software
 * without restriction, including without limitation the rights to use, copy, modify, merge,
 * publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons
 * to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
 * INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
 * PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE
 * FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 * OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 */
export function createStreamingText(options: StreamingTextOptions): StreamingTextHandle {
  let speed: StreamingTextSpeed = options.speed ?? "natural";
  let targetText = "";
  let streaming = false;
  let wasStreaming = false;
  let displayedLen = options.revealed ?? 0;
  let lastShown = "";
  let frame = 0;
  let lastTick = 0;
  let cachedTickMs: number | null = null;
  let disposed = false;

  const isBypassed = (): boolean => !streaming || speed === "instant" || prefersReducedMotion();

  const currentSlice = (): string => {
    if (isBypassed()) return targetText;
    return targetText.slice(0, snapToGraphemeBoundary(targetText, displayedLen));
  };

  const stop = (): void => {
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };

  const emitIfChanged = (): string => {
    const next = currentSlice();
    if (next !== lastShown) {
      lastShown = next;
      options.onUpdate(next);
    }
    return next;
  };

  const tick = (now: number): void => {
    frame = 0;
    if (disposed || isBypassed()) return;
    if (displayedLen >= targetText.length) return;
    cachedTickMs ??= readTickMs(speed, options.element);
    const scale = getMotionSpeed();
    const elapsed = (now - lastTick) * scale;
    if (lastTick === 0 || elapsed >= cachedTickMs) {
      lastTick = now;
      displayedLen = Math.min(displayedLen + CHARS_PER_TICK[speed], targetText.length);
      emitIfChanged();
    }
    if (displayedLen < targetText.length && !disposed && !isBypassed()) {
      frame = requestAnimationFrame(tick);
    }
  };

  const ensureLoop = (): void => {
    if (disposed || isBypassed() || displayedLen >= targetText.length) {
      stop();
      return;
    }
    if (!frame) {
      lastTick = 0;
      frame = requestAnimationFrame(tick);
    }
  };

  const unwatch = watchReducedMotion((reduced) => {
    if (disposed) return;
    if (reduced) {
      stop();
      displayedLen = targetText.length;
      emitIfChanged();
    } else {
      ensureLoop();
    }
  });

  return {
    update(nextTarget: string, nextStreaming: boolean): string {
      if (disposed) return currentSlice();
      targetText = nextTarget;
      streaming = nextStreaming;
      if (targetText.length === 0) {
        displayedLen = 0;
      } else if (wasStreaming && !streaming) {
        displayedLen = targetText.length;
      } else if (!streaming) {
        displayedLen = targetText.length;
      }
      wasStreaming = streaming;
      if (isBypassed()) {
        stop();
        displayedLen = targetText.length;
        lastShown = targetText;
        return targetText;
      }
      const slice = currentSlice();
      lastShown = slice;
      ensureLoop();
      return slice;
    },
    setSpeed(nextSpeed: StreamingTextSpeed): void {
      if (disposed || nextSpeed === speed) return;
      speed = nextSpeed;
      cachedTickMs = null;
      if (isBypassed()) {
        stop();
        displayedLen = targetText.length;
        emitIfChanged();
      } else {
        ensureLoop();
      }
    },
    dispose(): void {
      disposed = true;
      stop();
      unwatch();
    },
    get text(): string {
      return currentSlice();
    },
    get streaming(): boolean {
      return streaming;
    },
  };
}
