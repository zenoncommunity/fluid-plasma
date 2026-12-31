import { Elena } from "@elenajs/core";

/** Payload and cancellation settings for a custom event. */
interface EmitOptions {
  /** Payload exposed to listeners as CustomEvent.detail. */
  detail?: unknown;
  /** Allows listeners to cancel the event with preventDefault(). */
  cancelable?: boolean;
}

/** Dispatches a bubbling, composed custom event and returns false if canceled. */
function emit(host: Element, name: string, options: EmitOptions = {}): boolean {
  const event = new CustomEvent(name, {
    bubbles: true,
    composed: true,
    cancelable: options.cancelable ?? false,
    detail: options.detail,
  });
  return host.dispatchEvent(event);
}

type Easing = (t: number) => number;

type TrackKey = [frame: number, value: number, easing?: Easing];

interface Spring {
  x: number;
  v: number;
  goal: number;
}

interface Oscillator {
  kick(size: number): void;
  step(dt: number): void;
  value(): number;
  settled(eps?: number): boolean;
}

interface LiquidBody {
  a: Oscillator;
  b: Oscillator;
  kick(sizeA: number, sizeB: number): void;
  step(dt: number): void;
  settled(eps?: number): boolean;
}

function clampRange(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function mix(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function easeUnit(t: number): number {
  const k = clampRange(t, 0, 1);
  return k * k * (3 - 2 * k);
}

function smooth(edge0: number, edge1: number, value: number): number {
  return easeUnit((value - edge0) / (edge1 - edge0));
}

function bezier(x1: number, y1: number, x2: number, y2: number): Easing {
  const at = (a: number, b: number, t: number): number =>
    3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let low = 0;
    let high = 1;
    let t = x;
    for (let i = 0; i < 22; i++) {
      t = (low + high) / 2;
      if (at(x1, x2, t) < x) low = t;
      else high = t;
    }
    return at(y1, y2, t);
  };
}

const EASE_IN_OUT: Easing = bezier(0.65, 0, 0.36, 1);

const EASE_FLOAT: Easing = bezier(0.45, 0, 0.55, 1);

function track(keys: TrackKey[], frame: number): number {
  if (frame <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [f1, v1, easing] = keys[i];
    const [f0, v0] = keys[i - 1];
    if (frame <= f1) {
      const t = (frame - f0) / (f1 - f0);
      return v0 + (v1 - v0) * (easing ? easing(t) : t);
    }
  }
  return keys[keys.length - 1][1];
}

function spring(at: number): Spring {
  return { x: at, v: 0, goal: at };
}

function stepSpring(state: Spring, stiffness: number, drag: number, dt: number): void {
  for (let left = dt; left > 1e-6; left -= 1 / 240) {
    const h = Math.min(left, 1 / 240);
    state.v += (stiffness * (state.goal - state.x) - drag * state.v) * h;
    state.x += state.v * h;
  }
}

function createOscillator(hertz: number, damping: number): Oscillator {
  const w = 2 * Math.PI * hertz;
  const state = spring(0);
  return {
    kick(size) {
      const swing = Math.hypot(state.x, state.v / w);
      if (size > swing) state.v += (size - swing) * w * (state.v < 0 ? -1 : 1);
    },
    step(dt) {
      stepSpring(state, w * w, 2 * damping * w, dt);
    },
    value() {
      return state.x;
    },
    settled(eps = 0.01) {
      return Math.abs(state.x) < eps && Math.abs(state.v) < eps * w;
    },
  };
}

function createLiquidBody(): LiquidBody {
  const a = createOscillator(1.35, 0.17);
  const b = createOscillator(1.9, 0.2);
  return {
    a,
    b,
    kick(sizeA, sizeB) {
      a.kick(sizeA);
      b.kick(sizeB);
    },
    step(dt) {
      a.step(dt);
      b.step(dt);
    },
    settled(eps = 0.01) {
      return a.settled(eps) && b.settled(eps);
    },
  };
}

interface GlProgram {
  loc(name: string): WebGLUniformLocation | null;
  dispose(): void;
}

interface CanvasLayer {
  gl: WebGL2RenderingContext;
  loc(name: string): WebGLUniformLocation | null;
  upload(unit: number, name: string, source: HTMLCanvasElement): void;
  begin(scale: number, origin: [number, number], time: number, palette: Record<string, Rgb>): void;
  draw(): void;
  dispose(): void;
}

interface Mask {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  clear(width: number, height: number, scale: number, origin: [number, number]): void;
}

interface SharedSurface {
  gl: WebGL2RenderingContext;
  loc(name: string): WebGLUniformLocation | null;
  /** Draws into the offscreen canvas and copies the result into `target`. */
  render(
    target: CanvasRenderingContext2D,
    width: number,
    height: number,
    draw: (top: number, left: number) => void,
  ): void;
  release(): void;
}

const VERTEX_SOURCE = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

function createGlProgram(gl: WebGL2RenderingContext, fragment: string): GlProgram {
  const program = gl.createProgram();
  const shaders: WebGLShader[] = [];
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_SOURCE],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("shader allocation failed");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? "shader compile failed");
    }
    gl.attachShader(program, shader);
    shaders.push(shader);
  }
  gl.bindAttribLocation(program, 0, "a");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? "program link failed");
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const locations = new Map<string, WebGLUniformLocation | null>();
  return {
    loc(name) {
      let location = locations.get(name);
      if (location === undefined) {
        location = gl.getUniformLocation(program, name);
        locations.set(name, location);
      }
      return location;
    },
    dispose() {
      gl.deleteBuffer(buffer);
      for (const shader of shaders) gl.deleteShader(shader);
      gl.deleteProgram(program);
    },
  };
}

function openContext(
  canvas: HTMLCanvasElement,
  fragment: string,
): { gl: WebGL2RenderingContext; program: GlProgram } | null {
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  try {
    return { gl, program: createGlProgram(gl, fragment) };
  } catch (error) {
    console.warn("[fp] liquid shader unavailable", error);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return null;
  }
}

function closeContext(gl: WebGL2RenderingContext, program: GlProgram): void {
  program.dispose();
  gl.getExtension("WEBGL_lose_context")?.loseContext();
}

/** One WebGL context owned by one visible canvas; `null` without WebGL2. */
function createCanvasLayer(canvas: HTMLCanvasElement, fragment: string): CanvasLayer | null {
  const context = openContext(canvas, fragment);
  if (!context) return null;
  const { gl, program } = context;
  const textures: WebGLTexture[] = [];
  const texWidth: number[] = [];
  const texHeight: number[] = [];
  const uSize = program.loc("uSize");
  const uScale = program.loc("uScale");
  const uOrigin = program.loc("uOrigin");
  const uTime = program.loc("uTime");
  let lastPalette: Record<string, Rgb> | null = null;
  return {
    gl,
    loc: program.loc,
    upload(unit, name, source) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      if (!textures[unit]) {
        textures[unit] = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.uniform1i(program.loc(name), unit);
      } else {
        gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
      }
      if (texWidth[unit] === source.width && texHeight[unit] === source.height) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGB, gl.UNSIGNED_BYTE, source);
      } else {
        texWidth[unit] = source.width;
        texHeight[unit] = source.height;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
      }
    },
    begin(scale, origin, time, palette) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uSize, canvas.width, canvas.height);
      gl.uniform1f(uScale, scale);
      gl.uniform2f(uOrigin, origin[0], origin[1]);
      gl.uniform1f(uTime, time);
      if (palette !== lastPalette) {
        lastPalette = palette;
        for (const uniform in palette) {
          gl.uniform3fv(program.loc(uniform), palette[uniform]!);
        }
      }
    },
    draw() {
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      for (const texture of textures) if (texture) gl.deleteTexture(texture);
      closeContext(gl, program);
    },
  };
}

interface QueuedRender {
  target: CanvasRenderingContext2D;
  width: number;
  height: number;
  draw: (top: number, left: number) => void;
  x: number;
  y: number;
}

let batchingFrames = false;
const pendingFlush = new Set<() => void>();

function beginFrameBatch(): void {
  batchingFrames = true;
}

function flushSharedSurfaces(): void {
  batchingFrames = false;
  if (!pendingFlush.size) return;
  for (const flush of pendingFlush) flush();
  pendingFlush.clear();
}

const surfaces = new Map<string, { surface: SharedSurface; users: number }>();

/** One offscreen context per shader, shared and reference counted; `null` without WebGL2. */
function acquireSharedSurface(fragment: string): SharedSurface | null {
  const existing = surfaces.get(fragment);
  if (existing) {
    existing.users += 1;
    return existing.surface;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = openContext(canvas, fragment);
  if (!context) return null;
  const { gl, program } = context;
  gl.clearColor(0, 0, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const maxTex = Math.min(Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096, 4096);

  const queue: QueuedRender[] = [];
  const byTarget = new Map<CanvasRenderingContext2D, number>();

  const ensureCapacity = (w: number, h: number): void => {
    if (canvas.width < w) canvas.width = w;
    if (canvas.height < h) canvas.height = h;
  };

  const renderImmediate = (
    target: CanvasRenderingContext2D,
    width: number,
    height: number,
    draw: (top: number, left: number) => void,
  ): void => {
    ensureCapacity(width, height);
    const y = canvas.height - height;
    gl.viewport(0, y, width, height);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, y, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    draw(canvas.height, 0);
    gl.disable(gl.SCISSOR_TEST);
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.clearRect(0, 0, width, height);
    target.drawImage(canvas, 0, 0, width, height, 0, 0, width, height);
  };

  const flushChunk = (
    jobs: QueuedRender[],
    start: number,
    end: number,
    atlasW: number,
    atlasH: number,
  ): void => {
    ensureCapacity(atlasW, atlasH);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, canvas.height - atlasH, atlasW, atlasH);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (let i = start; i < end; i++) {
      const job = jobs[i]!;
      const glY = canvas.height - job.y - job.height;
      gl.viewport(job.x, glY, job.width, job.height);
      gl.scissor(job.x, glY, job.width, job.height);
      job.draw(canvas.height - job.y, job.x);
    }
    gl.disable(gl.SCISSOR_TEST);
    for (let i = start; i < end; i++) {
      const job = jobs[i]!;
      job.target.setTransform(1, 0, 0, 1, 0, 0);
      job.target.clearRect(0, 0, job.width, job.height);
      job.target.drawImage(
        canvas,
        job.x,
        job.y,
        job.width,
        job.height,
        0,
        0,
        job.width,
        job.height,
      );
    }
  };

  const flush = (): void => {
    const count = queue.length;
    if (count === 0) return;
    const jobs = queue.splice(0);
    byTarget.clear();
    if (count === 1) {
      const job = jobs[0]!;
      renderImmediate(job.target, job.width, job.height, job.draw);
      return;
    }
    let widest = 0;
    for (let i = 0; i < count; i++) {
      if (jobs[i]!.width > widest) widest = jobs[i]!.width;
    }
    const rowLimit = Math.min(maxTex, Math.max(512, widest));
    let chunkStart = 0;
    let curX = 0;
    let curY = 0;
    let rowH = 0;
    let atlasW = 0;
    for (let i = 0; i < count; i++) {
      const job = jobs[i]!;
      if (curX > 0 && curX + job.width > rowLimit) {
        curY += rowH;
        curX = 0;
        rowH = 0;
      }
      if (curY + job.height > maxTex && i > chunkStart) {
        flushChunk(jobs, chunkStart, i, atlasW, curY);
        chunkStart = i;
        curX = 0;
        curY = 0;
        rowH = 0;
        atlasW = 0;
      }
      job.x = curX;
      job.y = curY;
      curX += job.width;
      if (curX > atlasW) atlasW = curX;
      if (job.height > rowH) rowH = job.height;
    }
    if (chunkStart < count) {
      flushChunk(jobs, chunkStart, count, atlasW, curY + rowH);
    }
  };

  const surface: SharedSurface = {
    gl,
    loc: program.loc,
    render(target, width, height, draw) {
      if (!batchingFrames) {
        renderImmediate(target, width, height, draw);
        return;
      }
      const existingIndex = byTarget.get(target);
      if (existingIndex !== undefined) {
        const slot = queue[existingIndex]!;
        slot.width = width;
        slot.height = height;
        slot.draw = draw;
      } else {
        byTarget.set(target, queue.length);
        queue.push({ target, width, height, draw, x: 0, y: 0 });
      }
      pendingFlush.add(flush);
    },
    release() {
      const entry = surfaces.get(fragment);
      if (!entry) return;
      entry.users -= 1;
      if (entry.users > 0) return;
      pendingFlush.delete(flush);
      queue.length = 0;
      byTarget.clear();
      surfaces.delete(fragment);
      closeContext(gl, program);
    },
  };
  surfaces.set(fragment, { surface, users: 1 });
  return surface;
}

function channel(index: number, alpha = 1): string {
  return `rgba(${index === 0 ? 255 : 0},${index === 1 ? 255 : 0},${index === 2 ? 255 : 0},${clampRange(alpha, 0, 1)})`;
}

/** A 2D canvas used as a shader mask: each colour channel is a separate ink. */
function createMask(): Mask {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("2D canvas is unavailable");
  return {
    canvas,
    ctx,
    clear(width, height, scale, origin) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "black";
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
      ctx.setTransform(scale, 0, 0, scale, -origin[0] * scale, -origin[1] * scale);
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "center";
    },
  };
}

/** Red, green and blue color channels. */
type Rgb = [number, number, number];

/** Controls a frame loop that responds to document visibility. */
interface VisibilityLoop {
  /** Schedules frames again after the tick returned `false`. */
  wake(): void;
  /** Stops pending work and releases resources. */
  dispose(): void;
  /** Whether the frame loop is running. */
  readonly running: boolean;
}

/** Return `false` to sleep until the next `wake()`. */
type LoopTick = (dt: number, time: number) => boolean | void;

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
const DARK_QUERY = "(prefers-color-scheme: dark)";

let cachedMatchMedia: typeof matchMedia | null = null;
let matchMediaIsNative = false;
let reducedMedia: MediaQueryList | null = null;
let darkMedia: MediaQueryList | null = null;
const reducedWatchers = new Set<(reduced: boolean) => void>();
let reducedWatchMedia: MediaQueryList | null = null;

function syncMatchMedia(): void {
  const fn = typeof matchMedia === "function" ? matchMedia : null;
  if (fn === cachedMatchMedia) return;
  cachedMatchMedia = fn;
  matchMediaIsNative =
    fn !== null && Function.prototype.toString.call(fn).includes("[native code]");
  reducedMedia = null;
  darkMedia = null;
  if (reducedWatchMedia) {
    reducedWatchMedia.removeEventListener("change", onReducedChange);
    reducedWatchMedia = null;
  }
  if (themeScheme) {
    themeScheme.removeEventListener("change", onThemeChange);
    themeScheme = null;
  }
}

function media(query: string): MediaQueryList | null {
  syncMatchMedia();
  if (!cachedMatchMedia) return null;
  if (!matchMediaIsNative) return cachedMatchMedia(query);
  if (query === REDUCED_QUERY) {
    reducedMedia ??= cachedMatchMedia(query);
    return reducedMedia;
  }
  if (query === DARK_QUERY) {
    darkMedia ??= cachedMatchMedia(query);
    return darkMedia;
  }
  return cachedMatchMedia(query);
}

const onReducedChange = (event: MediaQueryListEvent): void => {
  const matches = event.matches;
  for (const watcher of [...reducedWatchers]) watcher(matches);
};

/** Returns whether the user requests less motion. */
function prefersReducedMotion(): boolean {
  return media(REDUCED_QUERY)?.matches ?? false;
}

/** Watches the reduced motion preference and returns a cleanup function. */
function watchReducedMotion(callback: (reduced: boolean) => void): () => void {
  syncMatchMedia();
  if (!cachedMatchMedia) return () => {};
  if (!matchMediaIsNative) {
    const list = cachedMatchMedia(REDUCED_QUERY);
    if (!list) return () => {};
    const listener = (): void => callback(list.matches);
    list.addEventListener("change", listener);
    return () => list.removeEventListener("change", listener);
  }
  if (reducedWatchers.size === 0) {
    reducedWatchMedia = cachedMatchMedia(REDUCED_QUERY);
    reducedWatchMedia.addEventListener("change", onReducedChange);
  }
  reducedWatchers.add(callback);
  return () => {
    reducedWatchers.delete(callback);
    if (reducedWatchers.size === 0 && reducedWatchMedia) {
      reducedWatchMedia.removeEventListener("change", onReducedChange);
      reducedWatchMedia = null;
    }
  };
}

/** Playback multiplier from `data-fp-speed` on the root element, 1 when unset or invalid. */
function getMotionSpeed(): number {
  if (typeof document === "undefined") return 1;
  const speed = Number(document.documentElement.getAttribute("data-fp-speed"));
  return Number.isFinite(speed) && speed > 0 ? speed : 1;
}

