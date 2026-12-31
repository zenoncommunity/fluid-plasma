import { Elena } from "@elenajs/core";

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

const CHART_HEIGHT = 160;

const DROPLET_POINTS = 16;
const CHART_STILL_TIME = 0.6;
const DROPLET_COS = Array.from({ length: DROPLET_POINTS }, (_, i) =>
  Math.cos((i / DROPLET_POINTS) * Math.PI * 2),
);
const DROPLET_SIN = Array.from({ length: DROPLET_POINTS }, (_, i) =>
  Math.sin((i / DROPLET_POINTS) * Math.PI * 2),
);
const DROPLET_COS2 = DROPLET_COS.map((c, i) => c * c - DROPLET_SIN[i]! * DROPLET_SIN[i]!);
const DROPLET_SIN2 = DROPLET_COS.map((c, i) => 2 * c * DROPLET_SIN[i]!);
const DROPLET_COS3 = DROPLET_COS.map((c) => c * (4 * c * c - 3));
const DROPLET_SIN3 = DROPLET_SIN.map((s) => s * (3 - 4 * s * s));

function svgNode<K extends keyof SVGElementTagNameMap>(
  tag: K,
  part: string,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  node.setAttribute("data-fp-part", part);
  return node;
}

/**
 * Outline of an irregular liquid drop that wobbles with `time` and stretches
 * along its velocity. It is never a circle, moving or still.
 */
function dropletPath(
  cx: number,
  cy: number,
  radius: number,
  time: number,
  seed: number,
  vx = 0,
  vy = 0,
): string {
  const amp = 0.13;
  const wave = time * 2.4 + seed;
  const turn = time * 0.35 + seed;
  const cw = Math.cos(wave);
  const sw = Math.sin(wave);
  const ct2 = Math.cos(2 * turn);
  const st2 = Math.sin(2 * turn);
  const k2c = amp * (cw * ct2 - 0.65 * sw * st2);
  const k2s = amp * (cw * st2 + 0.65 * sw * ct2);
  const threeAmp = amp * 0.34 * Math.sin(wave * 1.94 + 1);
  const spin3 = 3 * time * 0.25;
  const k3c = threeAmp * Math.cos(spin3);
  const k3s = -threeAmp * Math.sin(spin3);
  const speed = Math.sqrt(vx * vx + vy * vy);
  const stretch = Math.min(0.35, speed / 900);
  const ux = speed ? vx / speed : 1;
  const uy = speed ? vy / speed : 0;
  const px = new Float64Array(DROPLET_POINTS);
  const py = new Float64Array(DROPLET_POINTS);
  for (let i = 0; i < DROPLET_POINTS; i++) {
    const m =
      1 +
      DROPLET_COS2[i]! * k2c +
      DROPLET_SIN2[i]! * k2s +
      DROPLET_COS3[i]! * k3c +
      DROPLET_SIN3[i]! * k3s;
    const x = DROPLET_COS[i]! * radius * m;
    const y = DROPLET_SIN[i]! * radius * m;
    const along = (x * ux + y * uy) * (1 + stretch);
    const across = (y * ux - x * uy) * (1 - stretch * 0.5);
    px[i] = cx + along * ux - across * uy;
    py[i] = cy + along * uy + across * ux;
  }
  const n = (value: number): string => value.toFixed(2);
  let d = `M${n(px[0]!)},${n(py[0]!)}`;
  for (let i = 0; i < DROPLET_POINTS; i++) {
    const ia = (i + DROPLET_POINTS - 1) & 15;
    const ib = (i + 1) & 15;
    const ic = (i + 2) & 15;
    d += `C${n(px[i]! + (px[ib]! - px[ia]!) / 6)},${n(py[i]! + (py[ib]! - py[ia]!) / 6)} ${n(px[ib]! - (px[ic]! - px[i]!) / 6)},${n(py[ib]! - (py[ic]! - py[i]!) / 6)} ${n(px[ib]!)},${n(py[ib]!)}`;
  }
  return `${d}Z`;
}

function safeNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** A spring pair that carries a marker between data points. */
class Follower {
  readonly x: Spring = spring(0);
  readonly y: Spring = spring(0);

  moveTo(x: number, y: number, jump: boolean): void {
    this.x.goal = x;
    this.y.goal = y;
    if (!jump) return;
    for (const axis of [this.x, this.y]) {
      axis.x = axis.goal;
      axis.v = 0;
    }
  }

  step(dt: number, stiffness = 300, damping = 30): void {
    stepSpring(this.x, stiffness, damping, dt);
    stepSpring(this.y, stiffness, damping, dt);
  }
}

/**
 * The shared frame of a chart: title row, plot, loading and empty messages,
 * the pointed-at index and the frame loop that keeps its drops moving.
 */
abstract class FpChartBase extends FpBase {
  /** Title of the chart. @property */
  label: string = "";
  /** Shows the loading message. @property */
  loading: boolean = false;

  /** Index of the current data point. */
  protected index: number = -1;
  /** Elapsed chart animation time. */
  protected time: number = CHART_STILL_TIME;

  #loop: VisibilityLoop | null = null;
  #resize: ResizeObserver | null = null;
  #unwatch: (() => void) | null = null;
  #frame = 0;
  #width = 0;

  /** Returns the number of data points. */
  protected abstract count(): number;
  /** Draws the plot at the given width, reusing nodes where it can. */
  protected abstract draw(plot: HTMLElement, width: number): void;
  /** Draws everything that follows the pointed-at index. */
  protected abstract paint(dt: number): void;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#unwatch = watchReducedMotion(() => this.#refresh());
    this.#resize = new ResizeObserver(() => {
      cancelAnimationFrame(this.#frame);
      this.#frame = requestAnimationFrame(() => {
        const width = this.plot?.clientWidth ?? 0;
        if (width && width !== this.#width) this.#build();
      });
    });
    this.#resize.observe(this);
    this.#build();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#unwatch?.();
    this.#resize?.disconnect();
    this.#loop?.dispose();
    cancelAnimationFrame(this.#frame);
    this.#unwatch = null;
    this.#resize = null;
    this.#loop = null;
    this.#frame = 0;
    this.index = -1;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  /** True while the frame loop runs. */
  get animating(): boolean {
    return this.#loop?.running ?? false;
  }

  /** Index of the point being read, or -1. */
  get activeIndex(): number {
    return this.index;
  }

  /** Container for the plotted data. */
  protected get plot(): HTMLElement | null {
    return this.querySelector(':scope > [data-fp-part="plot"]');
  }

  /** Whether the chart is ready to display data. */
  protected get ready(): boolean {
    return !this.loading && this.count() > 0;
  }

  /** Selects the data point at the given index. */
  protected point(index: number): void {
    const next =
      this.ready && Number.isFinite(index) && index >= 0
        ? Math.min(Math.trunc(index), this.count() - 1)
        : -1;
    if (next === this.index) return;
    this.index = next;
    this.#refresh();
  }

  /** Updates the text describing the current data point. */
  protected setReadout(text: string): void {
    const head = this.querySelector(':scope > [data-fp-part="head"]');
    if (head) setText(ensurePart(head, "span", "readout"), text);
  }

  #refresh(): void {
    if (!this.isConnected) return;
    this.paint(0);
    if (this.index < 0 || prefersReducedMotion()) {
      this.#loop?.dispose();
      this.#loop = null;
      return;
    }
    this.#loop ??= createVisibilityLoop(this, (dt) => {
      this.time += dt;
      this.paint(dt);
    });
    this.#loop.wake();
  }

  #build(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", "figure");
    setAttr(this, "aria-label", this.label || "Chart");
    setAttr(this, "aria-busy", this.loading ? "true" : null);
    const head = ensurePart(this, "div", "head");
    setText(ensurePart(head, "span", "title"), this.label);
    ensurePart(head, "span", "readout");
    const plot = ensurePart(this, "div", "plot");
    if (head.nextElementSibling !== plot) head.after(plot);
    const state = this.loading ? "loading" : this.count() ? "ready" : "empty";
    this.setState(state);
    if (state === "ready") {
      removePart(plot, "message");
    } else {
      this.index = -1;
      for (const child of [...plot.children]) {
        if (child.getAttribute("data-fp-part") !== "message") child.remove();
      }
      const message = ensurePart(plot, "div", "message");
      setAttr(message, "role", "status");
      if (state === "loading") {
        const slot = ensurePart(message, "span", "spinner");
        setAttr(slot, "aria-hidden", "true");
        if (!slot.firstElementChild) {
          const spinner = document.createElement("fp-spinner");
          spinner.setAttribute("variant", "pair");
          spinner.setAttribute("size", "s");
          slot.append(spinner);
        }
      } else removePart(message, "spinner");
      setText(ensurePart(message, "span", "text"), state === "loading" ? "Loading" : "No data yet");
    }
    if (this.index >= this.count()) this.index = -1;
    this.#width = plot.clientWidth;
    this.draw(plot, this.#width || 420);
    this.#refresh();
  }
}

