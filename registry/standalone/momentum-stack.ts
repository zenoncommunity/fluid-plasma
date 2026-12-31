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

interface MomentumPart {
  readonly width: number;
  readonly height: number;
  readonly shapes: readonly ArtShape[];
}

/** Part family rendered by an `fp-momentum` isometric block. */
type FpMomentumType = "momentum" | "anchor" | "contract" | "account" | "link";

const MOMENTUM_ART: Readonly<Record<FpMomentumType, Readonly<Record<string, MomentumPart>>>> = {
  momentum: {
    empty: {
      width: 84,
      height: 114,
      shapes: [
        { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#3C423A" },
        { d: "M2.2 25L42 48L42 112L2.2 89L2.2 25Z", fill: "#262B25" },
        { d: "M42 48L81.8 25L81.8 89L42 112L42 48Z", fill: "#181B17" },
        {
          d: "M2.2 25L42 2L81.8 25",
          stroke: "#8A9585",
          strokeWidth: 1.3,
          cap: "round",
          join: "round",
        },
        { d: "M2.2 25L42 48L81.8 25", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
    light: {
      width: 84,
      height: 114,
      shapes: [
        { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#3C423A" },
        { d: "M2.2 25L42 48L42 112L2.2 89L2.2 25Z", fill: "#262B25" },
        { d: "M42 48L81.8 25L81.8 89L42 112L42 48Z", fill: "#181B17" },
        {
          d: "M2.2 25L42 2L81.8 25",
          stroke: "#8A9585",
          strokeWidth: 1.3,
          cap: "round",
          join: "round",
        },
        { d: "M2.2 25L42 48L81.8 25", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
        { d: "M42 46L62.8 58L42 70L21.2 58L42 46Z", fill: "#4CB826" },
        { d: "M21.2 58L42 70L42 78L21.2 66L21.2 58Z", fill: "#236B0E" },
        { d: "M42 70L62.8 58L62.8 66L42 78L42 70Z", fill: "#103606" },
        {
          d: "M21.2 58L42 46L62.8 58",
          stroke: "#B8FF9C",
          strokeWidth: 1,
          cap: "round",
          join: "round",
        },
        { d: "M21.2 58L42 70L62.8 58", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
    medium: {
      width: 84,
      height: 114,
      shapes: [
        { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#3C423A" },
        { d: "M2.2 25L42 48L42 112L2.2 89L2.2 25Z", fill: "#262B25" },
        { d: "M42 48L81.8 25L81.8 89L42 112L42 48Z", fill: "#181B17" },
        {
          d: "M2.2 25L42 2L81.8 25",
          stroke: "#8A9585",
          strokeWidth: 1.3,
          cap: "round",
          join: "round",
        },
        { d: "M2.2 25L42 48L81.8 25", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
        { d: "M42 46L62.8 58L42 70L21.2 58L42 46Z", fill: "#4CB826" },
        { d: "M21.2 58L42 70L42 78L21.2 66L21.2 58Z", fill: "#236B0E" },
        { d: "M42 70L62.8 58L62.8 66L42 78L42 70Z", fill: "#103606" },
        {
          d: "M21.2 58L42 46L62.8 58",
          stroke: "#B8FF9C",
          strokeWidth: 1,
          cap: "round",
          join: "round",
        },
        { d: "M21.2 58L42 70L62.8 58", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
        { d: "M42 32L62.8 44L42 56L21.2 44L42 32Z", fill: "#4CB826" },
        { d: "M21.2 44L42 56L42 64L21.2 52L21.2 44Z", fill: "#236B0E" },
        { d: "M42 56L62.8 44L62.8 52L42 64L42 56Z", fill: "#103606" },
        {
          d: "M21.2 44L42 32L62.8 44",
          stroke: "#B8FF9C",
          strokeWidth: 1,
          cap: "round",
          join: "round",
        },
        { d: "M21.2 44L42 56L62.8 44", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
    full: {
      width: 84,
      height: 114,
      shapes: [
        { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#3C423A" },
        { d: "M2.2 25L42 48L42 112L2.2 89L2.2 25Z", fill: "#262B25" },
        { d: "M42 48L81.8 25L81.8 89L42 112L42 48Z", fill: "#181B17" },
        {
          d: "M2.2 25L42 2L81.8 25",
          stroke: "#8A9585",
          strokeWidth: 1.3,
          cap: "round",
          join: "round",
        },
        { d: "M2.2 25L42 48L81.8 25", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
        { d: "M42 46L62.8 58L42 70L21.2 58L42 46Z", fill: "#4CB826" },
        { d: "M21.2 58L42 70L42 78L21.2 66L21.2 58Z", fill: "#236B0E" },
        { d: "M42 70L62.8 58L62.8 66L42 78L42 70Z", fill: "#103606" },
        {
          d: "M21.2 58L42 46L62.8 58",
          stroke: "#B8FF9C",
          strokeWidth: 1,
          cap: "round",
          join: "round",
        },
        { d: "M21.2 58L42 70L62.8 58", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
        { d: "M42 32L62.8 44L42 56L21.2 44L42 32Z", fill: "#4CB826" },
        { d: "M21.2 44L42 56L42 64L21.2 52L21.2 44Z", fill: "#236B0E" },
        { d: "M42 56L62.8 44L62.8 52L42 64L42 56Z", fill: "#103606" },
        {
          d: "M21.2 44L42 32L62.8 44",
          stroke: "#B8FF9C",
          strokeWidth: 1,
          cap: "round",
          join: "round",
        },
        { d: "M21.2 44L42 56L62.8 44", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
        { d: "M42 18L62.8 30L42 42L21.2 30L42 18Z", fill: "#4CB826" },
        { d: "M21.2 30L42 42L42 50L21.2 38L21.2 30Z", fill: "#236B0E" },
        { d: "M42 42L62.8 30L62.8 38L42 50L42 42Z", fill: "#103606" },
        {
          d: "M21.2 30L42 18L62.8 30",
          stroke: "#B8FF9C",
          strokeWidth: 1,
          cap: "round",
          join: "round",
        },
        { d: "M21.2 30L42 42L62.8 30", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
    live: {
      width: 84,
      height: 114,
      shapes: [
        { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#3C423A" },
        { d: "M2.2 25L42 48L42 112L2.2 89L2.2 25Z", fill: "#262B25" },
        { d: "M42 48L81.8 25L81.8 89L42 112L42 48Z", fill: "#181B17" },
        {
          d: "M2.2 25L42 2L81.8 25",
          stroke: "#8A9585",
          strokeWidth: 1.3,
          cap: "round",
          join: "round",
        },
        { d: "M2.2 25L42 48L81.8 25", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
        { d: "M42 46L62.8 58L42 70L21.2 58L42 46Z", fill: "#8CFF66" },
        { d: "M21.2 58L42 70L42 78L21.2 66L21.2 58Z", fill: "#43B01F" },
        { d: "M42 70L62.8 58L62.8 66L42 78L42 70Z", fill: "#22600F" },
        {
          d: "M21.2 58L42 46L62.8 58",
          stroke: "#EFFFE8",
          strokeWidth: 1,
          cap: "round",
          join: "round",
        },
        { d: "M21.2 58L42 70L62.8 58", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
        { d: "M42 32L62.8 44L42 56L21.2 44L42 32Z", fill: "#8CFF66" },
        { d: "M21.2 44L42 56L42 64L21.2 52L21.2 44Z", fill: "#43B01F" },
        { d: "M42 56L62.8 44L62.8 52L42 64L42 56Z", fill: "#22600F" },
        {
          d: "M21.2 44L42 32L62.8 44",
          stroke: "#EFFFE8",
          strokeWidth: 1,
          cap: "round",
          join: "round",
        },
        { d: "M21.2 44L42 56L62.8 44", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
    next: {
      width: 84,
      height: 114,
      shapes: [
        { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#0D1F08" },
        {
          d: "M42 2L81.8 25L42 48L2.2 25L42 2Z",
          stroke: "var(--fp-accent-brand)",
          strokeWidth: 1.4,
          dash: "5 4",
          join: "round",
        },
        { d: "M2.2 25L42 48L42 112L2.2 89L2.2 25Z", fill: "#081405" },
        {
          d: "M2.2 25L42 48L42 112L2.2 89L2.2 25Z",
          stroke: "var(--fp-accent-brand)",
          strokeWidth: 1.4,
          dash: "5 4",
          join: "round",
        },
        { d: "M42 48L81.8 25L81.8 89L42 112L42 48Z", fill: "#040A03" },
        {
          d: "M42 48L81.8 25L81.8 89L42 112L42 48Z",
          stroke: "var(--fp-accent-brand)",
          strokeWidth: 1.4,
          dash: "5 4",
          join: "round",
        },
        { d: "M42 46L62.8 58L42 70L21.2 58L42 46Z", fill: "#4CB826" },
        { d: "M21.2 58L42 70L42 78L21.2 66L21.2 58Z", fill: "#236B0E" },
        { d: "M42 70L62.8 58L62.8 66L42 78L42 70Z", fill: "#103606" },
        {
          d: "M21.2 58L42 46L62.8 58",
          stroke: "#B8FF9C",
          strokeWidth: 1,
          cap: "round",
          join: "round",
        },
        { d: "M21.2 58L42 70L62.8 58", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
  },
  anchor: {
    attested: {
      width: 84,
      height: 86,
      shapes: [
        { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#E0720C" },
        { d: "M2.2 25L42 48L42 84L2.2 61L2.2 25Z", fill: "#874104" },
        { d: "M42 48L81.8 25L81.8 61L42 84L42 48Z", fill: "#401D01" },
        {
          d: "M2.2 25L42 2L81.8 25",
          stroke: "#FFC98C",
          strokeWidth: 1.4,
          cap: "round",
          join: "round",
        },
        { d: "M2.2 25L42 48L81.8 25", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
        {
          d: "M28.08 59.84C28.08 64.31 25.28 63.57 23.02 62.98C20.55 62.33 19.15 62.1 19.15 65C19.15 65.51 18.79 65.72 18.34 65.47C17.89 65.21 17.53 64.58 17.53 64.06C17.53 61.17 16.13 59.78 13.66 57.58C11.41 55.56 8.6 53.06 8.6 48.59C8.6 48.07 8.96 47.86 9.41 48.12C9.86 48.38 10.22 49.01 10.22 49.53C10.22 52.42 11.62 53.81 14.09 56.01C15.24 57.04 16.54 58.2 17.53 59.68L17.53 51.87L14.28 50C13.83 49.74 13.47 49.11 13.47 48.59C13.47 48.07 13.83 47.86 14.28 48.12L17.53 50L17.53 46.58C16.18 45.33 15.33 43.3 15.53 41.81C15.73 40.31 16.93 39.81 18.34 40.62C19.75 41.43 20.95 43.32 21.15 45.05C21.36 46.78 20.51 47.83 19.15 47.52L19.15 50.93L22.4 52.81C22.85 53.07 23.21 53.7 23.21 54.22C23.21 54.73 22.85 54.94 22.4 54.68L19.15 52.81L19.15 60.62C20.15 60.28 21.44 60.62 22.59 60.92C25.06 61.57 26.46 61.8 26.46 58.9C26.46 58.38 26.82 58.18 27.27 58.43C27.72 58.69 28.08 59.32 28.08 59.84Z",
          fill: "#FFD9AD",
        },
      ],
    },
    pending: {
      width: 84,
      height: 86,
      shapes: [
        { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#1C1004" },
        {
          d: "M42 2L81.8 25L42 48L2.2 25L42 2Z",
          stroke: "#FF8B1F",
          strokeWidth: 1.4,
          dash: "5 4",
          join: "round",
        },
        { d: "M2.2 25L42 48L42 84L2.2 61L2.2 25Z", fill: "#140B03" },
        {
          d: "M2.2 25L42 48L42 84L2.2 61L2.2 25Z",
          stroke: "#FF8B1F",
          strokeWidth: 1.4,
          dash: "5 4",
          join: "round",
        },
        { d: "M42 48L81.8 25L81.8 61L42 84L42 48Z", fill: "#0D0702" },
        {
          d: "M42 48L81.8 25L81.8 61L42 84L42 48Z",
          stroke: "#FF8B1F",
          strokeWidth: 1.4,
          dash: "5 4",
          join: "round",
        },
      ],
    },
  },
  contract: {
    solid: {
      width: 84,
      height: 80,
      shapes: [
        { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#C92B9F" },
        { d: "M2.2 25L42 48L42 78L2.2 55L2.2 25Z", fill: "#7A1460" },
        { d: "M42 48L81.8 25L81.8 55L42 78L42 48Z", fill: "#420933" },
        {
          d: "M2.2 25L42 2L81.8 25",
          stroke: "#FF9BE6",
          strokeWidth: 1.4,
          cap: "round",
          join: "round",
        },
        { d: "M2.2 25L42 48L81.8 25", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
    usage: {
      width: 84,
      height: 80,
      shapes: [
        { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#C92B9F" },
        { d: "M2.2 25L42 48L42 78L2.2 55L2.2 25Z", fill: "#7A1460" },
        { d: "M42 48L81.8 25L81.8 55L42 78L42 48Z", fill: "#420933" },
        {
          d: "M2.2 25L42 2L81.8 25",
          stroke: "#FF9BE6",
          strokeWidth: 1.4,
          cap: "round",
          join: "round",
        },
        { d: "M2.2 25L42 48L81.8 25", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
        {
          d: "M21.48 22.12L21.48 22.12L22.12 21.82L22.85 21.6L23.65 21.46L24.47 21.41L25.3 21.46L26.09 21.6L26.82 21.82L27.46 22.12L46.98 33.39L47.51 33.76L47.9 34.19L48.14 34.64L48.22 35.12L48.14 35.6L47.9 36.05L47.51 36.48L46.98 36.84L46.98 36.84L46.34 37.15L45.61 37.37L44.82 37.51L43.99 37.56L43.17 37.51L42.37 37.37L41.64 37.15L41 36.84L21.48 25.57L20.96 25.21L20.57 24.78L20.33 24.33L20.25 23.85L20.33 23.37L20.57 22.92L20.96 22.49L21.48 22.12Z",
          fill: "#3D0B30",
        },
        {
          d: "M21.48 22.12L21.48 22.12L22.12 21.82L22.85 21.6L23.65 21.46L24.47 21.41L25.3 21.46L26.09 21.6L26.82 21.82L27.46 22.12L35.51 26.77L36.03 27.14L36.42 27.56L36.66 28.02L36.74 28.5L36.66 28.97L36.42 29.43L36.03 29.85L35.51 30.22L35.51 30.22L34.87 30.52L34.14 30.75L33.34 30.89L32.52 30.94L31.69 30.89L30.9 30.75L30.17 30.52L29.53 30.22L21.48 25.57L20.96 25.21L20.57 24.78L20.33 24.33L20.25 23.85L20.33 23.37L20.57 22.92L20.96 22.49L21.48 22.12Z",
          fill: "var(--fp-accent-secondary-brand)",
        },
        {
          d: "M21.48 22.12L21.48 22.12L22.12 21.82L22.85 21.6L23.65 21.46L24.47 21.41L25.3 21.46L26.09 21.6L26.82 21.82L27.46 22.12L35.51 26.77L36.03 27.14L36.42 27.56L36.66 28.02L36.74 28.5L36.66 28.97L36.42 29.43L36.03 29.85L35.51 30.22",
          stroke: "#99C8FF",
          strokeWidth: 1.1,
          cap: "round",
          join: "round",
        },
      ],
    },
    draft: {
      width: 84,
      height: 80,
      shapes: [
        { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#230A1C" },
        {
          d: "M42 2L81.8 25L42 48L2.2 25L42 2Z",
          stroke: "var(--fp-accent-tertiary-brand)",
          strokeWidth: 1.4,
          dash: "5 4",
          join: "round",
        },
        { d: "M2.2 25L42 48L42 78L2.2 55L2.2 25Z", fill: "#190714" },
        {
          d: "M2.2 25L42 48L42 78L2.2 55L2.2 25Z",
          stroke: "var(--fp-accent-tertiary-brand)",
          strokeWidth: 1.4,
          dash: "5 4",
          join: "round",
        },
        { d: "M42 48L81.8 25L81.8 55L42 78L42 48Z", fill: "#10040D" },
        {
          d: "M42 48L81.8 25L81.8 55L42 78L42 48Z",
          stroke: "var(--fp-accent-tertiary-brand)",
          strokeWidth: 1.4,
          dash: "5 4",
          join: "round",
        },
      ],
    },
  },
  account: {
    send: {
      width: 56,
      height: 60,
      shapes: [
        { d: "M28 2L54 17L28 32L2 17L28 2Z", fill: "#4CB826" },
        { d: "M2 17L28 32L28 58L2 43L2 17Z", fill: "#236B0E" },
        { d: "M28 32L54 17L54 43L28 58L28 32Z", fill: "#103606" },
        { d: "M2 17L28 2L54 17", stroke: "#B8FF9C", strokeWidth: 1.3, cap: "round", join: "round" },
        { d: "M2 17L28 32L54 17", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
    receive: {
      width: 56,
      height: 60,
      shapes: [
        { d: "M28 2L54 17L28 32L2 17L28 2Z", fill: "#236B0E" },
        { d: "M2 17L28 32L28 58L2 43L2 17Z", fill: "#144208" },
        { d: "M28 32L54 17L54 43L28 58L28 32Z", fill: "#0A2104" },
        {
          d: "M2 17L28 2L54 17",
          stroke: "var(--fp-accent-brand)",
          strokeWidth: 1.3,
          cap: "round",
          join: "round",
        },
        { d: "M2 17L28 32L54 17", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
    "in-transit": {
      width: 56,
      height: 60,
      shapes: [
        { d: "M28 2L54 17L28 32L2 17L28 2Z", fill: "#08172B" },
        {
          d: "M28 2L54 17L28 32L2 17L28 2Z",
          stroke: "var(--fp-accent-secondary-brand)",
          strokeWidth: 1.3,
          dash: "5 4",
          join: "round",
        },
        { d: "M2 17L28 32L28 58L2 43L2 17Z", fill: "#05101F" },
        {
          d: "M2 17L28 32L28 58L2 43L2 17Z",
          stroke: "var(--fp-accent-secondary-brand)",
          strokeWidth: 1.3,
          dash: "5 4",
          join: "round",
        },
        { d: "M28 32L54 17L54 43L28 58L28 32Z", fill: "#030A14" },
        {
          d: "M28 32L54 17L54 43L28 58L28 32Z",
          stroke: "var(--fp-accent-secondary-brand)",
          strokeWidth: 1.3,
          dash: "5 4",
          join: "round",
        },
      ],
    },
    unconfirmed: {
      width: 56,
      height: 60,
      shapes: [
        { d: "M28 2L54 17L28 32L2 17L28 2Z", fill: "#0D1F08" },
        {
          d: "M28 2L54 17L28 32L2 17L28 2Z",
          stroke: "var(--fp-accent-brand)",
          strokeWidth: 1.3,
          dash: "5 4",
          join: "round",
        },
        { d: "M2 17L28 32L28 58L2 43L2 17Z", fill: "#081405" },
        {
          d: "M2 17L28 32L28 58L2 43L2 17Z",
          stroke: "var(--fp-accent-brand)",
          strokeWidth: 1.3,
          dash: "5 4",
          join: "round",
        },
        { d: "M28 32L54 17L54 43L28 58L28 32Z", fill: "#040A03" },
        {
          d: "M28 32L54 17L54 43L28 58L28 32Z",
          stroke: "var(--fp-accent-brand)",
          strokeWidth: 1.3,
          dash: "5 4",
          join: "round",
        },
      ],
    },
    "contract-call": {
      width: 56,
      height: 60,
      shapes: [
        { d: "M28 2L54 17L28 32L2 17L28 2Z", fill: "#C92B9F" },
        { d: "M2 17L28 32L28 58L2 43L2 17Z", fill: "#7A1460" },
        { d: "M28 32L54 17L54 43L28 58L28 32Z", fill: "#420933" },
        { d: "M2 17L28 2L54 17", stroke: "#FF9BE6", strokeWidth: 1.3, cap: "round", join: "round" },
        { d: "M2 17L28 32L54 17", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
    "contract-receive": {
      width: 56,
      height: 60,
      shapes: [
        { d: "M28 2L54 17L28 32L2 17L28 2Z", fill: "#241320" },
        { d: "M2 17L28 32L28 58L2 43L2 17Z", fill: "#170B14" },
        { d: "M28 32L54 17L54 43L28 58L28 32Z", fill: "#0E060C" },
        { d: "M2 17L28 2L54 17", stroke: "#FF9BE6", strokeWidth: 1.3, cap: "round", join: "round" },
        { d: "M2 17L28 32L54 17", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
    failed: {
      width: 56,
      height: 60,
      shapes: [
        { d: "M28 2L54 17L28 32L2 17L28 2Z", fill: "#A82D2F" },
        { d: "M2 17L28 32L28 58L2 43L2 17Z", fill: "#66181A" },
        { d: "M28 32L54 17L54 43L28 58L28 32Z", fill: "#360A0B" },
        { d: "M2 17L28 2L54 17", stroke: "#FF9EA0", strokeWidth: 1.3, cap: "round", join: "round" },
        { d: "M2 17L28 32L54 17", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
    legacy: {
      width: 56,
      height: 60,
      shapes: [
        { d: "M28 2L54 17L28 32L2 17L28 2Z", fill: "#E0720C" },
        { d: "M2 17L28 32L28 58L2 43L2 17Z", fill: "#874104" },
        { d: "M28 32L54 17L54 43L28 58L28 32Z", fill: "#401D01" },
        { d: "M2 17L28 2L54 17", stroke: "#FFC98C", strokeWidth: 1.3, cap: "round", join: "round" },
        { d: "M2 17L28 32L54 17", stroke: "var(--fp-white)", strokeWidth: 0.6, opacity: 0.14 },
      ],
    },
  },
  link: {
    received: {
      width: 96,
      height: 24,
      shapes: [
        { d: "M8 12L88 12", stroke: "var(--fp-accent-brand)", strokeWidth: 2.5, cap: "round" },
        {
          d: "M12 12C12 14.21 10.21 16 8 16C5.79 16 4 14.21 4 12C4 9.79 5.79 8 8 8C10.21 8 12 9.79 12 12Z",
          fill: "var(--fp-accent-brand)",
        },
        {
          d: "M92 12C92 14.21 90.21 16 88 16C85.79 16 84 14.21 84 12C84 9.79 85.79 8 88 8C90.21 8 92 9.79 92 12Z",
          fill: "var(--fp-accent-brand)",
        },
      ],
    },
    "in-transit": {
      width: 96,
      height: 24,
      shapes: [
        {
          d: "M8 12L88 12",
          stroke: "var(--fp-accent-secondary-brand)",
          strokeWidth: 2.5,
          dash: "5.2 6.23",
          dashOffset: 2.6,
          cap: "round",
        },
        {
          d: "M12 12C12 14.21 10.21 16 8 16C5.79 16 4 14.21 4 12C4 9.79 5.79 8 8 8C10.21 8 12 9.79 12 12Z",
          fill: "var(--fp-accent-secondary-brand)",
        },
        {
          d: "M92 12C92 14.21 90.21 16 88 16C85.79 16 84 14.21 84 12C84 9.79 85.79 8 88 8C90.21 8 92 9.79 92 12Z",
          fill: "var(--fp-accent-secondary-brand)",
        },
      ],
    },
    sequence: {
      width: 96,
      height: 24,
      shapes: [
        { d: "M8 12L88 12", stroke: "#5C665A", strokeWidth: 2.5, cap: "round" },
        {
          d: "M12 12C12 14.21 10.21 16 8 16C5.79 16 4 14.21 4 12C4 9.79 5.79 8 8 8C10.21 8 12 9.79 12 12Z",
          fill: "#5C665A",
        },
        {
          d: "M92 12C92 14.21 90.21 16 88 16C85.79 16 84 14.21 84 12C84 9.79 85.79 8 88 8C90.21 8 92 9.79 92 12Z",
          fill: "#5C665A",
        },
      ],
    },
    confirm: {
      width: 96,
      height: 24,
      shapes: [
        { d: "M48 2L48 18", stroke: "var(--fp-accent-brand)", strokeWidth: 2.5 },
        { d: "M43 16L53 16L48 23L43 16Z", fill: "var(--fp-accent-brand)" },
      ],
    },
  },
};

/** Composite state rendered by an `fp-momentum-stack` isometric assembly. */
type FpMomentumStackState =
  | "momentum"
  | "anchored"
  | "contract"
  | "pending"
  | "draft"
  | "live"
  | "next";
/** Plasma/PoW usage indicator layer shown on a momentum stack. */
type FpMomentumStackUsage = "all-plasma" | "mostly-plasma" | "mostly-pow" | "all-pow";
/** Shadow layer variant beneath a momentum stack. */
type FpMomentumStackShadow =
  | "plain"
  | "attested"
  | "pending"
  | "next"
  | "selected"
  | "block-count"
  | "fill-meter"
  | "in-transit";

interface StackPreset {
  readonly anchor?: string;
  readonly momentum: string;
  readonly usage?: FpMomentumStackUsage;
  readonly contract?: string;
  readonly shadow: FpMomentumStackShadow;
}

const STACK_LAYOUT = {
  width: 84,
  height: 268,
  shadow: 218,
  anchor: 132,
  momentum: { anchored: 62, free: 104 },
  contract: -62,
};

const STACK_PRESETS: Readonly<Record<FpMomentumStackState, StackPreset>> = {
  momentum: { momentum: "full", usage: "mostly-plasma", shadow: "plain" },
  anchored: { anchor: "attested", momentum: "full", usage: "mostly-plasma", shadow: "attested" },
  contract: {
    anchor: "attested",
    momentum: "full",
    usage: "mostly-plasma",
    contract: "usage",
    shadow: "attested",
  },
  pending: {
    anchor: "pending",
    momentum: "full",
    usage: "mostly-plasma",
    contract: "solid",
    shadow: "pending",
  },
  draft: {
    anchor: "attested",
    momentum: "full",
    usage: "mostly-plasma",
    contract: "draft",
    shadow: "attested",
  },
  live: { momentum: "live", usage: "mostly-plasma", contract: "draft", shadow: "plain" },
  next: { momentum: "next", shadow: "next" },
};

const USAGE_ART: Readonly<Record<FpMomentumStackUsage, MomentumPart>> = {
  "all-plasma": {
    width: 84,
    height: 114,
    shapes: [
      {
        d: "M5.75 79.76L5.75 38.38L5.8 37.83L5.95 37.35L6.18 36.97L6.51 36.7L6.9 36.56L7.35 36.54L7.83 36.65L8.34 36.88L8.34 36.89L8.84 37.23L9.33 37.68L9.78 38.22L10.17 38.82L10.49 39.46L10.73 40.11L10.88 40.76L10.93 41.37L10.93 82.75L10.88 83.3L10.73 83.78L10.49 84.16L10.17 84.43L9.78 84.57L9.33 84.59L8.84 84.48L8.34 84.25L8.34 84.25L7.83 83.9L7.35 83.45L6.9 82.91L6.51 82.31L6.18 81.67L5.95 81.02L5.8 80.37L5.75 79.76Z",
        fill: "#0B0E0A",
      },
      {
        d: "M13.72 84.36L13.72 42.98L13.77 42.43L13.91 41.95L14.15 41.57L14.47 41.3L14.87 41.16L15.31 41.14L15.8 41.25L16.31 41.48L16.31 41.48L16.81 41.83L17.3 42.28L17.74 42.82L18.14 43.42L18.46 44.06L18.7 44.71L18.84 45.36L18.89 45.97L18.89 87.35L18.84 87.9L18.7 88.38L18.46 88.76L18.14 89.03L17.74 89.17L17.3 89.19L16.81 89.08L16.31 88.84L16.31 88.84L15.8 88.5L15.31 88.05L14.87 87.51L14.47 86.91L14.15 86.27L13.91 85.62L13.77 84.97L13.72 84.36Z",
        fill: "#0B0E0A",
      },
      {
        d: "M13.72 84.36L13.72 42.98L13.77 42.43L13.91 41.95L14.15 41.57L14.47 41.3L14.87 41.16L15.31 41.14L15.8 41.25L16.31 41.48L16.31 41.48L16.81 41.83L17.3 42.28L17.74 42.82L18.14 43.42L18.46 44.06L18.7 44.71L18.84 45.36L18.89 45.97L18.89 87.35L18.84 87.9L18.7 88.38L18.46 88.76L18.14 89.03L17.74 89.17L17.3 89.19L16.81 89.08L16.31 88.84L16.31 88.84L15.8 88.5L15.31 88.05L14.87 87.51L14.47 86.91L14.15 86.27L13.91 85.62L13.77 84.97L13.72 84.36Z",
        fill: "var(--fp-accent-tertiary-brand)",
      },
      {
        d: "M13.72 84.36L13.72 42.98L13.77 42.43L13.91 41.95L14.15 41.57L14.47 41.3L14.87 41.16L15.31 41.14L15.8 41.25L16.31 41.48L16.31 41.48L16.81 41.83L17.3 42.28L17.74 42.82L18.14 43.42L18.46 44.06L18.7 44.71L18.84 45.36L18.89 45.97",
        stroke: "#FF9BE6",
        strokeWidth: 1.1,
        cap: "round",
        join: "round",
      },
    ],
  },
  "mostly-plasma": {
    width: 84,
    height: 114,
    shapes: [
      {
        d: "M5.75 79.76L5.75 38.38L5.8 37.83L5.95 37.35L6.18 36.97L6.51 36.7L6.9 36.56L7.35 36.54L7.83 36.65L8.34 36.88L8.34 36.89L8.84 37.23L9.33 37.68L9.78 38.22L10.17 38.82L10.49 39.46L10.73 40.11L10.88 40.76L10.93 41.37L10.93 82.75L10.88 83.3L10.73 83.78L10.49 84.16L10.17 84.43L9.78 84.57L9.33 84.59L8.84 84.48L8.34 84.25L8.34 84.25L7.83 83.9L7.35 83.45L6.9 82.91L6.51 82.31L6.18 81.67L5.95 81.02L5.8 80.37L5.75 79.76Z",
        fill: "#0B0E0A",
      },
      {
        d: "M5.75 79.76L5.75 71.53L5.8 70.98L5.95 70.5L6.18 70.12L6.51 69.86L6.9 69.71L7.35 69.69L7.83 69.8L8.34 70.04L8.34 70.04L8.84 70.39L9.33 70.84L9.78 71.37L10.17 71.97L10.49 72.61L10.73 73.26L10.88 73.91L10.93 74.52L10.93 82.75L10.88 83.3L10.73 83.78L10.49 84.16L10.17 84.43L9.78 84.57L9.33 84.59L8.84 84.48L8.34 84.25L8.34 84.25L7.83 83.9L7.35 83.45L6.9 82.91L6.51 82.31L6.18 81.67L5.95 81.02L5.8 80.37L5.75 79.76Z",
        fill: "#FF8B1F",
      },
      {
        d: "M5.75 79.76L5.75 71.53L5.8 70.98L5.95 70.5L6.18 70.12L6.51 69.86L6.9 69.71L7.35 69.69L7.83 69.8L8.34 70.04L8.34 70.04L8.84 70.39L9.33 70.84L9.78 71.37L10.17 71.97L10.49 72.61L10.73 73.26L10.88 73.91L10.93 74.52",
        stroke: "#FFC98C",
        strokeWidth: 1.1,
        cap: "round",
        join: "round",
      },
      {
        d: "M13.72 84.36L13.72 42.98L13.77 42.43L13.91 41.95L14.15 41.57L14.47 41.3L14.87 41.16L15.31 41.14L15.8 41.25L16.31 41.48L16.31 41.48L16.81 41.83L17.3 42.28L17.74 42.82L18.14 43.42L18.46 44.06L18.7 44.71L18.84 45.36L18.89 45.97L18.89 87.35L18.84 87.9L18.7 88.38L18.46 88.76L18.14 89.03L17.74 89.17L17.3 89.19L16.81 89.08L16.31 88.84L16.31 88.84L15.8 88.5L15.31 88.05L14.87 87.51L14.47 86.91L14.15 86.27L13.91 85.62L13.77 84.97L13.72 84.36Z",
        fill: "#0B0E0A",
      },
      {
        d: "M13.72 84.36L13.72 57.19L13.77 56.63L13.91 56.16L14.15 55.78L14.47 55.51L14.87 55.37L15.31 55.35L15.8 55.46L16.31 55.69L16.31 55.69L16.81 56.04L17.3 56.49L17.74 57.03L18.14 57.63L18.46 58.26L18.7 58.92L18.84 59.57L18.89 60.18L18.89 87.35L18.84 87.9L18.7 88.38L18.46 88.76L18.14 89.03L17.74 89.17L17.3 89.19L16.81 89.08L16.31 88.84L16.31 88.84L15.8 88.5L15.31 88.05L14.87 87.51L14.47 86.91L14.15 86.27L13.91 85.62L13.77 84.97L13.72 84.36Z",
        fill: "var(--fp-accent-tertiary-brand)",
      },
      {
        d: "M13.72 84.36L13.72 57.19L13.77 56.63L13.91 56.16L14.15 55.78L14.47 55.51L14.87 55.37L15.31 55.35L15.8 55.46L16.31 55.69L16.31 55.69L16.81 56.04L17.3 56.49L17.74 57.03L18.14 57.63L18.46 58.26L18.7 58.92L18.84 59.57L18.89 60.18",
        stroke: "#FF9BE6",
        strokeWidth: 1.1,
        cap: "round",
        join: "round",
      },
    ],
  },
  "mostly-pow": {
    width: 84,
    height: 114,
    shapes: [
      {
        d: "M5.75 79.76L5.75 38.38L5.8 37.83L5.95 37.35L6.18 36.97L6.51 36.7L6.9 36.56L7.35 36.54L7.83 36.65L8.34 36.88L8.34 36.89L8.84 37.23L9.33 37.68L9.78 38.22L10.17 38.82L10.49 39.46L10.73 40.11L10.88 40.76L10.93 41.37L10.93 82.75L10.88 83.3L10.73 83.78L10.49 84.16L10.17 84.43L9.78 84.57L9.33 84.59L8.84 84.48L8.34 84.25L8.34 84.25L7.83 83.9L7.35 83.45L6.9 82.91L6.51 82.31L6.18 81.67L5.95 81.02L5.8 80.37L5.75 79.76Z",
        fill: "#0B0E0A",
      },
      {
        d: "M5.75 79.76L5.75 50.22L5.8 49.67L5.95 49.19L6.18 48.81L6.51 48.54L6.9 48.4L7.35 48.38L7.83 48.49L8.34 48.73L8.34 48.73L8.84 49.07L9.33 49.52L9.78 50.06L10.17 50.66L10.49 51.3L10.73 51.95L10.88 52.6L10.93 53.21L10.93 82.75L10.88 83.3L10.73 83.78L10.49 84.16L10.17 84.43L9.78 84.57L9.33 84.59L8.84 84.48L8.34 84.25L8.34 84.25L7.83 83.9L7.35 83.45L6.9 82.91L6.51 82.31L6.18 81.67L5.95 81.02L5.8 80.37L5.75 79.76Z",
        fill: "#FF8B1F",
      },
      {
        d: "M5.75 79.76L5.75 50.22L5.8 49.67L5.95 49.19L6.18 48.81L6.51 48.54L6.9 48.4L7.35 48.38L7.83 48.49L8.34 48.73L8.34 48.73L8.84 49.07L9.33 49.52L9.78 50.06L10.17 50.66L10.49 51.3L10.73 51.95L10.88 52.6L10.93 53.21",
        stroke: "#FFC98C",
        strokeWidth: 1.1,
        cap: "round",
        join: "round",
      },
      {
        d: "M13.72 84.36L13.72 42.98L13.77 42.43L13.91 41.95L14.15 41.57L14.47 41.3L14.87 41.16L15.31 41.14L15.8 41.25L16.31 41.48L16.31 41.48L16.81 41.83L17.3 42.28L17.74 42.82L18.14 43.42L18.46 44.06L18.7 44.71L18.84 45.36L18.89 45.97L18.89 87.35L18.84 87.9L18.7 88.38L18.46 88.76L18.14 89.03L17.74 89.17L17.3 89.19L16.81 89.08L16.31 88.84L16.31 88.84L15.8 88.5L15.31 88.05L14.87 87.51L14.47 86.91L14.15 86.27L13.91 85.62L13.77 84.97L13.72 84.36Z",
        fill: "#0B0E0A",
      },
      {
        d: "M13.72 84.36L13.72 78.5L13.77 77.95L13.91 77.47L14.15 77.09L14.47 76.82L14.87 76.68L15.31 76.66L15.8 76.77L16.31 77L16.31 77L16.81 77.35L17.3 77.8L17.74 78.34L18.14 78.94L18.46 79.58L18.7 80.23L18.84 80.88L18.89 81.49L18.89 87.35L18.84 87.9L18.7 88.38L18.46 88.76L18.14 89.03L17.74 89.17L17.3 89.19L16.81 89.08L16.31 88.84L16.31 88.84L15.8 88.5L15.31 88.05L14.87 87.51L14.47 86.91L14.15 86.27L13.91 85.62L13.77 84.97L13.72 84.36Z",
        fill: "var(--fp-accent-tertiary-brand)",
      },
      {
        d: "M13.72 84.36L13.72 78.5L13.77 77.95L13.91 77.47L14.15 77.09L14.47 76.82L14.87 76.68L15.31 76.66L15.8 76.77L16.31 77L16.31 77L16.81 77.35L17.3 77.8L17.74 78.34L18.14 78.94L18.46 79.58L18.7 80.23L18.84 80.88L18.89 81.49",
        stroke: "#FF9BE6",
        strokeWidth: 1.1,
        cap: "round",
        join: "round",
      },
    ],
  },
  "all-pow": {
    width: 84,
    height: 114,
    shapes: [
      {
        d: "M5.75 79.76L5.75 38.38L5.8 37.83L5.95 37.35L6.18 36.97L6.51 36.7L6.9 36.56L7.35 36.54L7.83 36.65L8.34 36.88L8.34 36.89L8.84 37.23L9.33 37.68L9.78 38.22L10.17 38.82L10.49 39.46L10.73 40.11L10.88 40.76L10.93 41.37L10.93 82.75L10.88 83.3L10.73 83.78L10.49 84.16L10.17 84.43L9.78 84.57L9.33 84.59L8.84 84.48L8.34 84.25L8.34 84.25L7.83 83.9L7.35 83.45L6.9 82.91L6.51 82.31L6.18 81.67L5.95 81.02L5.8 80.37L5.75 79.76Z",
        fill: "#0B0E0A",
      },
      {
        d: "M5.75 79.76L5.75 38.38L5.8 37.83L5.95 37.35L6.18 36.97L6.51 36.7L6.9 36.56L7.35 36.54L7.83 36.65L8.34 36.88L8.34 36.89L8.84 37.23L9.33 37.68L9.78 38.22L10.17 38.82L10.49 39.46L10.73 40.11L10.88 40.76L10.93 41.37L10.93 82.75L10.88 83.3L10.73 83.78L10.49 84.16L10.17 84.43L9.78 84.57L9.33 84.59L8.84 84.48L8.34 84.25L8.34 84.25L7.83 83.9L7.35 83.45L6.9 82.91L6.51 82.31L6.18 81.67L5.95 81.02L5.8 80.37L5.75 79.76Z",
        fill: "#FF8B1F",
      },
      {
        d: "M5.75 79.76L5.75 38.38L5.8 37.83L5.95 37.35L6.18 36.97L6.51 36.7L6.9 36.56L7.35 36.54L7.83 36.65L8.34 36.88L8.34 36.89L8.84 37.23L9.33 37.68L9.78 38.22L10.17 38.82L10.49 39.46L10.73 40.11L10.88 40.76L10.93 41.37",
        stroke: "#FFC98C",
        strokeWidth: 1.1,
        cap: "round",
        join: "round",
      },
      {
        d: "M13.72 84.36L13.72 42.98L13.77 42.43L13.91 41.95L14.15 41.57L14.47 41.3L14.87 41.16L15.31 41.14L15.8 41.25L16.31 41.48L16.31 41.48L16.81 41.83L17.3 42.28L17.74 42.82L18.14 43.42L18.46 44.06L18.7 44.71L18.84 45.36L18.89 45.97L18.89 87.35L18.84 87.9L18.7 88.38L18.46 88.76L18.14 89.03L17.74 89.17L17.3 89.19L16.81 89.08L16.31 88.84L16.31 88.84L15.8 88.5L15.31 88.05L14.87 87.51L14.47 86.91L14.15 86.27L13.91 85.62L13.77 84.97L13.72 84.36Z",
        fill: "#0B0E0A",
      },
    ],
  },
};

const SHADOW_ART: Readonly<Record<FpMomentumStackShadow, MomentumPart>> = {
  plain: {
    width: 84,
    height: 50,
    shapes: [
      { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#1C211B" },
      {
        d: "M2.2 25L42 2L81.8 25",
        stroke: "#5C665A",
        strokeWidth: 1.5,
        cap: "round",
        join: "round",
      },
    ],
  },
  attested: {
    width: 84,
    height: 50,
    shapes: [
      { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#291403" },
      {
        d: "M2.2 25L42 2L81.8 25",
        stroke: "#FFC98C",
        strokeWidth: 1.5,
        cap: "round",
        join: "round",
      },
      {
        d: "M51.83 34.45C42.79 37.59 31.06 35.9 25.63 30.68C20.18 25.47 23.12 18.68 32.16 15.55C41.2 12.41 52.94 14.1 58.37 19.32C63.8 24.54 60.88 31.32 51.83 34.45L51.83 34.45ZM49.88 27.33C51.94 26.45 51.54 25.1 50.32 23.64L53.35 22.59L52.24 21.52L49.28 22.55C48.99 22.27 48.67 21.99 48.36 21.7L51.35 20.66L50.23 19.59L47.19 20.64C46.94 20.41 46.7 20.19 46.47 19.97L44.93 18.49L42.95 19.18C42.95 19.18 43.8 19.96 43.76 19.95C44.21 20.39 43.92 20.68 43.59 20.85L35.26 23.74C34.99 23.8 34.54 23.85 34.22 23.54C34.21 23.57 33.41 22.76 33.41 22.76L30.96 23.32L32.41 24.71L33.19 25.47L30.11 26.54L31.23 27.61L34.28 26.55C34.57 26.85 34.86 27.13 35.16 27.41L32.16 28.48L33.27 29.55L36.35 28.48C38.39 30.22 40.49 31.2 43.57 30.35C46.06 29.65 46.44 28.65 45.8 27.48C46.98 27.91 48.34 27.96 49.86 27.31L49.87 27.32L49.88 27.33ZM41.74 28.11C39.44 28.92 37.34 26.55 36.58 25.83L40.66 24.41C41.41 25.14 44.13 27.29 41.74 28.11ZM46.97 25.62C44.88 26.35 43.15 24.37 42.52 23.77L46.23 22.48C46.86 23.08 49.17 24.86 46.98 25.62L46.97 25.62L46.97 25.62Z",
        fill: "#FF8B1F",
      },
    ],
  },
  pending: {
    width: 84,
    height: 50,
    shapes: [
      { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#140B03" },
      {
        d: "M42 2L81.8 25L42 48L2.2 25L42 2Z",
        stroke: "#FF8B1F",
        strokeWidth: 1.5,
        dash: "5 4",
        join: "round",
      },
      {
        d: "M51.83 34.45C42.79 37.59 31.06 35.9 25.63 30.68C20.18 25.47 23.12 18.68 32.16 15.55C41.2 12.41 52.94 14.1 58.37 19.32C63.8 24.54 60.88 31.32 51.83 34.45L51.83 34.45ZM49.88 27.33C51.94 26.45 51.54 25.1 50.32 23.64L53.35 22.59L52.24 21.52L49.28 22.55C48.99 22.27 48.67 21.99 48.36 21.7L51.35 20.66L50.23 19.59L47.19 20.64C46.94 20.41 46.7 20.19 46.47 19.97L44.93 18.49L42.95 19.18C42.95 19.18 43.8 19.96 43.76 19.95C44.21 20.39 43.92 20.68 43.59 20.85L35.26 23.74C34.99 23.8 34.54 23.85 34.22 23.54C34.21 23.57 33.41 22.76 33.41 22.76L30.96 23.32L32.41 24.71L33.19 25.47L30.11 26.54L31.23 27.61L34.28 26.55C34.57 26.85 34.86 27.13 35.16 27.41L32.16 28.48L33.27 29.55L36.35 28.48C38.39 30.22 40.49 31.2 43.57 30.35C46.06 29.65 46.44 28.65 45.8 27.48C46.98 27.91 48.34 27.96 49.86 27.31L49.87 27.32L49.88 27.33ZM41.74 28.11C39.44 28.92 37.34 26.55 36.58 25.83L40.66 24.41C41.41 25.14 44.13 27.29 41.74 28.11ZM46.97 25.62C44.88 26.35 43.15 24.37 42.52 23.77L46.23 22.48C46.86 23.08 49.17 24.86 46.98 25.62L46.97 25.62L46.97 25.62Z",
        fill: "#A85A14",
      },
    ],
  },
  next: {
    width: 84,
    height: 50,
    shapes: [
      { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#0D1F08" },
      {
        d: "M42 2L81.8 25L42 48L2.2 25L42 2Z",
        stroke: "var(--fp-accent-brand)",
        strokeWidth: 1.5,
        dash: "5 4",
        join: "round",
      },
    ],
  },
  selected: {
    width: 84,
    height: 50,
    shapes: [
      {
        d: "M2.2 25L42 2L81.8 25",
        stroke: "var(--fp-white)",
        strokeWidth: 1.5,
        cap: "round",
        join: "round",
      },
      { d: "M42 5.5L75.8 25L42 44.5L8.2 25L42 5.5Z", fill: "#2A2F2A" },
      {
        d: "M8.2 25L42 5.5L75.8 25",
        stroke: "var(--fp-white)",
        strokeWidth: 1,
        cap: "round",
        join: "round",
      },
    ],
  },
  "block-count": {
    width: 84,
    height: 50,
    shapes: [
      { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#1C211B" },
      {
        d: "M2.2 25L42 2L81.8 25",
        stroke: "#5C665A",
        strokeWidth: 1.5,
        cap: "round",
        join: "round",
      },
      {
        d: "M31.5 25C31.5 26.93 29.93 28.5 28 28.5C26.07 28.5 24.5 26.93 24.5 25C24.5 23.07 26.07 21.5 28 21.5C29.93 21.5 31.5 23.07 31.5 25Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M45.5 25C45.5 26.93 43.93 28.5 42 28.5C40.07 28.5 38.5 26.93 38.5 25C38.5 23.07 40.07 21.5 42 21.5C43.93 21.5 45.5 23.07 45.5 25Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M59.5 25C59.5 26.93 57.93 28.5 56 28.5C54.07 28.5 52.5 26.93 52.5 25C52.5 23.07 54.07 21.5 56 21.5C57.93 21.5 59.5 23.07 59.5 25Z",
        fill: "var(--fp-accent-brand)",
      },
    ],
  },
  "fill-meter": {
    width: 84,
    height: 50,
    shapes: [
      { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#1C211B" },
      {
        d: "M2.2 25L42 2L81.8 25",
        stroke: "var(--fp-accent-brand)",
        strokeWidth: 1.5,
        cap: "round",
        join: "round",
      },
      {
        d: "M22.5 21L25.5 21C26.33 21 27 21.67 27 22.5L27 22.5L27 27.5C27 28.33 26.33 29 25.5 29L25.5 29L22.5 29C21.67 29 21 28.33 21 27.5L21 27.5L21 22.5C21 21.67 21.67 21 22.5 21L22.5 21Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M34.5 21L37.5 21C38.33 21 39 21.67 39 22.5L39 22.5L39 27.5C39 28.33 38.33 29 37.5 29L37.5 29L34.5 29C33.67 29 33 28.33 33 27.5L33 27.5L33 22.5C33 21.67 33.67 21 34.5 21L34.5 21Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M46.5 21L49.5 21C50.33 21 51 21.67 51 22.5L51 22.5L51 27.5C51 28.33 50.33 29 49.5 29L49.5 29L46.5 29C45.67 29 45 28.33 45 27.5L45 27.5L45 22.5C45 21.67 45.67 21 46.5 21L46.5 21Z",
        fill: "var(--fp-accent-brand)",
      },
      {
        d: "M58.5 21L61.5 21C62.33 21 63 21.67 63 22.5L63 22.5L63 27.5C63 28.33 62.33 29 61.5 29L61.5 29L58.5 29C57.67 29 57 28.33 57 27.5L57 27.5L57 22.5C57 21.67 57.67 21 58.5 21L58.5 21Z",
        fill: "#2A3029",
      },
    ],
  },
  "in-transit": {
    width: 84,
    height: 50,
    shapes: [
      { d: "M42 2L81.8 25L42 48L2.2 25L42 2Z", fill: "#08172B" },
      {
        d: "M42 2L81.8 25L42 48L2.2 25L42 2Z",
        stroke: "var(--fp-accent-secondary-brand)",
        strokeWidth: 1.5,
        dash: "5 4",
        join: "round",
      },
      {
        d: "M47 25C47 27.76 44.76 30 42 30C39.24 30 37 27.76 37 25C37 22.24 39.24 20 42 20C44.76 20 47 22.24 47 25Z",
        fill: "#0A0A0A",
      },
      {
        d: "M47 25C47 27.76 44.76 30 42 30C39.24 30 37 27.76 37 25C37 22.24 39.24 20 42 20C44.76 20 47 22.24 47 25Z",
        stroke: "var(--fp-accent-secondary-brand)",
        strokeWidth: 1.8,
      },
    ],
  },
};

/**
 * Registers `<fp-momentum-stack>` and exports the corresponding element class.
 *
 * @module
 */

const USAGE_NAMES: Readonly<Record<FpMomentumStackUsage, string>> = {
  "all-plasma": "all plasma",
  "mostly-plasma": "mostly plasma",
  "mostly-pow": "mostly PoW",
  "all-pow": "all PoW",
};

type Layer = [name: string, part: MomentumPart | undefined, top: number];

/**
 * A momentum with what stands on and under it: its shadow, its anchor, the
 * split between plasma and proof of work, and a contract.
 *
 * Composed from the parts as the `Stack` art in `design/primitives` is.
 */
export class FpMomentumStack extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-momentum-stack";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["state", "usage", "shadow", "label"];

  /** Which layers there are and how each stands. @property */
  state: FpMomentumStackState = "momentum";
  /** Plasma against proof of work. Empty follows `state`. @property */
  usage: FpMomentumStackUsage | "none" | "" = "";
  /** The flat shape under the stack. Empty follows `state`. @property */
  shadow: FpMomentumStackShadow | "none" | "" = "";
  /** Accessible name. Empty names it from the layers. @property */
  label: string = "";

  #drawnSvg: SVGSVGElement | null = null;
  #drawnParts: (MomentumPart | undefined)[] = [];

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#drawnSvg = null;
    this.#drawnParts = [];
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #state(): FpMomentumStackState {
    if (Object.hasOwn(STACK_PRESETS, this.state)) return this.state;
    devWarn(FpMomentumStack, `unknown state "${this.state}", showing momentum`);
    return "momentum";
  }

  #pick<K extends string>(
    attribute: string,
    value: K | "none" | "",
    art: Readonly<Record<K, MomentumPart>>,
    preset: K | undefined,
  ): K | undefined {
    if (value === "none") return undefined;
    if (value === "") return preset;
    if (Object.hasOwn(art, value)) return value;
    devWarn(FpMomentumStack, `unknown ${attribute} "${value}"`);
    return preset;
  }

  #build(): void {
    if (!this.isConnected) return;
    const state = this.#state();
    const preset = STACK_PRESETS[state];
    const usage = this.#pick("usage", this.usage, USAGE_ART, preset.usage);
    const shadow = this.#pick("shadow", this.shadow, SHADOW_ART, preset.shadow);
    const base = preset.anchor ? STACK_LAYOUT.momentum.anchored : STACK_LAYOUT.momentum.free;
    const layers: Layer[] = [
      ["shadow", shadow && SHADOW_ART[shadow], STACK_LAYOUT.shadow],
      [
        "anchor",
        preset.anchor ? MOMENTUM_ART.anchor[preset.anchor] : undefined,
        STACK_LAYOUT.anchor,
      ],
      ["momentum", MOMENTUM_ART.momentum[preset.momentum], base],
      ["usage", usage && USAGE_ART[usage], base],
      [
        "contract",
        preset.contract ? MOMENTUM_ART.contract[preset.contract] : undefined,
        base + STACK_LAYOUT.contract,
      ],
    ];

    const svg = ensureArt(this, `0 0 ${STACK_LAYOUT.width} ${STACK_LAYOUT.height}`);
    const fresh = this.#drawnSvg !== svg;
    layers.forEach(([name, part, top], index) => {
      let group = svg.querySelector(`:scope > g[data-fp-part="${name}"]`);
      const created = !group;
      if (!group) group = svg.appendChild(svgNode("g", name));
      setAttr(group, "transform", `translate(0 ${top})`);
      if (fresh || created || this.#drawnParts[index] !== part) {
        drawShapes(group, part?.shapes ?? []);
        this.#drawnParts[index] = part;
      }
    });
    this.#drawnSvg = svg;

    const name = [
      "Momentum stack",
      state,
      usage && USAGE_NAMES[usage],
      shadow !== preset.shadow && `${shadow?.replaceAll("-", " ") ?? "no"} shadow`,
    ];
    setAttr(this, "role", "img");
    setAttr(this, "aria-label", this.label || name.filter(Boolean).join(", "));
  }
}

FpMomentumStack.define();
