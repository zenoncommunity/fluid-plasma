import { acquireSharedSurface, type SharedSurface } from "./liquid-gl.ts";
import { createScope, ensureCanvasSize, type Scope } from "./motion-dom.ts";
import {
  createVisibilityLoop,
  prefersReducedMotion,
  readTokenRgb,
  watchReducedMotion,
  watchTheme,
  type Rgb,
} from "./motion-env.ts";
import { clampRange, easeUnit, spring, stepSpring } from "./motion-math.ts";

const MAX_SHAPES = 12;

const DROPS_FRAGMENT = `#version 300 es
precision highp float;
uniform float uLeft, uTop, uDpr, uTime, uK, uClipR;
uniform int uCount;
uniform vec4 uA[${MAX_SHAPES}], uB[${MAX_SHAPES}], uClip, uColor;
out vec4 frag;
float smin(float a, float b, float k) {
  float h = clamp(.5 + .5 * (b - a) / k, 0., 1.);
  return mix(b, a, h) - k * h * (1. - h);
}
float box(vec2 p, vec2 lo, vec2 hi, float r) {
  vec2 h = (hi - lo) * .5;
  r = min(r, min(h.x, h.y));
  vec2 q = abs(p - lo - h) - h + r, m = max(q, 0.);
  return pow(pow(m.x, 3.) + pow(m.y, 3.), 1. / 3.) + min(max(q.x, q.y), 0.) - r;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x - uLeft, uTop - gl_FragCoord.y) / uDpr;
  float d = 1e4;
  for (int i = 0; i < uCount; i++) {
    vec4 a = uA[i], b = uB[i];
    float s;
    if (b.x < .5) {
      vec2 q = (p - a.xy) / max(a.zw, vec2(.01));
      float th = atan(q.y, q.x);
      float k = 1. + b.y * (.6 * sin(2. * th + uTime * 2.6 + b.z) + .4 * sin(3. * th - uTime * 3.7 + b.z));
      s = (length(q) - k) * max(min(a.z, a.w), .01);
    } else if (b.x < 1.5) {
      vec2 ab = a.zw - a.xy;
      float h = clamp(dot(p - a.xy, ab) / max(dot(ab, ab), .001), 0., 1.);
      s = length(p - a.xy - ab * h) - mix(b.y, b.z, h);
    } else {
      float mid = (a.y + a.w) * .5, tall = max((a.w - a.y) * .5, 1.);
      s = box(p, a.xy, a.zw + vec2(b.z * sin((p.y - mid) / tall * 2.2 + b.w), 0.), b.y);
    }
    d = i == 0 ? s : smin(d, s, uK);
  }
  if (uClip.z > uClip.x) d = max(d, box(p, uClip.xy, uClip.zw, uClipR));
  float alpha = clamp(.5 - d * uDpr, 0., 1.) * uColor.a;
  frag = vec4(uColor.rgb * alpha, alpha);
}`;

interface DropsUniforms {
  left: WebGLUniformLocation | null;
  top: WebGLUniformLocation | null;
  dpr: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  count: WebGLUniformLocation | null;
  a: WebGLUniformLocation | null;
  b: WebGLUniformLocation | null;
  k: WebGLUniformLocation | null;
  clip: WebGLUniformLocation | null;
  clipR: WebGLUniformLocation | null;
  color: WebGLUniformLocation | null;
}

const dropsUniforms = new WeakMap<SharedSurface, DropsUniforms>();
const bufA = new Float32Array(MAX_SHAPES * 4);
const bufB = new Float32Array(MAX_SHAPES * 4);
const ZERO_CLIP = new Float32Array(4);
const clipBuf = new Float32Array(4);

function getDropsUniforms(surface: SharedSurface): DropsUniforms {
  let locs = dropsUniforms.get(surface);
  if (!locs) {
    locs = {
      left: surface.loc("uLeft"),
      top: surface.loc("uTop"),
      dpr: surface.loc("uDpr"),
      time: surface.loc("uTime"),
      count: surface.loc("uCount"),
      a: surface.loc("uA"),
      b: surface.loc("uB"),
      k: surface.loc("uK"),
      clip: surface.loc("uClip"),
      clipR: surface.loc("uClipR"),
      color: surface.loc("uColor"),
    };
    dropsUniforms.set(surface, locs);
  }
  return locs;
}

interface Shape {
  a: [number, number, number, number];
  b: [number, number, number, number];
}