/** SVG path geometry and paint settings. */
interface ArtShape {
  /** SVG path data. */
  readonly d: string;
  /** Interior paint. */
  readonly fill?: string;
  /** Outline paint. */
  readonly stroke?: string;
  /** Width of the outline. */
  readonly strokeWidth?: number;
  /** Stroke dash pattern. */
  readonly dash?: string;
  /** Starting offset into the dash pattern. */
  readonly dashOffset?: number;
  /** Line cap style. */
  readonly cap?: "round" | "square";
  /** Line join style. */
  readonly join?: "round" | "bevel";
  /** Uses even-odd winding for filled regions. */
  readonly evenOdd?: boolean;
  /** Opacity from zero to one. */
  readonly opacity?: number;
}

const text = (value: number | string | undefined): string | null =>
  value === undefined ? null : String(value);

function ensureArt(host: Element, viewBox: string): SVGSVGElement {
  let svg = host.querySelector<SVGSVGElement>(":scope > svg");
  if (!svg) {
    svg = svgNode("svg", "art");
    svg.setAttribute("aria-hidden", "true");
    host.append(svg);
  }
  setAttr(svg, "viewBox", viewBox);
  return svg;
}

function drawShapes(parent: Element, shapes: readonly ArtShape[]): void {
  const paths = [...parent.querySelectorAll<SVGPathElement>(":scope > path")];
  for (const extra of paths.splice(shapes.length)) extra.remove();
  while (paths.length < shapes.length) paths.push(parent.appendChild(svgNode("path", "shape")));
  shapes.forEach((shape, i) => {
    const node = paths[i]!;
    setAttr(node, "d", shape.d);
    const fill = shape.fill ?? "none";
    if (node.style.fill !== fill) node.style.fill = fill;
    const stroke = shape.stroke ?? "";
    if (node.style.stroke !== stroke) node.style.stroke = stroke;
    setAttr(node, "stroke-width", text(shape.strokeWidth));
    setAttr(node, "stroke-dasharray", text(shape.dash));
    setAttr(node, "stroke-dashoffset", text(shape.dashOffset));
    setAttr(node, "stroke-linecap", text(shape.cap));
    setAttr(node, "stroke-linejoin", text(shape.join));
    setAttr(node, "fill-rule", shape.evenOdd ? "evenodd" : null);
    setAttr(node, "opacity", text(shape.opacity));
  });
}

/**
 * Registers `<fp-badge>` and exports the corresponding element class.
 *
 * @module
 */

const ICON = ':scope [data-fp-part="icon"]';
const LINK = ':scope > a[data-fp-part="link"]';
const MARK = ':scope [data-fp-part="mark"]';

const CHIP_NAMES = {
  address: "Address",
  contract: "Contract",
  pillar: "Pillar",
  token: "Token",
  hash: "Hash",
  momentum: "Momentum",
  transaction: "Transaction",
  checking: "Checking",
  invalid: "Invalid",
  znn: "ZNN",
  qsr: "QSR",
  plasma: "Plasma",
  bridge: "Bridge",
  "accelerator-z": "Accelerator-Z",
  sentinel: "Sentinel",
  stake: "Stake",
  swap: "Swap",
  htlc: "HTLC",
  liquidity: "Liquidity",
  spork: "Spork",
  "token-contract": "Token contract",
  sentry: "Sentry",
} as const;

/** Built-in badge chip name. */
type FpChipType = keyof typeof CHIP_NAMES;

/** Vector paths and dimensions for a badge chip. */
interface FpChipMark {
  /** Width in local drawing units. */
  readonly width: number;
  /** Height in local drawing units. */
  readonly height: number;
  /** Paths drawn in back-to-front order. */
  readonly shapes: readonly ArtShape[];
  /** Optional foreground symbol. */
  readonly glyph?: ArtShape;
}

const marks: Partial<Record<FpChipType, FpChipMark>> = {};
const chips = new Set<FpBadge>();
const DRAWN_LETTER = "M";

/**
 * A short status or count label. With `href` the whole badge is a link. With
 * `chip` it names a thing on the network, with that thing's mark and colors.
 *
 * Anatomy from `09.02 Badge` in `design/fluid-plasma.figcraft`: always a
 * squircle, never a pill, no status dot. Chips from the `Chip` art in
 * `design/primitives`.
 */
