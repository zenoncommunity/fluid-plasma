import { channel, type CanvasLayer } from "./liquid-gl.ts";
import { readColorRgb, type Rgb } from "./motion-env.ts";
import { EASE_FLOAT, mix, smooth, track } from "./motion-math.ts";

export interface NoteState {
  rise: number;
  words: number;
  drop: number;
}

export interface NoteAnchor {
  x: number;
  top: number;
  half: number;
  split: number;
}

/** Phosphor Icons regular, @phosphor-icons/core 2.1.1, MIT. 256px grid. */
export const ICON_PATHS = {
  check:
    "M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z",
  checkCircle:
    "M173.66,98.34a8,8,0,0,1,0,11.32l-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35A8,8,0,0,1,173.66,98.34ZM232,128A104,104,0,1,1,128,24,104.11,104.11,0,0,1,232,128Zm-16,0a88,88,0,1,0-88,88A88.1,88.1,0,0,0,216,128Z",
  up: "M205.66,117.66a8,8,0,0,1-11.32,0L136,59.31V216a8,8,0,0,1-16,0V59.31L61.66,117.66a8,8,0,0,1-11.32-11.32l72-72a8,8,0,0,1,11.32,0l72,72A8,8,0,0,1,205.66,117.66Z",
  down: "M205.66,149.66l-72,72a8,8,0,0,1-11.32,0l-72-72a8,8,0,0,1,11.32-11.32L120,196.69V40a8,8,0,0,1,16,0V196.69l58.34-58.35a8,8,0,0,1,11.32,11.32Z",
} as const;

const cachedPaths = new Map<keyof typeof ICON_PATHS, Path2D>();

function iconPath(name: keyof typeof ICON_PATHS): Path2D {
  let path = cachedPaths.get(name);
  if (!path) {
    path = new Path2D(ICON_PATHS[name]);
    cachedPaths.set(name, path);
  }
  return path;
}

export function paintIcon(
  ctx: CanvasRenderingContext2D,
  name: keyof typeof ICON_PATHS,
  x: number,
  y: number,
  size: number,
  channelIndex: number,
  alpha = 1,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 256, size / 256);
  ctx.translate(-128, -128);
  ctx.fillStyle = channel(channelIndex, alpha);
  ctx.fill(iconPath(name));
  ctx.restore();
}

/** Token colours for the shared shader uniforms. */
export function readPalette(el: Element): Record<string, Rgb> {
  const sources: Record<string, string> = {
    uInk: "var(--fp-ink)",
    uInkText: "var(--fp-ink-text)",
    uStrong: "var(--fp-ink-text-strong)",
    uShine: "var(--fp-white)",
    uRim: "var(--fp-ink-rim)",
    uLimeA: "var(--fp-button-accent-from)",
    uLimeB: "var(--fp-button-accent-to)",
    uOnLime: "var(--fp-button-on-accent)",
    uSuccess: "var(--fp-ink-success)",
    uOutline: "light-dark(var(--fp-ink), var(--fp-ink-text))",
    uOutlineText: "var(--fp-text-default)",
    uPage: "var(--fp-orbit-0)",
  };
  return Object.fromEntries(
    Object.entries(sources).map(([uniform, color]) => [uniform, readColorRgb(color, el)]),
  );
}

export function noteFrames(frame: number): NoteState {
  const rise = track(
    [
      [4, 0],
      [32, 1, EASE_FLOAT],
      [96, 1],
      [124, 0, EASE_FLOAT],
    ],
    frame,
  );
  return {
    rise,
    words: frame < 96 ? smooth(0.76, 0.95, rise) : smooth(0.68, 0.9, rise),
    drop: track(
      [
        [62, 0],
        [96, 1, EASE_FLOAT],
      ],
      frame,
    ),
  };
}

export function paintNote(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  top: number,
  rise: number,
  family: string,
): NoteAnchor {
  const pad = 18;
  const icon = 22.5;
  const gap = 10;
  ctx.font = `600 17.5px ${family}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = channel(2);
  const wide = ctx.measureText(text).width;
  const half = (pad * 2 + icon + gap + wide) / 2;
  const left = x - half + pad;
  const y = top + mix(34, -50, rise);
  ctx.fillText(text, left + icon + gap + wide / 2, y + 6.2);
  paintIcon(ctx, "checkCircle", left + icon / 2, y, icon, 2);
  return { x, top, half, split: left + icon + gap / 2 };
}

export function setNoteUniforms(
  layer: CanvasLayer,
  at: NoteAnchor,
  state: NoteState,
  wobble: number,
): void {
  const gl = layer.gl;
  gl.uniform3f(layer.loc("uNoteState"), state.rise, state.words, wobble);
  gl.uniform1f(layer.loc("uNoteHalf"), at.half);
  gl.uniform1f(layer.loc("uDrop"), state.drop);
  gl.uniform1f(layer.loc("uSplit"), at.split);
  gl.uniform2f(layer.loc("uNoteAt"), at.x, at.top);
}
