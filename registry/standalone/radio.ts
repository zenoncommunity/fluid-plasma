import { Elena, html, nothing } from "@elenajs/core";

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

/**
 * The tooltip beside a field label. Re-rendering empties its slot, so call
 * `sync` after every render. The consumer imports `fp-tooltip`.
 */
class LabelInfo {
  #tip: HTMLElement | null = null;

  get active(): boolean {
    return this.#tip !== null;
  }

  sync(slot: Element | null | undefined, content: string, label: string): void {
    if (!slot || !content) {
      this.#tip?.remove();
      return;
    }
    this.#tip ??= createTip();
    this.#tip.setAttribute("content", content);
    this.#tip.querySelector("button")?.setAttribute("aria-label", `About ${label}`);
    if (this.#tip.parentElement !== slot) slot.append(this.#tip);
  }
}

function createTip(): HTMLElement {
  const tip = document.createElement("fp-tooltip");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "info";
  const icon = document.createElement("fp-icon");
  icon.setAttribute("name", "info");
  button.append(icon);
  tip.append(button);
  return tip;
}

/** Native text control used by a form field. */
type NativeControl = HTMLInputElement | HTMLTextAreaElement;

let sequence = 0;

/**
 * Restores a component after its form resets. The listener sits on the root
 * so it follows the control when the control joins a form later, and it waits
 * a task because the browser restores native values after the event.
 */
function watchReset(
  host: HTMLElement,
  control: () => NativeControl | null,
  restore: (native: NativeControl) => void,
): () => void {
  const root = host.getRootNode();
  const pending = new Set<ReturnType<typeof setTimeout>>();
  const onReset = (event: Event): void => {
    const form = control()?.form;
    if (!form || event.target !== form) return;
    const timer = setTimeout(() => {
      pending.delete(timer);
      const native = control();
      if (host.isConnected && native && !event.defaultPrevented) restore(native);
    }, 0);
    pending.add(timer);
  };
  root.addEventListener("reset", onReset, { capture: true });
  return () => {
    root.removeEventListener("reset", onReset, { capture: true });
    for (const timer of pending) clearTimeout(timer);
    pending.clear();
  };
}

/**
 * Shared behavior for components that render one native form control in
 * light DOM. The native control is the form participant: it carries the
 * name, value and constraints, so submission, reset, fieldset disabling and
 * validation are all the browser's. The host mirrors `value` for scripting.
 */
abstract class FpFormControl extends FpBase {
  /** Events forwarded from the inner control. */
  static override events: string[] = ["focus", "blur"];

  /** Name sent with the form. @property */
  name: string = "";
  /** Current value. The first one, or the `value` attribute, is what a form reset restores. @property */
  value: string = "";
  /** Visible label above the field. @property */
  label: string = "";
  /** Hint shown below the field. @property */
  help: string = "";
  /** Error message; marks the field invalid while set. @property */
  error: string = "";
  /** Prevents interaction and leaves the value out of the form. @property */
  disabled: boolean = false;
  /** Requires a value before the form submits. @property */
  required: boolean = false;
  /** Marks the field as optional beside its label. @property */
  optional: boolean = false;
  /** Extra explanation, shown in a tooltip beside the label. @property */
  info: string = "";
  /** Field height. @property */
  size: "s" | "m" | "l" = "m";

  #info = new LabelInfo();
  #autoId = `fp-control-${++sequence}`;
  #defaultValue: string | null = null;
  #unwatchReset: (() => void) | null = null;

  /** Native control used for input and validation. */
  protected abstract get control(): NativeControl | null;

  /** Value restored on form reset. */
  protected get defaultValue(): string {
    return this.#defaultValue ?? this.value;
  }

  /** ID linking the native control to its label. */
  protected get controlId(): string {
    return this.id ? `${this.id}-control` : this.#autoId;
  }

  /** ID of the current error or help text for aria-describedby. */
  protected get describedBy(): string {
    if (this.error) return `${this.controlId}-error`;
    if (this.help) return `${this.controlId}-help`;
    return "";
  }

