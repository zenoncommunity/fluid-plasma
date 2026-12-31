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
interface LiquidDropsHost {
  /** False without WebGL2; views then paint with the 2D canvas API. */
  readonly available: boolean;
  /** Stops pending work and releases resources. */
  dispose(): void;
}

interface Host extends LiquidDropsHost {
  surface: SharedSurface | null;
}

/** A handle on the shared offscreen WebGL2 context that all liquid drop views draw through. */
function createLiquidDropsHost(): LiquidDropsHost {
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
interface LiquidOutlineOptions {
  /** Centre of the current entry: a y offset in CSS px, or the element to follow. */
  target?: number | Element;
  /** x of the rail in CSS px. */
  railX?: number;
  /** Shared rendering context for liquid effects. */
  host?: LiquidDropsHost;
}

/** Controls and live state for the liquid outline. */
interface LiquidOutlineHandle {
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
function mountLiquidOutline(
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
type LiquidProgressVariant = "channel" | "feed";

/** Configuration for liquid progress. */
interface LiquidProgressOptions {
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
interface LiquidProgressHandle {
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
function mountLiquidProgress(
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

const BOLT_ART = {
  width: 64,
  height: 68,
  fill: { top: 3, bottom: 63 },
  sides: [
    { d: "M36 3L13 37L18 39.5L41 5.5L36 3Z", fill: "var(--_bolt-shade)" },
    { d: "M13 37L28 37L33 39.5L18 39.5L13 37Z", fill: "var(--_bolt-shade)" },
    { d: "M28 37L20 63L25 65.5L33 39.5L28 37Z", fill: "var(--_bolt-shade)" },
    { d: "M20 63L49 26L54 28.5L25 65.5L20 63Z", fill: "var(--_bolt-shade)" },
    { d: "M49 26L34 26L39 28.5L54 28.5L49 26Z", fill: "var(--_bolt-shade)" },
    { d: "M34 26L43 3L48 5.5L39 28.5L34 26Z", fill: "var(--_bolt-shade)" },
    { d: "M43 3L36 3L41 5.5L48 5.5L43 3Z", fill: "var(--_bolt-shade)" },
  ],
  litSides: [
    { d: "M36 3L13 37L18 39.5L41 5.5L36 3Z", fill: "var(--_bolt-side)" },
    { d: "M13 37L28 37L33 39.5L18 39.5L13 37Z", fill: "var(--_bolt-side)" },
    { d: "M28 37L20 63L25 65.5L33 39.5L28 37Z", fill: "var(--_bolt-side)" },
    { d: "M20 63L49 26L54 28.5L25 65.5L20 63Z", fill: "var(--_bolt-side)" },
    { d: "M49 26L34 26L39 28.5L54 28.5L49 26Z", fill: "var(--_bolt-side)" },
    { d: "M34 26L43 3L48 5.5L39 28.5L34 26Z", fill: "var(--_bolt-side)" },
    { d: "M43 3L36 3L41 5.5L48 5.5L43 3Z", fill: "var(--_bolt-side)" },
  ],
  face: { d: "M36 3L13 37L28 37L20 63L49 26L34 26L43 3L36 3Z", fill: "var(--_bolt-empty)" },
  litFace: { d: "M36 3L13 37L28 37L20 63L49 26L34 26L43 3L36 3Z", fill: "var(--_bolt-lit)" },
  outline: {
    d: "M36 3L13 37L28 37L20 63L49 26L34 26L43 3L36 3Z",
    stroke: "var(--_bolt-lit)",
    strokeWidth: 1.6,
    cap: "round",
    join: "round",
  },
} as const;

/**
 * Registers `<fp-meter>` and exports the corresponding element class.
 *
 * @module
 */

/**
 * A measured amount within a known range, such as plasma. It turns to a warning
 * color at or below `low`. Without a reading it stops being a meter and becomes
 * a named group that says why.
 *
 * Anatomy from `09.06 Meter` in `design/fluid-plasma.figcraft`. The bolt from
 * the `Plasma fill` art in `design/primitives`.
 */
export class FpMeter extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-meter";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "value",
    "min",
    "max",
    "low",
    "loading",
    "unavailable",
    "appearance",
  ];

  /** What is measured. @property */
  label: string = "";
  /** The reading. @property */
  value: number = 0;
  /** Bottom of the range. @property */
  min: number = 0;
  /** Top of the range. @property */
  max: number = 100;
  /** Readings at or below this, and above `min`, are low. @property */
  low: number = 10;
  /** The reading is on its way. @property */
  loading: boolean = false;
  /** The reading could not be taken. @property */
  unavailable: boolean = false;
  /** A level track, or a plasma bolt that fills from the bottom. @property */
  appearance: "track" | "bolt" = "track";

  #liquid: LiquidProgressHandle | null = null;
  #liquidCanvas: HTMLCanvasElement | null = null;
  #liquidState = "";
  #boltSvg: SVGSVGElement | null = null;
  #boltLit: boolean | null = null;

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    this.#disposeLiquid();
    this.#boltSvg = null;
    this.#boltLit = null;
    super.disconnectedCallback();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #disposeLiquid(): void {
    this.#liquid?.dispose();
    this.#liquidCanvas?.remove();
    this.#liquid = null;
    this.#liquidCanvas = null;
    this.#liquidState = "";
  }

  #build(): void {
    if (!this.isConnected) return;
    const span = Math.max(0, this.max - this.min);
    const value = Math.min(this.max, Math.max(this.min, this.value || 0));
    const ratio = span ? (value - this.min) / span : 0;
    const state = this.loading
      ? "loading"
      : this.unavailable
        ? "unavailable"
        : value <= this.min
          ? "empty"
          : value >= this.max
            ? "full"
            : value <= this.low
              ? "low"
              : "normal";
    const reading =
      state === "loading"
        ? "Loading"
        : state === "unavailable"
          ? "Unavailable"
          : `${value.toLocaleString("en-US")} of ${this.max.toLocaleString("en-US")}`;
    const measured = state !== "loading" && state !== "unavailable";
    this.setState(state);
    setAttr(this, "role", measured ? "meter" : "group");
    setAttr(this, "aria-label", measured ? this.label : `${this.label}: ${reading}`);
    setAttr(this, "aria-valuemin", measured ? String(this.min) : null);
    setAttr(this, "aria-valuemax", measured ? String(this.max) : null);
    setAttr(this, "aria-valuenow", measured ? String(value) : null);
    setAttr(this, "aria-valuetext", measured ? reading : null);
    setAttr(this, "aria-busy", this.loading ? "true" : null);
    const head = ensurePart(this, "span", "head");
    setText(ensurePart(head, "span", "label"), this.label);
    setText(ensurePart(head, "span", "reading"), reading);
    if (this.appearance === "bolt") {
      this.#disposeLiquid();
      removePart(this, "track");
      this.#bolt(measured ? ratio : 0);
      return;
    }
    this.querySelector(":scope > svg")?.remove();
    this.#boltSvg = null;
    this.#boltLit = null;
    const track = ensurePart(this, "span", "track");
    const fill = ensurePart(track, "span", "fill");
    const width = measured ? `${ratio * 100}%` : "";
    if (fill.style.inlineSize !== width) fill.style.inlineSize = width;
    const liquidValue = state === "loading" ? null : ratio;
    if (state === "unavailable") {
      this.#disposeLiquid();
      return;
    }
    if (!this.#liquidCanvas?.isConnected) {
      this.#disposeLiquid();
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      track.append(canvas);
      this.#liquidCanvas = canvas;
      this.#liquid = mountLiquidProgress(canvas, {
        variant: "channel",
        value: liquidValue,
        settle: true,
      });
    } else {
      if (this.#liquidState !== state) this.#liquid?.recolour();
      if (this.#liquid && this.#liquid.value !== liquidValue) this.#liquid.setValue(liquidValue);
    }
    this.#liquidState = state;
  }

  #bolt(ratio: number): void {
    const { width, height, fill } = BOLT_ART;
    const svg = ensureArt(this, `0 0 ${width} ${height}`);
    const fresh = this.#boltSvg !== svg;
    const hasLit = ratio > 0;
    const cut = fill.bottom - ratio * (fill.bottom - fill.top);
    const layer = (name: string, tag: "g" | "svg", shapes: readonly ArtShape[], draw: boolean) => {
      let node = svg.querySelector(`:scope > [data-fp-part="${name}"]`);
      const created = !node;
      if (!node) node = svg.appendChild(svgNode(tag, name));
      if (created || draw) drawShapes(node, shapes);
      return node;
    };
    const litChanged = fresh || this.#boltLit !== hasLit;
    const lit = (name: string, shapes: readonly ArtShape[]) => {
      const window = layer(name, "svg", hasLit ? shapes : [], litChanged);
      setAttr(window, "y", String(cut));
      setAttr(window, "width", String(width));
      setAttr(window, "height", String(height - cut));
      setAttr(window, "viewBox", `0 ${cut} ${width} ${height - cut}`);
    };
    layer("sides", "g", BOLT_ART.sides, fresh);
    lit("lit-sides", BOLT_ART.litSides);
    layer("face", "g", [BOLT_ART.face], fresh);
    lit("lit-face", [BOLT_ART.litFace]);
    layer("outline", "g", [BOLT_ART.outline], fresh);
    this.#boltSvg = svg;
    this.#boltLit = hasLit;
  }
}

FpMeter.define();
