import { prefersReducedMotion } from "./motion-env.ts";

const ROLL = "cubic-bezier(.3, 1.45, .5, 1)";
const COPIED = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontVariantNumeric",
  "letterSpacing",
  "color",
] as const;

/** Controls an animated numeric readout. */
export interface DigitRoll {
  /**
   * Shows `after` over `source`, moving only the characters that differ from
   * `before`. `source` must already hold `after`, and its parent must be its
   * offset parent. `from` is the entry offset in pixels. A character that is
   * still moving takes its new value without starting again.
   */
  update(source: HTMLElement, before: string, after: string, from: number): void;
  /** Drops the overlay and shows `source` again. */
  stop(): void;
}

/**
 * Stands in for the text of one element while it changes. The element keeps its
 * plain text and its box, so layout and the accessible name never move.
 */
export function createDigitRoll(): DigitRoll {
  let overlay: HTMLElement | null = null;
  let target: HTMLElement | null = null;
  const moving = new Map<Element, Animation>();

  const stop = (): void => {
    for (const animation of moving.values()) animation.cancel();
    moving.clear();
    overlay?.remove();
    overlay = null;
    if (target) target.style.color = "";
    target = null;
  };

  const move = (cell: HTMLElement, from: number): void => {
    if (moving.has(cell)) return;
    const animation = cell.animate(
      [
        { transform: `translateY(${from}px)`, opacity: 0.2, filter: "blur(2px)" },
        { transform: "none", opacity: 1, filter: "none" },
      ],
      { duration: 220, easing: ROLL },
    );
    moving.set(cell, animation);
    void animation.finished.then(
      () => {
        if (moving.get(cell) !== animation) return;
        moving.delete(cell);
        if (!moving.size) stop();
      },
      () => {},
    );
  };

  const place = (source: HTMLElement): void => {
    Object.assign(overlay!.style, {
      left: `${source.offsetLeft}px`,
      top: `${source.offsetTop}px`,
      width: `${source.offsetWidth}px`,
      height: `${source.offsetHeight}px`,
    });
  };

  return {
    update(source, before, after, from) {
      if (before === after) return;
      if (!before || prefersReducedMotion() || typeof source.animate !== "function") {
        stop();
        return;
      }
      const chars = [...after];
      if (target === source && overlay?.childElementCount === chars.length) {
        place(source);
        chars.forEach((char, index) => {
          const cell = overlay!.children[index] as HTMLElement;
          if (cell.textContent === char) return;
          cell.textContent = char;
          move(cell, from);
        });
        return;
      }
      stop();
      const text = getComputedStyle(source);
      overlay = document.createElement("span");
      overlay.className = "fp-digit-roll";
      overlay.setAttribute("aria-hidden", "true");
      Object.assign(overlay.style, {
        position: "absolute",
        display: "flex",
        alignItems: "center",
        overflow: "hidden",
        whiteSpace: "pre",
        pointerEvents: "none",
        ...Object.fromEntries(COPIED.map((name) => [name, text[name]])),
      });
      target = source;
      place(source);
      const shift = before.length - after.length;
      const cells = chars.map((char) => {
        const cell = document.createElement("span");
        cell.textContent = char;
        return cell;
      });
      overlay.append(...cells);
      source.style.color = "transparent";
      source.parentElement!.append(overlay);
      cells.forEach((cell, index) => {
        if (before[index + shift] !== cell.textContent) move(cell, from);
      });
      if (!moving.size) stop();
    },
    stop,
  };
}