  /** Builds the field label and optional indicator. */
  protected renderLabel(): ReturnType<typeof html> | typeof nothing {
    if (!this.label) return nothing;
    return html`<div class="label-row">
      <label for="${this.controlId}">${this.label}</label>
      ${this.optional ? html`<span class="optional">Optional</span>` : nothing}
      <span class="info-slot"></span>
    </div>`;
  }

  /** Builds the error message, falling back to help text. */
  protected renderMessage(): ReturnType<typeof html> | typeof nothing {
    const id = this.controlId;
    if (this.error) {
      return html`<p class="message" id="${id}-error" data-part="error">${this.error}</p>`;
    }
    return this.help ? html`<p class="message" id="${id}-help">${this.help}</p>` : nothing;
  }

  /** Current browser constraint state, when available. */
  get validity(): ValidityState | undefined {
    return this.control?.validity;
  }

  /** Browser validation message or an empty string when valid. */
  get validationMessage(): string {
    return this.control?.validationMessage ?? "";
  }

  /** Checks form constraints and returns whether the control is valid. */
  checkValidity(): boolean {
    return this.control?.checkValidity() ?? true;
  }

  /** Checks constraints and asks the browser to present any validation error. */
  reportValidity(): boolean {
    return this.control?.reportValidity() ?? true;
  }

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (name === "value" && this.#defaultValue !== null) this.#defaultValue = newValue ?? "";
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.#defaultValue ??= this.value;
    super.connectedCallback();
    this.addEventListener("input", this.#pull);
    this.addEventListener("change", this.#pull);
    this.#unwatchReset = watchReset(
      this,
      () => this.control,
      (native) => {
        this.value = native.value;
      },
    );
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("input", this.#pull);
    this.removeEventListener("change", this.#pull);
    this.#unwatchReset?.();
    this.#unwatchReset = null;
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    const named =
      this.label.trim() || this.getAttribute("aria-label") || this.getAttribute("aria-labelledby");
    if (!named) this.warnMissingAccessibleName();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (this.info || this.#info.active) {
      this.#info.sync(this.querySelector(".info-slot"), this.info, this.label);
    }
    const control = this.control;
    if (!control) return;
    if (control instanceof HTMLTextAreaElement && control.defaultValue !== this.defaultValue) {
      control.defaultValue = this.defaultValue;
    }
    if (control.value !== this.value) control.value = this.value;
    control.setCustomValidity(this.error);
  }

  #pull = (event: Event): void => {
    const control = this.control;
    if (control && event.target === control) this.value = control.value;
  };
}

/**
 * Shared behavior for checkbox, radio and switch: a native input inside a
 * label, so the text is the accessible name and clicking it toggles.
 */
abstract class FpChoiceControl extends FpBase {
  /** Events forwarded from the inner control. */
  static override events: string[] = ["focus", "blur"];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "input";

  /** Name sent with the form. @property */
  name: string = "";
  /** Value sent when checked. @property */
  value: string = "on";
  /** Whether the control is on. A form reset restores the first state. @property */
  checked: boolean = false;
  /** Prevents interaction and leaves the value out of the form. @property */
  disabled: boolean = false;
  /** Requires the control to be checked before the form submits. @property */
  required: boolean = false;
  /** Shows the state but prevents toggling. @property */
  readonly: boolean = false;
  /** Error message; marks the control invalid while set. @property */
  error: string = "";

  #messageId = `fp-choice-${++sequence}-error`;
  #defaultChecked: boolean | null = null;
  #unwatchReset: (() => void) | null = null;

  /** Native input backing this choice. */
  get input(): HTMLInputElement | null {
    return this.element as HTMLInputElement | null;
  }

  /** Checked state restored on form reset. */
  protected get defaultChecked(): boolean {
    return this.#defaultChecked ?? this.checked;
  }

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    const authored = name === "checked" && (newValue !== null) !== this.checked;
    if (authored && this.#defaultChecked !== null) this.#defaultChecked = newValue !== null;
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.#defaultChecked ??= this.checked;
    super.connectedCallback();
    this.addEventListener("change", this.#pull);
    this.addEventListener("click", this.#holdReadonly);
    this.#unwatchReset = watchReset(
      this,
      () => this.input,
      () => {
        const input = this.input;
        if (input) this.checked = input.checked;
      },
    );
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("change", this.#pull);
    this.removeEventListener("click", this.#holdReadonly);
    this.#unwatchReset?.();
    this.#unwatchReset = null;
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.text.trim() && !this.getAttribute("aria-label")) this.warnMissingAccessibleName();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    const input = this.input;
    if (!input) return;
    if (input.checked !== this.checked) input.checked = this.checked;
    input.setCustomValidity(this.error);
  }

  /** Checks form constraints and returns whether the control is valid. */
  checkValidity(): boolean {
    return this.input?.checkValidity() ?? true;
  }

  /** Checks constraints and asks the browser to present any validation error. */
  reportValidity(): boolean {
    return this.input?.reportValidity() ?? true;
  }

  /** True while a click must not change the state. */
  protected get held(): boolean {
    return this.readonly;
  }

  /** Builds the labeled checkbox or radio input. */
  protected renderChoice(control: {
    /** Kind of entry to render. */
    type: "checkbox" | "radio";
    /** ARIA role for the native control. */
    role?: string;
    /** Name identifying this entry. */
    name?: string;
    /** Prevents user interaction. */
    disabled?: boolean;
    /** Additional content layered over the control. */
    overlay?: unknown;
  }): ReturnType<typeof html> {
    const name = control.name ?? this.name;
    const disabled = control.disabled ?? this.disabled;
    return html`
      <label>
        <input
          type="${control.type}"
          value="${this.value}"
          ${control.role ? html`role="${control.role}"` : nothing}
          ${name ? html`name="${name}"` : nothing}
          ${this.defaultChecked ? "checked" : nothing}
          ${disabled ? "disabled" : nothing}
          ${this.required ? "required" : nothing}
          ${this.readonly ? html`aria-readonly="true"` : nothing}
          ${this.error ? html`aria-invalid="true" aria-describedby="${this.#messageId}"` : nothing}
          ${this.text ? nothing : html`aria-label="${this.getAttribute("aria-label") ?? ""}"`}
        />
        ${control.overlay ?? nothing}
        ${this.text ? html`<span class="text">${this.text}</span>` : nothing}
      </label>
      ${
        this.error
          ? html`<p class="message" id="${this.#messageId}" data-part="error">${this.error}</p>`
          : nothing
      }
    `;
  }

  /** Updates component state after reading the native input. */
  protected pulled(): void {}

  #holdReadonly = (event: Event): void => {
    if (this.held && event.target === this.input) event.preventDefault();
  };

  #pull = (event: Event): void => {
    const input = this.input;
    if (!input || event.target !== input) return;
    this.checked = input.checked;
    this.pulled();
  };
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

/**
 * Registers `<fp-radio>` and `<fp-radio-group>` and exports the corresponding element classes.
 *
 * @module
 */

let groups = 0;

/**
 * A radio button. Radios with the same `name` form a group: the browser
 * handles arrow-key movement and single selection.
 */
export class FpRadio extends FpChoiceControl {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-radio";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "name",
    "value",
    "checked",
    "disabled",
    "required",
    "readonly",
    "error",
  ];

  #spinner = new SpinnerSlot();

  get #group(): Element | null {
    return this.closest?.("fp-radio-group") ?? null;
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const group = this.#group;
    return this.renderChoice({
      type: "radio",
      name: this.name || (group?.getAttribute("name") ?? ""),
      disabled: this.disabled || (group?.hasAttribute("disabled") ?? false),
      overlay: html`<span class="dot" aria-hidden="true"></span>`,
    });
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    super.updated();
    const disabled = this.disabled || (this.#group?.hasAttribute("disabled") ?? false);
    const blob = this.checked && !disabled && !this.readonly;
    this.toggleAttribute("data-blob", blob);
    const dot = this.querySelector(".dot");
    if (blob) {
      this.#spinner.sync(dot, {
        variant: "droplet",
        tone: "on-accent",
        size: 12,
        amplitude: 0.055,
      });
    } else {
      this.#spinner.sync(null, { variant: "droplet" });
    }
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#spinner.dispose();
  }