let swatch: CanvasRenderingContext2D | null = null;
const colorCache = new Map<string, Rgb>();
const HEX6 = /^#([0-9a-f]{6})$/i;
const HEX3 = /^#([0-9a-f]{3})$/i;
const RGB_FUNC = /^rgba?\(\s*([\d.]+)(?:\s*,\s*|\s+)([\d.]+)(?:\s*,\s*|\s+)([\d.]+)/i;
const LIGHT_DARK = /^light-dark\(\s*([^,()]+)\s*,\s*([^,()]+)\s*\)$/i;

function parseCssColor(raw: string): Rgb | null {
  const trimmed = raw.trim();
  const hex6 = HEX6.exec(trimmed);
  if (hex6) {
    const n = parseInt(hex6[1]!, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const hex3 = HEX3.exec(trimmed);
  if (hex3) {
    const s = hex3[1]!;
    return [
      parseInt(s[0]! + s[0]!, 16) / 255,
      parseInt(s[1]! + s[1]!, 16) / 255,
      parseInt(s[2]! + s[2]!, 16) / 255,
    ];
  }
  const rgb = RGB_FUNC.exec(trimmed);
  if (rgb) {
    return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
  }
  return null;
}

function toRgb(computed: string): Rgb {
  const cached = colorCache.get(computed);
  if (cached) return [cached[0], cached[1], cached[2]];
  const parsed = parseCssColor(computed);
  if (parsed) {
    if (colorCache.size >= 256) colorCache.clear();
    colorCache.set(computed, parsed);
    return [parsed[0], parsed[1], parsed[2]];
  }
  if (!swatch) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    swatch = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!swatch) return [0, 0, 0];
  swatch.clearRect(0, 0, 1, 1);
  swatch.fillStyle = computed;
  swatch.fillRect(0, 0, 1, 1);
  const data = swatch.getImageData(0, 0, 1, 1).data;
  const result: Rgb = [data[0]! / 255, data[1]! / 255, data[2]! / 255];
  if (colorCache.size >= 256) colorCache.clear();
  colorCache.set(computed, result);
  return [result[0], result[1], result[2]];
}

function hostOf(el?: Element): Element {
  const leaf = el instanceof HTMLCanvasElement || el instanceof HTMLInputElement;
  return (leaf ? el.parentElement : el) ?? document.body;
}

const VAR_TOKEN = /^var\(\s*(--[^),\s]+)\s*\)$/;

function readColorByProbe(color: string, host: Element): Rgb {
  const probe = document.createElement("span");
  probe.style.display = "none";
  probe.style.color = color;
  host.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  return toRgb(computed);
}

/** Resolves any CSS colour, as seen from `el`, to sRGB channels in 0..1. */
function readColorRgb(color: string, el?: Element): Rgb {
  if (typeof document === "undefined") return [0, 0, 0];
  const varMatch = VAR_TOKEN.exec(color.trim());
  if (varMatch) return readTokenRgb(varMatch[1]!, el);
  const host = hostOf(el);
  if (color === "currentColor") {
    return toRgb(getComputedStyle(host).color);
  }
  const direct = parseCssColor(color);
  if (direct) return direct;
  return readColorByProbe(color, host);
}

/** Resolves an `--fp-*` custom property in the colour scheme that applies to `el`. */
function readTokenRgb(tokenName: string, el?: Element): Rgb {
  if (typeof document === "undefined") return [0, 0, 0];
  const host = hostOf(el);
  const style = getComputedStyle(host);
  let name = tokenName;
  for (let depth = 0; depth < 4; depth++) {
    const raw = style.getPropertyValue(name).trim();
    if (!raw) break;
    const direct = parseCssColor(raw);
    if (direct) return direct;
    const ld = LIGHT_DARK.exec(raw);
    if (ld) {
      const scheme = style.colorScheme.trim();
      const dark =
        scheme === "dark"
          ? true
          : scheme === "light"
            ? false
            : (media(DARK_QUERY)?.matches ?? false);
      const branch = parseCssColor(dark ? ld[2]! : ld[1]!);
      if (branch) return branch;
      break;
    }
    const nextVar = VAR_TOKEN.exec(raw);
    if (!nextVar) break;
    name = nextVar[1]!;
  }
  return readColorByProbe(`var(${tokenName})`, host);
}

const themeWatchers = new Set<() => void>();
let themeObserver: MutationObserver | null = null;
let themeScheme: MediaQueryList | null = null;

const onThemeChange = (): void => {
  for (const watcher of [...themeWatchers]) watcher();
};

/** Calls back when `data-mode`, `data-theme` or the OS colour scheme changes. */
function watchTheme(callback: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  if (themeWatchers.size === 0) {
    themeObserver = new MutationObserver(onThemeChange);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-mode", "data-theme"],
    });
    syncMatchMedia();
    themeScheme = cachedMatchMedia ? cachedMatchMedia(DARK_QUERY) : null;
    themeScheme?.addEventListener("change", onThemeChange);
  }
  themeWatchers.add(callback);
  return () => {
    themeWatchers.delete(callback);
    if (themeWatchers.size === 0) {
      themeObserver?.disconnect();
      themeObserver = null;
      themeScheme?.removeEventListener("change", onThemeChange);
      themeScheme = null;
    }
  };
}

interface LoopEntry {
  el: Element;
  tick: LoopTick;
  last: number;
  time: number;
  visible: boolean;
  disposed: boolean;
}

const activeLoops = new Set<LoopEntry>();
let liveLoopCount = 0;
let sharedFrame = 0;
let sharedObserver: IntersectionObserver | null = null;
const observedElements = new WeakMap<Element, Set<(visible: boolean) => void>>();

function observeVisibility(el: Element, handler: (visible: boolean) => void): () => void {
  if (typeof IntersectionObserver !== "function") return () => {};
  sharedObserver ??= new IntersectionObserver((entries) => {
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      const handlers = observedElements.get(entry.target);
      if (!handlers) continue;
      for (const fn of handlers) fn(entry.isIntersecting);
    }
  });
  let handlers = observedElements.get(el);
  if (!handlers) {
    handlers = new Set();
    observedElements.set(el, handlers);
    sharedObserver.observe(el);
  }
  handlers.add(handler);
  return () => {
    const current = observedElements.get(el);
    if (!current) return;
    current.delete(handler);
    if (current.size === 0) {
      observedElements.delete(el);
      sharedObserver?.unobserve(el);
    }
  };
}

const onVisibilityChange = (): void => {
  if (typeof document === "undefined") return;
  if (document.hidden) {
    if (sharedFrame) {
      cancelAnimationFrame(sharedFrame);
      sharedFrame = 0;
    }
    return;
  }
  const now = performance.now();
  for (const entry of activeLoops) entry.last = now;
  scheduleSharedFrame();
};

function runSharedFrame(now: number): void {
  sharedFrame = 0;
  if (typeof document !== "undefined" && document.hidden) return;
  const speed = getMotionSpeed();
  beginFrameBatch();
  try {
    for (const entry of [...activeLoops]) {
      if (entry.disposed || !entry.visible || !activeLoops.has(entry)) continue;
      const dt = Math.max(0, Math.min((now - entry.last) / 1000, 0.05)) * speed;
      entry.last = now;
      entry.time += dt;
      if (entry.tick(dt, entry.time) === false) activeLoops.delete(entry);
    }
  } finally {
    flushSharedSurfaces();
  }
  if (activeLoops.size > 0 && (typeof document === "undefined" || !document.hidden)) {
    scheduleSharedFrame();
  }
}

function scheduleSharedFrame(): void {
  if (sharedFrame || activeLoops.size === 0) return;
  if (typeof document !== "undefined" && document.hidden) return;
  sharedFrame = requestAnimationFrame(runSharedFrame);
}

/** A frame loop that pauses while `el` is offscreen and scales time by `data-fp-speed`. */
function createVisibilityLoop(el: Element, tick: LoopTick, start: boolean = true): VisibilityLoop {
  const entry: LoopEntry = {
    el,
    tick,
    last: performance.now(),
    time: 0,
    visible: true,
    disposed: false,
  };

  if (liveLoopCount === 0 && typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }
  liveLoopCount += 1;

  const wake = (): void => {
    if (entry.disposed || !entry.visible) return;
    if (activeLoops.has(entry)) return;
    entry.last = performance.now();
    activeLoops.add(entry);
    scheduleSharedFrame();
  };

  const stop = (): void => {
    activeLoops.delete(entry);
    if (activeLoops.size === 0 && sharedFrame) {
      cancelAnimationFrame(sharedFrame);
      sharedFrame = 0;
    }
  };

  const unobserve = observeVisibility(el, (seen) => {
    if (seen === entry.visible) return;
    entry.visible = seen;
    if (seen) wake();
    else stop();
  });

  if (start) wake();

  return {
    wake,
    dispose() {
      if (entry.disposed) return;
      entry.disposed = true;
      stop();
      unobserve();
      liveLoopCount -= 1;
      if (liveLoopCount === 0 && typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
    },
    get running() {
      return activeLoops.has(entry) && !entry.disposed && entry.visible;
    },
  };
}

/**
 * The browser paints a block cursor behind the text and cannot recolour the
 * letter under it. In a field that asks for `caret-shape: block` this draws the
 * cursor instead, with that letter in ink. Fields that hide the cursor position,
 * such as number and password inputs, and right-to-left text keep the native one.
 */
type CaretField = HTMLInputElement | HTMLTextAreaElement;

const CARET_TYPES = new Set(["text", "search", "url", "tel"]);
const CARET_STYLES = [
  "box-sizing",
  "border-left-width",
  "border-right-width",
  "border-top-width",
  "border-bottom-width",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "font-variant-numeric",
  "letter-spacing",
  "word-spacing",
  "line-height",
  "text-transform",
  "text-indent",
  "tab-size",
];

/** Longer values keep the native cursor: measuring them on each keystroke is slow. */
const CARET_LIMIT = 5000;

const caretSegmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : null;

let caretField: CaretField | null = null;
let caretBlock: HTMLElement | null = null;
let caretBlink: Animation | null = null;
let caretFrame = 0;
let caretInstalled = false;
let caretComposing = false;
let caretInline = "";
let caretTaken = false;
let caretHasKey = false;
let caretLastValue = "";
let caretLastAt = -1;
let caretLastScrollLeft = -1;
let caretLastScrollTop = -1;
let caretLastWidth = -1;
let caretLastHeight = -1;
let caretLastLeft = NaN;
let caretLastTop = NaN;
let caretSpot = { x: 0, y: 0 };

function takesCaret(node: EventTarget | undefined): node is CaretField {
  const text =
    node instanceof HTMLTextAreaElement ||
    (node instanceof HTMLInputElement && CARET_TYPES.has(node.type));
  if (!text) return false;
  const style = getComputedStyle(node);
  return style.getPropertyValue("caret-shape") === "block" && style.direction === "ltr";
}

/** Where the character after the cursor sits, measured in a hidden copy of the field. */
function locateCaret(target: CaretField, at: number, char: string, taken: number): DOMRect {
  const style = getComputedStyle(target);
  const multiline = target instanceof HTMLTextAreaElement;
  const mirror = document.createElement("div");
  for (const name of CARET_STYLES) mirror.style.setProperty(name, style.getPropertyValue(name));
  Object.assign(mirror.style, {
    position: "fixed",
    top: "0",
    left: "0",
    visibility: "hidden",
    borderStyle: "solid",
    width: multiline ? `${target.offsetWidth}px` : "max-content",
    whiteSpace: multiline ? "pre-wrap" : "pre",
    overflowWrap: multiline ? "break-word" : "normal",
  });
  if (multiline) {
    const gutter = target.offsetWidth - target.clientWidth;
    mirror.style.paddingRight = `${parseFloat(style.paddingRight) + gutter}px`;
  }
  const mark = document.createElement("span");
  mark.textContent = char;
  const rest = target.value.slice(at + taken);
  mirror.append(target.value.slice(0, at), mark, rest);
  document.body.append(mirror);
  const box = mark.getBoundingClientRect();
  mirror.remove();
  const own = target.getBoundingClientRect();
  const top = multiline ? own.top + box.top : own.top + (own.height - box.height) / 2;
  return new DOMRect(
    own.left + box.left - target.scrollLeft,
    top - target.scrollTop,
    box.width,
    box.height,
  );
}

function hideCaret(): void {
  if (caretField && caretTaken) caretField.style.caretColor = caretInline;
  caretTaken = false;
  caretHasKey = false;
  caretLastLeft = NaN;
  caretLastTop = NaN;
  caretBlink?.cancel();
  caretBlink = null;
  if (caretBlock?.isConnected) caretBlock.remove();
}

/** The character the cursor sits on, kept whole when it is an emoji or accented. */
function caretCharacter(value: string, at: number): string {
  if (!caretSegmenter) {
    const ch = value[at] ?? "";
    return ch === "\n" ? "" : ch;
  }
  const [first] = caretSegmenter.segment(value.slice(at, at + 16));
  return !first || first.segment === "\n" ? "" : first.segment;
}

function paintCaret(): void {
  const target = caretField;
  if (!target?.isConnected) return releaseCaret();
  if (caretComposing || target.disabled) return hideCaret();
  const at = target.selectionStart;
  if (at === null || at !== target.selectionEnd || target.value.length > CARET_LIMIT) {
    return hideCaret();
  }
  const own = target.getBoundingClientRect();
  const scaled = Math.abs(own.width - target.offsetWidth) > 1;
  if (scaled || !own.width) return hideCaret();
  if (
    caretHasKey &&
    caretBlock?.isConnected &&
    caretLastValue === target.value &&
    caretLastAt === at &&
    caretLastScrollLeft === target.scrollLeft &&
    caretLastScrollTop === target.scrollTop &&
    caretLastWidth === own.width &&
    caretLastHeight === own.height
  ) {
    moveCaret(own);
    return;
  }

  const found = caretCharacter(target.value, at);
  const char = found || " ";
  const box = locateCaret(target, at, char, found.length);
  const left = Math.min(box.left, own.right - box.width);
  const middle = box.top + box.height / 2;
  if (box.left < own.left - 1 || box.left > own.right + box.width) return hideCaret();
  if (middle < own.top || middle > own.bottom) return hideCaret();

  const style = getComputedStyle(target);
  if (!caretBlock) {
    caretBlock = document.createElement("span");
    caretBlock.setAttribute("aria-hidden", "true");
    caretBlock.setAttribute("data-fp-block-caret", "");
    caretBlock.popover = "manual";
  }
  caretBlock.textContent = char;
  Object.assign(caretBlock.style, {
    position: "fixed",
    inset: "auto",
    margin: "0",
    padding: "0",
    border: "0",
    overflow: "hidden",
    pointerEvents: "none",
    whiteSpace: "pre",
    width: `${box.width}px`,
    height: `${box.height}px`,
    lineHeight: `${box.height}px`,
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    fontVariantNumeric: style.fontVariantNumeric,
    background: style.getPropertyValue("--fp-accent-brand"),
    color: style.getPropertyValue("--fp-ink"),
    colorScheme: style.colorScheme,
  });
  if (!caretBlock.isConnected) {
    document.body.append(caretBlock);
    caretBlock.showPopover?.();
  }
  caretHasKey = true;
  caretLastValue = target.value;
  caretLastAt = at;
  caretLastScrollLeft = target.scrollLeft;
  caretLastScrollTop = target.scrollTop;
  caretLastWidth = own.width;
  caretLastHeight = own.height;
  caretLastLeft = NaN;
  caretLastTop = NaN;
  caretSpot = { x: left - own.left, y: box.top - own.top };
  moveCaret(own);
  if (!caretTaken) caretInline = target.style.caretColor;
  caretTaken = true;
  target.style.caretColor = "transparent";
  caretBlink?.cancel();
  caretBlink = prefersReducedMotion()
    ? null
    : caretBlock.animate(
        [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.5 }],
        { duration: 1000, iterations: Infinity },
      );
}

function moveCaret(own: DOMRect): void {
  if (!caretBlock) return;
  const nextLeft = own.left + caretSpot.x;
  const nextTop = own.top + caretSpot.y;
  if (nextLeft === caretLastLeft && nextTop === caretLastTop) return;
  caretLastLeft = nextLeft;
  caretLastTop = nextTop;
  caretBlock.style.left = `${nextLeft}px`;
  caretBlock.style.top = `${nextTop}px`;
}

/** Runs only while a field has focus, so a layout shift never strands the cursor. */
function watchCaret(): void {
  caretFrame = 0;
  if (document.hidden) return;
  paintCaret();
  if (caretField) caretFrame = requestAnimationFrame(watchCaret);
}

function releaseCaret(): void {
  cancelAnimationFrame(caretFrame);
  caretFrame = 0;
  hideCaret();
  caretField = null;
  caretComposing = false;
}

function installBlockCaret(): void {
  if (caretInstalled || typeof document === "undefined") return;
  caretInstalled = true;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cancelAnimationFrame(caretFrame);
      caretFrame = 0;
    } else if (caretField && !caretFrame) {
      caretFrame = requestAnimationFrame(watchCaret);
    }
  });
  document.addEventListener(
    "focus",
    (event) => {
      const node = event.composedPath()[0];
      if (!takesCaret(node)) return;
      releaseCaret();
      caretField = node;
      caretFrame = requestAnimationFrame(watchCaret);
    },
    true,
  );
  document.addEventListener(
    "blur",
    (event) => {
      if (event.composedPath()[0] === caretField) releaseCaret();
    },
    true,
  );
  document.addEventListener("compositionstart", () => (caretComposing = true), true);
  document.addEventListener("compositionend", () => (caretComposing = false), true);
}

/** Attribute that identifies the component on its host. */
const FP_DATA_COMPONENT = "data-fp-component";
/** Attribute that identifies an internal component part. */
const FP_DATA_PART = "data-fp-part";
/** Attribute that exposes component state to CSS. */
const FP_DATA_STATE = "data-state";
/** Attribute marking a hydrated host. */
const FP_HYDRATED = "hydrated";

/** Elena property name or an explicit rule for reflecting a property to its attribute. */
type ReactiveProperty =
  | string
  | {
      /** Reactive property on the host. */
      name: string;
      /** Whether changes to this property update the host attribute. */
      reflect: boolean;
    };

/** Component identity used to group warnings by custom element. */
type ComponentConstructor = object & {
  /** Custom element name used by define(). */
  readonly tagName?: string;
};

const warnedMessages = new WeakMap<ComponentConstructor, Set<string>>();

/** Logs a message at most once for each component class. */
function devWarn(klass: ComponentConstructor, message: string): void {
  let seen = warnedMessages.get(klass);
  if (!seen) {
    seen = new Set();
    warnedMessages.set(klass, seen);
  }
  if (seen.has(message)) return;
  seen.add(message);
  console.warn(`[fp] <${klass.tagName ?? "fp-?"}> ${message}`);
}

function hasSetter(host: object, name: string): boolean {
  let proto = Object.getPrototypeOf(host) as object | null;
  while (proto && proto !== HTMLElement.prototype) {
    const found = Object.getOwnPropertyDescriptor(proto, name);
    if (found) return found.set !== undefined;
    proto = Object.getPrototypeOf(proto) as object | null;
  }
  return false;
}

const reactivePropsCache = new WeakMap<object, Set<string>>();

function reactivePropsOf(ctor: { props?: (string | { name: string })[] }): Set<string> {
  let cached = reactivePropsCache.get(ctor);
  if (!cached) {
    const { props = [] } = ctor;
    cached = new Set(props.map((prop) => (typeof prop === "string" ? prop : prop.name)));
    reactivePropsCache.set(ctor, cached);
  }
  return cached;
}

function takeEarlyProperties(host: object): [string, unknown][] | null {
  const keys = Object.keys(host);
  if (keys.length === 0) return null;
  const reactive = reactivePropsOf(host.constructor as { props?: (string | { name: string })[] });
  let early: [string, unknown][] | null = null;
  for (let i = 0; i < keys.length; i++) {
    const name = keys[i]!;
    if (!reactive.has(name) && !hasSetter(host, name)) continue;
    const value = (host as Record<string, unknown>)[name];
    Reflect.deleteProperty(host, name);
    early ??= [];
    early.push([name, value]);
  }
  return early;
}

/** Elena mixin applied to the browser’s native element base. */
const ElenaElement: ReturnType<typeof Elena> = Elena(HTMLElement);

/** Base class for Elena elements that restores properties assigned before upgrade and marks the host with its component name. */
abstract class FpBase extends ElenaElement {
  #early = takeEarlyProperties(this);

  /** Host attributes that trigger attributeChangedCallback. */
  static override get observedAttributes(): string[] {
    const props = (this as { props?: (string | { name: string })[] }).props ?? [];
    return [...props.map((prop) => (typeof prop === "string" ? prop : prop.name)), "text"];
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    if (this.#early) {
      const entries = this.#early;
      this.#early = null;
      for (let i = 0; i < entries.length; i++) {
        const [name, value] = entries[i]!;
        (this as Record<string, unknown>)[name] = value;
      }
    }
    super.connectedCallback();
    const tag = (this.constructor as { tagName?: string }).tagName;
    if (tag && this.getAttribute(FP_DATA_COMPONENT) !== tag) {
      this.setAttribute(FP_DATA_COMPONENT, tag);
    }
  }

