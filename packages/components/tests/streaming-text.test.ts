import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FpMarkdown } from "../src/components/markdown.ts";
import { createStreamingText, snapToGraphemeBoundary } from "../src/runtime/streaming-text.ts";

FpMarkdown.define();

let rafQueue: FrameRequestCallback[] = [];
let originalRaf: typeof requestAnimationFrame;
let originalCaf: typeof cancelAnimationFrame;
let originalMatchMedia: typeof window.matchMedia | undefined;
let reduceMotion = false;

beforeEach(() => {
  rafQueue = [];
  originalRaf = globalThis.requestAnimationFrame;
  originalCaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
    rafQueue.push(cb);
    return rafQueue.length;
  });
  globalThis.cancelAnimationFrame = vi.fn();

  reduceMotion = false;
  originalMatchMedia = window.matchMedia;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? reduceMotion : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

afterEach(() => {
  document.body.replaceChildren();
  globalThis.requestAnimationFrame = originalRaf;
  globalThis.cancelAnimationFrame = originalCaf;
  if (originalMatchMedia === undefined) {
    delete (window as { matchMedia?: typeof window.matchMedia }).matchMedia;
  } else {
    window.matchMedia = originalMatchMedia;
  }
});

function stepFrame(timeMs: number): void {
  const cb = rafQueue.shift();
  cb?.(timeMs);
}

test("snapToGraphemeBoundary keeps surrogate pairs and ZWJ sequences intact", () => {
  const emoji = "a\u{1F389}b";
  expect(snapToGraphemeBoundary(emoji, 0)).toBe(0);
  expect(snapToGraphemeBoundary(emoji, 1)).toBe(1);
  expect(snapToGraphemeBoundary(emoji, 2)).toBe(1);
  expect(snapToGraphemeBoundary(emoji, emoji.length)).toBe(emoji.length);

  const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}";
  const text = `x${family}y`;
  for (let offset = 2; offset < 1 + family.length; offset++) {
    expect(snapToGraphemeBoundary(text, offset)).toBe(1);
  }
});

test("createStreamingText returns full text when idle, instant, or reduced motion", () => {
  const updates: string[] = [];
  const handle = createStreamingText({ onUpdate: (text) => updates.push(text) });

  expect(handle.update("Hello world", false)).toBe("Hello world");
  expect(rafQueue).toHaveLength(0);

  handle.setSpeed("instant");
  expect(handle.update("Hello world", true)).toBe("Hello world");
  expect(rafQueue).toHaveLength(0);

  reduceMotion = true;
  handle.setSpeed("natural");
  expect(handle.update("Hello again", true)).toBe("Hello again");
  expect(rafQueue).toHaveLength(0);

  handle.dispose();
});

test("createStreamingText reveals monotonically and snaps on end or clear", () => {
  const updates: string[] = [];
  const handle = createStreamingText({
    speed: "natural",
    onUpdate: (text) => updates.push(text),
  });

  expect(handle.update("A streamed answer with several words.", true)).toBe("");
  expect(rafQueue).toHaveLength(1);

  stepFrame(100);
  expect(handle.text.length).toBe(10);

  stepFrame(160);
  expect(handle.text.length).toBe(20);

  expect(handle.update("A streamed answer with several words.", false)).toBe(
    "A streamed answer with several words.",
  );
  expect(handle.update("", true)).toBe("");
  expect(updates.length).toBeGreaterThanOrEqual(2);

  handle.dispose();
});

test("createStreamingText never emits a broken ZWJ emoji mid-tick", () => {
  const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}";
  const target = `${"a".repeat(9)}${family}end`;
  const updates: string[] = [];
  const handle = createStreamingText({
    speed: "natural",
    onUpdate: (text) => updates.push(text),
  });

  expect(handle.update(target, true)).toBe("");
  stepFrame(100);
  expect(handle.text).toBe("a".repeat(9));
  handle.dispose();
});

test("fp-markdown streams smoothly when speed is set", async () => {
  const el = document.createElement("fp-markdown") as FpMarkdown;
  el.streaming = true;
  el.speed = "natural";
  el.value = "Hello streamed markdown world.";
  document.body.append(el);
  await Promise.resolve();

  expect(el.getAttribute("aria-busy")).toBe("true");
  expect(el.textContent).toBe("");

  stepFrame(100);
  expect(el.textContent).toBe("Hello stre");

  el.streaming = false;
  await Promise.resolve();
  expect(el.textContent).toBe("Hello streamed markdown world.");
});