  /** Updates component state after reading the native input. */
  protected override pulled(): void {
    const name = this.input?.name;
    const scope = this.input?.form ?? this.getRootNode();
    const searchable =
      scope instanceof HTMLFormElement || scope instanceof Document || scope instanceof ShadowRoot;
    if (!name || !searchable) return;
    for (const peer of scope.querySelectorAll<FpRadio>("fp-radio")) {
      if (peer !== this && peer.input?.name === name) peer.checked = peer.input.checked;
    }
  }
}

/**
 * Groups radios under an accessible label. Pass `label` for the visible group
 * name; `name` and `disabled` apply to every radio inside.
 */
export class FpRadioGroup extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-radio-group";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label", "name", "orientation", "help", "error", "disabled"];

  /** Visible group name. @property */
  label: string = "";
  /** Name copied to every radio. @property */
  name: string = "";
  /** Arrangement of radio options within the group. @property */
  orientation: "vertical" | "horizontal" = "vertical";
  /** Hint shown below the options. @property */
  help: string = "";
  /** Error message; marks the group invalid while set. @property */
  error: string = "";
  /** Disables every radio inside. @property */
  disabled: boolean = false;

  #internals = typeof this.attachInternals === "function" ? this.attachInternals() : null;
  #messageId = `fp-radio-group-${++groups}-message`;
  #observer: MutationObserver | null = null;
  #legend: HTMLSpanElement | null = null;
  #message: HTMLParagraphElement | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver((records) => {
      if (records.some((record) => this.#hasRadioChange(record))) this.#sync();
    });
    this.#observer.observe(this, { childList: true, subtree: true });
  }

  #hasRadioChange(record: MutationRecord): boolean {
    for (const node of [...record.addedNodes, ...record.removedNodes]) {
      if (!(node instanceof Element)) continue;
      if (node === this.#legend || node === this.#message) continue;
      if (node.localName === "fp-radio" || node.querySelector("fp-radio")) return true;
    }
    return false;
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (this.#internals) {
      this.#internals.role = "radiogroup";
      this.#internals.ariaLabel = this.label || null;
      this.#internals.ariaInvalid = this.error ? "true" : null;
      this.#internals.ariaDisabled = this.disabled ? "true" : null;
    }
    this.#sync();
  }

  #sync(): void {
    for (const radio of this.querySelectorAll<FpRadio>("fp-radio")) {
      if (this.name && radio.getAttribute("name") !== this.name) {
        radio.name = this.name;
        radio.setAttribute("name", this.name);
      }
      const input = radio.querySelector("input");
      const disabled = radio.hasAttribute("disabled") || this.disabled;
      if (input && (input.name !== (radio.name ?? "") || input.disabled !== disabled)) {
        radio.requestUpdate?.();
      }
    }
    this.#syncLegend();
    this.#syncMessage();
  }

  #syncLegend(): void {
    if (!this.label) {
      this.#legend?.remove();
      return;
    }
    if (!this.#legend) {
      this.#legend = document.createElement("span");
      this.#legend.className = "legend";
      this.#legend.setAttribute("aria-hidden", "true");
    }
    if (this.#legend.textContent !== this.label) this.#legend.textContent = this.label;
    if (this.firstElementChild !== this.#legend) this.prepend(this.#legend);
  }

  #syncMessage(): void {
    const text = this.error || this.help;
    if (!text) {
      this.#message?.remove();
      if (this.getAttribute("aria-describedby") === this.#messageId) {
        this.removeAttribute("aria-describedby");
      }
      return;
    }
    if (!this.#message) {
      this.#message = document.createElement("p");
      this.#message.className = "message";
      this.#message.id = this.#messageId;
    }
    if (this.#message.textContent !== text) this.#message.textContent = text;
    const part = this.error ? "error" : "help";
    if (this.#message.dataset["part"] !== part) this.#message.dataset["part"] = part;
    if (this.lastElementChild !== this.#message) this.append(this.#message);
    this.setAttribute("aria-describedby", this.#messageId);
  }
}

FpRadio.define();
FpRadioGroup.define();