  /** Reflects the current component state in data-state. */
  setState(state: string): void {
    if (this.getAttribute(FP_DATA_STATE) !== state) this.setAttribute(FP_DATA_STATE, state);
  }

  /** Warns once per component class when an accessible name is missing. */
  protected warnMissingAccessibleName(): void {
    devWarn(
      this.constructor as unknown as ComponentConstructor,
      "has no accessible name. Give it text, a label, aria-label, or aria-labelledby.",
    );
  }
}

installBlockCaret();

/** Records every DOM change a controller makes so that `dispose()` can undo it. */
interface Scope {
  add(cleanup: () => void): void;
  listen<K extends keyof HTMLElementEventMap>(
    target: EventTarget,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
  ): void;
  style(el: HTMLElement | SVGElement, styles: Record<string, string>): void;
  attribute(el: Element, name: string, value: string | null): void;
  append<T extends Node>(parent: Node, child: T, before?: Node | null): T;
  dispose(): void;
}

function createScope(): Scope {
  const cleanups: (() => void)[] = [];
  const styled = new Map<Element, Set<string>>();
  const attributed = new Map<Element, Set<string>>();

  const firstTouch = (seen: Map<Element, Set<string>>, el: Element, key: string): boolean => {
    const keys = seen.get(el) ?? new Set<string>();
    seen.set(el, keys);
    if (keys.has(key)) return false;
    keys.add(key);
    return true;
  };
  const restoreAttribute = (el: Element, name: string, value: string | null): void => {
    if (value === null) el.removeAttribute(name);
    else el.setAttribute(name, value);
  };

  return {
    add(cleanup) {
      cleanups.push(cleanup);
    },
    listen(target, type, handler) {
      const listener = handler as EventListener;
      target.addEventListener(type, listener);
      cleanups.push(() => target.removeEventListener(type, listener));
    },
    style(el, styles) {
      for (const [property, value] of Object.entries(styles)) {
        if (firstTouch(styled, el, property)) {
          const before = el.style.getPropertyValue(property);
          const hadStyle = el.hasAttribute("style");
          cleanups.push(() => {
            el.style.setProperty(property, before);
            if (!hadStyle && !el.getAttribute("style")) el.removeAttribute("style");
          });
        }
        el.style.setProperty(property, value);
      }
    },
    attribute(el, name, value) {
      if (firstTouch(attributed, el, name)) {
        const before = el.getAttribute(name);
        cleanups.push(() => restoreAttribute(el, name, before));
      }
      restoreAttribute(el, name, value);
    },
    append(parent, child, before = null) {
      parent.insertBefore(child, before);
      cleanups.push(() => child.parentNode?.removeChild(child));
      return child;
    },
    dispose() {
      for (const cleanup of cleanups.splice(0).reverse()) cleanup();
      styled.clear();
      attributed.clear();
    },
  };
}

function addClass(scope: Scope, el: Element, name: string): void {
  if (el.classList.contains(name)) return;
  const hadClass = el.hasAttribute("class");
  el.classList.add(name);
  scope.add(() => {
    el.classList.remove(name);
    if (!hadClass && !el.getAttribute("class")) el.removeAttribute("class");
  });
}

function createStatus(scope: Scope, parent: Element): (text: string) => void {
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  status.style.cssText =
    "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap";
  scope.append(parent, status);
  return (text) => {
    status.textContent = text;
  };
}

function watchWidth(scope: Scope, el: Element, callback: () => void): void {
  let width = el.clientWidth;
  const observer = new ResizeObserver(() => {
    if (el.clientWidth === width) return;
    width = el.clientWidth;
    callback();
  });
  observer.observe(el);
  scope.add(() => observer.disconnect());
}

/** Gives a canvas a CSS size when its layout size would otherwise follow its backing store. */
function ensureCanvasSize(
  scope: Scope,
  canvas: HTMLCanvasElement,
  width: string,
  height: string,
): void {
  const w0 = canvas.clientWidth;
  const h0 = canvas.clientHeight;
  let intrinsicWidth = w0 === canvas.width;
  let intrinsicHeight = h0 === canvas.height;
  if (intrinsicWidth || intrinsicHeight) {
    const nextW = canvas.width === 7 ? 3 : 7;
    const nextH = canvas.height === 3 ? 7 : 3;
    if (intrinsicWidth) canvas.width = nextW;
    if (intrinsicHeight) canvas.height = nextH;
    if (intrinsicWidth) intrinsicWidth = canvas.clientWidth !== w0;
    if (intrinsicHeight) intrinsicHeight = canvas.clientHeight !== h0;
  }
  if (intrinsicWidth) scope.style(canvas, { width });
  if (intrinsicHeight) scope.style(canvas, { height });
}

const POPOVER_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uDpr, uTime, uLeft, uTop;
uniform vec3 uInk, uRim;
uniform vec4 uP, uBtn, uPan;
uniform float uClose;
uniform float uCorner;
uniform float uFall;
out vec4 frag;
#define PI 3.14159265
#define LEG 4.4
vec2 point() { return vec2(gl_FragCoord.x - uLeft, uTop - gl_FragCoord.y) / uDpr; }
float smin(float a, float b, float k) {
  float h = clamp(.5 + .5 * (b - a) / max(k, .001), 0., 1.);
  return mix(b, a, h) - k * h * (1. - h);
}
float capsule(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 ab = b - a;
  float h = clamp(dot(p - a, ab) / max(dot(ab, ab), .001), 0., 1.);
  return length(p - a - ab * h) - mix(ra, rb, h);
}
float squircle(vec2 p, vec2 c, vec2 half_, float r) {
  r = min(r, min(half_.x, half_.y));
  vec2 q = abs(p - c) - half_ + r;
  vec2 m = max(q, 0.);
  return pow(pow(m.x, 3.) + pow(m.y, 3.), 1. / 3.) + min(max(q.x, q.y), 0.) - r;
}
float fallen(vec2 p) {
  vec2 PAN = uPan.xy, PANH = uPan.zw;
  float o = uP.x;
  if (o < .002) return 1e4;
  float dir = PAN.y >= uBtn.y ? 1. : -1.;
  float R = 9. * smoothstep(0., .18, o);
  float emerge = smoothstep(.04, .38, o);
  float land = PAN.y - dir * max(PANH.y - 10., 0.);
  vec2 at = vec2(uBtn.x, mix(uFall + dir * (4. + R * .5), land, emerge));
  float spread = smoothstep(.18, .90, o);
  float squash = exp(-pow((o - .32) / .10, 2.));
  float live = smoothstep(.90, 1., o) * smoothstep(0., .3, uP.z);
  float cycle = fract(max(uP.z, 0.) / (2. * LEG));
  float u = fract(cycle * 2.);
  bool toPanel = cycle >= .5;
  float move = clamp((u - .22) / .56, 0., 1.);
  float swallow = live * (toPanel ? exp(-pow((u - .82) / .08, 2.)) : 0.);
  vec2 targetHalf = PANH + vec2(1.8, 1.4) * swallow;
  vec2 half_ = mix(vec2(R), targetHalf, spread) * vec2(1. + .045 * squash, 1. - .035 * squash);
  vec2 centre = mix(at, PAN, spread);
  vec2 rel = p - centre;
  float ba = atan(rel.y, rel.x);
  float wobPx = (1.6 * cos(2. * ba + uTime * 3.4 + o * 4.5) + .8 * sin(3. * ba - uTime * 2.2 + 1.)) * smoothstep(0., .14, o) * (1. - smoothstep(.42, .76, o));
  float bead = (length(rel / half_) - 1.) * min(half_.x, half_.y) - wobPx;
  float card = squircle(p, centre, half_, mix(min(half_.x, half_.y), uCorner, smoothstep(.30, .92, o))) - wobPx * .45;
  float body_ = mix(bead, card, smoothstep(.24, .64, o));
  if (live <= 0. || move <= 0. || move >= 1.) return body_;
  float x = 2. * move - 1.;
  float go = mix(move, .5 + .5 * sign(x) * pow(abs(x), 1.5), .65);
  if (toPanel) go = 1. - go;
  float speed = .3 + .7 * abs(x);
  float edge = PAN.y - dir * max(PANH.y - 4., 0.);
  vec2 bAt = vec2(uBtn.x + .6 * sin(go * 2. * PI), mix(edge, uFall - dir * 6., go));
  float br = 4.8 * live * smoothstep(0., .12, move) * (1. - smoothstep(.92, 1., move));
  if (br < .2) return body_;
  vec2 q = p - bAt;
  q *= vec2(1. + .12 * speed, 1. - .14 * speed);
  float a = atan(q.y, q.x);
  float wob = .09 * sin(uTime * 5.2) * cos(2. * a) + .05 * sin(uTime * 8.1 + 1.) * cos(3. * (a - uTime));
  float blob = length(q) - br * (1. + wob);
  float pastEdge = (uFall - p.y) * dir;
  blob = max(blob, pastEdge);
  return smin(body_, blob, 4.5);
}
float shape(vec2 p) {
  if (uFall > 0.) return fallen(p);
  vec2 BTN = uBtn.xy, PAN = uPan.xy, PANH = uPan.zw;
  float bw = uBtn.z, bh = uBtn.w;
  float o = uP.x;
  float cycle = fract(max(uP.z, 0.) / (2. * LEG));
  float u = uP.y > .5 ? .5 : fract(cycle * 2.);
  bool down = uP.y < .5 && cycle >= .5;
  float live = smoothstep(.9, 1., o) * max(smoothstep(0., .3, uP.z), uP.y);

  float gulp = live * exp(-pow((cycle - .5) / .045, 2.));
  float swallow = live * exp(-pow((fract(cycle + .5) - .5) / .045, 2.));
  float button = capsule(p, BTN - vec2(max(bw - bh, 0.), 0.), BTN + vec2(max(bw - bh, 0.), 0.), bh + 1.6 * gulp, bh + 1.6 * gulp);
  if (o < .002) return button;

  float speed_ = min(abs(uP.w), 2.5);
  float spread = smoothstep(.14, .90, o);
  vec2 half_ = mix(vec2(14., 14.), PANH, spread) * vec2(1. - .016 * speed_, 1. + .02 * speed_);
  vec2 centre = mix(BTN + normalize(PAN - BTN + vec2(0., .001)) * 8., PAN, o);
  float corner = mix(min(half_.x, half_.y), uCorner, smoothstep(.30, .92, o));
  vec2 rel = p - centre;
  float ba = atan(rel.y, rel.x);
  float wobPx = (1.4 * cos(2. * ba + uTime * 3.4 + o * 4.5) + .7 * sin(3. * ba - uTime * 2.2)) * smoothstep(0., .14, o) * (1. - smoothstep(.42, .76, o));
  float panel = squircle(p, centre, half_ + vec2(0., 1.4 * swallow), corner) - wobPx;
  float top = centre.y - half_.y;
  float neck = 28. * smoothstep(0., .14, o) * (1. - smoothstep(.30, .70, o));
  float round_ = uClose * (1. - smoothstep(.55, .97, o));
  if (round_ > 0.) {
    vec2 small = half_ * mix(1., smoothstep(0., .3, o), round_);
    float wave = (3.2 * cos(2. * ba + uTime * 5.) + 2. * sin(3. * ba - uTime * 4. + o * 6.)) * smoothstep(.05, .3, o);
    float blobby = (length(rel / small) - 1.) * min(small.x, small.y) - wave;
    panel = mix(panel, blobby, round_);
    neck *= 1. + round_;
  }
  float body_ = smin(button, panel, neck);
  if (live <= 0.) return body_;

  float x = 2. * u - 1.;
  float go = mix(u, .5 + .5 * sign(x) * pow(abs(x), 1.7), .75);
  if (down) go = 1. - go;
  float speed = .25 + .75 * abs(x);
  vec2 at = vec2(BTN.x + 3. * sin(go * 2. * PI), mix(top + 11., BTN.y + 9., go));
  float r = 9.5 * live * smoothstep(0., .14, u) * (1. - smoothstep(.86, 1., u));
  if (r < .2) return body_;
  vec2 q = p - at;
  q *= vec2(1. + .12 * speed, 1. - .14 * speed);
  float a = atan(q.y, q.x);
  float wob = .09 * sin(uTime * 5.2) * cos(2. * a) + .05 * sin(uTime * 8.1 + 1.) * cos(3. * (a - uTime));
  float blob = length(q) - r * (1. + wob);
  return smin(body_, blob, 11.);
}
void main() {
  vec2 p = point();
  vec4 c = vec4(0.);
  float d = shape(p);
  float px = clamp(fwidth(d), .2 / uDpr, 1.5 / uDpr);
  float body_ = clamp(.5 - d / px, 0., 1.), above = clamp(.5 - shape(p - vec2(0., 1.5)) / px, 0., 1.);
  c = vec4(uInk * body_, body_);
  float light = body_ * (1. - above) * .85;
  c = vec4(uRim * light, light) + c * (1. - light);
  frag = c;
}`;

const CHILD_STAGES: [from: number, to: number][] = [
  [0.8, 0.94],
  [0.84, 0.96],
  [0.88, 0.98],
];
const MARGIN = 24;

/** Supported drop popover variant values. */
type DropPopoverVariant = "bud" | "fall";

/** Configuration for drop popover. */
interface DropPopoverOptions {
  /** `bud` pours out of the trigger's body; `fall` gathers a drop under a word or icon. */
  variant?: DropPopoverVariant;
  /** Panel corner radius in CSS px. */
  corner?: number;
  /** Initial visibility of the panel. */
  open?: boolean;
  /** A drop that travels between trigger and panel while open. `bud` only. */
  loop?: boolean;
  /** Spring speed. Below 1 lets a large panel read as liquid. */
  pace?: number;
  /** The shape rounds into a wobbling blob as it draws back. `bud` only. */
  blobExit?: boolean;
  /** Positioned ancestor the liquid is drawn in; defaults to the panel's offset parent. */
  container?: HTMLElement;
  /** Set false to drive `open()` and `close()` yourself. */
  wire?: boolean;
  /**
   * Set true when the panel only describes the trigger, as a tooltip does.
   * The trigger is then left alone: no `aria-expanded`, class or styles.
   */
  describing?: boolean;
  /** Called when the panel changes between open and closed. */
  onToggle?: (open: boolean) => void;
}

/** Controls and live state for the drop popover. */
interface DropPopoverHandle {
  /** Starts the panel opening transition. */
  open(): void;
  /** Closes the animated panel. */
  close(): void;
  /** Switches between the open and closed states. */
  toggle(): void;
  /** Recalculates the panel position relative to its trigger. */
  place(): void;
  /** Stops pending work and releases resources. */
  dispose(): void;
  /** Whether the panel is currently open. */
  readonly isOpen: boolean;
  /** Rendering path selected for this device. */
  readonly mode: "webgl" | "static";
}

interface PopoverRenderer {
  mode: "webgl" | "static";
  place(): void;
  wake(): void;
  dispose(): void;
}

interface PopoverShared {
  trigger: HTMLElement;
  panel: HTMLElement;
  container: HTMLElement;
  variant: DropPopoverVariant;
  corner: number;
  loop: boolean;
  pace: number;
  blobExit: boolean;
  describing: boolean;
  isOpen(): boolean;
}

function mountStaticPopover(shared: PopoverShared): PopoverRenderer {
  const scope = createScope();
  const { panel, trigger, variant, corner } = shared;
  const ink = {
    background: "var(--fp-ink)",
    color: "var(--fp-ink-text-strong)",
    "box-shadow": "var(--fp-top-light)",
  };
  scope.style(panel, {
    ...ink,
    "border-radius": `${corner}px`,
    "corner-shape": "var(--fp-corner-shape)",
  });
  if (variant === "bud") {
    scope.style(trigger, { ...ink, border: "0", "border-radius": "var(--fp-radius-pill)" });
  }
  const sync = (): void => {
    panel.style.visibility = shared.isOpen() ? "visible" : "hidden";
  };
  scope.style(panel, { visibility: "hidden" });
  sync();
  return { mode: "static", place: sync, wake: sync, dispose: scope.dispose };
}

function mountLiquidPopover(shared: PopoverShared, surface: SharedSurface): PopoverRenderer {
  const scope = createScope();
  const { trigger, panel, container, variant, corner } = shared;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  scope.add(() => surface.release());
  scope.append(container, canvas, container.firstChild);
  const ctx = canvas.getContext("2d");
  const state = spring(0);
  let time = 0;
  let loopTime = -0.6;
  let size: [number, number] = [0, 0];
  let button: [number, number, number, number] = [0, 0, -1, -1];
  let pane: [number, number, number, number] = [0, 0, 0, 0];
  let fall = 0;
  let ink: Rgb = [0, 0, 0];
  let rim: Rgb = [0, 0, 0];

  const readColours = (): void => {
    ink = readTokenRgb("--fp-ink", container);
    rim = readTokenRgb("--fp-ink-rim", container);
  };

  if (getComputedStyle(container).position === "static") {
    scope.style(container, { position: "relative" });
  }
  for (const el of shared.describing ? [panel] : [trigger, panel]) {
    if (getComputedStyle(el).position === "static") scope.style(el, { position: "relative" });
    scope.style(el, { "z-index": "2" });
  }
  scope.style(canvas, {
    position: "absolute",
    "z-index": "1",
    "pointer-events": "none",
    display: "block",
    margin: "0",
  });
  scope.style(panel, { background: "transparent", color: "var(--fp-ink-text-strong)" });
  if (variant === "bud") {
    scope.style(trigger, {
      background: "transparent",
      border: "0",
      color: "var(--fp-ink-text-strong)",
    });
  }
  scope.style(panel, { visibility: "hidden", transform: "none" });
  for (const child of panel.children) {
    if (child instanceof HTMLElement) scope.style(child, { opacity: "0" });
  }

  const place = (): void => {
    panel.style.transform = "none";
    const frame = container.getBoundingClientRect();
    const from = trigger.getBoundingClientRect();
    const to = panel.getBoundingClientRect();
    const left = Math.min(from.left, to.left) - MARGIN;
    const top = Math.min(from.top, to.top) - MARGIN;
    const width = Math.ceil(Math.max(from.right, to.right) + MARGIN - left);
    const height = Math.ceil(Math.max(from.bottom, to.bottom) + MARGIN - top);
    size = [width, height];
    Object.assign(canvas.style, {
      left: `${left - frame.left - container.clientLeft + container.scrollLeft}px`,
      top: `${top - frame.top - container.clientTop + container.scrollTop}px`,
      width: `${width}px`,
      height: `${height}px`,
    });
    const centre = (box: DOMRect): [number, number] => [
      box.left - left + box.width / 2,
      box.top - top + box.height / 2,
    ];
    const [bx, by] = centre(from);
    button = variant === "fall" ? [bx, by, -1, -1] : [bx, by, from.width / 2, from.height / 2];
    pane = [...centre(to), to.width / 2, to.height / 2];
    fall = variant === "fall" ? (pane[1] >= by ? from.bottom - top : from.top - top) : 0;
  };

  const step = (dt: number): void => {
    state.goal = shared.isOpen() ? 1 : 0;
    const w = (variant === "fall" ? 9.6 : 10.2) * shared.pace;
    stepSpring(state, w * w, 2 * 0.86 * w, dt);
    if (shared.isOpen() && state.x > 0.97) loopTime += dt;
    else if (state.x < 0.5) loopTime = -0.6;
  };

  let presentedX = Number.NaN;

  const present = (force = false): void => {
    if (!force && Math.abs(state.x - presentedX) < 0.0005) return;
    presentedX = state.x;
    const dir = pane[1] >= button[1] ? 1 : -1;
    const from = variant === "fall" ? [pane[0], pane[1] - dir * Math.max(pane[3] - 12, 0)] : button;
    const dx = pane[0] - from[0];
    const dy = pane[1] - from[1];
    const far = Math.hypot(dx, dy) || 1;
    const back = ((Math.min(state.x, 1) - 1) * Math.max(0, far - 8)) / far;
    panel.style.transform = `translate(${(back * dx).toFixed(2)}px, ${(back * dy).toFixed(2)}px)`;
    panel.style.visibility = state.x > CHILD_STAGES[0][0] ? "visible" : "hidden";
    const children = panel.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!(child instanceof HTMLElement)) continue;
      const [start, stop] = CHILD_STAGES[Math.min(i, CHILD_STAGES.length - 1)]!;
      child.style.opacity = String(easeUnit(clampRange((state.x - start) / (stop - start), 0, 1)));
    }
  };

  const uSize = surface.loc("uSize");
  const uDpr = surface.loc("uDpr");
  const uTime = surface.loc("uTime");
  const uLeft = surface.loc("uLeft");
  const uTop = surface.loc("uTop");
  const uInk = surface.loc("uInk");
  const uRim = surface.loc("uRim");
  const uBtn = surface.loc("uBtn");
  const uPan = surface.loc("uPan");
  const uCorner = surface.loc("uCorner");
  const uFall = surface.loc("uFall");
  const uP = surface.loc("uP");
  const uClose = surface.loc("uClose");

  const draw = (): void => {
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const [width, height] = size;
    const wide = Math.round(width * dpr);
    const tall = Math.round(height * dpr);
    if (!wide || !tall) return;
    if (canvas.width !== wide || canvas.height !== tall) {
      canvas.width = wide;
      canvas.height = tall;
    }
    if (variant === "fall" && state.x < 0.002) {
      ctx.clearRect(0, 0, wide, tall);
      return;
    }
    const gl = surface.gl;
    const frameTime = time;
    const frameX = state.x;
    const frameV = state.v;
    const frameLoop = shared.loop ? loopTime : -1;
    const frameClose = shared.blobExit && !shared.isOpen() ? 1 : 0;
    surface.render(ctx, wide, tall, (top, left) => {
      gl.uniform2f(uSize, width, height);
      gl.uniform1f(uDpr, dpr);
      gl.uniform1f(uTime, frameTime);
      gl.uniform1f(uLeft, left);
      gl.uniform1f(uTop, top);
      gl.uniform3fv(uInk, ink);
      gl.uniform3fv(uRim, rim);
      gl.uniform4fv(uBtn, button);
      gl.uniform4fv(uPan, pane);
      gl.uniform1f(uCorner, corner);
      gl.uniform1f(uFall, fall);
      gl.uniform4f(uP, frameX, 0, frameLoop, frameV);
      gl.uniform1f(uClose, frameClose);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
  };

  const loop = createVisibilityLoop(
    container,
    (dt) => {
      time += dt;
      step(dt);
      const keep = shared.loop && shared.isOpen();
      const settled = Math.abs(state.goal - state.x) < 0.001 && Math.abs(state.v) < 0.01;
      if (settled) {
        state.x = state.goal;
        state.v = 0;
      }
      const resting = !keep && settled;
      present();
      draw();
      return !resting;
    },
    false,
  );
  scope.add(() => loop.dispose());

  const relayout = (): void => {
    place();
    present(true);
    draw();
  };
  readColours();
  place();
  draw();
  watchWidth(scope, container, relayout);
  scope.add(
    watchTheme(() => {
      readColours();
      draw();
    }),
  );

  return {
    mode: "webgl",
    place: relayout,
    wake() {
      place();
      loop.wake();
    },
    dispose: scope.dispose,
  };
}

/**
 * A panel that leaves its trigger as a drop. Without WebGL2, or under reduced motion, it is a static
 * ink panel that shows and hides.
 */
function mountDropPopover(
  trigger: HTMLElement,
  panel: HTMLElement,
  options: DropPopoverOptions = {},
): DropPopoverHandle {
  const scope = createScope();
  const container =
    options.container ?? (panel.offsetParent as HTMLElement | null) ?? panel.parentElement;
  if (!container) throw new Error("[fp] mountDropPopover needs a panel inside a container");
  let open = false;
  let renderer: PopoverRenderer | null = null;

  const shared: PopoverShared = {
    trigger,
    panel,
    container,
    variant: options.variant ?? "bud",
    corner: options.corner ?? 28,
    loop: options.loop ?? false,
    pace: options.pace ?? 1,
    blobExit: options.blobExit ?? false,
    describing: options.describing ?? false,
    isOpen: () => open,
  };

  scope.attribute(trigger, "data-fp-motion", "drop-popover");
  if (!shared.describing) {
    scope.attribute(trigger, "aria-expanded", "false");
    addClass(scope, trigger, "fp-focus-ring");
  }

  const build = (): PopoverRenderer => {
    if (prefersReducedMotion()) return mountStaticPopover(shared);
    const surface = acquireSharedSurface(POPOVER_FRAGMENT);
    return surface ? mountLiquidPopover(shared, surface) : mountStaticPopover(shared);
  };
  const set = (next: boolean): void => {
    if (next === open) return;
    open = next;
    if (!shared.describing) trigger.setAttribute("aria-expanded", String(open));
    renderer?.wake();
    options.onToggle?.(open);
  };

  renderer = build();
  if (options.wire ?? true) {
    scope.listen(trigger, "click", () => set(!open));
    const escape = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || !open) return;
      set(false);
      trigger.focus();
    };
    scope.listen(trigger, "keydown", escape);
    scope.listen(panel, "keydown", escape);
    scope.listen(document, "pointerdown", (e) => {
      if (!open) return;
      const target = e.target as Node;
      if (!trigger.contains(target) && !panel.contains(target)) set(false);
    });
  }
  scope.add(
    watchReducedMotion(() => {
      renderer?.dispose();
      renderer = build();
      renderer.wake();
    }),
  );
  if (options.open) set(true);

  return {
    open: () => set(true),
    close: () => set(false),
    toggle: () => set(!open),
    place: () => renderer?.place(),
    dispose() {
      renderer?.dispose();
      renderer = null;
      open = false;
      scope.dispose();
    },
    get isOpen() {
      return open;
    },
    get mode() {
      return renderer?.mode ?? "static";
    },
  };
}

const GLSL_COMMON = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uScale;
uniform vec2 uOrigin;
uniform float uTime;
uniform vec3 uInk, uInkText, uStrong, uShine, uRim, uLimeA, uLimeB, uOnLime, uSuccess, uOutline, uOutlineText, uPage;
out vec4 frag;

vec2 point() { return vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uScale + uOrigin; }
float cover(float d) { return clamp(.5 - d * uScale, 0., 1.); }
void over(inout vec4 base, vec3 rgb, float a) { base = vec4(rgb * a, a) + base * (1. - a); }
float capsule(vec2 p, float x0, float x1, float cy, float r) {
  float a = x0 + r, b = max(x1 - r, a);
  return length(vec2(p.x - clamp(p.x, a, b), p.y - cy)) - r;
}
float smax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / k;
  return max(a, b) + h * h * k * .25;
}
float wobble(float x, float x0, float x1, float a, float b) {
  float u = clamp((x - (x0 + x1) * .5) / max((x1 - x0) * .5, 1.), -1., 1.);
  return a * cos(3.14159 * u) + b * sin(3.14159 * u);
}
float tongue(float x, float base, float len, float r, float pull, float dir) {
  float u = (x - base) * dir / max(len, 1.);
  if (u <= 0.) return r;
  if (u >= 1.) return -(u - 1.) * len;
  float round_ = sqrt(1. - u * u);
  float tip = clamp((u - .76) / .24, 0., 1.);
  float drawn = mix(1., .36, smoothstep(0., .8, u)) * sqrt(1. - tip * tip);
  return r * mix(round_, drawn, pull);
}
float bridge(vec2 p, float a, float b, float cy, float r, float q, float wave, float notch, float drop) {
  float gap = max(b - a, 1.);
  float pull = smoothstep(0., .16, q);
  float lenA = mix(r, gap * .66, smoothstep(0., .5, q));
  float lenB = mix(0., gap * .62, smoothstep(.04, .5, q));
  float hA = tongue(p.x, a, lenA, r, pull, 1.);
  float rB = r * drop * smoothstep(0., .14, q);
  float hB = tongue(p.x, b, max(lenB, 1.), rB, smoothstep(0., .2, q), -1.);
  if (p.x > b) hB = sqrt(max(rB * rB - (p.x - b) * (p.x - b), 0.));
  float h = smax(hA, hB, 14. + 24. * smoothstep(.22, .42, q));
  float u = clamp((p.x - a) / gap, 0., 1.);
  float waist = r * mix(.12, .9, smoothstep(.3, .8, q));
  float hour = r - (r - waist) * pow(sin(3.14159 * u), 2.);
  if (p.x > b) hour = sqrt(max(r * r - (p.x - b) * (p.x - b), 0.));
  h = mix(h, hour, smoothstep(.26, .4, q));
  float settled = r - notch * sin(3.14159 * clamp((p.x - a) / gap, 0., 1.));
  if (p.x > b) settled = sqrt(max(r * r - (p.x - b) * (p.x - b), 0.));
  h = mix(h, settled, smoothstep(.55, 1., q));
  h = min(h, r);
  return (abs(p.y - cy) - h - wave * smoothstep(0., 12., h) + 1.5 * (1. - smoothstep(0., 2., h))) * .82;
}
`;