class FpBadge extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-badge";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["status", "appearance", "icon", "href", "chip"];

  /** Adds the chip marks that every fp-badge can draw, and redraws the chips on the page. */
  static registerChips(art: Partial<Record<FpChipType, FpChipMark>>): void {
    Object.assign(marks, art);
    for (const badge of chips) badge.#syncMark();
  }

  /** Status color. @property */
  status: "neutral" | "info" | "success" | "warning" | "error" = "neutral";
  /** Fill style: tinted, solid, or outlined. @property */
  appearance: "tint" | "solid" | "outline" = "tint";
  /** Name of an fp-icon shown before the text. @property */
  icon: string = "";
  /** Turns the badge into a link to this URL. @property */
  href: string = "";
  /**
   * The kind of thing the text names, which picks the mark and colors in place
   * of `status` and `appearance`. Marks need `@znn/fp/chips`, or `badge-chips.ts` in copied code. @property
   */
  chip: FpChipType | "" = "";

  #observer: MutationObserver | null = null;
  #drawnArt: FpChipMark | null = null;
  #drawnKey = "";

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    chips.delete(this);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#drawnArt = null;
    this.#drawnKey = "";
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#syncLink();
    this.#syncIcon();
    this.#watch();
    this.#syncMark();
  }

  #syncLink(): void {
    let link = this.querySelector<HTMLAnchorElement>(LINK);
    if (!this.href) {
      link?.replaceWith(...link.childNodes);
      return;
    }
    if (!link) {
      link = document.createElement("a");
      link.setAttribute("data-fp-part", "link");
      link.append(...this.childNodes);
      this.append(link);
    }
    setAttr(link, "href", this.href);
  }

  #syncIcon(): void {
    let icon = this.querySelector(ICON);
    if (!this.icon) {
      icon?.remove();
      return;
    }
    if (!icon) {
      icon = document.createElement("fp-icon");
      icon.setAttribute("data-fp-part", "icon");
      icon.setAttribute("name", this.icon);
      (this.querySelector(LINK) ?? this).prepend(icon);
    }
    setAttr(icon, "name", this.icon);
  }

  #watch(): void {
    if (!this.chip || !this.isConnected) {
      chips.delete(this);
      this.#observer?.disconnect();
      this.#observer = null;
      return;
    }
    chips.add(this);
    if (this.#observer) return;
    this.#observer = new MutationObserver((records) => {
      const mark = this.querySelector(MARK);
      if (records.some(({ target }) => !mark?.contains(target))) this.#syncMark();
    });
    this.#observer.observe(this, { childList: true, subtree: true, characterData: true });
  }

  #text(): string {
    const home = this.querySelector(LINK) ?? this;
    return [...home.childNodes]
      .filter((node) => !(node instanceof Element && node.hasAttribute("data-fp-part")))
      .map((node) => node.textContent)
      .join("")
      .trim();
  }

  #art(type: FpChipType): FpChipMark | undefined {
    if (!Object.hasOwn(CHIP_NAMES, type)) {
      devWarn(FpBadge, `unknown chip "${type}"`);
      return undefined;
    }
    const art = marks[type];
    if (!art) {
      queueMicrotask(() => {
        if (!marks[type])
          devWarn(
            FpBadge,
            'chip marks need import "@znn/fp/chips" (copied code: "./badge-chips.ts")',
          );
      });
    }
    return art;
  }

  #syncMark(): void {
    let mark = this.querySelector<HTMLElement>(MARK);
    const type = this.chip;
    const art = type ? this.#art(type) : undefined;
    if (!type || !art) {
      mark?.remove();
      this.#drawnArt = null;
      this.#drawnKey = "";
      this.#observer?.takeRecords();
      return;
    }
    if (!mark) {
      mark = document.createElement("span");
      mark.setAttribute("data-fp-part", "mark");
      mark.append(svgNode("svg", "art"));
      mark.firstElementChild!.setAttribute("aria-hidden", "true");
      (this.querySelector(LINK) ?? this).prepend(mark);
      this.#drawnArt = null;
      this.#drawnKey = "";
    }
    const text = this.#text();
    const letter = art.glyph ? ([...text][0] ?? "").toUpperCase() : "";
    const typed = letter !== "" && letter !== DRAWN_LETTER;
    const drawKey = `${type}|${typed ? letter : ""}`;
    if (this.#drawnArt !== art || this.#drawnKey !== drawKey) {
      mark.style.inlineSize = `${art.width / 16}rem`;
      mark.style.blockSize = `${art.height / 16}rem`;
      const svg = mark.firstElementChild!;
      setAttr(svg, "viewBox", `0 0 ${art.width} ${art.height}`);
      drawShapes(svg, art.glyph && !typed ? [...art.shapes, art.glyph] : art.shapes);
      setAttr(mark, "data-letter", typed ? letter : null);
      this.#drawnArt = art;
      this.#drawnKey = drawKey;
    }
    const name = CHIP_NAMES[type];
    const said = text.toLowerCase().includes(name.toLowerCase());
    setAttr(mark, "role", said ? null : "img");
    setAttr(mark, "aria-label", said ? null : name);
    setAttr(mark, "aria-hidden", said ? "true" : null);
    this.#observer?.takeRecords();
  }
}

FpBadge.define();

/** Supported values of `FpBadge.status`. */
type FpBadgeStatus = FpBadge["status"];
/** Supported values of `FpBadge.appearance`. */
type FpBadgeAppearance = FpBadge["appearance"];

interface ChipArt {
  readonly width: number;
  readonly height: number;
  readonly shapes: readonly ArtShape[];
  readonly glyph?: ArtShape;
}

const CHIP_ART: Readonly<
  Record<
    | "address"
    | "contract"
    | "pillar"
    | "token"
    | "hash"
    | "momentum"
    | "transaction"
    | "checking"
    | "invalid"
    | "znn"
    | "qsr"
    | "plasma"
    | "bridge"
    | "accelerator-z"
    | "sentinel"
    | "stake"
    | "swap"
    | "htlc"
    | "liquidity"
    | "spork"
    | "token-contract"
    | "sentry",
    ChipArt
  >
