import { createScope, watchWidth } from "./motion-dom.ts";
import { createVisibilityLoop, prefersReducedMotion, watchReducedMotion } from "./motion-env.ts";
import { clampRange, easeUnit, smooth, spring, stepSpring, type Spring } from "./motion-math.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

interface Corner {
  r: number;
  p: number;
  a: number;
  b: number;
  c: number;
  d: number;
  arc: number;
}

/**
 * Corner maths of one squircle corner: a short arc eased into both edges.
 *
 * Ported from figma-squircle 1.1.0 (src/draw.ts), https://github.com/phamfoo/figma-squircle,
 * MIT License, Copyright (c) phamfoo; after MartinRGB and the Figma blog. Rewritten for any corner
 * direction. `budget` is the edge length one corner may use; smoothing is lowered to fit it.
 *
 * @license
 * MIT License
 *
 * Copyright (c) 2021 Tien Pham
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
function squircleCorner(r: number, smoothing: number, budget: number): Corner {
  const s = clampRange(budget / r - 1, 0, smoothing);
  const p = Math.min((1 + s) * r, budget);
  const rad = Math.PI / 180;
  const sweep = 90 * (1 - s);
  const arc = Math.sin((sweep / 2) * rad) * r * Math.SQRT2;
  const c = r * Math.tan(((90 - sweep) / 4) * rad) * Math.cos(45 * s * rad);
  const d = c * Math.tan(45 * s * rad);
  const b = (p - arc - c - d) / 3;
  return { r, p, a: 2 * b, b, c, d, arc };
}

function cornerPath(
  { r, a, b, c, d, arc }: Corner,
  ux: number,
  uy: number,
  vx: number,
  vy: number,
): string {
  const at = (u: number, v: number): string => `${ux * u + vx * v} ${uy * u + vy * v}`;
  return `c${at(a, 0)} ${at(a + b, 0)} ${at(a + b + c, d)}a${r} ${r} 0 0 1 ${at(arc, arc)}c${at(d, c)} ${at(d, b + c)} ${at(d, a + b + c)}`;
}

/** SVG path of a squircle. Maths from figma-squircle 1.1.0, MIT License, Copyright (c) phamfoo. */
export function squirclePath(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  smoothing: number = 0.8,
): string {
  const budget = Math.min(w, h) / 2;
  const radius = Math.min(r, budget);
  if (radius <= 0) return `M${x} ${y}h${w}v${h}h${-w}Z`;
  const corner = squircleCorner(radius, smoothing, budget);
  const { p } = corner;
  return (
    `M${x + p} ${y}L${x + w - p} ${y}` +
    cornerPath(corner, 1, 0, 0, 1) +
    `L${x + w} ${y + h - p}` +
    cornerPath(corner, 0, 1, -1, 0) +
    `L${x + p} ${y + h}` +
    cornerPath(corner, -1, 0, 0, -1) +
    `L${x} ${y + p}` +
    cornerPath(corner, 0, -1, 1, 0) +
    "Z"
  );
}

let filters = 0;