const GLSL_NOTE = `
uniform vec3 uNoteState;
uniform float uNoteHalf;
uniform float uDrop;
uniform float uSplit;
uniform vec2 uNoteAt;

float squircleBox(vec2 p, vec2 half_, float r) {
  vec2 q = abs(p) - half_ + r, m = max(q, 0.);
  return pow(pow(m.x, 4.) + pow(m.y, 4.), .25) + min(max(q.x, q.y), 0.) - r;
}
float noteMelt(float a, float b, float k) { return -smax(-a, -b, k); }
vec2 noteHalfSize(float grow) { return vec2(mix(9., uNoteHalf, grow) + uNoteState.z, mix(9., 22.5, grow) - uNoteState.z * .5); }
float noteCentre() { return mix(24., -50., uNoteState.x); }
vec2 noteDrop() { return vec2(0., mix(noteCentre() + noteHalfSize(1.).y - 2., 14., uDrop)); }

float noteShape(vec2 p) {
  float rise = uNoteState.x, grow = smoothstep(.50, .92, rise), ny = noteCentre();
  vec2 half_ = noteHalfSize(grow);
  float squash = exp(-pow((rise - .50) / .065, 2.));
  half_ *= vec2(1. + .16 * squash, 1. - .12 * squash);
  float d = squircleBox(p - vec2(0., ny), half_, mix(half_.y, 20., grow));
  float top = ny + half_.y;
  float waist = mix(9., -2., smoothstep(.16, .34, rise));
  float ends = mix(14., 0., smoothstep(.24, .36, rise));
  float u = clamp((p.y - top) / max(10. - top, 1.), 0., 1.);
  float neck = max(abs(p.x) - mix(waist, ends, pow(abs(u * 2. - 1.), 2.2)), max(top - 4. - p.y, p.y - 16.));
  if (top < 10. && ends > .5) d = noteMelt(d, neck, 3.5);
  if (uDrop > 0. && uDrop < 1.) {
    vec2 o = p - noteDrop();
    float a = atan(o.y, o.x);
    float drop = length(o) - 5.5 * (1. + .1 * cos(2. * a + uTime * 2.4) + .06 * cos(3. * a - uTime * 1.9));
    drop = max(drop, p.y - 10.);
    d = noteMelt(d, drop, 3.8);
  }
  return d;
}
void drawNote(inout vec4 c, vec2 p, float words) {
  if (uNoteState.x <= .001) return;
  vec2 q = p - uNoteAt;
  float d = noteShape(q);
  over(c, uInk, cover(d));
  over(c, uRim, cover(d) * (1. - cover(noteShape(q - vec2(0., 1.9)))) * .85);
  over(c, p.x < uSplit ? uSuccess : uStrong, words * uNoteState.y * cover(d));
}
float noteLinked(float x) {
  return smoothstep(.12, .3, uNoteState.x) * (1. - smoothstep(.86, .96, uNoteState.x)) * (1. - smoothstep(20., 40., abs(x - uNoteAt.x)));
}
`;

const GLSL_TOP_LIGHT = `
float topLight(float here, float above) { return cover(here) * (1. - cover(above)); }
`;

interface NoteState {
  rise: number;
  words: number;
  drop: number;
}

interface NoteAnchor {
  x: number;
  top: number;
  half: number;
  split: number;
}

