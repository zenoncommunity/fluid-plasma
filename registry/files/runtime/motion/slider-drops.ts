/**
 * The morphing drop thumbs of `spikes/fluid-button/slider.js`. Each thumb is a
 * drop drawn as a path. When two drops come close they become one field, so
 * they join with a neck, and only the pixels around them are computed.
 */

import type { Rgb } from "./motion-env.ts";

/** Radius of a thumb drop in CSS px. */
export const DROP_RADIUS = 10;
/** Halo radius around a drop in each pointer state. */
export const DROP_HALO = { rest: 14, hover: 17, drag: 19 } as const;
/** Canvas overhang on each side of the rail. */
export const DROP_PAD = 26;
/** Canvas height. */
export const DROP_TALL = 52;

const JOIN = 16;
const AMP = 0.1;
const MID = DROP_TALL / 2;

const limit = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));
const smin = (a: number, b: number, k: number): number => {
  const h = limit(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
};

interface Wobble {
  two: number;
  across: number;
  c2: number;
  s2: number;
  three: number;
  c3: number;
  s3: number;
  keep: number;
}

interface Part {
  x: number;
  k: Wobble;
  sx: number;
  sy: number;
}

interface Drop {
  x: number;
  halo: number;
  body: Part;
  glow: Part;
}

export interface DropThumb {
  /** Centre along the rail in CSS px. */
  x: number;
  /** Speed in px per second, which stretches the drop. */
  velocity: number;
  halo: number;
}

export interface DropFrame {
  thumbs: DropThumb[];
  time: number;
  seed: number;
  dpr: number;
  /** Index of the thumb with keyboard focus, or -1. */
  focused: number;
  /** A disabled slider neither wobbles nor glows. */
  still: boolean;
  disabled: boolean;
  tone: Rgb;
  focus: Rgb;
}

function wobble(time: number, seed: number, amp: number): Wobble {
  const w = time * 2.4 + seed;
  const turn = time * 0.35 + seed;
  const slow = time * 0.25;
  return {
    two: amp * Math.cos(w),
    across: amp * 0.65 * Math.sin(w),
    c2: Math.cos(2 * turn),
    s2: Math.sin(2 * turn),
    three: amp * 0.34 * Math.sin(w * 1.94 + 1),
    c3: Math.cos(3 * slow),
    s3: Math.sin(3 * slow),
    keep: 1 - amp * amp * 0.25,
  };
}

function radius(k: Wobble, c: number, s: number, r: number): number {
  const c2 = c * c - s * s;
  const s2 = 2 * c * s;
  const two = k.two * (c2 * k.c2 + s2 * k.s2) + k.across * (s2 * k.c2 - c2 * k.s2);
  const three = k.three * (c * (4 * c * c - 3) * k.c3 - s * (3 - 4 * s * s) * k.s3);
  return r * (1 + two + three) * k.keep;
}

function distance(part: Part, dx: number, dy: number, r: number): number {
  const x = dx / part.sx;
  const y = dy * part.sy;
  const length = Math.sqrt(x * x + y * y) || 1e-4;
  return (length - radius(part.k, x / length, y / length, r)) * 0.9;
}

const AROUND = Array.from(
  { length: 48 },
  (_, n) => [Math.cos((n / 24) * Math.PI), Math.sin((n / 24) * Math.PI)] as const,
);

function outline(ctx: CanvasRenderingContext2D, part: Part, r: number, grow = 0): void {
  ctx.beginPath();
  for (const [c, s] of AROUND) {
    const length = radius(part.k, c, s, r) + grow;
    ctx.lineTo(part.x + length * c * part.sx, MID + (length * s) / part.sy);
  }
  ctx.closePath();
}

const channels = (colour: Rgb): number[] => colour.map((value) => Math.round(value * 255));

const joinCache = new WeakMap<CanvasRenderingContext2D, ImageData>();

function join(ctx: CanvasRenderingContext2D, drops: Drop[], frame: DropFrame): void {
  const { dpr, focused } = frame;
  const tone = channels(frame.tone);
  const ring = channels(frame.focus);
  const reach = DROP_HALO.drag * 1.3 + JOIN * 0.5;
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < drops.length; i++) {
    const x = drops[i]!.x;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  const x0 = Math.max(0, Math.floor((minX - reach) * dpr));
  const x1 = Math.min(ctx.canvas.width, Math.ceil((maxX + reach) * dpr));
  const width = x1 - x0;
  const height = ctx.canvas.height;
  if (width <= 0 || height <= 0) return;
  let image = joinCache.get(ctx);
  if (!image || image.width !== width || image.height !== height) {
    image = ctx.createImageData(width, height);
    joinCache.set(ctx, image);
  }
  const px = image.data;
  const tone0 = tone[0]!;
  const tone1 = tone[1]!;
  const tone2 = tone[2]!;
  const ring0 = ring[0]!;
  const ring1 = ring[1]!;
  const ring2 = ring[2]!;
  const invDpr = 1 / dpr;
  for (let row = 0; row < height; row++) {
    const dy = (row + 0.5) * invDpr - MID;
    const rowOffset = row * width;
    for (let col = 0; col < width; col++) {
      const at = (x0 + col + 0.5) * invDpr;
      let body = 1e3;
      let glow = 1e3;
      let own = 1e3;
      for (let i = 0; i < drops.length; i++) {
        const drop = drops[i]!;
        const dx = at - drop.x;
        if (dx > 34 || dx < -34) continue;
        const b = distance(drop.body, dx, dy, DROP_RADIUS);
        body = smin(body, b, JOIN);
        if (drop.halo) glow = smin(glow, distance(drop.glow, dx, dy, drop.halo), JOIN);
        if (i === focused) own = b;
      }
      const solid = limit(0.5 - body * dpr, 0, 1);
      let alpha = solid + (1 - solid) * limit(0.5 - glow * dpr, 0, 1) * 0.3;
      let edge = 0;
      if (focused >= 0) {
        const b1 = limit(0.5 - (Math.abs(own - 0.75) - 0.75) * dpr, 0, 1) * 0.65;
        const b2 = limit(0.5 - (Math.abs(own - 3.5) - 2) * dpr, 0, 1) * 0.35;
        edge = (b1 > b2 ? b1 : b2) * (1 - solid);
      }
      const offset = (rowOffset + col) * 4;
      if (alpha <= 0 && edge <= 0) {
        px[offset + 3] = 0;
        continue;
      }
      const under = alpha * (1 - edge);
      alpha = edge + under;
      const invAlpha = 1 / alpha;
      px[offset] = (ring0 * edge + tone0 * under) * invAlpha;
      px[offset + 1] = (ring1 * edge + tone1 * under) * invAlpha;
      px[offset + 2] = (ring2 * edge + tone2 * under) * invAlpha;
      px[offset + 3] = alpha * 255;
    }
  }
  ctx.putImageData(image, x0, 0);
}

/** Whether two thumbs at these centres are close enough to share one outline. */
export function dropsTouch(a: number, b: number): boolean {
  return Math.abs(b - a) < DROP_HALO.drag * 2.6 + JOIN;
}

/** Clears the canvas and draws every drop, joined with a neck when two are close. */
export function drawDrops(ctx: CanvasRenderingContext2D, frame: DropFrame): void {
  const { dpr, focused, disabled, time } = frame;
  const amp = frame.still || disabled ? 0 : AMP;
  const drops = frame.thumbs.map((thumb, i): Drop => {
    const stretch = limit(Math.abs(thumb.velocity) / 1100, 0, 0.32);
    const seed = frame.seed + i * 2.6;
    const x = thumb.x + DROP_PAD;
    const part = (t: number, s: number): Part => ({
      x,
      k: wobble(t, s, amp),
      sx: 1 + stretch,
      sy: 1 + stretch * 0.7,
    });
    return {
      x,
      halo: disabled ? 0 : thumb.halo,
      body: part(time, seed),
      glow: part(time * 0.6, seed + 2.1),
    };
  });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  if (drops.length > 1 && dropsTouch(drops[0]!.x, drops[1]!.x)) {
    join(ctx, drops, frame);
    return;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = `rgb(${channels(frame.tone)})`;
  drops.forEach((drop, i) => {
    if (drop.halo) {
      ctx.globalAlpha = 0.3;
      outline(ctx, drop.glow, drop.halo);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    outline(ctx, drop.body, DROP_RADIUS);
    ctx.fill();
    if (i !== focused) return;
    ctx.strokeStyle = `rgb(${channels(frame.focus)})`;
    for (const [grow, width, alpha] of [
      [0.75, 1.5, 0.65],
      [3.5, 4, 0.35],
    ] as const) {
      outline(ctx, drop.body, DROP_RADIUS, grow);
      ctx.lineWidth = width;
      ctx.globalAlpha = alpha;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}