interface PaintOptions {
  k?: number;
  clip?: [number, number, number, number];
  radius?: number;
}

type Paint = (shapes: Shape[], colour: Rgb, options?: PaintOptions) => void;

type Scene = (width: number, height: number, paint: Paint) => void;

/** Shared drawing resources for liquid indicators. */
export interface LiquidDropsHost {
  /** False without WebGL2; views then paint with the 2D canvas API. */
  readonly available: boolean;
  /** Stops pending work and releases resources. */
  dispose(): void;
}

interface Host extends LiquidDropsHost {
  surface: SharedSurface | null;
}

/** A handle on the shared offscreen WebGL2 context that all liquid drop views draw through. */
export function createLiquidDropsHost(): LiquidDropsHost {
  const host: Host = {
    surface: acquireSharedSurface(DROPS_FRAGMENT),
    get available() {
      return this.surface !== null;
    },
    dispose() {
      this.surface?.release();
      this.surface = null;
    },
  };
  return host;
}

const dropShape = (x: number, y: number, rx: number, ry = rx, wobble = 0.06, phase = 0): Shape => ({
  a: [x, y, rx, ry],
  b: [0, wobble, phase, 0],
});

const threadShape = (
  ax: number,
  ay: number,
  bx: number,
  by: number,
  ra: number,
  rb = ra,
): Shape => ({ a: [ax, ay, bx, by], b: [1, ra, rb, 0] });

const liquidShape = (x0: number, y0: number, x1: number, y1: number, r: number): Shape => ({
  a: [x0, y0, x1, y1],
  b: [2, r, 0, 0],
});

const neckRadius = (r: number, k: number): number => (r > 0 ? r : Math.max(-k, r * 4));

const css = (colour: Rgb): string =>
  `rgb(${Math.round(colour[0] * 255)} ${Math.round(colour[1] * 255)} ${Math.round(colour[2] * 255)})`;