> = {
  address: {
    width: 9.24,
    height: 16,
    shapes: [
      { d: "M4.62 0L0 2.67L0 5.33L4.62 8L4.62 0Z", fill: "#1FAE14" },
      { d: "M4.62 0L1.3 4.13L4.62 8L4.62 0Z", fill: "#4BE02C" },
      { d: "M4.62 0L9.24 2.67L4.62 5.33L4.62 0Z", fill: "#9BFF6E" },
      { d: "M4.62 16L9.24 13.33L9.24 10.67L4.62 8L4.62 16Z", fill: "#1A63D6" },
      { d: "M4.62 16L7.95 11.87L4.62 8L4.62 16Z", fill: "#2F86FF" },
      { d: "M4.62 16L0 13.33L4.62 10.67L4.62 16Z", fill: "#7CC0FF" },
    ],
  },
  contract: {
    width: 14,
    height: 14,
    shapes: [
      {
        d: "M3 6.53C2.92 6.7 2.81 6.86 2.68 7C2.81 7.14 2.92 7.3 3 7.47C3.28 8.05 3.28 8.74 3.28 9.41C3.28 10.83 3.38 11.16 4.38 11.16C4.74 11.16 5.03 11.45 5.03 11.81C5.03 12.18 4.74 12.47 4.38 12.47C3.33 12.47 2.61 12.09 2.25 11.35C1.97 10.76 1.97 10.07 1.97 9.41C1.97 7.99 1.87 7.66 0.88 7.66C0.51 7.66 0.22 7.36 0.22 7C0.22 6.64 0.51 6.34 0.88 6.34C1.87 6.34 1.97 6.01 1.97 4.59C1.97 3.93 1.97 3.24 2.25 2.65C2.61 1.91 3.33 1.53 4.38 1.53C4.74 1.53 5.03 1.82 5.03 2.19C5.03 2.55 4.74 2.84 4.38 2.84C3.38 2.84 3.28 3.17 3.28 4.59C3.28 5.26 3.28 5.95 3 6.53ZM13.13 6.34C12.13 6.34 12.03 6.01 12.03 4.59C12.03 3.93 12.03 3.24 11.75 2.65C11.39 1.91 10.67 1.53 9.63 1.53C9.26 1.53 8.97 1.82 8.97 2.19C8.97 2.55 9.26 2.84 9.63 2.84C10.62 2.84 10.72 3.17 10.72 4.59C10.72 5.26 10.72 5.95 11 6.53C11.09 6.7 11.19 6.86 11.32 7C11.19 7.14 11.09 7.3 11.01 7.47C10.72 8.05 10.72 8.74 10.72 9.41C10.72 10.83 10.62 11.16 9.63 11.16C9.26 11.16 8.97 11.45 8.97 11.81C8.97 12.18 9.26 12.47 9.63 12.47C10.67 12.47 11.39 12.09 11.75 11.35C12.03 10.76 12.03 10.07 12.03 9.41C12.03 7.99 12.13 7.66 13.13 7.66C13.49 7.66 13.78 7.36 13.78 7C13.78 6.64 13.49 6.34 13.13 6.34Z",
        fill: "#D4D7DA",
      },
    ],
  },
  pillar: {
    width: 12,
    height: 17,
    shapes: [
      { d: "M6 8.75L11.5 12L6 15.25L0.5 12L6 8.75Z", fill: "#8B968B" },
      { d: "M0.5 12L6 15.25L6 16.75L0.5 13.5L0.5 12Z", fill: "#566056" },
      { d: "M11.5 12L6 15.25L6 16.75L11.5 13.5L11.5 12Z", fill: "#3C443C" },
      {
        d: "M6 1.66L11.86 5L6 8.35L0.14 5L6 1.66ZM6 2.63L10.15 5L6 7.37L1.86 5L6 2.63Z",
        fill: "#3F9E28",
        evenOdd: true,
      },
      {
        d: "M6 3.36L11.86 6.7L6 10.05L0.14 6.7L6 3.36ZM6 4.33L10.15 6.7L6 9.07L1.86 6.7L6 4.33Z",
        fill: "#3F9E28",
        evenOdd: true,
      },
      {
        d: "M6 5.06L11.86 8.4L6 11.75L0.14 8.4L6 5.06ZM6 6.03L10.15 8.4L6 10.77L1.86 8.4L6 6.03Z",
        fill: "#3F9E28",
        evenOdd: true,
      },
      { d: "M2.5 2.25L6 4.25L6 14L2.5 12L2.5 2.25Z", fill: "#7D887D" },
      { d: "M9.5 2.25L6 4.25L6 14L9.5 12L9.5 2.25Z", fill: "#535C53" },
      { d: "M6 0.25L9.5 2.25L6 4.25L2.5 2.25L6 0.25Z", fill: "#AAB5AA" },
      { d: "M0.14 5L6 8.35L11.86 5L10.15 5L6 7.37L1.86 5L0.14 5Z", fill: "var(--fp-accent-brand)" },
      {
        d: "M0.14 6.7L6 10.05L11.86 6.7L10.15 6.7L6 9.07L1.86 6.7L0.14 6.7Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M0.14 8.4L6 11.75L11.86 8.4L10.15 8.4L6 10.77L1.86 8.4L0.14 8.4Z",
        fill: "var(--fp-accent-brand)",
      },
    ],
  },
  token: {
    width: 16,
    height: 16,
    shapes: [
      {
        d: "M15.25 8.5C15.25 12.5 12 15.75 8 15.75C4 15.75 0.75 12.5 0.75 8.5C0.75 4.5 4 1.25 8 1.25C12 1.25 15.25 4.5 15.25 8.5Z",
        fill: "#8A2070",
      },
      {
        d: "M15.25 7.5C15.25 11.5 12 14.75 8 14.75C4 14.75 0.75 11.5 0.75 7.5C0.75 3.5 4 0.25 8 0.25C12 0.25 15.25 3.5 15.25 7.5Z",
        fill: "var(--fp-accent-tertiary-brand)",
      },
      {
        d: "M1.38 6.5C1.99 3.33 4.77 1.04 8 1.04C11.23 1.04 14.01 3.33 14.63 6.5",
        stroke: "#FFD0F0",
        strokeWidth: 0.63,
        cap: "round",
      },
    ],
    glyph: {
      d: "M7.98 8.01L6.19 4.43L5.38 5.56L7.63 9.91L8.32 9.91L10.58 5.56L9.81 4.43ZM11.08 4.43L9.81 4.43L9.76 5.17L9.76 10.57L11.08 10.57ZM4.92 4.43L4.92 10.57L6.24 10.57L6.24 5.24L6.19 4.43Z",
      fill: "#2E0418",
    },
  },
  hash: {
    width: 14.72,
    height: 17,
    shapes: [
      { d: "M7.36 0L14.72 4.25L7.36 8.5L0 4.25L7.36 0Z", fill: "#8CFF66" },
      { d: "M0 4.25L7.36 8.5L7.36 17L0 12.75L0 4.25Z", fill: "#2F8A1B" },
      { d: "M14.72 4.25L7.36 8.5L7.36 17L14.72 12.75L14.72 4.25Z", fill: "#1C5610" },
      {
        d: "M6.59 10.78L5.27 10.02L5.5 8.69C5.53 8.49 5.4 8.19 5.21 8.04C5.01 7.88 4.82 7.93 4.78 8.13L4.53 9.6L3.34 8.91L3.56 7.58C3.6 7.37 3.47 7.08 3.27 6.92C3.08 6.77 2.89 6.81 2.85 7.02L2.6 8.48L1.28 7.72C1.08 7.6 0.91 7.69 0.91 7.93C0.91 8.16 1.08 8.44 1.28 8.55L2.47 9.24L2.25 10.51L0.79 9.67C0.59 9.55 0.43 9.65 0.43 9.88C0.43 10.11 0.59 10.39 0.79 10.51L2.12 11.27L1.89 12.59C1.87 12.69 1.89 12.82 1.94 12.94C2 13.07 2.08 13.18 2.18 13.25C2.2 13.27 2.22 13.28 2.24 13.29C2.42 13.39 2.57 13.34 2.6 13.16L2.85 11.69L4.05 12.38L3.82 13.71C3.8 13.81 3.82 13.93 3.88 14.06C3.93 14.18 4.02 14.29 4.11 14.37C4.13 14.38 4.15 14.4 4.18 14.41C4.35 14.51 4.5 14.45 4.53 14.27L4.78 12.81L6.11 13.57C6.31 13.69 6.47 13.59 6.47 13.36C6.47 13.13 6.31 12.85 6.11 12.74L4.92 12.05L5.14 10.78L6.59 11.62C6.79 11.74 6.95 11.64 6.95 11.41C6.95 11.18 6.79 10.9 6.59 10.78ZM4.18 11.62L2.98 10.93L3.2 9.66L4.4 10.36L4.18 11.62Z",
        fill: "#EAFFE0",
      },
    ],
  },
  momentum: {
    width: 14.72,
    height: 17,
    shapes: [
      { d: "M7.36 0L14.72 4.25L7.36 8.5L0 4.25L7.36 0Z", fill: "#A3AEA3" },
      { d: "M0 4.25L7.36 8.5L7.36 17L0 12.75L0 4.25Z", fill: "#6B756B" },
      { d: "M14.72 4.25L7.36 8.5L7.36 17L14.72 12.75L14.72 4.25Z", fill: "#4A524A" },
      { d: "M7.36 3.83L11.41 6.16L7.36 8.5L3.31 6.16L7.36 3.83Z", fill: "#C2FF9E" },
      { d: "M3.31 6.16L7.36 8.5L7.36 13.18L3.31 10.84L3.31 6.16Z", fill: "#5AE53A" },
      { d: "M11.41 6.16L7.36 8.5L7.36 13.18L11.41 10.84L11.41 6.16Z", fill: "#2FA41C" },
    ],
  },
  transaction: {
    width: 14.72,
    height: 17,
    shapes: [
      { d: "M7.36 0L14.72 4.25L7.36 8.5L0 4.25L7.36 0Z", fill: "#A9D0FF" },
      { d: "M0 4.25L7.36 8.5L7.36 17L0 12.75L0 4.25Z", fill: "var(--fp-accent-secondary-brand)" },
      { d: "M14.72 4.25L7.36 8.5L7.36 17L14.72 12.75L14.72 4.25Z", fill: "#1D55A8" },
      {
        d: "M6.36 14.16L5.4 14.71C5.25 14.8 5.03 14.66 4.88 14.42C4.74 14.17 4.74 13.91 4.88 13.83L5.23 13.63L1.28 11.34C1.08 11.23 0.91 10.95 0.91 10.71C0.91 10.48 1.08 10.39 1.28 10.51L5.23 12.79L4.88 12.19C4.74 11.94 4.74 11.68 4.88 11.59C5.03 11.51 5.25 11.64 5.4 11.89L6.36 13.56C6.43 13.68 6.47 13.81 6.47 13.92C6.47 14.03 6.43 14.12 6.36 14.16ZM1.99 9.4C2.13 9.64 2.36 9.78 2.5 9.69C2.64 9.61 2.64 9.35 2.5 9.1L2.15 8.5L6.11 10.78C6.31 10.9 6.47 10.81 6.47 10.58C6.47 10.34 6.31 10.06 6.11 9.95L2.15 7.66L2.5 7.46C2.64 7.38 2.64 7.12 2.5 6.87C2.36 6.63 2.13 6.49 1.99 6.57L1.02 7.13C0.95 7.17 0.91 7.26 0.91 7.37C0.91 7.48 0.95 7.61 1.02 7.73L1.99 9.4Z",
        fill: "#EEF5FF",
      },
    ],
  },
  checking: {
    width: 14,
    height: 14,
    shapes: [
      {
        d: "M12.91 7C12.91 10.26 10.26 12.91 7 12.91C3.74 12.91 1.09 10.26 1.09 7C1.09 4.68 2.45 2.55 4.54 1.59C4.75 1.49 5.01 1.51 5.2 1.64C5.4 1.78 5.5 2.01 5.48 2.25C5.46 2.49 5.31 2.69 5.09 2.78C3.46 3.53 2.41 5.19 2.41 7C2.41 9.54 4.46 11.59 7 11.59C9.54 11.59 11.59 9.54 11.59 7C11.59 5.19 10.54 3.53 8.91 2.78C8.7 2.69 8.54 2.49 8.52 2.25C8.5 2.01 8.6 1.78 8.8 1.64C8.99 1.51 9.25 1.49 9.46 1.59C11.55 2.55 12.91 4.68 12.91 7Z",
        fill: "#FFC857",
      },
    ],
  },
  invalid: {
    width: 14,
    height: 14,
    shapes: [
      {
        d: "M12.95 10.29L8.17 1.98L8.17 1.98C7.92 1.57 7.48 1.31 7 1.31C6.52 1.31 6.07 1.57 5.83 1.98L1.05 10.29C0.81 10.69 0.81 11.18 1.05 11.58C1.29 12 1.74 12.26 2.22 12.25L11.78 12.25C12.26 12.25 12.71 12 12.95 11.58C13.18 11.18 13.18 10.69 12.95 10.29ZM6.56 5.69C6.56 5.45 6.76 5.25 7 5.25C7.24 5.25 7.44 5.45 7.44 5.69L7.44 7.88C7.44 8.12 7.24 8.31 7 8.31C6.76 8.31 6.56 8.12 6.56 7.88L6.56 5.69ZM7 10.5C6.64 10.5 6.34 10.21 6.34 9.84C6.34 9.48 6.64 9.19 7 9.19C7.36 9.19 7.66 9.48 7.66 9.84C7.66 10.21 7.36 10.5 7 10.5Z",
        fill: "#FF7B7E",
      },
    ],
  },
  znn: {
    width: 16,
    height: 16,
    shapes: [
      {
        d: "M15.25 8.5C15.25 12.5 12 15.75 8 15.75C4 15.75 0.75 12.5 0.75 8.5C0.75 4.5 4 1.25 8 1.25C12 1.25 15.25 4.5 15.25 8.5Z",
        fill: "#2F8A1B",
      },
      {
        d: "M15.25 7.5C15.25 11.5 12 14.75 8 14.75C4 14.75 0.75 11.5 0.75 7.5C0.75 3.5 4 0.25 8 0.25C12 0.25 15.25 3.5 15.25 7.5Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M1.38 6.5C1.99 3.33 4.77 1.04 8 1.04C11.23 1.04 14.01 3.33 14.63 6.5",
        stroke: "#D2FFC2",
        strokeWidth: 0.63,
        cap: "round",
      },
      {
        d: "M10.6 3.5L5.4 3.5L5.4 4.5L8.81 4.5L5.4 6.61L5.4 6.75L5.4 7.76L5.4 11.5L6.4 11.5L6.4 8.88L9.6 11.5L10.6 11.5L10.6 11.23L10.6 6.6L7.32 6.6L10.6 4.5L10.6 3.5ZM9.6 7.61L9.6 10.24L6.51 7.61L9.6 7.61Z",
        fill: "#06210A",
        evenOdd: true,
      },
    ],
  },
  qsr: {
    width: 16,
    height: 16,
    shapes: [
      {
        d: "M15.25 8.5C15.25 12.5 12 15.75 8 15.75C4 15.75 0.75 12.5 0.75 8.5C0.75 4.5 4 1.25 8 1.25C12 1.25 15.25 4.5 15.25 8.5Z",
        fill: "#1D55A8",
      },
      {
        d: "M15.25 7.5C15.25 11.5 12 14.75 8 14.75C4 14.75 0.75 11.5 0.75 7.5C0.75 3.5 4 0.25 8 0.25C12 0.25 15.25 3.5 15.25 7.5Z",
        fill: "var(--fp-accent-secondary-brand)",
      },
      {
        d: "M1.38 6.5C1.99 3.33 4.77 1.04 8 1.04C11.23 1.04 14.01 3.33 14.63 6.5",
        stroke: "#CBE2FF",
        strokeWidth: 0.63,
        cap: "round",
      },
      {
        d: "M6.04 4.93L6.04 3.5L8.96 3.5L9.96 4.51L9.96 10.49L10.97 11.5L9.54 11.5L9.25 11.21L8.96 11.5L6.04 11.5L5.03 10.49L5.03 4.93L6.04 4.93ZM7.04 4.51L7.04 5.93L6.04 5.93L6.04 10.08L6.45 10.49L8.54 10.49L7.53 9.49L7.95 9.49L8.96 9.49L8.96 4.92L8.54 4.51L7.04 4.51Z",
        fill: "#04152E",
        evenOdd: true,
      },
    ],
  },
  plasma: {
    width: 17.07,
    height: 16,
    shapes: [
      {
        d: "M3.63 13.97C1.65 11.99 1.06 9 2.13 6.41C3.2 3.82 5.73 2.13 8.54 2.13C11.34 2.13 13.87 3.82 14.94 6.41C16.01 9 15.42 11.99 13.44 13.97",
        stroke: "#6B2458",
        strokeWidth: 2.93,
      },
      {
        d: "M3.63 13.97C1.78 12.12 1.13 9.37 1.95 6.88C2.78 4.39 4.94 2.58 7.53 2.2C10.13 1.82 12.71 2.94 14.22 5.09",
        stroke: "var(--fp-accent-tertiary-brand)",
        strokeWidth: 2.93,
      },
      { d: "M13.34 5.7L9.45 10.38L7.62 7.75L13.34 5.7Z", fill: "#FFD0F0" },
      {
        d: "M10.4 9.07C10.4 10.1 9.57 10.93 8.54 10.93C7.5 10.93 6.67 10.1 6.67 9.07C6.67 8.04 7.5 7.2 8.54 7.2C9.57 7.2 10.4 8.04 10.4 9.07Z",
        fill: "#FFD0F0",
      },
    ],
  },
  bridge: {
    width: 22,
    height: 15,
    shapes: [
      {
        d: "M0.32 9.49C2.54 8.86 4.17 5.87 5.15 2.28L5.55 2.39L5.95 2.3C7.56 10.05 14.44 10.05 16.05 2.3L16.45 2.39L16.85 2.28C17.83 5.87 19.46 8.86 21.68 9.49L21.46 10.28C20.66 10.05 19.93 9.59 19.28 8.93L19.28 10.23L18.74 10.23L18.74 8.32C17.82 7.18 17.07 5.64 16.48 3.88C15.9 5.65 15.02 6.96 14 7.8L14 10.23L13.45 10.23L13.45 8.19C12.76 8.63 12.02 8.88 11.27 8.92L11.27 10.23L10.73 10.23L10.73 8.92C9.98 8.88 9.24 8.63 8.55 8.19L8.55 10.23L8 10.23L8 7.8C6.98 6.96 6.1 5.65 5.52 3.88C4.93 5.64 4.18 7.18 3.26 8.32L3.26 10.23L2.72 10.23L2.72 8.93C2.07 9.59 1.34 10.05 0.54 10.28L0.32 9.49Z",
        fill: "#E3E6E9",
      },
      { d: "M1.11 9.72L20.89 9.72L21.91 10.57L0.09 10.57L1.11 9.72Z", fill: "#C3C8CD" },
      { d: "M0.09 10.57L21.91 10.57L20.89 11.93L1.11 11.93L0.09 10.57Z", fill: "#7D8389" },
      { d: "M3.5 13.13L5.55 14.32L5.55 15L3.5 13.81L3.5 13.13Z", fill: "#7D8389" },
      { d: "M7.59 13.13L5.55 14.32L5.55 15L7.59 13.81L7.59 13.13Z", fill: "#474B50" },
      { d: "M5.55 11.93L7.59 13.13L5.55 14.32L3.5 13.13L5.55 11.93Z", fill: "#C3C8CD" },
      { d: "M4.18 2.05L5.55 2.9L5.55 13.64L4.18 12.78L4.18 2.05Z", fill: "#9AA0A6" },
      { d: "M6.91 2.05L5.55 2.9L5.55 13.64L6.91 12.78L6.91 2.05Z", fill: "#5B6066" },
      { d: "M3.67 1.36L5.55 2.52L5.55 3.55L3.67 2.39L3.67 1.36Z", fill: "#9AA0A6" },
      { d: "M7.42 1.36L5.55 2.52L5.55 3.55L7.42 2.39L7.42 1.36Z", fill: "#5B6066" },
      { d: "M5.55 0.21L7.42 1.36L5.55 2.52L3.67 1.36L5.55 0.21Z", fill: "#DDE1E4" },
      { d: "M14.41 13.13L16.45 14.32L16.45 15L14.41 13.81L14.41 13.13Z", fill: "#7D8389" },
      { d: "M18.5 13.13L16.45 14.32L16.45 15L18.5 13.81L18.5 13.13Z", fill: "#474B50" },
      { d: "M16.45 11.93L18.5 13.13L16.45 14.32L14.41 13.13L16.45 11.93Z", fill: "#C3C8CD" },
      { d: "M15.09 2.05L16.46 2.9L16.46 13.64L15.09 12.78L15.09 2.05Z", fill: "#9AA0A6" },
      { d: "M17.82 2.05L16.45 2.9L16.45 13.64L17.82 12.78L17.82 2.05Z", fill: "#5B6066" },
      { d: "M14.58 1.36L16.45 2.52L16.45 3.55L14.58 2.39L14.58 1.36Z", fill: "#9AA0A6" },
      { d: "M18.33 1.36L16.45 2.52L16.45 3.55L18.33 2.39L18.33 1.36Z", fill: "#5B6066" },
      { d: "M16.45 0.21L18.33 1.36L16.45 2.52L14.58 1.36L16.45 0.21Z", fill: "#DDE1E4" },
    ],
  },
  "accelerator-z": {
    width: 18,
    height: 18,
    shapes: [
      {
        d: "M4.43 10.79C1.84 12.18 1.84 14.57 1.05 16.95C3.43 16.16 5.82 16.16 7.21 13.57L4.43 10.79Z",
        fill: "#FF8A2A",
      },
      {
        d: "M5.02 11.39C3.23 12.38 3.43 13.77 2.64 15.36C4.23 14.57 5.62 14.77 6.61 12.98L5.02 11.39Z",
        fill: "#FFD45C",
      },
      { d: "M7.61 6.01C4.82 5.22 2.64 6.22 0.45 8.8L4.62 9.4L7.61 6.01Z", fill: "#C3C8CD" },
      {
        d: "M11.98 10.39C12.78 13.18 11.78 15.36 9.2 17.55L8.6 13.38L11.98 10.39Z",
        fill: "#5B6066",
      },
      {
        d: "M16.36 1.64C12.78 1.24 10 2.84 7.41 5.82L4.62 10.19L6.22 11.79L16.36 1.64Z",
        fill: "#E3E6E9",
      },
      {
        d: "M16.36 1.64C16.76 5.22 15.17 8 12.18 10.59L7.81 13.38L6.22 11.79L16.36 1.64Z",
        fill: "#9AA0A6",
      },
      {
        d: "M16.36 1.64C14.97 1.44 13.57 1.64 12.28 2.34L15.66 5.72C16.36 4.43 16.56 3.04 16.36 1.64Z",
        fill: "var(--fp-accent-brand)",
      },
      { d: "M4.82 10L8 13.18L6.61 13.77L4.23 11.39L4.82 10Z", fill: "#5B6066" },
      {
        d: "M13.44 6.81C13.44 8.06 12.43 9.06 11.19 9.06C9.95 9.06 8.94 8.06 8.94 6.81C8.94 5.57 9.95 4.56 11.19 4.56C12.43 4.56 13.44 5.57 13.44 6.81Z",
        fill: "#26282A",
      },
      {
        d: "M12.6 6.81C12.6 7.59 11.97 8.22 11.19 8.22C10.41 8.22 9.78 7.59 9.78 6.81C9.78 6.04 10.41 5.41 11.19 5.41C11.97 5.41 12.6 6.04 12.6 6.81Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M11.22 6.36C11.22 6.63 11 6.84 10.74 6.84C10.47 6.84 10.26 6.63 10.26 6.36C10.26 6.1 10.47 5.88 10.74 5.88C11 5.88 11.22 6.1 11.22 6.36Z",
        fill: "#C2FF9E",
      },
      { d: "M8.7 8.7L9.3 9.3L5.72 12.88L5.12 12.28L8.7 8.7Z", fill: "#C3C8CD" },
    ],
  },
  sentinel: {
    width: 17,
    height: 17,
    shapes: [
      {
        d: "M16.47 8.5C16.47 12.9 12.9 16.47 8.5 16.47C4.1 16.47 0.53 12.9 0.53 8.5C0.53 4.1 4.1 0.53 8.5 0.53C12.9 0.53 16.47 4.1 16.47 8.5Z",
        fill: "#59635B",
      },
      {
        d: "M15.67 7.97C15.67 11.78 12.46 14.88 8.5 14.88C4.54 14.88 1.33 11.78 1.33 7.97C1.33 4.15 4.54 1.06 8.5 1.06C12.46 1.06 15.67 4.15 15.67 7.97Z",
        fill: "#778278",
      },
      { d: "M8.1 0.8L8.9 0.8L8.9 16.2L8.1 16.2Z", fill: "#3A423C" },
      { d: "M0.8 8.1L16.2 8.1L16.2 8.9L0.8 8.9Z", fill: "#3A423C" },
      { d: "M7.97 1.33L9.03 1.33L9.03 3.98L7.97 3.98Z", fill: "var(--fp-accent-brand)" },
      { d: "M7.97 13.02L9.03 13.02L9.03 15.67L7.97 15.67Z", fill: "var(--fp-accent-brand)" },
      { d: "M1.33 7.97L3.98 7.97L3.98 9.03L1.33 9.03Z", fill: "var(--fp-accent-brand)" },
      { d: "M13.02 7.97L15.67 7.97L15.67 9.03L13.02 9.03Z", fill: "var(--fp-accent-brand)" },
      {
        d: "M12.75 8.5C12.75 10.85 10.85 12.75 8.5 12.75C6.15 12.75 4.25 10.85 4.25 8.5C4.25 6.15 6.15 4.25 8.5 4.25C10.85 4.25 12.75 6.15 12.75 8.5Z",
        fill: "#2B322D",
      },
      {
        d: "M11.42 8.5C11.42 10.11 10.11 11.42 8.5 11.42C6.89 11.42 5.58 10.11 5.58 8.5C5.58 6.89 6.89 5.58 8.5 5.58C10.11 5.58 11.42 6.89 11.42 8.5Z",
        fill: "#465048",
      },
      {
        d: "M10.36 8.5C10.36 9.53 9.53 10.36 8.5 10.36C7.47 10.36 6.64 9.53 6.64 8.5C6.64 7.47 7.47 6.64 8.5 6.64C9.53 6.64 10.36 7.47 10.36 8.5Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M8.5 7.84C8.5 8.2 8.2 8.5 7.84 8.5C7.47 8.5 7.17 8.2 7.17 7.84C7.17 7.47 7.47 7.17 7.84 7.17C8.2 7.17 8.5 7.47 8.5 7.84Z",
        fill: "#C2FF9E",
      },
    ],
  },
  stake: {
    width: 18,
    height: 18,
    shapes: [
      {
        d: "M17.16 15.33C17.16 17.43 13.51 19.13 9 19.13C4.5 19.13 0.84 17.43 0.84 15.33C0.84 13.23 4.5 11.53 9 11.53C13.51 11.53 17.16 13.23 17.16 15.33Z",
        fill: "#26282A",
      },
      {
        d: "M1.41 12.94L9 12.94L9 18.28C4.78 18.28 1.41 16.88 1.41 14.91L1.41 12.94Z",
        fill: "#9AA0A6",
      },
      {
        d: "M16.59 12.94L9 12.94L9 18.28C13.22 18.28 16.59 16.88 16.59 14.91L16.59 12.94Z",
        fill: "#5B6066",
      },
      {
        d: "M16.59 12.94C16.59 14.8 13.19 16.31 9 16.31C4.81 16.31 1.41 14.8 1.41 12.94C1.41 11.07 4.81 9.56 9 9.56C13.19 9.56 16.59 11.07 16.59 12.94Z",
        fill: "#C3C8CD",
      },
      {
        d: "M17.16 11.67C17.16 13.77 13.51 15.47 9 15.47C4.5 15.47 0.84 13.77 0.84 11.67C0.84 9.57 4.5 7.88 9 7.88C13.51 7.88 17.16 9.57 17.16 11.67Z",
        fill: "#26282A",
      },
      {
        d: "M1.41 9.28L9 9.28L9 14.63C4.78 14.63 1.41 13.22 1.41 11.25L1.41 9.28Z",
        fill: "#9AA0A6",
      },
      {
        d: "M16.59 9.28L9 9.28L9 14.63C13.22 14.63 16.59 13.22 16.59 11.25L16.59 9.28Z",
        fill: "#5B6066",
      },
      {
        d: "M16.59 9.28C16.59 11.15 13.19 12.66 9 12.66C4.81 12.66 1.41 11.15 1.41 9.28C1.41 7.42 4.81 5.91 9 5.91C13.19 5.91 16.59 7.42 16.59 9.28Z",
        fill: "#C3C8CD",
      },
      {
        d: "M17.16 8.02C17.16 10.11 13.51 11.81 9 11.81C4.5 11.81 0.84 10.11 0.84 8.02C0.84 5.92 4.5 4.22 9 4.22C13.51 4.22 17.16 5.92 17.16 8.02Z",
        fill: "#26282A",
      },
      { d: "M1.41 5.63L9 5.63L9 10.97C4.78 10.97 1.41 9.56 1.41 7.59L1.41 5.63Z", fill: "#9AA0A6" },
      {
        d: "M16.59 5.63L9 5.63L9 10.97C13.22 10.97 16.59 9.56 16.59 7.59L16.59 5.63Z",
        fill: "#5B6066",
      },
      {
        d: "M16.59 5.63C16.59 7.49 13.19 9 9 9C4.81 9 1.41 7.49 1.41 5.63C1.41 3.76 4.81 2.25 9 2.25C13.19 2.25 16.59 3.76 16.59 5.63Z",
        fill: "#C3C8CD",
      },
      {
        d: "M14.63 5.63C14.63 6.99 12.11 8.1 9 8.1C5.89 8.1 3.38 6.99 3.38 5.63C3.38 4.26 5.89 3.15 9 3.15C12.11 3.15 14.63 4.26 14.63 5.63Z",
        fill: "#E3E6E9",
      },
      {
        d: "M8.26 3.68L5.47 5.21L6.01 5.51L7.83 4.5L7.13 6.13L7.21 6.17L7.75 6.47L9.75 7.57L10.29 7.28L8.89 6.51L11.99 6.33L12.53 6.04L12.38 5.96L9.91 4.59L8.16 5.56L8.79 3.97L8.26 3.68ZM9.91 5.19L11.32 5.96L8.26 6.1L9.91 5.19Z",
        fill: "#1F7A0E",
      },
    ],
  },
  swap: {
    width: 17,
    height: 17,
    shapes: [
      {
        d: "M1.59 4.25L10.09 4.25L10.09 1.59L15.94 5.84L10.09 10.09L10.09 7.44L1.59 7.44L1.59 4.25Z",
        fill: "#C3C8CD",
      },
      {
        d: "M15.41 9.56L6.91 9.56L6.91 6.91L1.06 11.16L6.91 15.41L6.91 12.75L15.41 12.75L15.41 9.56Z",
        fill: "#9AA0A6",
      },
    ],
  },
  htlc: {
    width: 18,
    height: 18,
    shapes: [
      {
        d: "M3.94 5.34C3.94 1.91 6.41 0 9 0C11.59 0 14.06 1.91 14.06 5.34L14.06 8.44L11.81 8.44L11.81 5.34C11.81 3.15 10.35 2.25 9 2.25C7.65 2.25 6.19 3.15 6.19 5.34L6.19 8.44L3.94 8.44L3.94 5.34Z",
        fill: "#C3C8CD",
      },
      { d: "M11.81 5.34L14.06 5.34L14.06 8.44L11.81 8.44Z", fill: "#9AA0A6" },
      {
        d: "M1.69 8.44C1.69 7.59 2.25 7.31 3.09 7.31L13.78 7.31C14.63 7.31 15.19 7.59 15.19 8.44L15.19 16.88C15.19 17.72 14.63 18 13.78 18L3.09 18C2.25 18 1.69 17.72 1.69 16.88L1.69 8.44Z",
        fill: "#9AA0A6",
      },
      { d: "M15.19 8.44L16.88 7.31L16.88 16.03L15.19 17.72L15.19 8.44Z", fill: "#5B6066" },
      {
        d: "M3.09 7.31L4.78 6.19L16.31 6.19C16.88 6.47 16.88 7.03 16.88 7.31L15.19 8.44C15.19 7.59 14.63 7.31 13.78 7.31L3.09 7.31Z",
        fill: "#C3C8CD",
      },
      {
        d: "M12.66 12.66C12.66 14.99 10.77 16.88 8.44 16.88C6.11 16.88 4.22 14.99 4.22 12.66C4.22 10.33 6.11 8.44 8.44 8.44C10.77 8.44 12.66 10.33 12.66 12.66Z",
        fill: "#E3E6E9",
      },
      {
        d: "M11.67 12.66C11.67 14.44 10.22 15.89 8.44 15.89C6.65 15.89 5.2 14.44 5.2 12.66C5.2 10.87 6.65 9.42 8.44 9.42C10.22 9.42 11.67 10.87 11.67 12.66Z",
        fill: "#26282A",
      },
      {
        d: "M7.88 10.13L9 10.13L9 12.09L10.41 12.09L10.41 13.22L7.88 13.22L7.88 10.13Z",
        fill: "#E3E6E9",
      },
    ],
  },
  liquidity: {
    width: 18,
    height: 18,
    shapes: [
      { d: "M9 0C6.19 4.78 2.25 7.88 2.25 11.81C2.25 15.47 5.34 18 9 18L9 0Z", fill: "#2F8A1B" },
      {
        d: "M9 0C12.38 4.78 15.75 7.88 15.75 11.81C15.75 15.47 12.66 18 9 18L9 0Z",
        fill: "#1D55A8",
      },
      {
        d: "M9 2.81C6.75 6.19 3.94 8.72 3.94 11.81C3.94 14.34 6.19 16.31 9 16.31L9 2.81Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M9 2.81C11.25 6.19 14.06 8.72 14.06 11.81C14.06 14.34 11.81 16.31 9 16.31L9 2.81Z",
        fill: "var(--fp-accent-secondary-brand)",
      },
      {
        d: "M7.68 15.57C6.33 15.07 5.06 14.02 5.06 11.81L6.19 11.81C6.19 13.52 7.14 14.17 8.07 14.52L7.68 15.57Z",
        fill: "#C2FF9E",
      },
      {
        d: "M10.58 8.04L11.35 7.43C11.95 8.17 12.54 9.07 12.84 9.97L11.91 10.28C11.65 9.49 11.11 8.7 10.58 8.04Z",
        fill: "#A9D0FF",
      },
    ],
  },
  spork: {
    width: 18,
    height: 18,
    shapes: [
      {
        d: "M8.16 12.94L8.16 9.35L4.37 7.2L5.2 5.74L9 7.89L12.8 5.74L13.63 7.2L9.84 9.35L9.84 12.94L8.16 12.94Z",
        fill: "#9AA0A6",
      },
      { d: "M9 7.89L12.8 5.74L13.63 7.2L9.84 9.35L9 7.89Z", fill: "var(--fp-accent-brand)" },
      { d: "M9 10.73L12.38 12.66L9 14.58L5.63 12.66L9 10.73Z", fill: "#E3E6E9" },
      { d: "M5.63 12.66L9 14.58L9 17.67L5.63 15.75L5.63 12.66Z", fill: "#9AA0A6" },
      { d: "M12.38 12.66L9 14.58L9 17.67L12.38 15.75L12.38 12.66Z", fill: "#5B6066" },
      { d: "M3.66 2.01L7.03 3.94L3.66 5.86L0.28 3.94L3.66 2.01Z", fill: "#C3C8CD" },
      { d: "M0.28 3.94L3.66 5.86L3.66 8.96L0.28 7.03L0.28 3.94Z", fill: "#9AA0A6" },
      { d: "M7.03 3.94L3.66 5.86L3.66 8.96L7.03 7.03L7.03 3.94Z", fill: "#5B6066" },
      { d: "M14.34 2.01L17.72 3.94L14.34 5.86L10.97 3.94L14.34 2.01Z", fill: "#C2FF9E" },
      {
        d: "M10.97 3.94L14.34 5.86L14.34 8.96L10.97 7.03L10.97 3.94Z",
        fill: "var(--fp-accent-brand)",
      },
      { d: "M17.72 3.94L14.34 5.86L14.34 8.96L17.72 7.03L17.72 3.94Z", fill: "#2F8A1B" },
    ],
  },
  "token-contract": {
    width: 18,
    height: 18,
    shapes: [
      {
        d: "M14.91 10.41C14.91 14.45 11.63 17.72 7.59 17.72C3.56 17.72 0.28 14.45 0.28 10.41C0.28 6.37 3.56 3.09 7.59 3.09C11.63 3.09 14.91 6.37 14.91 10.41Z",
        fill: "#5B6066",
      },
      {
        d: "M14.91 9.28C14.91 13.32 11.63 16.59 7.59 16.59C3.56 16.59 0.28 13.32 0.28 9.28C0.28 5.24 3.56 1.97 7.59 1.97C11.63 1.97 14.91 5.24 14.91 9.28Z",
        fill: "#9AA0A6",
      },
      {
        d: "M12.38 9.28C12.38 11.92 10.24 14.06 7.59 14.06C4.95 14.06 2.81 11.92 2.81 9.28C2.81 6.64 4.95 4.5 7.59 4.5C10.24 4.5 12.38 6.64 12.38 9.28Z",
        fill: "#C3C8CD",
      },
      {
        d: "M18 4.78C18 7.42 15.86 9.56 13.22 9.56C10.58 9.56 8.44 7.42 8.44 4.78C8.44 2.14 10.58 0 13.22 0C15.86 0 18 2.14 18 4.78Z",
        fill: "#26282A",
      },
      {
        d: "M17.16 4.78C17.16 6.96 15.39 8.72 13.22 8.72C11.04 8.72 9.28 6.96 9.28 4.78C9.28 2.61 11.04 0.84 13.22 0.84C15.39 0.84 17.16 2.61 17.16 4.78Z",
        fill: "#C6FF1A",
      },
      { d: "M12.52 2.39L13.92 2.39L13.92 7.17L12.52 7.17Z", fill: "#1C2600" },
      { d: "M10.83 4.08L15.61 4.08L15.61 5.48L10.83 5.48Z", fill: "#1C2600" },
    ],
  },
  sentry: {
    width: 16.03,
    height: 18,
    shapes: [
      {
        d: "M8.72 9C8.72 10.24 7.71 11.25 6.47 11.25C5.23 11.25 4.22 10.24 4.22 9C4.22 7.76 5.23 6.75 6.47 6.75C7.71 6.75 8.72 7.76 8.72 9Z",
        fill: "#59635B",
      },
      {
        d: "M8.16 9C8.16 9.93 7.4 10.69 6.47 10.69C5.54 10.69 4.78 9.93 4.78 9C4.78 8.07 5.54 7.31 6.47 7.31C7.4 7.31 8.16 8.07 8.16 9Z",
        fill: "#2B322D",
      },
      {
        d: "M7.31 9C7.31 9.47 6.94 9.84 6.47 9.84C6 9.84 5.63 9.47 5.63 9C5.63 8.53 6 8.16 6.47 8.16C6.94 8.16 7.31 8.53 7.31 9Z",
        fill: "#465048",
      },
      {
        d: "M0.28 9C0.28 4.19 4.18 0.28 9 0.28C10.79 0.28 12.45 0.82 13.83 1.74C13.54 1.71 13.24 1.69 12.94 1.69C8.9 1.69 5.62 4.96 5.62 9C5.62 13.04 8.9 16.31 12.94 16.31C13.24 16.31 13.54 16.29 13.83 16.26C12.45 17.18 10.79 17.72 9 17.72C4.18 17.72 0.28 13.81 0.28 9Z",
        fill: "#59635B",
      },
      {
        d: "M0.98 9C0.98 4.57 4.57 0.98 9 0.98C10.05 0.98 11.05 1.19 11.96 1.55C8.16 1.9 5.17 5.1 5.17 9C5.17 12.9 8.16 16.1 11.96 16.45C11.05 16.81 10.05 17.02 9 17.02C4.57 17.02 0.98 13.43 0.98 9Z",
        fill: "#778278",
      },
      {
        d: "M5.99 12.09C5.99 13.46 4.88 14.57 3.52 14.57C2.15 14.57 1.04 13.46 1.04 12.09C1.04 10.73 2.15 9.62 3.52 9.62C4.88 9.62 5.99 10.73 5.99 12.09Z",
        fill: "#2B322D",
      },
      {
        d: "M5.37 12.09C5.37 13.12 4.54 13.95 3.52 13.95C2.49 13.95 1.66 13.12 1.66 12.09C1.66 11.07 2.49 10.24 3.52 10.24C4.54 10.24 5.37 11.07 5.37 12.09Z",
        fill: "#465048",
      },
      {
        d: "M4.81 12.09C4.81 12.81 4.23 13.39 3.52 13.39C2.8 13.39 2.22 12.81 2.22 12.09C2.22 11.38 2.8 10.8 3.52 10.8C4.23 10.8 4.81 11.38 4.81 12.09Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M3.57 11.7C3.57 11.95 3.37 12.15 3.12 12.15C2.87 12.15 2.67 11.95 2.67 11.7C2.67 11.45 2.87 11.25 3.12 11.25C3.37 11.25 3.57 11.45 3.57 11.7Z",
        fill: "#C2FF9E",
      },
      {
        d: "M13.12 2.77L14.44 2.3C15.9 6.39 15.9 11.61 14.44 15.7L13.12 15.23C14.47 11.45 14.47 6.55 13.12 2.77Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M14.01 5.11L14.45 5.02C14.96 7.58 14.96 10.42 14.45 12.98L14.01 12.89C14.51 10.39 14.51 7.61 14.01 5.11Z",
        fill: "#C2FF9E",
      },
    ],
  },
};

/**
 * Registers the built-in chip artwork with FpBadge and exports the vector paths by chip name.
 *
 * @module
 */

FpBadge.registerChips(CHIP_ART);

export { CHIP_ART };