function svgElement<K extends keyof SVGElementTagNameMap>(
  name: K,
  attributes: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

/**
 * Adds the curved top light to an SVG once and returns the filter id: the part of the shape that is
 * not covered by itself shifted 1.5px down, filled with `--fp-ink-rim` at 85%.
 */
export function ensureTopLightFilter(svg: SVGSVGElement): string {
  const existing = svg.querySelector("filter[data-fp-top-light]");
  if (existing) return existing.id;
  filters += 1;
  const id = `fp-top-light-${filters}`;
  const filter = svgElement("filter", {
    id,
    "data-fp-top-light": "",
    x: "-5%",
    y: "-5%",
    width: "110%",
    height: "110%",
    "color-interpolation-filters": "sRGB",
  });
  const flood = svgElement("feFlood", { result: "rim" });
  flood.style.setProperty("flood-color", "var(--fp-ink-rim)");
  flood.style.setProperty("flood-opacity", "0.85");
  const merge = svgElement("feMerge");
  merge.append(
    svgElement("feMergeNode", { in: "SourceGraphic" }),
    svgElement("feMergeNode", { in: "light" }),
  );
  filter.append(
    svgElement("feOffset", { in: "SourceAlpha", dy: "1.5", result: "shifted" }),
    svgElement("feComposite", {
      in: "SourceAlpha",
      in2: "shifted",
      operator: "out",
      result: "edge",
    }),
    flood,
    svgElement("feComposite", { in: "rim", in2: "edge", operator: "in", result: "light" }),
    merge,
  );
  svg.prepend(filter);
  return id;
}

const RADIUS = 32;
const SMOOTHING = 0.8;
const FILLET = 14;
const REST = 12;
const OPEN = 30;
const SNAP = 92;
const REVEAL = 28;
const PAD = 72;
const RESIST = 0.55;

/** Configuration for card stack. */
export interface CardStackOptions {
  /** Cards, in order. Each may set its resting height with `data-fp-card-height`. */
  cardSelector?: string;
  /** Inside a card: revealed while that card is open. */
  moreSelector?: string;
  /** Upper bound on the stack width. */
  maxWidth?: number;
  /** Playback speed multiplier. */
  tempo?: number;
}

/** Controls and live state for the card stack. */
export interface CardStackHandle {
  /** Recomputes card positions for the current container. */
  layout(): void;
  /** Stops pending work and releases resources. */
  dispose(): void;
  /** Index of the card that is in use, or -1. */
  readonly active: number;
  /** Index of the card set apart with Enter or Space, or -1. */
  readonly pulled: number;
}

interface Seam {
  joined: boolean;
  grow: number;
  nub: Spring;
}

interface Drag {
  index: number;
  from: number;
  dy: number;
  moved: boolean;
  was: number;
}

/**
 * Stacked cards drawn as one liquid outline: hover or tap opens one, dragging pulls it off until the
 * neck snaps, Enter sets it apart.
 */
export function mountCardStack(root: HTMLElement, options: CardStackOptions = {}): CardStackHandle {
  const scope = createScope();
  const cards = [...root.querySelectorAll<HTMLElement>(options.cardSelector ?? "[data-fp-card]")];
  if (!cards.length) throw new Error("[fp] mountCardStack found no cards");
  const maxWidth = options.maxWidth ?? 320;
  const tempo = options.tempo ?? 0.55;
  const more = cards.map((card) =>
    card.querySelector<HTMLElement>(options.moreSelector ?? "[data-fp-card-more]"),
  );
  const base = cards.map((card) => Number(card.dataset.fpCardHeight) || card.offsetHeight || 108);
  const restTop = base.map(
    (_, i) =>
      PAD + (REVEAL + 2 * (OPEN - REST)) / 2 + base.slice(0, i).reduce((a, b) => a + b + REST, 0),
  );
  const height =
    base.reduce((a, b) => a + b, 0) +
    REST * (cards.length - 1) +
    REVEAL +
    2 * (OPEN - REST) +
    2 * PAD;
  const tops = cards.map((_, i) => spring(restTop[i]));
  const heights = cards.map((_, i) => spring(base[i]));
  const seams: Seam[] = cards.slice(1).map(() => ({ joined: true, grow: 1, nub: spring(0) }));
  let width = maxWidth;
  let left = 0;
  let hovered = -1;
  let focused = -1;
  let pulled = -1;
  let drag: Drag | null = null;

  const svg = scope.append(root, svgElement("svg", { "aria-hidden": "true" }), root.firstChild);
  const path = svgElement("path");
  svg.append(path);
  const filter = ensureTopLightFilter(svg);

  scope.attribute(root, "data-fp-motion", "card-stack");
  scope.style(root, {
    position: "relative",
    flex: "none",
    overflow: "clip",
    height: `${height}px`,
  });
  scope.style(svg, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    overflow: "visible",
  });
  scope.style(path, { fill: "var(--fp-ink)", filter: `url(#${filter})` });

  const layout = (): void => {
    const stage = Math.min(420, root.parentElement?.clientWidth || 420);
    width = Math.min(maxWidth, stage - 32);
    left = (stage - width) / 2;
    scope.style(root, { width: `${stage}px` });
    for (const card of cards) {
      scope.style(card, { left: `${left}px`, width: `${width}px` });
    }
  };

  const activeIndex = (): number => (drag?.moved ? drag.index : focused >= 0 ? focused : hovered);

  const targets = () => {
    const active = activeIndex();
    const h = base.map((b, i) => b + (i === active ? REVEAL : 0));
    const gap = seams.map((_, s) =>
      active >= 0 && (s === active - 1 || s === active) ? OPEN : REST,
    );
    const y = [...restTop];
    if (active >= 0) {
      for (let i = active + 1; i < cards.length; i++) y[i] = y[i - 1] + h[i - 1] + gap[i - 1];
      for (let i = active - 1; i >= 0; i--) y[i] = y[i + 1] - gap[i] - h[i];
    }
    if (pulled >= 0 && cards.length > 1) {
      const down = pulled > 0;
      for (let i = 0; i < cards.length; i++) {
        if (down ? i >= pulled : i <= pulled) y[i] += (down ? 1 : -1) * (SNAP + 24);
      }
    }
    if (drag?.moved) {
      const i = drag.index;
      const down = drag.dy > 0;
      const seam = down ? i - 1 : i;
      if (seam < 0 || seam >= seams.length) {
        for (let j = 0; j < cards.length; j++) y[j] += drag.dy * 0.15;
      } else {
        const move = drag.dy * (seams[seam].joined ? RESIST : 1);
        for (let j = 0; j < cards.length; j++) if (down ? j >= i : j <= i) y[j] += move;
      }
    }
    return { y, h };
  };

  const step = (dt: number): void => {
    const goal = targets();
    const hertz = drag ? 4 : 1.25;
    const damping = drag ? 0.85 : 0.66;
    const w = 2 * Math.PI * hertz;
    const slow = 2 * Math.PI * 1.25;
    const nub = 2 * Math.PI * 2.2;
    const still = prefersReducedMotion();
    cards.forEach((_, i) => {
      tops[i].goal = goal.y[i];
      heights[i].goal = goal.h[i];
      if (still) {
        for (const s of [tops[i], heights[i]]) {
          s.x = s.goal;
          s.v = 0;
        }
        return;
      }
      stepSpring(tops[i], w * w, 2 * damping * w, Math.min(dt, 0.1));
      stepSpring(heights[i], slow * slow, 2 * 0.8 * slow, Math.min(dt, 0.1));
    });
    seams.forEach((seam, i) => {
      stepSpring(seam.nub, nub * nub, 2 * 0.3 * nub, Math.min(dt, 0.1));
      const gap = tops[i + 1].x - tops[i].x - heights[i].x;
      if (seam.joined && gap > SNAP) {
        seam.joined = false;
        seam.grow = 0;
        seam.nub.x = still ? 0 : 1;
        seam.nub.v = 0;
      } else if (!seam.joined && gap <= OPEN + 4) {
        seam.joined = true;
        seam.grow = 0;
        seam.nub.x = 0;
        seam.nub.v = 0;
      }
      if (seam.joined) seam.grow = still ? 1 : Math.min(1, seam.grow + dt * 0.9);
    });
  };

  const nubDown = (cx: number, y: number, n: number): string =>
    `L${cx + 18} ${y}C${cx + 5} ${y} ${cx + 6} ${y + n} ${cx} ${y + n}C${cx - 6} ${y + n} ${cx - 5} ${y} ${cx - 18} ${y}`;
  const nubUp = (cx: number, y: number, n: number): string =>
    `L${cx - 18} ${y}C${cx - 5} ${y} ${cx - 6} ${y - n} ${cx} ${y - n}C${cx + 6} ${y - n} ${cx + 5} ${y} ${cx + 18} ${y}`;

  const outline = (first: number, last: number): string => {
    const x0 = left;
    const x1 = left + width;
    const cx = left + width / 2;
    const top = (i: number): number => tops[i].x;
    const bottom = (i: number): number => tops[i].x + heights[i].x;
    const hollow = (r: number, x: number, y: number): string => `A${r} ${r} 0 0 0 ${x} ${y}`;
    const shape: Corner[] = [];
    for (let i = first; i <= last; i++) {
      shape[i] = squircleCorner(RADIUS, SMOOTHING, heights[i].x / 2);
    }
    const necks: { y1: number; y2: number; inset: number; f: number }[] = [];
    for (let s = first; s < last; s++) {
      let y1 = bottom(s);
      let y2 = top(s + 1);
      if (y2 < y1) y1 = y2 = (y1 + y2) / 2;
      const gap = y2 - y1;
      const clear = Math.max(shape[s].p, shape[s + 1].p) + Math.min(gap / 2, FILLET);
      const full = width / 2 - Math.max(width * (0.2 + 0.29 * smooth(REST, SNAP, gap)), clear);
      const half = Math.max(0, full) * easeUnit(seams[s].grow);
      necks[s] = {
        y1,
        y2,
        inset: width / 2 - half,
        f: Math.max(0, Math.min(gap / 2, FILLET, half)),
      };
    }
    let d = `M${x0 + shape[first].p} ${top(first)}`;
    if (first > 0) d += nubUp(cx, top(first), 11 * seams[first - 1].nub.x);
    d += `L${x1 - shape[first].p} ${top(first)}` + cornerPath(shape[first], 1, 0, 0, 1);
    for (let i = first; i <= last; i++) {
      const y1 = i < last ? necks[i].y1 : bottom(i);
      d += `L${x1} ${y1 - shape[i].p}` + cornerPath(shape[i], 0, 1, -1, 0);
      if (i === last) break;
      const { y2, inset, f } = necks[i];
      d +=
        `L${x1 - inset + f} ${y1}` +
        hollow(f, x1 - inset, y1 + f) +
        `L${x1 - inset} ${y2 - f}` +
        hollow(f, x1 - inset + f, y2) +
        `L${x1 - shape[i + 1].p} ${y2}` +
        cornerPath(shape[i + 1], 1, 0, 0, 1);
    }
    if (last < seams.length) d += nubDown(cx, bottom(last), 11 * seams[last].nub.x);
    d += `L${x0 + shape[last].p} ${bottom(last)}` + cornerPath(shape[last], -1, 0, 0, -1);
    for (let i = last; i >= first; i--) {
      const y2 = i > first ? necks[i - 1].y2 : top(i);
      d += `L${x0} ${y2 + shape[i].p}` + cornerPath(shape[i], 0, -1, 1, 0);
      if (i === first) break;
      const { y1, inset, f } = necks[i - 1];
      d +=
        `L${x0 + inset - f} ${y2}` +
        hollow(f, x0 + inset, y2 - f) +
        `L${x0 + inset} ${y1 + f}` +
        hollow(f, x0 + inset - f, y1) +
        `L${x0 + shape[i - 1].p} ${y1}` +
        cornerPath(shape[i - 1], -1, 0, 0, -1);
    }
    return d + "Z";
  };

  const render = (): void => {
    let d = "";
    let first = 0;
    for (let i = 0; i < cards.length; i++) {
      if (i === cards.length - 1 || !seams[i].joined) {
        d += outline(first, i);
        first = i + 1;
      }
    }
    path.setAttribute("d", d);
    cards.forEach((card, i) => {
      card.style.top = `${tops[i].x}px`;
      card.style.height = `${heights[i].x}px`;
      const extra = more[i];
      if (extra) extra.style.opacity = String(clampRange((heights[i].x - base[i]) / REVEAL, 0, 1));
    });
  };

  const settled = (): boolean => {
    if (drag) return false;
    for (let i = 0; i < tops.length; i++) {
      const t = tops[i]!;
      const h = heights[i]!;
      if (
        Math.abs(t.goal - t.x) >= 0.01 ||
        Math.abs(t.v) >= 0.05 ||
        Math.abs(h.goal - h.x) >= 0.01 ||
        Math.abs(h.v) >= 0.05
      ) {
        return false;
      }
    }
    for (let i = 0; i < seams.length; i++) {
      const seam = seams[i]!;
      if (
        Math.abs(seam.nub.goal - seam.nub.x) >= 0.01 ||
        Math.abs(seam.nub.v) >= 0.05 ||
        (seam.joined && seam.grow !== 1)
      ) {
        return false;
      }
    }
    return true;
  };

  const loop = createVisibilityLoop(
    root,
    (dt) => {
      step(dt * tempo);
      render();
      return !settled();
    },
    false,
  );
  scope.add(() => loop.dispose());

  const setPulled = (index: number): void => {
    pulled = index;
    cards.forEach((card, i) => card.setAttribute("aria-pressed", String(i === pulled)));
    loop.wake();
  };
  const setHovered = (index: number): void => {
    hovered = index;
    loop.wake();
  };

  cards.forEach((card, i) => {
    if (!card.hasAttribute("role")) scope.attribute(card, "role", "button");
    if (!card.hasAttribute("tabindex")) scope.attribute(card, "tabindex", "0");
    scope.attribute(card, "aria-pressed", "false");
    scope.style(card, {
      position: "absolute",
      "box-sizing": "border-box",
      display: "flex",
      "flex-direction": "column",
      margin: "0",
      padding: "20px 24px",
      "border-radius": "40px",
      "corner-shape": "var(--fp-corner-shape)",
      color: "var(--fp-ink-text-strong)",
      cursor: "grab",
      "touch-action": "none",
      "user-select": "none",
      "-webkit-tap-highlight-color": "transparent",
      top: `${restTop[i]}px`,
      height: `${base[i]}px`,
    });
    const extra = more[i];
    if (extra) scope.style(extra, { opacity: "0" });

    scope.listen(card, "pointerenter", (e) => {
      if (e.pointerType !== "touch" && !drag) setHovered(i);
    });
    scope.listen(card, "pointerdown", (e) => {
      if (e.button !== 0) return;
      try {
        card.setPointerCapture(e.pointerId);
      } catch {}
      setPulled(-1);
      drag = { index: i, from: e.clientY, dy: 0, moved: false, was: hovered };
      setHovered(i);
    });
    scope.listen(card, "pointermove", (e) => {
      if (!drag) return;
      drag.dy = e.clientY - drag.from;
      if (Math.abs(drag.dy) > 4) drag.moved = true;
      loop.wake();
    });
    const release = (e: PointerEvent): void => {
      if (!drag) return;
      if (e.pointerType === "touch") hovered = !drag.moved && drag.was !== i ? i : -1;
      drag = null;
      loop.wake();
    };
    scope.listen(card, "pointerup", release);
    scope.listen(card, "pointercancel", release);
    scope.listen(card, "focus", () => {
      if (!card.matches(":focus-visible")) return;
      focused = i;
      scope.style(card, {
        outline: "2px solid transparent",
        "box-shadow": "var(--fp-halo-ink-focus-inset)",
      });
      loop.wake();
    });
    scope.listen(card, "blur", () => {
      focused = -1;
      card.style.removeProperty("outline");
      card.style.removeProperty("box-shadow");
      if (pulled === i) setPulled(-1);
      loop.wake();
    });
    scope.listen(card, "keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      setPulled(pulled === i ? -1 : i);
    });
  });
  scope.listen(root, "pointerleave", (e) => {
    if (!drag && e.pointerType !== "touch") setHovered(-1);
  });
  scope.listen(document, "pointerdown", (e) => {
    if (hovered !== -1 && !root.contains(e.target as Node)) setHovered(-1);
  });

  layout();
  render();
  if (root.parentElement) {
    watchWidth(scope, root.parentElement, () => {
      layout();
      render();
    });
  }
  scope.add(watchReducedMotion(() => loop.wake()));

  return {
    layout() {
      layout();
      render();
    },
    dispose: scope.dispose,
    get active() {
      return activeIndex();
    },
    get pulled() {
      return pulled;
    },
  };
}