function paintFlat(
  ctx: CanvasRenderingContext2D,
  shapes: Shape[],
  colour: Rgb,
  options: PaintOptions,
): void {
  ctx.save();
  const clip = options.clip;
  if (clip) {
    ctx.beginPath();
    ctx.roundRect(clip[0], clip[1], clip[2] - clip[0], clip[3] - clip[1], options.radius ?? 0);
    ctx.clip();
  }
  const fill = css(colour);
  ctx.fillStyle = fill;
  ctx.strokeStyle = fill;
  ctx.lineCap = "round";
  for (let i = 0; i < shapes.length; i++) {
    const { a, b } = shapes[i]!;
    if (b[0] === 0) {
      ctx.beginPath();
      ctx.ellipse(a[0], a[1], Math.max(0, a[2]), Math.max(0, a[3]), 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (b[0] === 1) {
      const thickness = b[1] + b[2];
      if (thickness <= 0) continue;
      ctx.lineWidth = thickness;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(a[2], a[3]);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.roundRect(a[0], a[1], Math.max(0, a[2] - a[0]), a[3] - a[1], b[1]);
      ctx.fill();
    }
  }
  ctx.restore();
}

interface View {
  draw(measure?: boolean, still?: boolean): void;
  readonly width: number;
  readonly height: number;
}

function createDropsView(
  scope: Scope,
  canvas: HTMLCanvasElement,
  host: LiquidDropsHost | undefined,
  clock: () => number,
  scene: (still: boolean) => Scene,
): View {
  const owned = host ? null : createLiquidDropsHost();
  if (owned) scope.add(() => owned.dispose());
  const source = (host ?? owned) as Host;
  const ctx = canvas.getContext("2d");
  let cssWidth = 0;
  let cssHeight = 0;
  let rendererAttr = "";

  return {
    get width() {
      return cssWidth;
    },
    get height() {
      return cssHeight;
    },
    draw(measure = false, still = prefersReducedMotion()) {
      if (measure || !cssWidth || !cssHeight) {
        cssWidth = canvas.clientWidth;
        cssHeight = canvas.clientHeight;
      }
      const width = cssWidth;
      const height = cssHeight;
      if (!ctx || !width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const wide = Math.round(width * dpr);
      const tall = Math.round(height * dpr);
      if (canvas.width !== wide || canvas.height !== tall) {
        canvas.width = wide;
        canvas.height = tall;
      }
      const surface = still ? null : source.surface;
      const nextRenderer = surface ? "webgl" : "2d";
      if (rendererAttr !== nextRenderer) {
        rendererAttr = nextRenderer;
        canvas.setAttribute("data-fp-renderer", nextRenderer);
      }
      const renderScene = scene(still);
      if (!surface) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        renderScene(width, height, (shapes, colour, options = {}) =>
          paintFlat(ctx, shapes, colour, options),
        );
        return;
      }
      const gl = surface.gl;
      const locs = getDropsUniforms(surface);
      const frameTime = clock();
      surface.render(ctx, wide, tall, (top, left) => {
        gl.uniform1f(locs.dpr, dpr);
        gl.uniform1f(locs.time, frameTime);
        gl.uniform1f(locs.left, left);
        gl.uniform1f(locs.top, top);
        renderScene(width, height, (shapes, colour, options = {}) => {
          const count = Math.min(shapes.length, MAX_SHAPES);
          if (!count) return;
          for (let i = 0; i < count; i++) {
            const shape = shapes[i]!;
            const offset = i * 4;
            bufA[offset] = shape.a[0];
            bufA[offset + 1] = shape.a[1];
            bufA[offset + 2] = shape.a[2];
            bufA[offset + 3] = shape.a[3];
            bufB[offset] = shape.b[0];
            bufB[offset + 1] = shape.b[1];
            bufB[offset + 2] = shape.b[2];
            bufB[offset + 3] = shape.b[3];
          }
          gl.uniform1i(locs.count, count);
          gl.uniform4fv(locs.a, bufA);
          gl.uniform4fv(locs.b, bufB);
          gl.uniform1f(locs.k, options.k ?? 8);
          const clip = options.clip;
          if (clip) {
            clipBuf[0] = clip[0];
            clipBuf[1] = clip[1];
            clipBuf[2] = clip[2];
            clipBuf[3] = clip[3];
            gl.uniform4fv(locs.clip, clipBuf);
          } else {
            gl.uniform4fv(locs.clip, ZERO_CLIP);
          }
          gl.uniform1f(locs.clipR, options.radius ?? 0);
          gl.uniform4f(locs.color, colour[0], colour[1], colour[2], 1);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        });
      });
    },
  };
}

interface DropsRuntime {
  sync(): void;
  dispose(): void;
}

function runDrops(
  scope: Scope,
  canvas: HTMLCanvasElement,
  host: LiquidDropsHost | undefined,
  step: (dt: number, still: boolean) => void,
  scene: (time: number, still: boolean) => Scene,
  colours: () => void,
  resting: () => boolean = () => false,
): DropsRuntime {
  let time = 0;
  const view = createDropsView(
    scope,
    canvas,
    host,
    () => time,
    (still) => scene(still ? 0 : time, still),
  );
  const loop = createVisibilityLoop(
    canvas,
    (dt) => {
      const still = prefersReducedMotion();
      time += dt;
      step(dt, still);
      view.draw(false, still);
      return !still && !resting();
    },
    false,
  );
  const sync = (): void => {
    const still = prefersReducedMotion();
    step(0, still);
    view.draw(true, still);
    if (!still && !resting()) loop.wake();
  };
  colours();
  const observer = new ResizeObserver(() => {
    if (canvas.clientWidth === view.width && canvas.clientHeight === view.height) return;
    sync();
  });
  observer.observe(canvas);
  scope.add(() => observer.disconnect());
  scope.add(watchReducedMotion(sync));
  scope.add(
    watchTheme(() => {
      colours();
      sync();
    }),
  );
  sync();
  return {
    sync,
    dispose() {
      loop.dispose();
      scope.dispose();
    },
  };
}

/** Configuration for liquid outline. */
export interface LiquidOutlineOptions {
  /** Centre of the current entry: a y offset in CSS px, or the element to follow. */
  target?: number | Element;
  /** x of the rail in CSS px. */
  railX?: number;
  /** Shared rendering context for liquid effects. */
  host?: LiquidDropsHost;
}

/** Controls and live state for the liquid outline. */
export interface LiquidOutlineHandle {
  /** Moves the indicator to a vertical offset or target element. */
  moveTo(
    target: number | Element,
    options?: {
      /** Skips the transition when true. */
      immediate?: boolean;
    },
  ): void;
  /** Remeasures the drawing area after a size change. */
  resize(): void;
  /** Stops pending work and releases resources. */
  dispose(): void;
  /** Current vertical position on the rail. */
  readonly position: number;
}

/** A bead on a rail. Its head leaves first and its tail follows, so it stretches. */
export function mountLiquidOutline(
  canvas: HTMLCanvasElement,
  options: LiquidOutlineOptions = {},
): LiquidOutlineHandle {
  const scope = createScope();
  const railX = options.railX ?? 12;
  ensureCanvasSize(scope, canvas, `${railX * 2}px`, "180px");
  scope.attribute(canvas, "data-fp-motion", "liquid-outline");
  scope.attribute(canvas, "aria-hidden", "true");
  let accent: Rgb = [0, 0, 0];
  let line: Rgb = [0, 0, 0];

  const centreOf = (target: number | Element): number => {
    if (typeof target === "number") return target;
    const box = target.getBoundingClientRect();
    return box.top + box.height / 2 - canvas.getBoundingClientRect().top;
  };
  const start = options.target === undefined ? 15 : centreOf(options.target);
  const lead = spring(start);
  const tail = spring(start);
  const settled = (): boolean =>
    Math.abs(lead.goal - lead.x) < 0.05 &&
    Math.abs(lead.v) < 0.1 &&
    Math.abs(tail.goal - tail.x) < 0.05 &&
    Math.abs(tail.v) < 0.1;

  const runtime = runDrops(
    scope,
    canvas,
    options.host,
    (dt, still) => {
      if (still) {
        lead.x = lead.goal;
        lead.v = 0;
        tail.x = tail.goal;
        tail.v = 0;
        return;
      }
      stepSpring(lead, 90, 16, dt);
      stepSpring(tail, 34, 11, dt);
      if (settled()) {
        lead.x = lead.goal;
        lead.v = 0;
        tail.x = tail.goal;
        tail.v = 0;
      }
    },
    (_time, still) => (_width, height, paint) => {
      const a = lead.x;
      const b = tail.x;
      const neck = clampRange(4.2 - Math.abs(a - b) * 0.06, 1.2, 4.2);
      const calm = still || settled();
      const wobble = calm ? 0 : undefined;
      paint([threadShape(railX, 6, railX, height - 6, 1)], line);
      paint(
        [
          dropShape(railX, a, 5.6, 8.5, wobble),
          dropShape(railX, b, 4.4, 6.5, calm ? 0 : 0.09, 2),
          threadShape(railX, b, railX, a, neck),
          threadShape(railX, Math.min(a, b) - 13, railX, Math.max(a, b) + 13, 0.8),
        ],
        accent,
        { k: 5 },
      );
    },
    () => {
      accent = readTokenRgb("--fp-accent-brand", canvas);
      line = readTokenRgb("--fp-border-subtle", canvas);
    },
    settled,
  );

  return {
    moveTo(target, { immediate = false } = {}) {
      const next = centreOf(target);
      lead.goal = next;
      tail.goal = next;
      if (immediate) {
        lead.x = next;
        lead.v = 0;
        tail.x = next;
        tail.v = 0;
      }
      runtime.sync();
    },
    resize: runtime.sync,
    dispose: runtime.dispose,
    get position() {
      return lead.x;
    },
  };
}

/** Supported liquid progress variant values. */
export type LiquidProgressVariant = "channel" | "feed";

/** Configuration for liquid progress. */
export interface LiquidProgressOptions {
  /** Visual treatment to render. */
  variant?: LiquidProgressVariant;
  /** 0..1, or `null` while the amount is unknown. */
  value?: number | null;
  /** Shared rendering context for liquid effects. */
  host?: LiquidDropsHost;
  /** Stops drawing once a known value has arrived, instead of idling. */
  settle?: boolean;
  /** Keeps splash drops whole inside the trough of a `channel`. */
  contain?: boolean;
}

/** Controls and live state for the liquid progress. */
export interface LiquidProgressHandle {
  /** Sets progress from zero to one, or null for indeterminate progress. */
  setValue(value: number | null): void;
  /** Restarts the progress animation. */
  replay(): void;
  /** Reads the colour tokens again, without moving the liquid. */
  recolour(): void;
  /** Remeasures the drawing area after a size change. */
  resize(): void;
  /** Stops pending work and releases resources. */
  dispose(): void;
  /** Current progress, or null while indeterminate. */
  readonly value: number | null;
}

interface FeedDrop {
  at: number;
  r: number;
  phase: number;
  age: number;
}

const SPLASH: [far: number, size: number, stay: number][] = [
  [16, 4.8, 1.9],
  [32, 3.4, 2.4],
];

const REPLAY_KICK = 3.5;

/** Liquid progress: a trough that fills (`channel`) or a thread that drops feed (`feed`). */
export function mountLiquidProgress(
  canvas: HTMLCanvasElement,
  options: LiquidProgressOptions = {},
): LiquidProgressHandle {
  const scope = createScope();
  const variant = options.variant ?? "channel";
  ensureCanvasSize(scope, canvas, "100%", "32px");
  scope.attribute(canvas, "data-fp-motion", "liquid-progress");
  let value = options.value === undefined || options.value === null ? null : options.value;
  if (value !== null) value = clampRange(value, 0, 1);
  const level = spring(value ?? 0);
  const feed: FeedDrop[] = [];
  const splashes: number[] = [];
  let accent: Rgb = [0, 0, 0];
  let line: Rgb = [0, 0, 0];
  const settle = options.settle ?? false;
  const contain = options.contain ?? false;
  let stir = settle ? 0 : 1;

  const colours = (): void => {
    accent = readTokenRgb("--fp-accent-brand", canvas);
    line = readTokenRgb("--fp-border-subtle", canvas);
  };

  const moving = (): boolean =>
    Math.abs(level.goal - level.x) > 0.001 ||
    Math.abs(level.v) > 0.002 ||
    splashes.length > 0 ||
    (variant === "feed" && feed.length > 0);

  const announce = (): void => {
    if (canvas.getAttribute("role") !== "progressbar") return;
    scope.attribute(
      canvas,
      "aria-valuenow",
      value === null ? null : String(Math.round(value * 100)),
    );
  };

  const channelScene =
    (time: number, still: boolean): Scene =>
    (width, height, paint) => {
      const y = height / 2;
      const trough: [number, number, number, number] = [0, y - 10, width, y + 10];
      const inside = { clip: trough, radius: 10, k: 10 };
      paint([liquidShape(...trough, 10)], line);
      if (value !== null) {
        const x = level.x;
        if (x < 0.004) return;
        const reach = Math.min(8, (still ? 0 : Math.abs(level.v)) * 26);
        const nose = x > 0.996 ? width + 14 : Math.max(10, x * width) - 10 - reach;
        const shapes = [
          liquidShape(-20, y - 14, nose, y + 14, 6),
          dropShape(
            nose,
            y + (still ? 0 : 1.6 * stir * Math.sin(time * 2.3)),
            10 + reach,
            10.6,
            still ? 0 : 0.09 * stir,
          ),
        ];
        for (let s = 0; s < splashes.length; s++) {
          const age = splashes[s]!;
          for (let i = 0; i < SPLASH.length; i++) {
            const [far, size, stay] = SPLASH[i]!;
            const d = -8 + (far + 8) * easeUnit(age / 0.45) * (1 - easeUnit((age - stay) / 1.1));
            const r = size * easeUnit(age / 0.25) * (1 - easeUnit((age - stay - 0.8) / 0.4));
            if (r <= 0.2) continue;
            const lift = 2.5 * Math.sin(time * 3 + i * 2.4);
            const at = contain ? Math.min(x * width + d, width - r - 1.5) : x * width + d;
            shapes.push(dropShape(at, y + lift, r, r, 0.1, i * 2));
          }
        }
        paint(shapes, accent, inside);
        return;
      }
      const u = still ? 0.45 : (time * 0.22) % 1;
      const apart = 0.14 * width * easeUnit((u - 0.08) / 0.3) * (1 - easeUnit((u - 0.6) / 0.3));
      const neck = clampRange(9 - apart * 0.28, -12, 9);
      const shapes: Shape[] = [];
      for (const shift of [-width, 0, width]) {
        const head = u * width + apart + shift;
        const back = u * width - apart + shift;
        if (head < -24 || back > width + 24) continue;
        shapes.push(dropShape(head, y, 15, 10.5, still ? 0 : 0.07));
        shapes.push(dropShape(back, y, 12, 9.5, still ? 0 : 0.09, 3));
        shapes.push(threadShape(back, y, head, y, neckRadius(neck, 10)));
      }
      paint(shapes, accent, inside);
    };

  const feedScene =
    (time: number, still: boolean): Scene =>
    (width, height, paint) => {
      const y = height / 2;
      paint([threadShape(3, y, width - 3, y, 2)], line);
      if (value !== null) {
        const x = level.x;
        const front = 6 + x * (width - 12);
        const end = Math.max(8, front);
        const speed = still ? 0 : Math.abs(level.v);
        const shapes = [
          threadShape(6, y, end - 3, y, 6),
          dropShape(end - 3, y, 8.5 + Math.min(4, speed * 14), 6.8, still ? 0 : 0.1),
        ];
        const bead = (at: number, height_: number, r: number): void => {
          if (r > -7.9) shapes.push(threadShape(at, height_, at + 3, height_, r, r * 0.85));
        };
        const calm = still ? 0 : easeUnit((0.97 - x) / 0.05);
        for (let i = 0; i < 2; i++) {
          const p = (time / 3.6 + i * 0.5) % 1;
          const amount = easeUnit(p / 0.25) * (1 - easeUnit((p - 0.8) / 0.2)) * calm;
          const lift = Math.sin(time * 2 + i * 3) * 1.4 * (1 - p);
          bead(front + 46 - 56 * p * p, y + lift, -8 + 12.8 * amount);
        }
        for (const d of feed) {
          const at = 6 + d.at * (width - 12);
          const grow = easeUnit(d.age / 0.3) * easeUnit((at - front + 12) / 12);
          bead(at, y + Math.sin(time * 3 + d.phase) * 1.4, -8 + (d.r + 8) * grow);
        }
        paint(shapes, accent, { k: 11 });
        return;
      }
      const t = still ? 4 : time;
      const blobs = [
        [12, 8],
        [8, 6],
        [11, 7.2],
        [7, 5.4],
      ]
        .map(([rx, ry], i) => {
          const u = (t * 0.12 + i * 0.25 + 0.09 * Math.sin(t * 0.8 + i * 2.1)) % 1;
          const size = easeUnit(Math.min(u, 1 - u) / 0.12);
          const stretch = 1.35 + 0.35 * Math.cos(t * 0.8 + i * 2.1);
          return {
            x: u * width,
            rx: rx * stretch * size,
            ry: ry * size,
            size,
            phase: i * 1.9,
          };
        })
        .sort((a, b) => a.x - b.x);
      const shapes = blobs
        .filter((b) => b.size > 0.02)
        .map((b) => dropShape(b.x, y, b.rx, b.ry, still ? 0 : 0.1, b.phase));
      blobs.slice(1).forEach((b, i) => {
        const a = blobs[i]!;
        const r = neckRadius(-3 + (8 - (b.x - a.x) * 0.09) * Math.min(a.size, b.size), 14);
        shapes.push(threadShape(a.x, y, b.x, y, r));
      });
      paint(shapes, accent, { k: 14 });
    };

  announce();
  const runtime = runDrops(
    scope,
    canvas,
    options.host,
    (dt, still) => {
      level.goal = value ?? 0;
      if (still) {
        level.x = level.goal;
        level.v = 0;
        splashes.length = 0;
        feed.length = 0;
        return;
      }
      if (settle) stir = clampRange(stir + (moving() ? dt / 0.15 : -dt / 0.6), 0, 1);
      stepSpring(level, 26, 8.4, dt);
      for (let i = splashes.length - 1; i >= 0; i--) {
        const nextAge = splashes[i]! + dt;
        if (nextAge < 3.8) splashes[i] = nextAge;
        else splashes.splice(i, 1);
      }
      for (let i = feed.length - 1; i >= 0; i--) {
        const d = feed[i]!;
        d.at -= dt * 0.07;
        d.age += dt;
        if (d.at < level.x - 0.05) feed.splice(i, 1);
      }
    },
    variant === "feed" ? feedScene : channelScene,
    colours,
    () => settle && value !== null && stir === 0 && !moving(),
  );

  return {
    setValue(next) {
      const clamped = next === null ? null : clampRange(next, 0, 1);
      if (clamped !== null && clamped > level.x && !prefersReducedMotion()) {
        if (variant === "feed") {
          for (let i = 0; i < 4; i++) {
            feed.push({
              at: level.x + (clamped - level.x) * (0.3 + i * 0.23),
              r: 6 - i * 0.7,
              phase: i * 2.1,
              age: 0,
            });
          }
        }
        splashes.push(0);
      }
      value = clamped;
      announce();
      runtime.sync();
    },
    replay() {
      if (!value || splashes.length || prefersReducedMotion()) return;
      level.v = -REPLAY_KICK;
      splashes.push(0);
      runtime.sync();
    },
    recolour() {
      colours();
      runtime.sync();
    },
    resize: runtime.sync,
    dispose: runtime.dispose,
    get value() {
      return value;
    },
  };
}