/** Phosphor Icons regular, @phosphor-icons/core 2.1.1, MIT. 256px grid. */
const ICON_PATHS = {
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

function paintIcon(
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
function readPalette(el: Element): Record<string, Rgb> {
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

function noteFrames(frame: number): NoteState {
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

function paintNote(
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

function setNoteUniforms(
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

const BIRTH = {
  tau: 0.17,
  swallow: 0.65,
  take: 0.42,
  seed: 0.8,
  growth: 2,
  overshoot: 0.12,
  blend: 70,
  blendFall: 0.95,
  textFrom: 0.6,
};
const FIELD = { x: 12, y: 84, w: 350, h: 60 };
const GAP = 18;
const CORNER = 20;
const SEND_FRAMES = 126;

/** Outline of the action attached to the input. */
type LiquidActionShape = "squircle" | "circle" | "solid" | "large";

/** How the completion animation fills the field. */
type LiquidFill = "pour" | "bloom" | "rise" | "none";

interface Action {
  w: number;
  h: number;
  word: boolean;
  round: boolean;
  solid: boolean;
}

const ACTIONS: Record<LiquidActionShape, Action> = {
  squircle: { w: 124, h: 60, word: true, round: false, solid: false },
  circle: { w: 60, h: 60, word: false, round: true, solid: false },
  solid: { w: 60, h: 60, word: false, round: true, solid: true },
  large: { w: 76, h: 76, word: true, round: true, solid: false },
};

const inputFragment = (FIELD: { x: number; y: number; w: number; h: number }) =>
  GLSL_COMMON +
  GLSL_TOP_LIGHT +
  GLSL_NOTE +
  `
uniform sampler2D uMask;
uniform vec4 uBud;
uniform vec4 uState;
uniform vec4 uWob;
uniform vec3 uSend;
uniform vec2 uFill;

#define CY ${FIELD.y + FIELD.h / 2}.
#define EDGE ${FIELD.x + FIELD.w}.

float squircle(vec2 p, vec2 centre, vec2 half_, float r) {
  vec2 q = abs(p - centre) - half_ + r, m = max(q, 0.);
  return pow(pow(m.x, 2.5) + pow(m.y, 2.5), .4) + min(max(q.x, q.y), 0.) - r;
}
float melt(float a, float b, float k) {
  float h = clamp(.5 + .5 * (b - a) / max(k, .01), 0., 1.);
  return mix(b, a, h) - k * h * (1. - h);
}
vec2 splitDrop() { return vec2(mix(EDGE + ${GAP - 4}., EDGE - 8., uState.y), CY + 8. * sin(3.14159 * uState.y)); }
float budShape(vec2 p, float inset) {
  vec2 half_ = max(uBud.yz - inset, 0.);
  if (uState.w > .5) return length(p - vec2(uBud.x, CY)) - half_.y;
  return squircle(p, vec2(uBud.x, CY), half_, min(${CORNER}. - inset, min(half_.x, half_.y)));
}
float shape(vec2 p) {
  float whole = wobble(p.x, ${FIELD.x}., uBud.x + uBud.y, uWob.z, 0.) * .35;
  float d = squircle(p, vec2(${FIELD.x + FIELD.w / 2}., CY), vec2(${FIELD.w / 2}., ${FIELD.h / 2}.), ${CORNER}.)
    - mix(wobble(p.x, ${FIELD.x}., EDGE, uWob.z, 0.) * .35, whole, uSend.x);
  if (uState.z > .5) {
    float own = wobble(p.x, uBud.x - uBud.y, uBud.x + uBud.y, uWob.x, uWob.y) * .5;
    d = melt(d, budShape(p, 0.) - mix(own, whole, uSend.x), uBud.w);
    float high = ${FIELD.h / 2}. * uSend.x;
    if (high > .5 && uBud.x > EDGE) {
      vec2 span = vec2(EDGE - ${CORNER * 2 + 6}., uBud.x);
      float r = min(${CORNER}., high) * (1. - uState.w);
      d = melt(d, squircle(p, vec2((span.x + span.y) * .5, CY), vec2((span.y - span.x) * .5, high), r) - whole, 24. * (1. - uSend.x));
    }
  }
  if (uState.y > 0. && uState.y < 1.) {
    vec2 o = p - splitDrop();
    float a = atan(o.y, o.x);
    d = melt(d, length(o) - 5. * (1. + .12 * cos(2. * a + uTime * 2.1) + .08 * cos(3. * a - uTime * 1.7)), 5.);
  }
  return d;
}

void main() {
  vec2 p = point();
  vec3 mask = texture(uMask, gl_FragCoord.xy / uSize * vec2(1., -1.) + vec2(0., 1.)).rgb;
  vec4 c = vec4(0.);
  drawNote(c, p, mask.b);
  float d = shape(p);
  float halo = smoothstep(.1, .35, uState.y) * (1. - smoothstep(.65, .95, uState.y));
  over(c, uInk, cover(length(p - splitDrop()) - 9.) * halo * .3);
  over(c, uInk, cover(d));
  over(c, uRim, topLight(d, shape(p - vec2(0., 2.2))) * .8 * (1. - noteLinked(p.x)));

  float wet = 1e3;
  if (uState.z > .5 && uState.x > .001) {
    float inset = uWob.w, halfW = max(uBud.y - inset, 0.);
    float knob = budShape(p, inset) - wobble(p.x, uBud.x - halfW, uBud.x + halfW, uWob.x, uWob.y) * .35;
    wet = max(knob, length(p - vec2(uBud.x - halfW, CY)) - uState.x * (2. * halfW + 14.));
  }
  if (uSend.y < uSend.z) {
    float lean = 26. * pow(clamp(abs(p.y - CY) / 30., 0., 1.), 2.);
    wet = min(wet, max(d + 6., uSend.y + lean - p.x));
  }
  if (uFill.x > 1.5 && uFill.y > .001) {
    float front;
    if (uFill.x < 2.5) {
      vec2 o = p - vec2(${FIELD.x + FIELD.w / 2}., CY);
      front = length(o) - uFill.y * ${FIELD.w / 2 + 30}. * (1. + .03 * sin(3. * atan(o.y, o.x + .001) + uTime * 2.));
    } else {
      front = mix(CY + 30., CY - 30., uFill.y) + 6. * sin(p.x * .035 + uTime * 2.6) * sin(3.14159 * uFill.y) - p.y;
    }
    wet = min(wet, max(d + 6., front));
  }
  over(c, uLimeA, cover(wet));
  over(c, uOnLime, (mask.r + mask.g) * cover(wet));
  frag = c;
}`;

/** Configuration for liquid input group. */
interface LiquidInputGroupOptions {
  /** Shape of the action control. */
  shape?: LiquidActionShape;
  /** How the field floods after the action is swallowed; `none` floods the joined bar instead. */
  fill?: LiquidFill;
  /** Word on the action, for the `squircle` and `large` shapes. */
  label?: string;
  /** Confirmation text shown on completion. */
  done?: string;
  /** Largest permitted drawing scale. */
  maxScale?: number;
  /** Drawn width of the field in design units; narrower fields stay larger in tight rows. */
  fieldWidth?: number;
  /** Playback speed multiplier. */
  tempo?: number;
  /** `send` only reports the value; the owner calls `sent` once its work succeeded. */
  controlled?: boolean;
  /** Fits the visible shapes, not the whole canvas, to the parent; the owner trims the rest. */
  trim?: boolean;
  /** Receives the submitted input value. */
  onSend?: (value: string) => void;
  /** The sent sequence is over, or was cut short. */
  onSettle?: () => void;
}

/** Stage of the input’s send animation. */
type LiquidInputPhase = "hidden" | "born" | "sending";

/** Controls and live state for the liquid input group. */
interface LiquidInputGroupHandle {
  /** Sends the current value; returns false when there is nothing to send. */
  send(): boolean;
  /** Plays the pour and the done note, then clears the field. */
  sent(): void;
  /** Keeps the action out, drops its icon and holds `send` while the owner works. */
  busy(on: boolean): void;
  /** Stops pending work and releases resources. */
  dispose(): void;
  /** Current stage of the input animation. */
  readonly phase: LiquidInputPhase;
  /** 0 while the action is inside the field, 1 once it has fully left it. */
  readonly progress: number;
  /** Rendering path selected for this device. */
  readonly mode: "webgl" | "static";
  /** Empty canvas above and below the field in CSS px, for a caller that lays it out tightly. */
  readonly bleed: [top: number, bottom: number];
}

interface GroupParts {
  root: HTMLElement;
  input: HTMLInputElement;
  button: HTMLButtonElement;
  announce(text: string): void;
  options: Required<Omit<LiquidInputGroupOptions, "onSend" | "onSettle">> &
    Pick<LiquidInputGroupOptions, "onSend" | "onSettle">;
}

interface GroupRenderer {
  mode: "webgl" | "static";
  send(value: string): void;
  busy(on: boolean): void;
  dispose(): void;
  phase(): LiquidInputPhase;
  progress(): number;
  bleed(): [top: number, bottom: number];
}

function sendingChrome(parts: GroupParts): (sending: boolean) => void {
  const { input, button, root } = parts;
  const placeholder = input.getAttribute("placeholder");
  const readOnly = input.readOnly;
  let haloed = false;
  return (sending) => {
    root.toggleAttribute("data-sending", sending);
    input.readOnly = sending || readOnly;
    input.style.caretColor = sending ? "transparent" : "var(--fp-button-accent-from)";
    if (sending) {
      input.removeAttribute("placeholder");
      haloed = input.classList.contains("fp-focus-ring--ink");
      input.classList.remove("fp-focus-ring--ink");
      button.setAttribute("aria-disabled", "true");
    } else {
      if (placeholder !== null) input.setAttribute("placeholder", placeholder);
      if (haloed) input.classList.add("fp-focus-ring--ink");
      haloed = false;
      button.removeAttribute("aria-disabled");
    }
  };
}

function mountStaticGroup(parts: GroupParts): GroupRenderer {
  const scope = createScope();
  const { root, input, button, options } = parts;
  const action = ACTIONS[options.shape];
  const setSending = sendingChrome(parts);
  const color = "var(--fp-button-on-accent)";
  let timer = 0;
  let sending = false;
  let held: ChildNode[] | null = null;
  const unit = options.maxScale;
  addClass(scope, input, "fp-ink-surface");
  scope.style(root, { display: "flex", "align-items": "center", gap: `${GAP * unit}px` });
  scope.style(input, {
    flex: "1",
    "min-width": "0",
    height: `${FIELD.h * unit}px`,
    padding: `0 ${24 * unit}px`,
    border: "0",
    "border-radius": `${CORNER * unit}px`,
    "corner-shape": "var(--fp-corner-shape)",
    "caret-color": "var(--fp-button-accent-from)",
  });
  scope.style(button, {
    flex: "none",
    height: `${action.h * unit}px`,
    "min-width": `${action.w * unit}px`,
    padding: action.word ? "0 16px" : "0",
    border: "0",
    "border-radius": action.round ? "var(--fp-radius-pill)" : `${CORNER * unit}px`,
    background: "var(--fp-button-accent-from)",
    color,
    cursor: "pointer",
  });
  if (!action.word && button.childElementCount === 0 && !button.textContent?.trim()) {
    scope.append(button, document.createTextNode("↑"));
  }
  const finish = (): void => {
    window.clearTimeout(timer);
    if (!sending) return;
    sending = false;
    if (held) button.replaceChildren(...held);
    held = null;
    setSending(false);
    parts.announce("");
    options.onSettle?.();
  };
  scope.add(finish);
  return {
    mode: "static",
    send() {
      sending = true;
      setSending(true);
      held = [...button.childNodes];
      button.replaceChildren(options.done);
      parts.announce(options.done);
      const wait = (SEND_FRAMES / 60 / options.tempo / getMotionSpeed()) * 1000;
      timer = window.setTimeout(finish, wait);
    },
    busy(on) {
      button.style.color = on ? "transparent" : color;
    },
    dispose: scope.dispose,
    phase: () => (sending ? "sending" : "born"),
    progress: () => 1,
    bleed: () => [0, 0],
  };
}

interface Bud {
  x: number;
  w: number;
  h: number;
  reach: number;
}

function mountLiquidGroup(
  parts: GroupParts,
  scope: Scope,
  canvas: HTMLCanvasElement,
  layer: CanvasLayer,
): GroupRenderer {
  const { root, input, button, options } = parts;
  const field = { ...FIELD, w: options.fieldWidth };
  const action = ACTIONS[options.shape];
  const fill = options.fill === "none" ? null : options.fill;
  const mask = createMask();
  const surface = createLiquidBody();
  const edge = createOscillator(1.5, 0.18);
  const note = createOscillator(2.1, 0.15);
  const slot = field.x + field.w + GAP;
  const centre = slot + action.w / 2;
  const end = slot + action.w;
  const middle = (field.x + end) / 2;
  const cy = field.y + field.h / 2;
  const size: [number, number] = [end + 16, field.y + field.h + 20];
  const setSending = sendingChrome(parts);
  const family = getComputedStyle(root).fontFamily || "system-ui, sans-serif";
  let palette = readPalette(root);
  let scale = 1;
  let time = 0;
  let progress = 0;
  let target = 0;
  let pour = 0;
  let drop = 0;
  let waiting = false;
  let hush = 0;
  let joined = true;
  let sentAt: number | null = null;
  let fillAt: number | null = null;
  let jiggled = false;
  let bridge = 0;
  let taken: (Bud & { at: number }) | null = null;

  const away = (): boolean => fill !== null && sentAt !== null;
  const want = (next: boolean): void => {
    const goal = (next || waiting) && !away() ? 1 : 0;
    button.inert = !goal;
    if (goal === target) return;
    target = goal;
    surface.kick(goal ? 2.4 : 1.4, goal ? 1.4 : 0.8);
  };
  const held = (): boolean => root.contains(document.activeElement) || input.value !== "";

  const current = (): Bud => {
    if (taken && away()) {
      const t = clampRange(1 - progress / taken.at, 0, 1);
      const k = easeUnit(Math.min(1, t / 0.8));
      const shrink = 1 - smooth(0.15, 1, t);
      return {
        x: mix(taken.x, field.x + field.w - CORNER - 8, k),
        w: taken.w * shrink,
        h: taken.h * shrink,
        reach: taken.reach * (1 - t) + 22 * Math.sin(Math.PI * Math.min(1, t / 0.6)),
      };
    }
    const travel = easeUnit(progress) * (1 + BIRTH.overshoot * Math.sin(Math.PI * progress));
    const present = smooth(0, 0.18, progress);
    const grow = clampRange(travel, 0, 1) ** BIRTH.growth;
    const start = field.x + field.w - CORNER * 0.7;
    const seed = field.h * BIRTH.seed;
    return {
      x: start + (centre - start) * travel - (1 - present) * 30,
      w: (seed + (action.w - seed) * grow) * present,
      h: (seed + (action.h - seed) * grow) * present,
      reach: BIRTH.blend * (1 - progress) ** BIRTH.blendFall * smooth(0, 0.55, progress),
    };
  };

  const sequence = () => {
    const rest = {
      bridge: 0,
      flood: 0,
      check: 0,
      checkX: fill ? field.x + field.w / 2 : centre,
      words: 1,
      note: { rise: 0, words: 0, drop: 0 },
      frame: -1,
    };
    const startedAt = fill ? fillAt : sentAt;
    if (sentAt === null || startedAt === null) return rest;
    const f = (time - startedAt) * 60;
    const flood = track(
      [
        [fill ? 0 : 6, 0],
        [fill ? 38 : 44, 1, EASE_FLOAT],
        [86, 1],
        [fill ? 126 : 118, 0, EASE_FLOAT],
      ],
      f,
    );
    const check = track(
      [
        [fill ? 14 : 12, 0],
        [30, 1],
        [86, 1],
        [102, 0],
      ],
      f,
    );
    if (fill) return { ...rest, flood, check, note: noteFrames(f), frame: f };
    return {
      bridge: track(
        [
          [0, 0],
          [34, 1, EASE_FLOAT],
          [86, 1],
          [118, 0, EASE_FLOAT],
        ],
        f,
      ),
      flood,
      check,
      checkX: track(
        [
          [0, centre],
          [34, middle, EASE_FLOAT],
          [86, middle],
          [118, centre, EASE_FLOAT],
        ],
        f,
      ),
      words: track(
        [
          [0, 1],
          [12, 0],
          [104, 0],
          [126, 1],
        ],
        f,
      ),
      note: noteFrames(f),
      frame: f,
    };
  };

  const layout = (): void => {
    const room = root.parentElement?.clientWidth || Infinity;
    const drawn = options.trim ? end - field.x : size[0];
    const unit = Math.min(options.maxScale, room / drawn);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    scope.style(root, { width: `${size[0] * unit}px`, height: `${size[1] * unit}px` });
    canvas.width = Math.round(size[0] * unit * dpr);
    canvas.height = Math.round(size[1] * unit * dpr);
    scale = canvas.width / size[0];
    scope.style(input, {
      left: `${field.x * unit}px`,
      top: `${field.y * unit}px`,
      width: `${field.w * unit}px`,
      height: `${field.h * unit}px`,
      "border-radius": `${CORNER * unit}px`,
      "font-size": `${20 * unit}px`,
    });
    scope.style(button, {
      left: `${slot * unit}px`,
      top: `${(cy - action.h / 2) * unit}px`,
      width: `${action.w * unit}px`,
      height: `${action.h * unit}px`,
      "border-radius": action.round ? "50%" : `${CORNER * unit}px`,
    });
  };

  const step = (dt: number): void => {
    const before = progress;
    if (target > progress) {
      progress += (target - progress) * (1 - Math.exp(-dt / BIRTH.tau));
    } else if (target < progress) {
      progress = Math.max(0, progress - dt / (taken && away() ? BIRTH.take : BIRTH.swallow));
    }
    if (Math.abs(target - progress) < 0.002) progress = target;
    const swallowing = away() && fillAt === null;
    if (swallowing && progress <= (taken ? taken.at * 0.35 : 0)) {
      fillAt = time;
      if (!taken) pour = 0;
    }
    if (before > 0 && progress === 0) edge.kick(1.6);
    const pouring = (swallowing && progress > 0) || progress > 0.78;
    pour = clampRange(pour + (pouring ? dt / 0.5 : -dt / 0.5), 0, 1);
    hush = clampRange(hush + (waiting ? dt : -dt) / 0.12, 0, 1);

    const s = sequence();
    if (sentAt !== null) {
      if (s.frame >= 34 && !jiggled) {
        jiggled = true;
        note.kick(5);
        edge.kick(2.2);
        parts.announce(options.done);
      }
      if (s.frame >= SEND_FRAMES) {
        sentAt = null;
        fillAt = null;
        taken = null;
        setSending(false);
        parts.announce("");
        want(held());
        options.onSettle?.();
      }
    }
    const b = current();
    const apart = b.x - b.w / 2 - (field.x + field.w) > b.reach / 2;
    const born = apart && joined && progress > before;
    const split = bridge >= 0.3 && s.bridge < 0.3;
    if (born || split) {
      drop = 0.001;
      surface.kick(3.4, 2.2);
      edge.kick(2.6);
    }
    joined = !apart;
    bridge = s.bridge;
    if (drop > 0) drop = drop + dt / 0.5 >= 1 ? 0 : drop + dt / 0.5;
    if (progress < before) drop = 0;
  };

  const render = (): void => {
    const b = current();
    const s = sequence();
    mask.clear(canvas.width, canvas.height, scale, [0, 0]);
    const ctx = mask.ctx;
    const shown =
      clampRange((progress - BIRTH.textFrom) / (1 - BIRTH.textFrom), 0, 1) ** 2 * s.words;
    if (action.word) {
      ctx.textBaseline = "middle";
      ctx.font = `650 22px ${family}`;
      ctx.fillStyle = channel(1, shown * (1 - hush));
      ctx.fillText(options.label, b.x, cy + 1);
    } else paintIcon(ctx, "up", b.x, cy, 28, 1, shown * (1 - hush));
    if (s.check > 0.001) {
      const y = fill === "rise" ? cy + 14 * (1 - s.flood) : cy;
      paintIcon(ctx, "check", s.checkX, y, 28, 0, s.check);
    }
    const noteX = fill ? field.x + field.w / 2 : middle;
    const at = paintNote(ctx, options.done, noteX, field.y, s.note.rise, family);

    layer.begin(scale, [0, 0], time, palette);
    layer.upload(0, "uMask", mask.canvas);
    setNoteUniforms(layer, at, s.note, note.value());
    const gl = layer.gl;
    gl.uniform4f(layer.loc("uBud"), b.x, b.w / 2, b.h / 2, b.reach);
    gl.uniform4f(layer.loc("uState"), pour, drop, progress > 0.001 ? 1 : 0, action.round ? 1 : 0);
    gl.uniform4f(
      layer.loc("uWob"),
      surface.a.value(),
      surface.b.value(),
      edge.value(),
      action.solid ? 0 : 6,
    );
    let front = end + 12;
    if (!fill) front = mix(end + 12, field.x - 30, s.flood);
    else if (fill === "pour" && s.flood > 0.001) {
      front = mix(field.x + field.w + 12, field.x - 30, s.flood);
    }
    gl.uniform3f(layer.loc("uSend"), s.bridge, front, end);
    gl.uniform2f(layer.loc("uFill"), fill === "bloom" ? 2 : fill === "rise" ? 3 : 0, s.flood);
    layer.draw();
  };

  scope.style(root, { position: "relative", flex: "none" });
  scope.style(canvas, { display: "block", width: "100%", height: "100%" });
  scope.style(input, {
    position: "absolute",
    margin: "0",
    padding: "0 24px",
    border: "0",
    "corner-shape": "var(--fp-corner-shape)",
    background: "transparent",
    color: "var(--fp-ink-text-strong)",
    "caret-color": "var(--fp-button-accent-from)",
    "font-weight": "500",
  });
  scope.style(button, {
    position: "absolute",
    margin: "0",
    padding: "0",
    border: "0",
    "corner-shape": action.round ? "round" : "var(--fp-corner-shape)",
    background: "transparent",
    color: "transparent",
    "font-size": "0",
    cursor: "pointer",
  });

  scope.listen(root, "focusin", () => {
    want(true);
    loop.wake();
  });
  scope.listen(root, "focusout", (e) => {
    if (root.contains(e.relatedTarget as Node | null)) return;
    if (!input.value && sentAt === null) {
      want(false);
      loop.wake();
    }
  });
  scope.listen(input, "input", () => {
    want(true);
    edge.kick(2.4);
    loop.wake();
  });
  scope.listen(button, "pointerdown", (e) => e.preventDefault());
  scope.listen(button, "pointerenter", (e) => {
    if (e.pointerType !== "touch") {
      surface.kick(2.6, 1.6);
      loop.wake();
    }
  });

  const resting = (): boolean => {
    const pouring = progress > 0.78;
    return (
      sentAt === null &&
      fillAt === null &&
      progress === target &&
      drop === 0 &&
      pour === (pouring ? 1 : 0) &&
      hush === (waiting ? 1 : 0) &&
      surface.settled() &&
      edge.settled() &&
      note.settled()
    );
  };

  button.inert = true;
  if (held()) {
    want(true);
    progress = 1;
    pour = 1;
    joined = false;
  }
  layout();
  const loop = createVisibilityLoop(
    root,
    (dt) => {
      const scaled = dt * options.tempo;
      time += scaled;
      surface.step(scaled);
      edge.step(scaled);
      note.step(scaled);
      step(scaled);
      render();
      return !resting();
    },
    false,
  );
  scope.add(() => loop.dispose());
  scope.add(() => {
    if (sentAt === null) return;
    setSending(false);
    options.onSettle?.();
  });
  if (root.parentElement) {
    watchWidth(scope, root.parentElement, () => {
      layout();
      render();
    });
  }
  scope.add(
    watchTheme(() => {
      palette = readPalette(root);
      render();
    }),
  );
  render();
  if (!resting()) loop.wake();

  return {
    mode: "webgl",
    send() {
      if (fill && document.activeElement === button) input.focus({ preventScroll: true });
      taken = fill && action.round && progress > 0 ? { ...current(), at: progress } : null;
      sentAt = time;
      fillAt = null;
      jiggled = false;
      setSending(true);
      surface.kick(3.6, 2);
      edge.kick(3);
      if (fill) want(false);
      loop.wake();
    },
    busy(on) {
      if (on === waiting) return;
      waiting = on;
      want(held());
      loop.wake();
    },
    dispose: scope.dispose,
    phase() {
      if (sentAt !== null) return "sending";
      return target === 1 || progress > 0.001 ? "born" : "hidden";
    },
    progress: () => progress,
    bleed() {
      const unit = root.offsetHeight / size[1];
      return [field.y * unit, (size[1] - field.y - field.h) * unit];
    },
  };
}

/**
 * A field whose action is born from it as a drop, and is swallowed back on send before the accent
 * pours in. `root` holds one input and, optionally, one button. Without WebGL2, or under reduced
 * motion, it is a static field with a visible action.
 */
function mountLiquidInputGroup(
  root: HTMLElement,
  options: LiquidInputGroupOptions = {},
): LiquidInputGroupHandle {
  const scope = createScope();
  const input = root.querySelector("input");
  if (!input) throw new Error("[fp] mountLiquidInputGroup needs an <input> inside the root");
  const existing = root.querySelector("button");
  const button = existing ?? scope.append(root, document.createElement("button"));
  const label = options.label ?? "Send";
  if (!existing) button.setAttribute("aria-label", label);
  scope.attribute(button, "type", "button");
  addClass(scope, input, "fp-focus-ring--ink");
  addClass(scope, input, "fp-ink-placeholder");
  addClass(scope, button, "fp-focus-ring--ink");
  scope.attribute(root, "data-fp-motion", "liquid-input-group");
  const announce = createStatus(scope, root);
  const wasInert = button.inert;
  scope.add(() => {
    button.inert = wasInert;
  });

  const parts: GroupParts = {
    root,
    input,
    button,
    announce,
    options: {
      shape: options.shape ?? "circle",
      fill: options.fill ?? "pour",
      label,
      done: options.done ?? "Sent",
      maxScale: options.maxScale ?? 1,
      fieldWidth: options.fieldWidth ?? FIELD.w,
      tempo: options.tempo ?? 0.55,
      controlled: options.controlled ?? false,
      trim: options.trim ?? false,
      onSend: options.onSend,
      onSettle: options.onSettle,
    },
  };

  let waiting = false;
  const build = (): GroupRenderer => {
    button.inert = false;
    if (prefersReducedMotion()) return mountStaticGroup(parts);
    const own = createScope();
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const layer = createCanvasLayer(
      canvas,
      inputFragment({ ...FIELD, w: parts.options.fieldWidth }),
    );
    if (!layer) return mountStaticGroup(parts);
    own.add(() => layer.dispose());
    own.append(root, canvas, root.firstChild);
    return mountLiquidGroup(parts, own, canvas, layer);
  };
  let renderer: GroupRenderer | null = build();

  const play = (value: string): void => {
    renderer?.send(value);
    input.value = "";
  };
  const busy = (on: boolean): void => {
    waiting = on;
    renderer?.busy(on);
  };
  const send = (): boolean => {
    if (!renderer || waiting || renderer.phase() === "sending") return false;
    const value = input.value;
    if (!value) {
      input.focus();
      return false;
    }
    if (!parts.options.controlled) play(value);
    parts.options.onSend?.(value);
    return true;
  };
  scope.listen(button, "click", send);
  scope.listen(input, "keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing && !e.repeat) send();
  });
  scope.add(
    watchReducedMotion(() => {
      renderer?.dispose();
      renderer = build();
      renderer.busy(waiting);
    }),
  );

  return {
    send,
    sent() {
      if (!renderer || renderer.phase() === "sending") return;
      busy(false);
      play(input.value);
    },
    busy,
    dispose() {
      renderer?.dispose();
      renderer = null;
      scope.dispose();
    },
    get phase() {
      return renderer?.phase() ?? "hidden";
    },
    get progress() {
      return renderer?.progress() ?? 0;
    },
    get mode() {
      return renderer?.mode ?? "static";
    },
    get bleed() {
      return renderer?.bleed() ?? [0, 0];
    },
  };
}

const CHIP_FRAGMENT =
  GLSL_COMMON +
  `
uniform sampler2D uMask;
uniform sampler2D uExtra;
uniform vec4 uBase;
uniform vec4 uChip[3];
uniform vec4 uWave[3];
uniform float uRun;
uniform float uEnd;
uniform float uBeadW;
uniform vec3 uStuck;

#define R 48.
#define CY 60.

float runWave(float x) { return wobble(x, uBase.x, uEnd, uBase.z, uBase.w); }

void main() {
  vec2 p = point();
  vec2 uv = gl_FragCoord.xy / uSize * vec2(1., -1.) + vec2(0., 1.);
  vec3 labels = texture(uMask, uv).rgb;
  vec3 extra = texture(uExtra, uv).rgb;
  vec4 c = vec4(0.);

  float base = capsule(p, uBase.x, uEnd, CY, R) - runWave(p.x);
  over(c, uInk, cover(base));
  float body = base;

  for (int slot = 0; slot < 3; slot++) {
    for (int i = 0; i < 3; i++) {
      if (int(uWave[i].z + .5) != slot) continue;
      vec4 k = uChip[i];
      float q = k.z;
      float wave = mix(wobble(p.x, k.x, k.y, uWave[i].x, uWave[i].y), runWave(p.x), uStuck[i]);
      float shape = capsule(p, k.x, k.y, CY, R) - wave;

      over(c, uPage, cover(shape) * (1. - smoothstep(.9, 1., q)));
      over(c, uOutline, cover(abs(shape + 2.4) - 2.4) * (1. - smoothstep(.8, 1., q)));

      float ink = 1e4;
      if (q > .001) {
        float a = k.w - R, b = k.x + R;
        if (b - a > 1. && uWave[i].w > .001) {
          float neckQ = q * uWave[i].w;
          float neck = bridge(p, a, b, CY, R, min(neckQ * 1.55, 1.), wave * mix(.6, 1., uStuck[i]), 0., .62);
          ink = max(neck, max(a - p.x, length(vec2(max(p.x - b, 0.), p.y - CY)) - R));
        }
        float flood = smoothstep(.24, 1., q);
        if (flood > 0.) {
          float front = mix(k.x - 20., k.y + 4., flood) + 30. * pow(clamp(abs(p.y - CY) / R, 0., 1.), 2.) * (1. - smoothstep(.85, 1., flood));
          ink = -smax(-ink, -max(shape, (p.x - front - wave) * .8), max(16. * (1. - smoothstep(.55, .9, flood)), .01));
        }
        ink = min(ink, mix(1e4, shape, step(.999, q)));
      }
      over(c, uInk, cover(ink));
      body = min(body, ink);

      float label = i == 0 ? labels.r : i == 1 ? labels.g : labels.b;
      vec3 textColor = mix(uOutlineText, uStrong, cover(ink));
      over(c, textColor, label);
    }
  }

  float rim = cover(abs(body + 2.8) - 1.) * smoothstep(CY - 22., CY - 42., p.y) * smoothstep(uBase.x + 8., uBase.x + 60., p.x) * smoothstep(uRun - 8., uRun - 60., p.x);
  over(c, uRim, rim * .7);

  float bead = capsule(p, uBase.x + 14., uBase.x + 14. + uBeadW, CY, R - 14.) - wobble(p.x, uBase.x + 14., uBase.x + 14. + uBeadW, uBase.z * .5, uBase.w * .5);
  float t = clamp((p.x - uBase.x - 14.) / max(uBeadW, 1.) + (p.y - CY) / 160., 0., 1.);
  over(c, mix(uLimeA, uLimeB, t), cover(bead));
  over(c, uOnLime, extra.r);
  over(c, uInkText, extra.g);
  over(c, uInkText, extra.b * .55);

  frag = c;
}`;

/** Filter chip and its contribution to the count. */
interface LiquidChip {
  /** Name identifying this entry. */
  name: string;
  /** How much selecting this chip removes from the total. */
  count: number;
}

/** Configuration for liquid chips. */
interface LiquidChipsOptions {
  /** One to three chips. */
  items: LiquidChip[];
  /** At most 99. */
  total: number;
  /** Unit displayed with the remaining count. */
  unit?: string;
  /** Largest permitted drawing scale. */
  maxScale?: number;
  /** Playback speed multiplier. */
  tempo?: number;
  /** Receives selected chip names and the remaining count. */
  onChange?: (selected: string[], count: number) => void;
}

/** Controls and live state for the liquid chips. */
interface LiquidChipsHandle {
  /** Toggles selection of the chip at the given index. */
  toggle(index: number): void;
  /** Stops pending work and releases resources. */
  dispose(): void;
  /** Names of the selected chips. */
  readonly selected: string[];
  /** Count remaining after selected chips are deducted. */
  readonly count: number;
  /** Rendering path selected for this device. */
  readonly mode: "webgl" | "static";
}

interface ChipParts {
  root: HTMLElement;
  items: LiquidChip[];
  unit: string;
  maxScale: number;
  tempo: number;
  buttons: HTMLButtonElement[];
  picked: number[];
  count(): number;
  toggle(index: number): void;
}

interface ChipRenderer {
  mode: "webgl" | "static";
  changed(index: number, previous: number): void;
  dispose(): void;
}

function mountStaticChips(parts: ChipParts): ChipRenderer {
  const scope = createScope();
  const { root, buttons, unit } = parts;
  scope.style(root, {
    display: "flex",
    "flex-wrap": "wrap",
    "align-items": "center",
    gap: "8px",
  });
  const summary = scope.append(root, document.createElement("span"), buttons[0]);
  summary.setAttribute("aria-hidden", "true");
  summary.style.cssText =
    "padding:8px 16px;border-radius:var(--fp-radius-pill);background:var(--fp-ink);color:var(--fp-ink-text);box-shadow:var(--fp-top-light)";
  for (const button of buttons) {
    scope.style(button, {
      padding: "8px 16px",
      border: "1px solid light-dark(var(--fp-ink), var(--fp-ink-text))",
      "border-radius": "var(--fp-radius-pill)",
      cursor: "pointer",
    });
  }
  const paint = (): void => {
    summary.textContent = `${parts.count()} ${unit}`;
    buttons.forEach((button, index) => {
      const on = parts.picked.includes(index);
      button.style.background = on ? "var(--fp-ink)" : "var(--fp-orbit-0)";
      button.style.color = on ? "var(--fp-ink-text-strong)" : "var(--fp-text-default)";
      button.style.boxShadow = on ? "var(--fp-top-light)" : "";
    });
  };
  scope.add(() => {
    for (const button of buttons) {
      for (const property of ["background", "color", "box-shadow"]) {
        button.style.removeProperty(property);
      }
    }
  });
  paint();
  return { mode: "static", changed: paint, dispose: scope.dispose };
}

function mountLiquidChipCanvas(
  parts: ChipParts,
  scope: Scope,
  canvas: HTMLCanvasElement,
  layer: CanvasLayer,
): ChipRenderer {
  const { root, items, unit, buttons, picked } = parts;
  const R = 48;
  const CY = 60;
  const GAP_X = 34;
  const OVERLAP = 30;
  const PAD = 46;
  const family = getComputedStyle(root).fontFamily || "system-ui, sans-serif";
  const font = `500 36px ${family}`;
  const mask = createMask();
  const extra = createMask();
  const chips = items.map((item, index) => ({
    name: item.name,
    index,
    q: picked.includes(index) ? 1 : 0,
    x: 0,
    v: 0,
    width: 0,
    body: createLiquidBody(),
    button: buttons[index],
  }));
  type Chip = (typeof chips)[number];
  const baseBody = createLiquidBody();
  const origin: [number, number] = [-24, -4];
  let baseWidth = 0;
  let size: [number, number] = [1, 128];
  let unitScale = 1;
  let scale = 1;
  let shift: number | null = null;
  let time = 0;
  let count = { from: parts.count(), to: parts.count(), at: -10 };
  let palette = readPalette(root);
  const chipData = new Float32Array(12);
  const waveData = new Float32Array(12);
  const stuckBuf = new Float32Array(3);
  const lastBox = chips.map(() => "");

  const on = (chip: Chip): boolean => picked.includes(chip.index);
  const layout = (): void => {
    const ctx = mask.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = font;
    for (const chip of chips) chip.width = ctx.measureText(chip.name).width + PAD * 2;
    baseWidth = 14 + 104 + 22 + ctx.measureText(unit).width + 40;
    size = [Math.ceil(baseWidth + chips.reduce((s, c) => s + c.width + GAP_X, 0) + 48), 128];
    const room = root.parentElement?.clientWidth || Infinity;
    unitScale = Math.min(parts.maxScale, room / size[0]);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    scope.style(root, { width: `${size[0] * unitScale}px`, height: `${size[1] * unitScale}px` });
    canvas.width = Math.round(size[0] * unitScale * dpr);
    canvas.height = Math.round(size[1] * unitScale * dpr);
    scale = canvas.width / size[0];
    shift = null;
  };

  const value = (): number =>
    mix(count.from, count.to, EASE_IN_OUT(clampRange((time - count.at) / 0.62, 0, 1)));
  const pickedChips = (): Chip[] => picked.map((index) => chips[index]);
  const targets = () => {
    let x = baseWidth;
    const out = new Map<Chip, number>();
    for (const chip of [...pickedChips(), ...chips.filter((c) => !on(c))]) {
      x += on(chip) ? -OVERLAP : GAP_X;
      out.set(chip, x);
      x += chip.width;
    }
    return { out, offset: (size[0] - 48 - x) / 2 };
  };
  const goalOf = (goals: Map<Chip, number>, chip: Chip): number => goals.get(chip) ?? 0;

  const step = (dt: number): void => {
    const goal = targets();
    if (shift === null) {
      shift = goal.offset;
      for (const chip of chips) {
        chip.x = goalOf(goal.out, chip);
        chip.q = on(chip) ? 1 : 0;
        chip.v = 0;
      }
      return;
    }
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      shift += (goal.offset - shift) * Math.min(1, h * 14);
      for (const chip of chips) {
        chip.v += ((goalOf(goal.out, chip) - chip.x) * 190 - chip.v * 24) * h;
        chip.x += chip.v * h;
      }
    }
    for (const chip of chips) {
      const near = Math.abs(goalOf(goal.out, chip) - chip.x) < 80;
      if (on(chip) && near) chip.q = Math.min(1, chip.q + dt / 0.72);
      if (!on(chip)) chip.q = Math.max(0, chip.q - dt / 0.66);
    }
  };

  const digits = (v: number, cx: number, two: number): void => {
    const ctx = extra.ctx;
    const h = 44;
    const baseline = CY + 13;
    const ones = v % 10;
    const tens = Math.floor(v / 10) + clampRange(ones - 9, 0, 1);
    const spread = 12 * two;
    ctx.font = `650 38px ${family}`;
    ctx.fillStyle = channel(0);
    for (const [position, x, isTens] of [
      [tens, cx - spread, true],
      [ones, cx + spread, false],
    ] as const) {
      if (isTens && position < 0.001) continue;
      const whole = Math.floor(position + 1e-6);
      const part = position - whole;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - 16, CY - h / 2, 32, h);
      ctx.clip();
      ctx.fillText(String(whole % 10), x, baseline + part * h);
      if (part > 0.001) ctx.fillText(String((whole + 1) % 10), x, baseline - h + part * h);
      ctx.restore();
    }
  };

  const render = (): void => {
    const goal = targets();
    const offset = shift ?? goal.offset;
    const x0 = offset;
    const x1 = offset + baseWidth;
    const chosen = pickedChips();
    const joins = chosen.map((chip, i) => {
      const before = chosen[i - 1];
      const edge = before ? offset + before.x + before.width : x1;
      return {
        edge,
        stuck: chip.q * smooth(90, 20, Math.abs(offset + chip.x - (edge - OVERLAP))),
        right: offset + chip.x + chip.width,
      };
    });

    mask.clear(canvas.width, canvas.height, scale, origin);
    mask.ctx.font = font;
    for (const chip of chips) {
      mask.ctx.fillStyle = channel(chip.index);
      mask.ctx.fillText(chip.name, offset + chip.x + chip.width / 2, CY + 12);
    }
    extra.clear(canvas.width, canvas.height, scale, origin);
    const countVal = value();
    const two = smooth(0, 1, Math.floor(countVal / 10) + clampRange((countVal % 10) - 9, 0, 1));
    const beadW = mix(72, 104, two);
    digits(countVal, x0 + 14 + beadW / 2, two);
    extra.ctx.font = font;
    extra.ctx.textAlign = "left";
    extra.ctx.fillStyle = channel(1);
    extra.ctx.fillText(unit, x0 + 14 + beadW + 22, CY + 12);
    for (const { edge, stuck } of joins) {
      if (stuck <= 0.7) continue;
      extra.ctx.fillStyle = channel(2, smooth(0.7, 1, stuck));
      extra.ctx.fillRect(edge - 14, CY - 21, 2.5, 42);
    }

    stuckBuf[0] = 0;
    stuckBuf[1] = 0;
    stuckBuf[2] = 0;
    let end = x1;
    let chain = 1;
    chosen.forEach((chip, i) => {
      stuckBuf[chip.index] = smooth(0.35, 0.9, joins[i]!.stuck);
      chain *= smooth(0.7, 1, joins[i]!.stuck);
      end = mix(end, joins[i]!.right, chain);
    });

    const travel = (c: Chip): boolean =>
      Math.abs(goalOf(goal.out, c) - c.x) > 12 || (c.q > 0 && c.q < 1);
    const rank = (c: Chip): number =>
      (!on(c) && c.q > 0 ? 2 : on(c) && travel(c) ? 1 : 0) * 10 +
      (on(c) ? picked.indexOf(c.index) : 3 + c.index);
    const order = [...chips].sort((a, b) => rank(a) - rank(b));
    for (let i = 0; i < chips.length; i++) {
      const chip = chips[i]!;
      const at = picked.indexOf(chip.index);
      const before = at > 0 ? chosen[at - 1] : at === 0 ? undefined : chosen[chosen.length - 1];
      const predecessor = before ? offset + before.x + before.width : x1;
      const left = offset + chip.x;
      const near = smooth(GAP_X * 3, GAP_X * 1.2, Math.abs(left - predecessor));
      const base = i * 4;
      chipData[base] = left;
      chipData[base + 1] = left + chip.width;
      chipData[base + 2] = chip.q;
      chipData[base + 3] = predecessor;
      waveData[base] = chip.body.a.value();
      waveData[base + 1] = chip.body.b.value();
      waveData[base + 2] = order.indexOf(chip);
      waveData[base + 3] = near;
      const bLeft = `${(left - origin[0]) * unitScale}px`;
      const bTop = `${(CY - R - origin[1]) * unitScale}px`;
      const bW = `${chip.width * unitScale}px`;
      const bH = `${R * 2 * unitScale}px`;
      const boxKey = `${bLeft}|${bTop}|${bW}|${bH}`;
      if (lastBox[i] !== boxKey) {
        lastBox[i] = boxKey;
        scope.style(chip.button, { left: bLeft, top: bTop, width: bW, height: bH });
      }
    }
    for (let i = chips.length; i < 3; i++) {
      const base = i * 4;
      chipData[base] = -1e4;
      chipData[base + 1] = -1e4;
      chipData[base + 2] = 0;
      chipData[base + 3] = -1e4;
      waveData[base] = 0;
      waveData[base + 1] = 0;
      waveData[base + 2] = i;
      waveData[base + 3] = 0;
    }

    layer.begin(scale, origin, time, palette);
    layer.upload(0, "uMask", mask.canvas);
    layer.upload(1, "uExtra", extra.canvas);
    const gl = layer.gl;
    gl.uniform4f(layer.loc("uBase"), x0, x1, baseBody.a.value(), baseBody.b.value());
    gl.uniform4fv(layer.loc("uChip"), chipData);
    gl.uniform4fv(layer.loc("uWave"), waveData);
    gl.uniform1f(
      layer.loc("uRun"),
      joins.reduce((run, j) => Math.max(run, mix(x1, j.right, j.stuck)), x1),
    );
    gl.uniform1f(layer.loc("uEnd"), end);
    gl.uniform1f(layer.loc("uBeadW"), beadW);
    gl.uniform3fv(layer.loc("uStuck"), stuckBuf);
    layer.draw();
  };

  scope.style(root, { position: "relative", flex: "none" });
  scope.style(canvas, { display: "block", width: "100%", height: "100%" });
  for (const chip of chips) {
    const touched = () => (on(chip) ? baseBody : chip.body);
    scope.style(chip.button, {
      position: "absolute",
      margin: "0",
      padding: "0",
      border: "0",
      "border-radius": "var(--fp-radius-pill)",
      background: "transparent",
      color: "transparent",
      "font-size": "0",
      cursor: "pointer",
    });
    scope.listen(chip.button, "pointerenter", (e) => {
      if (e.pointerType !== "touch") {
        touched().kick(3.2, 1.6);
        loop.wake();
      }
    });
    scope.listen(chip.button, "pointerleave", (e) => {
      if (e.pointerType !== "touch") {
        touched().kick(2, 1);
        loop.wake();
      }
    });
    scope.listen(chip.button, "pointermove", (e) => {
      const push = Math.min(Math.hypot(e.movementX, e.movementY) / 7, 2);
      if (e.pointerType !== "touch" && push > 0.01) {
        touched().kick(push, push * 0.5);
        loop.wake();
      }
    });
  }

  const resting = (): boolean => {
    if (shift === null) return false;
    if (time - count.at < 0.62) return false;
    if (!baseBody.settled()) return false;
    const goal = targets();
    if (Math.abs(goal.offset - shift) > 0.05) return false;
    for (let i = 0; i < chips.length; i++) {
      const chip = chips[i]!;
      const wantQ = on(chip) ? 1 : 0;
      if (
        Math.abs(goalOf(goal.out, chip) - chip.x) > 0.05 ||
        Math.abs(chip.v) > 0.5 ||
        chip.q !== wantQ ||
        !chip.body.settled()
      ) {
        return false;
      }
    }
    return true;
  };

  layout();
  const loop = createVisibilityLoop(
    root,
    (dt) => {
      const scaled = dt * parts.tempo;
      time += scaled;
      baseBody.step(scaled);
      for (const chip of chips) chip.body.step(scaled);
      step(scaled);
      render();
      return !resting();
    },
    false,
  );
  scope.add(() => loop.dispose());
  if (root.parentElement) {
    watchWidth(scope, root.parentElement, () => {
      layout();
      step(0);
      render();
    });
  }
  scope.add(
    watchTheme(() => {
      palette = readPalette(root);
      render();
    }),
  );
  let alive = true;
  scope.add(() => {
    alive = false;
  });
  void document.fonts?.ready.then(() => {
    if (!alive) return;
    layout();
    step(0);
    render();
  });
  step(0);
  render();
  if (!resting()) loop.wake();

  return {
    mode: "webgl",
    changed(index, previous) {
      count = { from: previous, to: parts.count(), at: time };
      chips[index].body.kick(3.6, 2.4);
      baseBody.kick(2.4, 1.6);
      loop.wake();
    },
    dispose: scope.dispose,
  };
}

/**
 * Filter chips that flood with ink, neck into the running total and share one body and one top
 * light. Without WebGL2, or under reduced motion, they are static toggle buttons.
 */
function mountLiquidChips(root: HTMLElement, options: LiquidChipsOptions): LiquidChipsHandle {
  const { items, total } = options;
  if (items.length < 1 || items.length > 3) {
    throw new RangeError("[fp] mountLiquidChips takes one to three items");
  }
  if (total < 0 || total > 99) throw new RangeError("[fp] mountLiquidChips total must be 0 to 99");
  const scope = createScope();
  const unit = options.unit ?? "items";
  const picked: number[] = [];
  scope.attribute(root, "data-fp-motion", "liquid-chips");
  if (!root.hasAttribute("role")) scope.attribute(root, "role", "group");
  const buttons = items.map((item) => {
    const button = scope.append(root, document.createElement("button"));
    button.type = "button";
    button.textContent = item.name;
    button.setAttribute("aria-pressed", "false");
    button.className = "fp-focus-ring--ink";
    return button;
  });
  const announce = createStatus(scope, root);
  const count = (): number =>
    picked.reduce((remaining, index) => remaining - items[index].count, total);
  let renderer: ChipRenderer | null = null;

  const parts: ChipParts = {
    root,
    items,
    unit,
    maxScale: options.maxScale ?? 0.58,
    tempo: options.tempo ?? 0.55,
    buttons,
    picked,
    count,
    toggle(index) {
      if (index < 0 || index >= items.length) return;
      const previous = count();
      const at = picked.indexOf(index);
      if (at === -1) picked.push(index);
      else picked.splice(at, 1);
      buttons[index].setAttribute("aria-pressed", String(at === -1));
      renderer?.changed(index, previous);
      announce(`${count()} ${unit}`);
      options.onChange?.(
        picked.map((i) => items[i].name),
        count(),
      );
    },
  };

  const build = (): ChipRenderer => {
    if (prefersReducedMotion()) return mountStaticChips(parts);
    const own = createScope();
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const layer = createCanvasLayer(canvas, CHIP_FRAGMENT);
    if (!layer) return mountStaticChips(parts);
    own.add(() => layer.dispose());
    own.append(root, canvas, root.firstChild);
    return mountLiquidChipCanvas(parts, own, canvas, layer);
  };
  renderer = build();
  buttons.forEach((button, index) => scope.listen(button, "click", () => parts.toggle(index)));
  scope.add(
    watchReducedMotion(() => {
      renderer?.dispose();
      renderer = build();
    }),
  );

  return {
    toggle: parts.toggle,
    dispose() {
      renderer?.dispose();
      renderer = null;
      scope.dispose();
    },
    get selected() {
      return picked.map((index) => items[index].name);
    },
    get count() {
      return count();
    },
    get mode() {
      return renderer?.mode ?? "static";
    },
  };
}

/** Supported blob spinner variant values. */
type BlobSpinnerVariant = "droplet" | "moon" | "pair";

/** `current` paints in the canvas's inherited text colour. */
type BlobSpinnerTone = "accent" | "on-accent" | "current";

/** Configuration for blob spinner. */
interface BlobSpinnerOptions {
  /** Visual treatment to render. */
  variant?: BlobSpinnerVariant;
  /** Color token used to distinguish this entry. */
  tone?: BlobSpinnerTone;
  /** CSS pixels. Without it the canvas keeps the size its styles give it. */
  size?: number;
  /** Optional wobble amplitude override (default scales from 0.125 to 0.08 by radius). */
  amplitude?: number;
  /** Seconds of movement after mounting or `wake()` before it holds still. */
  rest?: number;
}

/** Controls and live state for the blob spinner. */
interface BlobSpinnerHandle {
  /** Applies the new spinner settings. */
  update(options: BlobSpinnerOptions): void;
  /** Remeasures the drawing area after a size change. */
  resize(): void;
  /** Requests another animation frame. */
  wake(): void;
  /** Stops pending work and releases resources. */
  dispose(): void;
  /** Whether animation frames are currently advancing. */
  readonly animating: boolean;
}

const STILL_TIME = 0.6;

interface DropParams {
  baseR: number;
  k2c: number;
  k2s: number;
  k3c: number;
  k3s: number;
}

function dropParams(amp: number, radius: number, seed: number, time: number): DropParams {
  const w = time * 2.4 + seed;
  const turn = time * 0.35 + seed;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const ct2 = Math.cos(2 * turn);
  const st2 = Math.sin(2 * turn);
  const threeAmp = amp * 0.34 * Math.sin(w * 1.94 + 1);
  const spin3 = 3 * time * 0.25;
  return {
    baseR: radius * (1 - amp * amp * 0.25),
    k2c: amp * (cw * ct2 - 0.65 * sw * st2),
    k2s: amp * (cw * st2 + 0.65 * sw * ct2),
    k3c: threeAmp * Math.cos(spin3),
    k3s: -threeAmp * Math.sin(spin3),
  };
}

function evalDrop(p: DropParams, x: number, y: number): number {
  const len = Math.sqrt(x * x + y * y);
  const c = len > 0 ? x / len : 1;
  const s = len > 0 ? y / len : 0;
  const c2 = c * c - s * s;
  const s2 = 2 * c * s;
  const two = c2 * p.k2c + s2 * p.k2s;
  const three = c * (4 * c * c - 3) * p.k3c + s * (3 - 4 * s * s) * p.k3s;
  return (len - p.baseR * (1 + two + three)) * 0.9;
}

function smoothMin(a: number, b: number, k: number): number {
  const h = clampRange(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
}

function apartness(phase: number): number {
  const m = phase % (3 * Math.PI);
  return 1 - smooth(0, 0.35 * Math.PI, m) * (1 - smooth(0.85 * Math.PI, 1.2 * Math.PI, m));
}

function paintBlob(
  image: ImageData,
  variant: BlobSpinnerVariant,
  cssSize: number,
  dpr: number,
  time: number,
  first: Rgb,
  second: Rgb,
  amplitude?: number,
): void {
  const { data, width, height } = image;
  const radius = cssSize * 0.5;
  const amp = amplitude ?? mix(0.125, 0.08, smooth(8, 34, radius));
  const invDpr = 1 / dpr;
  const halfW = width * 0.5 * invDpr;
  const halfH = height * 0.5 * invDpr;
  const invRadius = 1 / radius;
  const rDpr = radius * dpr;
  const r0 = first[0] * 255;
  const g0 = first[1] * 255;
  const b0 = first[2] * 255;

  if (variant === "droplet") {
    const only = dropParams(amp, 0.76, 0, time);
    let index = 0;
    for (let row = 0; row < height; row++) {
      const y = ((row + 0.5) * invDpr - halfH) * invRadius;
      for (let column = 0; column < width; column++, index += 4) {
        const x = ((column + 0.5) * invDpr - halfW) * invRadius;
        const alpha = clampRange(0.5 - evalDrop(only, x, y) * rDpr, 0, 1);
        if (alpha === 0) {
          data[index + 3] = 0;
          continue;
        }
        data[index] = r0;
        data[index + 1] = g0;
        data[index + 2] = b0;
        data[index + 3] = alpha * 255;
      }
    }
    return;
  }

  if (variant === "moon") {
    const mx = Math.cos(time * 2.2);
    const my = Math.sin(time * 2.2);
    const far = apartness(time * 2.2);
    const reach = mix(0.2, 0.75, far);
    const big = dropParams(amp, 0.43, 0, time);
    const small = dropParams(amp, 0.2, 2, time);
    const bx = mx * 0.12;
    const by = my * 0.12;
    const sx = -mx * reach;
    const sy = -my * reach;
    let index = 0;
    for (let row = 0; row < height; row++) {
      const y = ((row + 0.5) * invDpr - halfH) * invRadius;
      const yBig = y + by;
      const ySmall = y + sy;
      for (let column = 0; column < width; column++, index += 4) {
        const x = ((column + 0.5) * invDpr - halfW) * invRadius;
        const d = smoothMin(evalDrop(big, x + bx, yBig), evalDrop(small, x + sx, ySmall), 0.3);
        const alpha = clampRange(0.5 - d * rDpr, 0, 1);
        if (alpha === 0) {
          data[index + 3] = 0;
          continue;
        }
        data[index] = r0;
        data[index + 1] = g0;
        data[index + 2] = b0;
        data[index + 3] = alpha * 255;
      }
    }
    return;
  }

  const far = apartness(time * 2.1);
  const reach = mix(0.2, 0.55, far);
  const ox = Math.cos(time * 2.1) * reach;
  const oy = Math.sin(time * 2.1) * reach;
  const run = mix(0.85, 0.2, far);
  const invSpan = 1 / (2 * run);
  const pFirst = dropParams(amp, 0.39, 0, time);
  const pSecond = dropParams(amp, 0.39, 2.6, time);
  const dr = second[0] * 255 - r0;
  const dg = second[1] * 255 - g0;
  const db = second[2] * 255 - b0;
  let index = 0;
  for (let row = 0; row < height; row++) {
    const y = ((row + 0.5) * invDpr - halfH) * invRadius;
    const y1 = y - oy;
    const y2 = y + oy;
    for (let column = 0; column < width; column++, index += 4) {
      const x = ((column + 0.5) * invDpr - halfW) * invRadius;
      const a = evalDrop(pFirst, x - ox, y1);
      const b = evalDrop(pSecond, x + ox, y2);
      const d = smoothMin(a, b, 0.34);
      const alpha = clampRange(0.5 - d * rDpr, 0, 1);
      if (alpha === 0) {
        data[index + 3] = 0;
        continue;
      }
      const k = clampRange((a - b + run) * invSpan, 0, 1);
      const blend = k * k * (3 - 2 * k);
      data[index] = r0 + dr * blend;
      data[index + 1] = g0 + dg * blend;
      data[index + 2] = b0 + db * blend;
      data[index + 3] = alpha * 255;
    }
  }
}

/** Liquid spinner on a plain 2D canvas: one drop, a drop with a moon, or a Zen and Quasar pair. */
function mountBlobSpinner(
  canvas: HTMLCanvasElement,
  options: BlobSpinnerOptions = {},
): BlobSpinnerHandle {
  const scope = createScope();
  const context = canvas.getContext("2d");
  let variant = options.variant ?? "droplet";
  let tone = options.tone ?? "accent";
  let size = options.size;
  let amplitude = options.amplitude;
  let rest = options.rest;
  let idle = 0;
  let cssSize = 0;
  let dpr = 1;
  let image: ImageData | null = null;
  let colours: [Rgb, Rgb] = [
    [0, 0, 0],
    [0, 0, 0],
  ];
  let time = 0;
  let loop: VisibilityLoop | null = null;

  const readColours = (): void => {
    if (tone === "current") {
      const own = readColorRgb("currentColor", canvas);
      colours = [own, own];
      return;
    }
    if (tone === "on-accent") {
      const onAccent = readTokenRgb("--fp-button-on-accent", canvas);
      colours = [onAccent, onAccent];
      return;
    }
    colours = [
      readTokenRgb("--fp-accent-brand", canvas),
      readTokenRgb("--fp-accent-secondary-brand", canvas),
    ];
  };
  const draw = (): void => {
    if (!context || !image) return;
    const at = prefersReducedMotion() ? STILL_TIME : time;
    paintBlob(image, variant, cssSize, dpr, at, colours[0], colours[1], amplitude);
    context.putImageData(image, 0, 0);
  };
  const resize = (): void => {
    if (size !== undefined) scope.style(canvas, { width: `${size}px`, height: `${size}px` });
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cssSize = size ?? (canvas.clientHeight || canvas.clientWidth || 40);
    const pixels = Math.max(1, Math.round(cssSize * dpr));
    canvas.width = pixels;
    canvas.height = pixels;
    image = context?.createImageData(pixels, pixels) ?? null;
    draw();
  };
  let accum = 0;
  const start = (): void => {
    loop?.dispose();
    accum = 0;
    loop = prefersReducedMotion()
      ? null
      : createVisibilityLoop(canvas, (dt) => {
          idle += dt;
          if (rest !== undefined && idle > rest) return false;
          time += dt;
          if (amplitude !== undefined && amplitude <= 0.07) {
            accum += dt;
            if (accum < 1 / 30) return;
            accum = 0;
          }
          draw();
        });
    draw();
  };

  if (size === undefined) ensureCanvasSize(scope, canvas, "40px", "40px");
  scope.attribute(canvas, "data-fp-motion", "blob-spinner");
  readColours();
  resize();
  start();
  watchWidth(scope, canvas, resize);
  scope.add(watchReducedMotion(start));
  scope.add(
    watchTheme(() => {
      readColours();
      draw();
    }),
  );

  return {
    update(next) {
      if (next.rest !== undefined && next.rest !== rest) {
        rest = next.rest;
        idle = 0;
        loop?.wake();
      }
      if (
        (next.variant === undefined || next.variant === variant) &&
        (next.tone === undefined || next.tone === tone) &&
        (next.size === undefined || next.size === size) &&
        (next.amplitude === undefined || next.amplitude === amplitude)
      ) {
        return;
      }
      variant = next.variant ?? variant;
      tone = next.tone ?? tone;
      size = next.size ?? size;
      amplitude = next.amplitude ?? amplitude;
      readColours();
      resize();
    },
    resize,
    wake() {
      idle = 0;
      loop?.wake();
    },
    dispose() {
      loop?.dispose();
      loop = null;
      scope.dispose();
    },
    get animating() {
      return loop?.running ?? false;
    },
  };
}

/**
 * Keeps one spinner canvas inside a slot element. Re-rendering empties the
 * slot, so call `sync` after every render and `dispose` on disconnect.
 */
class SpinnerSlot {
  #handle: BlobSpinnerHandle | null = null;
  #canvas: HTMLCanvasElement | null = null;

  sync(slot: Element | null, options: BlobSpinnerOptions): void {
    if (!slot) {
      this.dispose();
      return;
    }
    if (this.#canvas?.parentElement === slot && this.#canvas.hasAttribute("data-fp-motion")) {
      this.#handle?.update(options);
      return;
    }
    this.dispose();
    this.#canvas = document.createElement("canvas");
    this.#canvas.className = "spinner";
    this.#canvas.setAttribute("aria-hidden", "true");
    slot.append(this.#canvas);
    this.#handle = mountBlobSpinner(this.#canvas, options);
  }

  dispose(): void {
    this.#handle?.dispose();
    this.#canvas?.remove();
    this.#handle = null;
    this.#canvas = null;
  }
}

/** Returns the direct child carrying `data-fp-part`, creating or retagging it when needed. */
function ensurePart<K extends keyof HTMLElementTagNameMap>(
  parent: Element,
  tag: K,
  part: string,
): HTMLElementTagNameMap[K] {
  const found = parent.querySelector(`:scope > [data-fp-part="${part}"]`);
  if (found && found.localName === tag) return found as HTMLElementTagNameMap[K];
  const node = document.createElement(tag);
  node.setAttribute("data-fp-part", part);
  if (found) found.replaceWith(node);
  else parent.append(node);
  return node;
}

/** Sets or removes an attribute only when it differs, so observers stay quiet. */
function setAttr(node: Element, name: string, value: string | null): void {
  if (value === null) {
    if (node.hasAttribute(name)) node.removeAttribute(name);
  } else if (node.getAttribute(name) !== value) {
    node.setAttribute(name, value);
  }
}

function setText(node: Element, value: string): void {
  if (node.textContent !== value) node.textContent = value;
}

/** Drops a direct part that the current state no longer needs. */
function removePart(parent: Element, part: string): void {
  parent.querySelector(`:scope > [data-fp-part="${part}"]`)?.remove();
}

function ensureGlyph(parent: Element, part: string, name: string): HTMLElement {
  const found = parent.querySelector<HTMLElement>(`:scope > [data-fp-part="${part}"]`);
  if (found) {
    setAttr(found, "name", name);
    return found;
  }
  const icon = document.createElement("fp-icon");
  icon.setAttribute("data-fp-part", part);
  icon.setAttribute("name", name);
  parent.append(icon);
  return icon;
}

/**
 * Moves the host's direct `slot="…"` children into a part of `container`, and
 * drops the part once it holds nothing.
 */
function adoptSlot(host: Element, container: Element, slot: string): void {
  const loose = [...host.querySelectorAll(`:scope > [slot="${slot}"]`)];
  const found = container.querySelector(`:scope > [data-fp-part="${slot}"]`);
  if (!loose.length) {
    if (found && !found.childElementCount) found.remove();
    return;
  }
  ensurePart(container, "div", slot).append(...loose);
}

/** Appends the parts in the given order, moving only the ones out of place. */
function orderParts(parent: Element, names: string[]): void {
  let next: Element | null = null;
  for (const name of [...names].reverse()) {
    const node: Element | null = parent.querySelector(`:scope > [data-fp-part="${name}"]`);
    if (!node) continue;
    if (next && node.nextElementSibling !== next) parent.insertBefore(node, next);
    next = node;
  }
}

/** The icon button that closes a toast or a banner. */
function ensureDismiss(parent: Element, label: string): HTMLButtonElement {
  const button = ensurePart(parent, "button", "close");
  button.type = "button";
  setAttr(button, "aria-label", label);
  ensureGlyph(button, "glyph", "x");
  return button;
}

/**
 * Registers `<fp-input-group>` and exports the corresponding element class.
 *
 * @module
 */

const GROUP_FIELDS = ":scope > :is(input, fp-input, fp-search-box)";
const GROUP_ACTIONS = ":scope > :is(button, fp-button, fp-icon-button)";
const GROUP_LIQUID_SCALE = 0.75;
const GROUP_COMPACT_FIELD = 200;
const GROUP_SPINNER = 16;
const GROUP_DROP_SPINNER = 22;
const GROUP_SENT_HOLD = 2000;
const GROUP_TIP_RETRACT = 900;
const GROUP_FAILED = "Something went wrong";
const SVG = "http://www.w3.org/2000/svg";

let inputGroups = 0;

/** Arrangement of the field and its action. */
export type FpInputGroupAppearance = "dispersed" | "coalesced";
/** Progress of a submission from the input group. */
export type FpInputGroupState = "idle" | "pending" | "done" | "error";

function glyph(name: "check" | "checkCircle"): SVGSVGElement {
  const icon = document.createElementNS(SVG, "svg");
  icon.setAttribute("viewBox", "0 0 256 256");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", ICON_PATHS[name]);
  icon.append(path);
  return icon;
}

/** The check that replaces the action's label once a send succeeded. */
function sentMark(): HTMLSpanElement {
  const mark = document.createElement("span");
  mark.className = "sent";
  mark.setAttribute("aria-hidden", "true");
  mark.append(glyph("check"));
  return mark;
}

function actionLabel(button: Element): string {
  const own = [...button.childNodes].filter(
    (node) => !(node instanceof Element && node.matches(".sent, .busy")),
  );
  const text = own.map((node) => node.textContent).join("");
  return button.getAttribute("aria-label") || text.trim();
}

/**
 * One field and its action in a row.
 *
 * `dispersed` keeps them apart. With a native `<input>` child the action is a
 * liquid drop that leaves the field on focus, is swallowed again on blur while
 * empty, and pours back in on send. `coalesced` joins them into one ink bar.
 * Under reduced motion, or without WebGL2, the row stays still.
 *
 * A send shows the `done` word and returns to rest. A `send` listener that sets
 * `state="pending"` or `loading` holds it on a spinner until the work reports
 * `state="done"` or sets `error`.
 *
 * Anatomy from `02.07 Input group` in `design/fluid-plasma.figcraft`.
 *
 * @slot - A field (`<input>` or `fp-input`) and an optional action.
 * @event send - The action ran, or Enter was pressed, while a native `<input>` child held a value.
 */
export class FpInputGroup extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-input-group";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "appearance",
    "compact",
    "disabled",
    "done",
    "error",
    "loading",
    "required",
    "state",
  ];

  /** Visual grouping of the field and its actions. @property */
  appearance: FpInputGroupAppearance = "dispersed";
  /** Draws a shorter dispersed field, for narrow columns. Read when the element connects. @property */
  compact: boolean = false;
  /** Disables the field and the action. @property */
  disabled: boolean = false;
  /** Word shown and announced once a send succeeded. @property */
  done: string = "Sent";
  /** Error message below the row; marks a native input invalid. @property */
  error: string = "";
  /** Shows a spinner in the action and holds it. @property */
  loading: boolean = false;
  /** Requires a value before the form submits. @property */
  required: boolean = false;
  /** Where the send stands. `done` returns to `idle` on its own. @property */
  state: FpInputGroupState = "idle";

  #messageId = `fp-input-group-${++inputGroups}-error`;
  #message: HTMLParagraphElement | null = null;
  #row: HTMLDivElement | null = null;
  #liquid: LiquidInputGroupHandle | null = null;
  #observer: MutationObserver | null = null;
  #resize: ResizeObserver | null = null;
  #applied = new WeakMap<Element, Set<string>>();
  #spinner = new SpinnerSlot();
  #status: HTMLSpanElement | null = null;
  #tip: HTMLDivElement | null = null;
  #popover: DropPopoverHandle | null = null;
  #liquidDone = "";
  #sending = false;
  #played = false;
  #synced = false;
  #error = "";
  #timer = 0;
  #tipTimer = 0;
  #marginRaf = 0;

  /** `hidden`, `born` or `sending` while the liquid action runs, otherwise null. */
  get phase(): string | null {
    return this.#liquid?.phase ?? null;
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeydown);
    this.addEventListener("input", this.#onInput);
    this.#observer = new MutationObserver((records) => {
      if (
        records.some((record) =>
          [...record.addedNodes, ...record.removedNodes].some(
            (node) =>
              node !== this.#row &&
              node !== this.#message &&
              node !== this.#status &&
              node !== this.#tip,
          ),
        )
      ) {
        this.#sync();
      }
    });
    this.#observer.observe(this, { childList: true });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeydown);
    this.removeEventListener("input", this.#onInput);
    this.#observer?.disconnect();
    this.#observer = null;
    window.clearTimeout(this.#timer);
    this.#timer = 0;
    this.#unmountLiquid();
    this.#dropTip();
    this.#spinner.dispose();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  get #busy(): boolean {
    return !this.disabled && (this.loading || this.state === "pending");
  }

  get #sent(): boolean {
    return !this.disabled && !this.#busy && !this.#failed && this.state === "done";
  }

  get #failed(): boolean {
    return Boolean(this.error) || this.state === "error";
  }

  #sync(): void {
    if (!this.isConnected) return;
    this.#wrap();
    const row = this.#row;
    if (!row) return;
    const input = row.querySelector<HTMLInputElement>(":scope > input");
    this.#release();
    this.#syncLiquid(row, input);
    this.#syncStates(row, input);
    this.#syncPlayback();
    this.#syncMessage(input);
    this.#syncResult();
    this.#synced = true;
  }

  /** A new error ends a send in flight; an error or `disabled` cancels the done word. */
  #release(): void {
    const fresh = this.#synced && Boolean(this.error) && this.error !== this.#error;
    this.#error = this.error;
    if (this.state === "pending" && fresh) this.state = "idle";
    if (this.state === "done" && (this.disabled || this.error)) this.state = "idle";
  }

  #wrap(): void {
    const loose = Array.from(this.children).filter(
      (child) =>
        child !== this.#row &&
        child !== this.#message &&
        child !== this.#status &&
        child !== this.#tip,
    );
    if (loose.length === 0) return;
    this.#row ??= Object.assign(document.createElement("div"), { className: "row" });
    if (this.#row.parentElement !== this) this.prepend(this.#row);
    this.#row.append(...loose);
  }

  #syncLiquid(row: HTMLDivElement, input: HTMLInputElement | null): void {
    const wanted = this.appearance === "dispersed" && !!input && !this.disabled;
    if (!wanted || this.#liquidDone !== this.done) this.#unmountLiquid();
    if (!wanted || this.#liquid) return;
    const button = row.querySelector(":scope > button");
    this.#liquidDone = this.done;
    const liquid = mountLiquidInputGroup(row, {
      maxScale: GROUP_LIQUID_SCALE,
      fieldWidth: this.compact ? GROUP_COMPACT_FIELD : undefined,
      label: (button && actionLabel(button)) || "Send",
      done: this.done,
      controlled: true,
      trim: true,
      onSend: (value) => this.#report(value),
      onSettle: () => {
        if (this.#liquid !== liquid || this.state !== "done") return;
        this.state = "idle";
        this.#sync();
      },
    });
    this.#liquid = liquid;
    this.#resize = new ResizeObserver(() => {
      cancelAnimationFrame(this.#marginRaf);
      this.#marginRaf = requestAnimationFrame(() => {
        if (!this.isConnected || !this.#liquid) return;
        const [top, bottom] = this.#liquid.bleed;
        const block = top || bottom ? `${-top}px ${-bottom}px` : "";
        const drawn = input.offsetParent === row;
        const action = row.querySelector<HTMLElement>("button");
        const left = drawn ? parseFloat(input.style.left) || 0 : 0;
        const right =
          drawn && left && action
            ? parseFloat(row.style.width) -
              parseFloat(action.style.left) -
              parseFloat(action.style.width)
            : 0;
        const mLeft = left ? `${-left}px` : "";
        const mRight = right ? `${-right}px` : "";
        if (row.style.marginBlock !== block) row.style.marginBlock = block;
        if (row.style.marginLeft !== mLeft) row.style.marginLeft = mLeft;
        if (row.style.marginRight !== mRight) row.style.marginRight = mRight;
      });
    });
    this.#resize.observe(row);
  }

  #unmountLiquid(): void {
    cancelAnimationFrame(this.#marginRaf);
    this.#marginRaf = 0;
    this.#resize?.disconnect();
    this.#resize = null;
    const liquid = this.#liquid;
    this.#liquid = null;
    liquid?.dispose();
    this.#row?.style.removeProperty("margin-block");
    this.#row?.style.removeProperty("margin-left");
    this.#row?.style.removeProperty("margin-right");
    if (!this.#played) return;
    this.#played = false;
    if (this.state === "done") this.state = "idle";
  }

  #syncStates(row: HTMLDivElement, input: HTMLInputElement | null): void {
    const busy = this.#busy;
    const sent = this.#sent && !this.#liquid;
    for (const field of row.querySelectorAll(GROUP_FIELDS)) {
      this.#apply(field, "disabled", this.disabled);
      this.#apply(field, "required", this.required);
    }
    for (const action of row.querySelectorAll<HTMLElement>(GROUP_ACTIONS)) {
      const native = action.localName === "button";
      const focused = document.activeElement;
      if (busy && focused && action.contains(focused) && focused.matches(":focus-visible")) {
        input?.focus({ preventScroll: true });
      }
      this.#apply(action, "disabled", this.disabled || busy);
      this.#apply(action, native ? "data-loading" : "loading", busy);
      this.#syncMark(action, sent);
      if (!native) {
        void (action as { updateComplete?: Promise<unknown> } & Element).updateComplete?.then(() =>
          this.#syncMark(action, this.#sent && !this.#liquid),
        );
        continue;
      }
      this.#apply(action, "aria-busy", busy, "true");
      let slot = action.querySelector(":scope > .busy");
      if (busy && !slot) {
        slot = Object.assign(document.createElement("span"), { className: "busy" });
        slot.setAttribute("aria-hidden", "true");
        action.append(slot);
      }
      this.#spinner.sync(busy ? slot : null, {
        variant: "moon",
        tone: "on-accent",
        size: this.#liquid ? GROUP_DROP_SPINNER : GROUP_SPINNER,
      });
      if (!busy) slot?.remove();
    }
    if (!input) return;
    this.#apply(input, "readonly", busy && this.#sending);
    const invalid = this.#failed;
    this.#apply(input, "aria-invalid", invalid, "true");
    this.#apply(input, "aria-describedby", invalid, this.#messageId);
    input.classList.toggle("fp-error-ring--ink", invalid && this.appearance === "dispersed");
  }

  #syncMark(action: HTMLElement, sent: boolean): void {
    const control = action.localName === "button" ? action : action.querySelector("button");
    if (!control) return;
    let mark = control.querySelector<HTMLElement>(":scope > .sent");
    if (this.#liquid) {
      mark?.remove();
    } else {
      if (!mark) control.append((mark = sentMark()));
      mark.toggleAttribute("data-on", sent);
    }
    this.#apply(control, "data-sent", sent);
    this.#apply(control, "aria-disabled", sent, "true");
  }

  #syncPlayback(): void {
    const liquid = this.#liquid;
    if (!liquid) return;
    liquid.busy(this.#busy);
    const sent = this.#sent;
    if (sent && !this.#played) {
      this.#played = true;
      liquid.sent();
    } else if (!sent) {
      this.#played = false;
    }
  }

  #syncResult(): void {
    const sent = this.#sent;
    this.setState(
      this.disabled
        ? "disabled"
        : this.#busy
          ? "pending"
          : sent
            ? "done"
            : this.#failed
              ? "error"
              : "idle",
    );
    if (!this.#busy) this.#sending = false;
    if (!this.#status) {
      this.#status = Object.assign(document.createElement("span"), { className: "status" });
      this.#status.setAttribute("role", "status");
      this.append(this.#status);
    }
    setText(this.#status, sent && !this.#liquid ? this.done : "");
    this.#syncTip(sent && !this.#liquid);
    if (!sent || this.#liquid) {
      window.clearTimeout(this.#timer);
      this.#timer = 0;
      return;
    }
    this.#timer ||= window.setTimeout(() => {
      this.#timer = 0;
      if (this.state !== "done") return;
      this.state = "idle";
      this.#sync();
    }, GROUP_SENT_HOLD);
  }

  /** The liquid action draws its own note; every other row drops the same one from a popover. */
  #syncTip(sent: boolean): void {
    if (this.#liquid) return this.#dropTip();
    if (!sent) {
      if (!this.#popover && !this.#tip) return;
      this.#popover?.close();
      if (!this.#popover || this.#popover.mode === "static") {
        this.#dropTip();
      } else if (!this.#tipTimer) {
        this.#tipTimer = window.setTimeout(() => this.#dropTip(), GROUP_TIP_RETRACT);
      }
      return;
    }
    window.clearTimeout(this.#tipTimer);
    this.#tipTimer = 0;
    const row = this.#row!;
    if (!this.#tip) {
      this.#tip = document.createElement("div");
      this.#tip.className = "tip";
      this.#tip.setAttribute("aria-hidden", "true");
      const note = document.createElement("span");
      note.className = "note";
      note.append(glyph("checkCircle"), document.createElement("span"));
      this.#tip.append(note);
      this.append(this.#tip);
    }
    const note = this.#tip.querySelector<HTMLElement>(".note")!;
    setText(note.lastElementChild!, this.done);
    this.#popover ??= mountDropPopover(row, note, {
      container: this.#tip,
      variant: "fall",
      corner: 16,
      wire: false,
      describing: true,
    });
    this.#popover.open();
  }

  #dropTip(): void {
    window.clearTimeout(this.#tipTimer);
    this.#tipTimer = 0;
    this.#popover?.dispose();
    this.#popover = null;
    this.#tip?.remove();
    this.#tip = null;
  }

  #apply(element: Element, name: string, on: boolean, value = ""): void {
    const mine = this.#applied.get(element) ?? new Set<string>();
    this.#applied.set(element, mine);
    if (on && !element.hasAttribute(name)) {
      element.setAttribute(name, value);
      mine.add(name);
    } else if (!on && mine.delete(name)) {
      element.removeAttribute(name);
    }
  }

  #syncMessage(input: HTMLInputElement | null): void {
    const text = this.error || (this.state === "error" ? GROUP_FAILED : "");
    input?.setCustomValidity(this.error);
    if (!text) {
      this.#message?.remove();
      this.#message = null;
      return;
    }
    if (!this.#message) {
      this.#message = document.createElement("p");
      this.#message.className = "message";
      this.#message.id = this.#messageId;
      if (this.#synced) this.#message.setAttribute("role", "alert");
    }
    setText(this.#message, text);
    if (this.lastElementChild !== this.#message) this.append(this.#message);
  }

  #report(value: string): void {
    if (this.state !== "idle") this.state = "idle";
    emit(this, "send", { detail: { value } });
    if (this.state === "idle" && !this.loading && !this.error && !this.disabled) {
      this.state = "done";
    }
    this.#sending = this.#busy;
    this.#sync();
  }

  #send(): void {
    if (this.#liquid || this.disabled || this.#busy || this.#sent) return;
    const input = this.#row?.querySelector<HTMLInputElement>(":scope > input");
    if (!input) return;
    if (input.value) this.#report(input.value);
    else input.focus();
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    const action = target.closest("fp-button, fp-icon-button") ?? target.closest("button");
    if (action && action.parentElement === this.#row) this.#send();
  };

  #onKeydown = (event: KeyboardEvent): void => {
    const input = event.target as Element;
    if (event.key !== "Enter" || event.isComposing || input.localName !== "input") return;
    if (this.#liquid) event.preventDefault();
    else if (!event.repeat) this.#send();
  };

  #onInput = (): void => {
    if (this.state !== "done" && this.state !== "error") return;
    if (this.#liquid && this.state === "done") return;
    this.state = "idle";
    this.#sync();
  };
}

FpInputGroup.define();
