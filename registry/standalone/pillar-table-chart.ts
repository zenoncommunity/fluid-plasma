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

/** Semantic palette key for chart marks and labels. */
type FpChartTone = "znn" | "qsr" | "neutral" | "loss" | "alt1" | "alt2";

type FpChartState = "ready" | "loading" | "empty" | "error";

/** One line of text in a chart readout. */
interface FpChartReadRow {
  /** Text shown to the reader. */
  text: string;
  /** Color token used to distinguish this entry. */
  tone?: FpChartTone;
}

interface FpChartDrop {
  x: number;
  y: number;
  tone: FpChartTone;
}

/** Heading and detail rows for a chart data point. */
interface FpChartTooltip {
  /** Heading displayed for this entry. */
  title: string;
  /** Lines of information shown beneath the tooltip title. */
  rows: FpChartReadRow[];
}

interface FpChartReadPoint extends FpChartTooltip {
  key: string;
  x: number;
  y: number;
  drops?: FpChartDrop[];
}

interface FpChartScene {
  points: FpChartReadPoint[];
  find(x: number, y: number): number;
  rest?: number;
  step?(from: number, key: string): number | undefined;
  mark?(index: number): void;
  choose?(index: number): boolean;
  back?(): boolean;
}

interface FpChartLegendItem {
  key: string;
  label: string;
  tone: FpChartTone;
  hidden?: boolean;
}

interface FpChartTokenValue {
  raw: string;
  decimals: number;
  symbol: string;
  token: string;
}

interface FpChartFigure {
  text: string;
  amount?: FpChartTokenValue;
  unit?: string;
  tone?: FpChartTone;
  change?: { direction: "up" | "down" | "flat"; text: string };
}

interface FpChartHead {
  figures: FpChartFigure[];
  moment: string;
  detail?: FpChartReadRow[];
}

interface FpChartGuide {
  kind: "line" | "column";
  top: number;
  bottom: number;
  width?: number;
}

interface FpChartFilter<D, O> {
  key: string;
  label: string;
  side: "start" | "end";
  choices(data: D, options: O): [value: string, text: string][];
  value(options: O, data: D): string;
  patch(value: string): Partial<O>;
  inPlot?(options: O): "start" | "end" | null;
}

interface FpChartBlob {
  node: SVGPathElement;
  halo: SVGPathElement;
  x: number;
  y: number;
  radius: number;
  seed: number;
}

interface FpChartDrawing {
  inset?: { start: number; end: number };
  blobs?: FpChartBlob[];
  animate?(time: number, still: boolean): boolean;
  footer?: HTMLElement;
  head?: { rest: FpChartHead; at?(index: number): FpChartHead };
  guide?: FpChartGuide;
  stats?: [label: string, value: string][];
  height: number;
  width?: number;
  scene: FpChartScene;
  summary: string;
  legend?: FpChartLegendItem[];
  note?: string;
}

interface FpChartZoomConfig<D, O> {
  total(data: D): number;
  picked(options: O): number;
}

interface FpChartZoomView {
  days: number;
  total: number;
  zoomed: boolean;
}

interface FpChartCommonOptions {
  label?: string;
  loading: boolean;
  error: string;
  empty: string;
  interactive: boolean;
  selectedKey: string | null;
  zoom?: number | null;
  tooltip?(key: string, tooltip: FpChartTooltip): FpChartTooltip;
}

interface FpChartDrawContext<D, O> {
  canvas: SVGSVGElement;
  width: number;
  id: string;
  data: D;
  options: O;
  change(next: Partial<O>): void;
  emit(type: string, key: string | null): void;
}

interface FpChartToolbar<D, O> {
  element: HTMLElement;
  sync(options: O, data: D): void;
}

interface FpChartDefinition<D, O extends FpChartCommonOptions> {
  name: string;
  title?: string;
  defaults: O;
  isEmpty(data: D): boolean;
  draw(context: FpChartDrawContext<D, O>): FpChartDrawing;
  size?(options: O): string;
  toolbar?(change: (next: Partial<O>) => void): FpChartToolbar<D, O>;
  filters?: FpChartFilter<D, O>[];
  zoom?: FpChartZoomConfig<D, O>;
  readout?: boolean;
  card?: boolean;
  legendPopover?: boolean;
  toggle?(key: string, options: O, data: D): Partial<O>;
  footer?(options: O): HTMLElement | null;
}

interface FpChartHandle<D, O> {
  update(next: { data?: D; options?: Partial<O> }): void;
  hover(key: string | null): void;
  readonly activeKey: string | null;
  readonly options: O;
  readonly animating: boolean;
  dispose(): void;
}

/**
 * Shared SVG geometry, scale ticks, line series, and bar path helpers.
 * Layout and geometry logic draws on Bklit UI (commit a71feb4cd05a830388902c2e16de6d6e0a2345ec).
 *
 * @license
 * MIT License
 *
 * Copyright (c) 2026 uixmat
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

type ChartXY = [number, number];
/** Interpolation between consecutive points. */
type ChartCurve = "monotone" | "linear" | "step";

interface ChartSeriesStyle {
  curve: ChartCurve;
  connect: boolean;
  glow: boolean;
  area: boolean;
  width: number;
  height: number;
  baseline: number;
}

const CHART_STILL_TIME_SEC = 0.6;

function chartSvg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
  parent?: Element,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  parent?.append(node);
  return node;
}

function chartHtml<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent?: Element,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

function chartLabel(
  parent: Element,
  text: string,
  x: number,
  y: number,
  className = "ct-axis",
  anchor: "start" | "middle" | "end" = "start",
): SVGTextElement {
  const node = chartSvg("text", { class: className, x, y, "text-anchor": anchor }, parent);
  node.textContent = text;
  return node;
}

function widestText(nodes: SVGTextElement[]): number {
  return Math.ceil(Math.max(0, ...nodes.map((node) => node.getComputedTextLength())));
}

function shapeBlob({ node, halo, x, y, radius, seed }: FpChartBlob, at: number): void {
  node.setAttribute("d", dropletPath(x, y, radius, at, seed));
  halo.setAttribute("d", dropletPath(x, y, radius * 2.2, at * 0.6, seed + 2.1));
}

function endBlob(
  parent: Element,
  x: number,
  y: number,
  radius: number,
  tone: FpChartTone,
  seed = 0,
): FpChartBlob {
  const halo = chartSvg("path", { class: "ct-end ct-halo" }, parent);
  const node = chartSvg("path", { class: "ct-end" }, parent);
  halo.dataset.tone = node.dataset.tone = tone;
  const blob: FpChartBlob = { node, halo, x, y, radius, seed };
  shapeBlob(blob, CHART_STILL_TIME_SEC);
  return blob;
}

function niceStep(span: number, count: number): number {
  const rough = span / count || 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const unit = rough / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10) * power;
}

function ticksBetween(min: number, max: number, count: number): number[] {
  const step = niceStep(max - min, count);
  const first = Math.floor(min / step) * step;
  const last = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round((last - first) / step) + 1 }, (_, i) => first + i * step);
}

function stepDomain(min: number, max: number, steps: number): [number, number] {
  let step = niceStep(max - min || Math.abs(max) || 1, steps);
  let low = Math.floor(min / step) * step;
  while (low + step * steps < max) {
    step = niceStep(step * steps * 1.2, steps);
    low = Math.floor(min / step) * step;
  }
  return [low, low + step * steps];
}

function linearScale(
  from: number,
  to: number,
  start: number,
  end: number,
): (value: number) => number {
  return (value) => start + ((value - from) / (to - from || 1)) * (end - start);
}

function lineSegments(points: (ChartXY | null)[], connect: boolean): ChartXY[][] {
  if (connect) {
    const all = points.filter((point): point is ChartXY => point !== null);
    return all.length ? [all] : [];
  }
  const result: ChartXY[][] = [];
  let open: ChartXY[] = [];
  for (const point of points) {
    if (point) open.push(point);
    else if (open.length) {
      result.push(open);
      open = [];
    }
  }
  if (open.length) result.push(open);
  return result;
}

function curvePath(points: ChartXY[], curve: ChartCurve): string {
  const [x, y] = points[0]!;
  if (points.length < 2) return `M${x},${y}h0.01`;
  let path = `M${x},${y}`;
  if (curve === "linear") {
    for (let i = 1; i < points.length; i++) path += `L${points[i]![0]},${points[i]![1]}`;
    return path;
  }
  if (curve === "step") {
    for (let i = 1; i < points.length; i++) {
      path += `H${(points[i - 1]![0] + points[i]![0]) / 2}V${points[i]![1]}H${points[i]![0]}`;
    }
    return path;
  }
  const slope = (a: ChartXY, b: ChartXY): number => (b[1] - a[1]) / (b[0] - a[0] || 1);
  const tangent = points.map((point, i) => {
    const before = i > 0 ? slope(points[i - 1]!, point) : null;
    const after = i < points.length - 1 ? slope(point, points[i + 1]!) : null;
    if (before === null) return after ?? 0;
    if (after === null) return before;
    if (before * after <= 0) return 0;
    return (2 * before * after) / (before + after);
  });
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const third = (x1 - x0) / 3;
    path += `C${x0 + third},${y0 + tangent[i]! * third} ${x1 - third},${y1 - tangent[i + 1]! * third} ${x1},${y1}`;
  }
  return path;
}

function gridLine(parent: Element, x: number, y: number, width: number): void {
  chartSvg(
    "rect",
    { class: "ct-grid", "data-fp-part": "grid", x, y: Math.round(y), width, height: 1 },
    parent,
  );
}

function drawLineSeries(
  canvas: SVGElement,
  id: string,
  points: (ChartXY | null)[],
  tone: FpChartTone,
  style: ChartSeriesStyle,
): void {
  const { width, height, baseline, curve } = style;
  const defs = chartSvg("defs", {}, canvas);
  const stroke = chartSvg(
    "linearGradient",
    { id: `${id}-stroke`, gradientUnits: "userSpaceOnUse", x1: 0, x2: width, y1: 0, y2: 0 },
    defs,
  );
  stroke.dataset.tone = tone;
  chartSvg("stop", { class: "ct-stop-from", offset: 0 }, stroke);
  chartSvg("stop", { class: "ct-stop-to", offset: 1 }, stroke);
  if (style.area) {
    const fade = chartSvg("linearGradient", { id: `${id}-fade`, x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
    fade.dataset.tone = tone;
    chartSvg("stop", { class: "ct-stop-fade", offset: 0 }, fade);
    chartSvg("stop", { class: "ct-stop-clear", offset: 1 }, fade);
  }
  if (style.glow) {
    const blur = chartSvg(
      "filter",
      {
        id: `${id}-blur`,
        filterUnits: "userSpaceOnUse",
        x: -16,
        y: -16,
        width: width + 32,
        height: height + 32,
      },
      defs,
    );
    chartSvg("feGaussianBlur", { stdDeviation: 4 }, blur);
  }
  for (const part of lineSegments(points, style.connect)) {
    const d = curvePath(part, curve);
    if (style.area && part.length > 1) {
      const closed = `${d}L${part[part.length - 1]![0]},${baseline}L${part[0]![0]},${baseline}Z`;
      chartSvg("path", { class: "ct-area", d: closed, fill: `url(#${id}-fade)` }, canvas);
    }
    if (style.glow) {
      chartSvg(
        "path",
        { class: "ct-glow", d, stroke: `url(#${id}-stroke)`, filter: `url(#${id}-blur)` },
        canvas,
      );
    }
    chartSvg("path", { class: "ct-line", d, stroke: `url(#${id}-stroke)` }, canvas);
  }
}

function roundedBarPath(
  x: number,
  y: number,
  width: number,
  base: number,
  radius: number,
  roundBase = false,
): string {
  const r = Math.max(0, Math.min(radius, width / 2, (base - y) / (roundBase ? 2 : 1)));
  const k = r * 0.36;
  const right = x + width;
  const top = `V${y + r}C${x},${y + k} ${x + k},${y} ${x + r},${y}H${right - r}C${right - k},${y} ${right},${y + k} ${right},${y + r}`;
  if (!roundBase) return `M${x},${base}${top}V${base}Z`;
  return `M${x},${base - r}${top}V${base - r}C${right},${base - k} ${right - k},${base} ${right - r},${base}H${x + r}C${x + k},${base} ${x},${base - k} ${x},${base - r}Z`;
}

const CHART_ZOOM_STOPS = [7, 14, 30, 60, 90, 180, 365, 730];
const CHART_ZOOM_MIN = CHART_ZOOM_STOPS[0]!;

function windowDays(zoom: number | null | undefined, picked: number, total: number): number {
  return Math.min(zoom ?? picked, total);
}

function presetFor<K extends string>(
  presets: [K, number][],
  chosen: K,
  days: number,
  total: number,
): K | "" {
  const fits = presets.filter(([, length]) => Math.min(length, total) === days).map(([key]) => key);
  return fits.includes(chosen) ? chosen : (fits[0] ?? "");
}

const closerDays = (days: number): number =>
  CHART_ZOOM_STOPS.findLast((stop) => stop < days) ?? CHART_ZOOM_MIN;
const widerDays = (days: number, total: number): number =>
  CHART_ZOOM_STOPS.find((stop) => stop > days && stop < total) ?? total;

function createZoomControl(
  parent: Element,
  apply: (days: number | null) => void,
  signal?: AbortSignal,
): { sync(next: FpChartZoomView | null): void } {
  const element = document.createElement("fp-button-group");
  element.className = "ct-zoom";
  element.setAttribute("label", "Zoom");
  const status = document.createElement("span");
  status.className = "ct-summary";
  status.setAttribute("role", "status");
  let view: FpChartZoomView = { days: 0, total: 0, zoomed: false };

  const button = (icon: string, label: string): HTMLElement => {
    const node = document.createElement("fp-icon-button");
    node.setAttribute("size", "s");
    node.setAttribute("icon", icon);
    node.setAttribute("label", label);
    element.append(node);
    return node;
  };
  const out = button("magnifying-glass-minus", "Zoom out");
  const reset = button("arrows-out", "Reset zoom");
  const closeIn = button("magnifying-glass-plus", "Zoom in");

  const press = (node: HTMLElement, next: () => number | null): void => {
    node.addEventListener(
      "click",
      () => {
        if (node.hasAttribute("disabled")) return;
        apply(next());
        status.textContent =
          view.days >= view.total ? "Showing all days" : `Showing the past ${view.days} days`;
        requestAnimationFrame(() => {
          if (!node.hasAttribute("disabled")) return;
          const active = document.activeElement;
          if (active !== document.body && !node.contains(active)) return;
          [closeIn, out]
            .find((other) => !other.hasAttribute("disabled"))
            ?.querySelector("button")
            ?.focus();
        });
      },
      { signal },
    );
  };
  press(out, () => widerDays(view.days, view.total));
  press(reset, () => null);
  press(closeIn, () => closerDays(view.days));

  parent.append(element, status);

  return {
    sync(next: FpChartZoomView | null): void {
      if (next?.days !== view.days) status.textContent = "";
      view = next ?? view;
      element.hidden = next !== null && next.total <= CHART_ZOOM_MIN;
      out.toggleAttribute("disabled", !next || next.days >= next.total);
      reset.toggleAttribute("disabled", !next || !next.zoomed);
      closeIn.toggleAttribute("disabled", !next || next.days <= CHART_ZOOM_MIN);
    },
  };
}

function createFilterControls<D, O>(
  host: HTMLElement,
  stage: HTMLElement,
  sides: { start: HTMLElement; end: HTMLElement },
  defs: FpChartFilter<D, O>[],
  getState: () => { data: D; options: O },
  change: (next: Partial<O>) => void,
  signal: AbortSignal,
): { sync(): void }[] {
  return defs.map((filter) => {
    const element = chartHtml("div", `ct-filter ct-${filter.key}`, sides[filter.side]);
    const group = document.createElement("fp-toggle-group");
    group.setAttribute("label", filter.label);
    const select = document.createElement("fp-select");
    select.setAttribute("label", filter.label);
    select.setAttribute("size", "xs");
    select.setAttribute("placeholder", "Custom");
    select.setAttribute("hide-label", "");
    element.append(group, select);
    const pick = (event: Event): void => {
      const { data, options } = getState();
      const value = (event.currentTarget as HTMLElement & { value: string }).value;
      if (!value || value === filter.value(options, data)) return;
      change(filter.patch(value));
      emit(host, "chart-filter", { detail: { key: filter.key, value } });
    };
    group.addEventListener("change", pick, { signal });
    select.addEventListener("change", pick, { signal });
    let signature = "";
    return {
      sync(): void {
        const { data, options } = getState();
        const choices = filter.choices(data, options);
        element.hidden = choices.length < 2;
        const next = JSON.stringify(choices);
        if (next !== signature) {
          signature = next;
          group.replaceChildren();
          select.replaceChildren();
          for (const [value, text] of choices) {
            const button = chartHtml("fp-toggle-button" as "span", "", group, text);
            button.setAttribute("value", value);
            button.setAttribute("size", "s");
            chartHtml("fp-option" as "span", "", select, text).setAttribute("value", value);
          }
        }
        const value = filter.value(options, data);
        group.setAttribute("value", value);
        (select as HTMLElement & { value: string }).value = value;
        const inside = filter.inPlot?.(options) ?? null;
        const home = inside ? stage : sides[filter.side];
        if (element.parentElement !== home) home.prepend(element);
        if (inside) element.dataset.inplot = inside;
        else delete element.dataset.inplot;
      },
    };
  });
}

function createLegendController(
  dock: HTMLElement,
  endSide: HTMLElement,
  usePopover: boolean,
  interactiveToggle: boolean,
  onToggle: (key: string) => void,
  signal: AbortSignal,
): { draw(items: FpChartLegendItem[]): void } {
  const legend = chartHtml("div", "ct-legend", dock);
  legend.setAttribute("data-fp-part", "legend");
  let legendPop: HTMLElement | null = null;
  let legendTrigger: HTMLElement | null = null;
  let legendPopList: HTMLElement | null = null;

  if (usePopover) {
    legendPop = document.createElement("fp-popover");
    legendPop.className = "ct-legend-pop";
    legendPop.setAttribute("placement", "top-end");
    legendPop.setAttribute("label", "Legend");
    legendPop.hidden = true;
    legendTrigger = document.createElement("fp-icon-button");
    legendTrigger.className = "ct-legend-trigger";
    legendTrigger.setAttribute("slot", "trigger");
    legendTrigger.setAttribute("size", "s");
    legendTrigger.setAttribute("variant", "outline");
    legendTrigger.setAttribute("icon", "funnel");
    legendTrigger.setAttribute("label", "Legend");
    legendPopList = chartHtml("div", "ct-legend ct-legend-list");
    legendPop.append(legendTrigger, legendPopList);
    endSide.append(legendPop);
  }

  const onClick = (event: Event): void => {
    if (!interactiveToggle) return;
    const key = (event.target as Element).closest<HTMLElement>("button[data-key]")?.dataset.key;
    if (key !== undefined) onToggle(key);
  };
  legend.addEventListener("click", onClick, { signal });
  legendPopList?.addEventListener("click", onClick, { signal });

  const fill = (target: HTMLElement, items: FpChartLegendItem[]): void => {
    const signature = items.map((item) => `${item.key}:${item.label}:${item.tone}`).join("|");
    if (target.dataset.signature !== signature) {
      target.dataset.signature = signature;
      target.replaceChildren();
      for (const item of items) {
        const entry = chartHtml(interactiveToggle ? "button" : "span", "ct-key", target);
        entry.dataset.key = item.key;
        if (entry instanceof HTMLButtonElement) entry.type = "button";
        chartHtml("span", "ct-swatch", entry).dataset.tone = item.tone;
        chartHtml("span", "", entry, item.label);
      }
    }
    if (!interactiveToggle) return;
    items.forEach((item, i) =>
      target.children[i]?.setAttribute("aria-pressed", String(!item.hidden)),
    );
  };

  return {
    draw(items: FpChartLegendItem[]): void {
      if (usePopover && legendPop && legendPopList && legendTrigger) {
        const hasItems = items.length > 0;
        legendPop.hidden = !hasItems;
        if (hasItems) {
          fill(legendPopList, items);
          legendTrigger.toggleAttribute(
            "data-filtered",
            items.some((item) => item.hidden),
          );
          legend.replaceChildren();
          delete legend.dataset.signature;
          return;
        }
        legendPopList.replaceChildren();
        delete legendPopList.dataset.signature;
      }
      fill(legend, items);
    },
  };
}

function renderStatsBlock(target: HTMLElement, items: [label: string, value: string][]): void {
  target.replaceChildren();
  for (const [term, value] of items) {
    const item = chartHtml("div", "ct-stat", target);
    chartHtml("dt", "", item, term);
    chartHtml("dd", "", item, value);
  }
}

const CHART_DROP_RADIUS = 4.5;
const CHART_BUBBLE_GAP = 12;
const CHART_BUBBLE_EDGE = 8;

interface MarkerOverlay {
  setMarker(node: SVGGElement | null): void;
  clear(): void;
  paint(
    dt: number,
    time: number,
    point: FpChartReadPoint | undefined,
    floating: boolean,
    drawnWidth: number,
    height: number,
    tooltipFor: (point: FpChartReadPoint) => FpChartTooltip,
  ): void;
}

function createMarkerOverlay(plot: HTMLElement, canvas: SVGSVGElement): MarkerOverlay {
  let marker: SVGGElement | null = null;
  let bubble: HTMLElement | null = null;
  let bubbleWidth = 0;
  let bubbleHeight = 0;
  let shown = "";
  const followers: Follower[] = [];
  const bubbleFollower = new Follower();

  const clear = (): void => {
    bubble?.remove();
    bubble = null;
    bubbleWidth = 0;
    bubbleHeight = 0;
    shown = "";
    marker?.replaceChildren();
  };

  return {
    setMarker(node: SVGGElement | null): void {
      marker = node;
    },
    clear,
    paint(dt, time, point, floating, drawnWidth, height, tooltipFor): void {
      if (!point || !marker) {
        clear();
        return;
      }
      const still = prefersReducedMotion();
      const jump = still || (floating ? !shown : !marker.childElementCount);
      const drops = point.drops ?? [];
      while (marker.childElementCount > drops.length * 2) marker.lastElementChild!.remove();
      while (marker.childElementCount < drops.length * 2) {
        chartSvg("path", { class: "ct-halo" }, marker);
        chartSvg("path", { class: "ct-bead" }, marker);
      }
      drops.forEach((drop, i) => {
        const follower = (followers[i] ??= new Follower());
        follower.moveTo(drop.x, drop.y, jump);
        follower.step(dt);
        const { x, y } = follower;
        const halo = marker!.children[i * 2] as SVGPathElement;
        const bead = marker!.children[i * 2 + 1] as SVGPathElement;
        halo.dataset.tone = drop.tone;
        bead.dataset.tone = drop.tone;
        halo.setAttribute(
          "d",
          dropletPath(x.x, y.x, CHART_DROP_RADIUS * 2.2, time * 0.6, i * 2.6 + 2.1),
        );
        bead.setAttribute("d", dropletPath(x.x, y.x, CHART_DROP_RADIUS, time, i * 2.6, x.v, y.v));
      });
      if (!floating) return;
      if (!bubble) {
        bubble = chartHtml("div", "ct-bubble", plot);
        bubble.setAttribute("data-fp-part", "bubble");
        bubble.setAttribute("aria-hidden", "true");
      }
      const tooltip = tooltipFor(point);
      const signature = [tooltip.title, ...tooltip.rows.map((row) => row.text)].join("|");
      if (shown !== signature) {
        bubble.replaceChildren();
        chartHtml("span", "ct-moment", bubble, tooltip.title);
        for (const row of tooltip.rows) {
          const line = chartHtml("span", "ct-value", bubble, row.text);
          if (row.tone) line.dataset.tone = row.tone;
        }
        shown = signature;
        bubbleWidth = bubble.offsetWidth;
        bubbleHeight = bubble.offsetHeight;
      }
      const right = point.x + CHART_BUBBLE_GAP;
      const preferred =
        drawnWidth - right >= bubbleWidth ? right : point.x - CHART_BUBBLE_GAP - bubbleWidth;
      let low = 0;
      let high = drawnWidth - bubbleWidth;
      if (high < 0) {
        const box = canvas.getBoundingClientRect();
        low = CHART_BUBBLE_EDGE - box.left;
        high = document.documentElement.clientWidth - CHART_BUBBLE_EDGE - box.left - bubbleWidth;
      }
      const above = point.y - bubbleHeight - CHART_BUBBLE_GAP;
      const beside = low === 0 && height >= bubbleHeight;
      const top = beside || plot.hasAttribute("data-scroll") ? Math.max(0, above) : above;
      bubbleFollower.moveTo(Math.max(low, Math.min(high, preferred)), top, jump);
      bubbleFollower.step(dt, 100, 20);
      bubble.style.insetInlineStart = `${bubbleFollower.x.x}px`;
      bubble.style.insetBlockStart = `${bubbleFollower.y.x}px`;
    },
  };
}

/** Token standard identifying native ZNN. */
const ZNN_TOKEN_STANDARD = "zts1znnxxxxxxxxxxxxx9z4ulx";
/** Token standard identifying native QSR. */
const QSR_TOKEN_STANDARD = "zts1qsrxxxxxxxxxxxxxmrhjll";
/** The largest `decimals` a Zenon token can be issued with. */
const MAX_TOKEN_DECIMALS = 18;

/** Display options for amounts expressed in base units. */
interface AmountFormat {
  /** Shortens to K, M, B or T. For tables and chart axes only. */
  short?: boolean;
}

const INTEGER = /^-?\d+$/;
const SHORT_UNITS = ["", "K", "M", "B", "T"] as const;
const SHOWN = 2;

const grouped = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

function fractionOf(digits: string, decimals: number, limit = digits.length): string {
  const least = Math.min(SHOWN, decimals);
  const kept = digits.slice(0, limit).replace(/0+$/, "").padEnd(least, "0");
  return kept ? `.${kept}` : "";
}

function shortened(whole: string, fraction: string, decimals: number): string {
  if (whole.length > 3) {
    const step = Math.min(SHORT_UNITS.length - 1, Math.floor((whole.length - 1) / 3));
    const lead = whole.slice(0, whole.length - step * 3);
    const next = whole[lead.length]!;
    const tail = lead.length < 3 && next !== "0" ? `.${next}` : "";
    return `${grouped(lead)}${tail}${SHORT_UNITS[step]}`;
  }
  if (whole === "0" && /[1-9]/.test(fraction) && !/[1-9]/.test(fraction.slice(0, SHOWN))) {
    return `<0.${"1".padStart(SHOWN, "0")}`;
  }
  return `${whole}${fractionOf(fraction, decimals, SHOWN)}`;
}

/**
 * Writes a base-unit integer string as a number, without passing through a
 * float. Returns null when the input is not an integer or the decimals are out
 * of range.
 */
function formatAmount(value: string, decimals: number, format: AmountFormat = {}): string | null {
  if (!INTEGER.test(value)) return null;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_TOKEN_DECIMALS) return null;
  const negative = value.startsWith("-");
  const digits = (negative ? value.slice(1) : value).padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals).replace(/^0+(?=\d)/, "");
  const fraction = decimals ? digits.slice(-decimals) : "";
  const body = format.short
    ? shortened(whole, fraction, decimals)
    : `${grouped(whole)}${fractionOf(fraction, decimals)}`;
  return `${negative && /[1-9]/.test(digits) ? "-" : ""}${body}`;
}

/** True for ZNN and QSR, told apart by token standard. Symbols are not unique. */
function isNativeToken(tokenStandard: string): boolean {
  return tokenStandard === ZNN_TOKEN_STANDARD || tokenStandard === QSR_TOKEN_STANDARD;
}

/** Shortens long token standards to their first seven and last four characters. */
function shortTokenStandard(tokenStandard: string): string {
  return tokenStandard.length > 12
    ? `${tokenStandard.slice(0, 7)}…${tokenStandard.slice(-4)}`
    : tokenStandard;
}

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
interface DigitRoll {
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
function createDigitRoll(): DigitRoll {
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

const CHART_ROLL_SUFFIX: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };

function rollNumericSize(text: string): number {
  const match = /-?[\d,]*\.?\d+([KMBT])?/.exec(text);
  return match
    ? Number.parseFloat(match[0].replaceAll(",", "")) * (CHART_ROLL_SUFFIX[match[1] ?? ""] ?? 1)
    : 0;
}

interface RollingTextControl {
  (text: string): void;
  stop(): void;
}

function createRollingText(parent: Element): RollingTextControl {
  const box = chartHtml("span", "ct-roll", parent);
  const source = chartHtml("span", "ct-digits", box);
  const roll = createDigitRoll();
  const update = ((text: string) => {
    const before = source.textContent ?? "";
    if (before === text) return;
    source.textContent = text;
    roll.update(source, before, text, rollNumericSize(text) < rollNumericSize(before) ? -9 : 9);
  }) as RollingTextControl;
  update.stop = () => roll.stop();
  return update;
}

interface FigureReserve {
  value: number;
  change: number;
}

const isDefaultFigureText = (figure: FpChartFigure): boolean =>
  !!figure.amount?.token && figure.text === formatAmount(figure.amount.raw, figure.amount.decimals);

function createFigureView(parent: Element) {
  const amount = chartHtml("div", "ct-amount", parent);
  const line = chartHtml("span", "ct-big", amount);
  const value = createRollingText(line);
  const plain = line.firstElementChild as HTMLElement;
  let token: HTMLElement | null = null;
  const unit = chartHtml("span", "ct-unit", line);
  const delta = chartHtml("span", "ct-delta", amount);
  const change = createRollingText(delta);
  let lastRest: string | null = null;
  let unitWidth = 0;
  let lastLineMin = "";
  let lastDeltaMin = "";
  return {
    amount,
    stop(): void {
      value.stop();
      change.stop();
    },
    show(figure: FpChartFigure, reserve: FigureReserve | undefined): void {
      const whole = isDefaultFigureText(figure) ? figure.amount : undefined;
      const rest = whole
        ? (figure.unit ?? "")
        : [figure.amount?.symbol, figure.unit].filter(Boolean).join(" ");
      plain.hidden = !!whole;
      if (token) token.hidden = !whole;
      if (whole) {
        const fresh = !token;
        token ??= document.createElement("fp-amount");
        if (token.getAttribute("decimals") !== String(whole.decimals)) {
          token.setAttribute("decimals", String(whole.decimals));
        }
        if (token.getAttribute("symbol") !== whole.symbol) {
          token.setAttribute("symbol", whole.symbol);
        }
        if (token.getAttribute("token") !== whole.token) token.setAttribute("token", whole.token);
        if (token.getAttribute("value") !== whole.raw) token.setAttribute("value", whole.raw);
        if (fresh) {
          token.setAttribute("roll", "");
          line.insertBefore(token, unit);
        }
      } else value(figure.text);
      if (rest !== lastRest) {
        lastRest = rest;
        unit.textContent = rest;
        unit.hidden = !rest;
        unitWidth = rest ? unit.offsetWidth : 0;
      }
      for (const node of token ? [token, unit] : [unit]) {
        if (figure.tone) node.dataset.tone = figure.tone;
        else delete node.dataset.tone;
      }
      delta.hidden = !figure.change && !reserve?.change;
      delta.style.visibility = figure.change ? "" : "hidden";
      if (figure.change) {
        delta.dataset.direction = figure.change.direction;
        change(figure.change.text);
      } else delete delta.dataset.direction;
      if (!reserve) return;
      const ticker = whole ? whole.symbol.length + 1 : 0;
      const tail = rest ? `${unitWidth}px + 0.5rem` : "0px";
      const nextLineMin = `calc(${reserve.value + ticker}ch + ${tail})`;
      if (nextLineMin !== lastLineMin) {
        lastLineMin = nextLineMin;
        line.style.minInlineSize = nextLineMin;
      }
      const nextDeltaMin = reserve.change ? `calc(${reserve.change}ch + 0.875rem)` : "";
      if (nextDeltaMin !== lastDeltaMin) {
        lastDeltaMin = nextDeltaMin;
        delta.style.minInlineSize = nextDeltaMin;
      }
    },
  };
}

interface ReadoutController {
  setSkeleton(): void;
  prepare(
    spec: FpChartDrawing["head"],
    scene: FpChartScene | null,
    floating: boolean,
    hasCustomTooltip: boolean,
    tooltipFor: (point: FpChartReadPoint) => FpChartTooltip,
  ): void;
  render(
    at: number,
    scene: FpChartScene | null,
    floating: boolean,
    hasCustomTooltip: boolean,
    tooltipFor: (point: FpChartReadPoint) => FpChartTooltip,
  ): void;
  stop(): void;
}

function createReadoutController(readout: HTMLElement | null): ReadoutController {
  let headSpec: FpChartDrawing["head"];
  let headShown = "";
  let lastHeadAt = -2;
  let amounts: HTMLElement | null = null;
  let context: HTMLElement | null = null;
  let views: ReturnType<typeof createFigureView>[] = [];
  let reserved: FigureReserve[] = [];
  let longest: FpChartHead | undefined;

  const headFor = (
    at: number,
    scene: FpChartScene | null,
    floating: boolean,
    hasCustomTooltip: boolean,
    tooltipFor: (point: FpChartReadPoint) => FpChartTooltip,
  ): FpChartHead | undefined => {
    const point = scene?.points[at];
    if (!point || floating) return headSpec?.rest;
    const read = hasCustomTooltip ? undefined : headSpec?.at?.(at);
    if (read) return read;
    const tooltip = tooltipFor(point);
    return { figures: tooltip.rows, moment: tooltip.title };
  };

  const writeContext = (head: FpChartHead): void => {
    if (!context) return;
    context.replaceChildren();
    if (head.detail?.length) {
      const details = chartHtml("span", "ct-details", context);
      for (const row of head.detail) {
        const item = chartHtml("span", "ct-detail", details, row.text);
        if (row.tone) item.dataset.tone = row.tone;
      }
    }
    chartHtml("span", "ct-moment", context, head.moment);
  };

  return {
    setSkeleton(): void {
      headSpec = undefined;
      headShown = "";
      lastHeadAt = -2;
      if (!readout) return;
      for (const view of views) view.stop();
      views = [];
      amounts = null;
      context = null;
      readout.replaceChildren();
      chartHtml("span", "ct-bone ct-bone-big", readout);
      chartHtml("span", "ct-bone", readout);
    },
    prepare(spec, scene, floating, hasCustomTooltip, tooltipFor): void {
      headSpec = spec;
      headShown = "";
      lastHeadAt = -2;
      reserved = [];
      longest = undefined;
      if (!readout || !headSpec || floating || !scene) return;
      let length = 0;
      for (let at = -1; at < scene.points.length; at++) {
        const head = headFor(at, scene, floating, hasCustomTooltip, tooltipFor);
        if (!head) continue;
        const written = [head.moment, ...(head.detail ?? []).map((row) => row.text)].join("  ");
        if (written.length > length) {
          length = written.length;
          longest = head;
        }
        head.figures.forEach((figure, i) => {
          const room = (reserved[i] ??= { value: 0, change: 0 });
          room.value = Math.max(room.value, figure.text.length);
          room.change = Math.max(room.change, figure.change?.text.length ?? 0);
        });
      }
    },
    render(at, scene, floating, hasCustomTooltip, tooltipFor): void {
      if (!readout || !headSpec) return;
      if (at === lastHeadAt && headShown) return;
      lastHeadAt = at;
      const head = headFor(at, scene, floating, hasCustomTooltip, tooltipFor);
      if (!head) return;
      const signature = JSON.stringify(head);
      if (signature === headShown) return;
      headShown = signature;
      if (!amounts?.isConnected) {
        readout.replaceChildren();
        amounts = chartHtml("div", "ct-amounts", readout);
        context = chartHtml("p", "ct-context", readout);
        for (const view of views) view.stop();
        views = [];
      }
      while (views.length > head.figures.length) {
        const removed = views.pop()!;
        removed.stop();
        removed.amount.remove();
      }
      while (views.length < head.figures.length) views.push(createFigureView(amounts));
      head.figures.forEach((figure, i) => views[i]!.show(figure, reserved[i]));
      if (longest && context) {
        context.style.minBlockSize = "";
        writeContext(longest);
        context.style.minBlockSize = `${context.offsetHeight}px`;
        longest = undefined;
      }
      writeContext(head);
    },
    stop(): void {
      for (const view of views) view.stop();
      views = [];
    },
  };
}

const CHART_COMMON_DEFAULTS: FpChartCommonOptions = {
  loading: false,
  error: "",
  empty: "No data yet",
  interactive: true,
  selectedKey: null,
};

const CHART_SKELETON_MIN_HEIGHT = 120;
const CHART_STATE_HINTS: Partial<Record<FpChartState, string>> = {
  empty: "Nothing has been recorded here yet.",
  error: "Reload the page to try again.",
};

let chartSerial = 0;

function mountChartEngine<D, O extends FpChartCommonOptions>(
  host: HTMLElement,
  definition: FpChartDefinition<D, O>,
  data: D,
  overrides: Partial<O> = {},
): FpChartHandle<D, O> {
  const id = `fp-ct-${++chartSerial}`;
  const abort = new AbortController();
  const { signal } = abort;
  let options: O = { ...definition.defaults, ...overrides };
  let current = data;
  let scene: FpChartScene | null = null;
  let index = -1;
  let activeKey: string | null = null;
  let width = 0;
  let drawnWidth = 0;
  let height = 160;
  let time = CHART_STILL_TIME_SEC;
  let loop: VisibilityLoop | null = null;
  let frame = 0;
  let footer: HTMLElement | null = null;
  const floating = definition.card !== false;
  let guide: FpChartGuide | undefined;
  let guideNode: SVGElement | null = null;
  let blobsStaticPainted = false;
  let blobs: FpChartBlob[] = [];
  let animate: FpChartDrawing["animate"];
  let moving = false;

  const change = (next: Partial<O>, pickedRange = "range" in next): void => {
    const unzoom = definition.zoom && pickedRange ? { zoom: null } : {};
    options = { ...options, ...unzoom, ...next };
    build();
  };
  const fire = (type: string, key: string | null): void => {
    emit(host, type, { detail: { key } });
  };
  const chartTitle = (): string => options.label ?? definition.title ?? "";
  const chartName = (): string => options.label || definition.name;

  host.setAttribute("role", "figure");
  host.setAttribute("aria-label", chartName());

  const head = chartHtml("div", "ct-head", host);
  head.setAttribute("data-fp-part", "head");
  const titleNode = chartHtml("span", "ct-title", head, chartTitle());
  titleNode.setAttribute("data-fp-part", "title");
  const headEnd = chartHtml("div", "ct-head-end", head);
  const note = chartHtml("span", "ct-note", headEnd);
  note.setAttribute("data-fp-part", "note");
  note.hidden = true;
  head.hidden = !chartTitle();

  const readoutWrap = definition.readout ? chartHtml("div", "ct-readout-row", host) : null;
  const readoutEl = readoutWrap ? chartHtml("div", "ct-readout", readoutWrap) : null;
  if (readoutEl) readoutEl.setAttribute("data-fp-part", "readout");
  const readout = createReadoutController(readoutEl);

  const stage = chartHtml("div", "ct-stage", host);
  stage.setAttribute("data-fp-part", "stage");
  const toolbar = definition.toolbar?.(change);
  if (toolbar) stage.append(toolbar.element);
  const plot = chartHtml("div", "ct-plot", stage);
  plot.setAttribute("data-fp-part", "plot");
  const canvas = chartSvg(
    "svg",
    { class: "ct-canvas", "data-fp-part": "canvas", "aria-hidden": "true" },
    plot,
  );
  const overlay = createMarkerOverlay(plot, canvas);

  const notice = chartHtml("div", "ct-notice");
  notice.setAttribute("data-fp-part", "notice");
  const message = chartHtml("span", "ct-message", notice);
  const hint = chartHtml("span", "ct-hint", notice);
  const skeleton = chartSvg("svg", {
    class: "ct-skeleton",
    viewBox: "0 0 100 100",
    preserveAspectRatio: "none",
    "aria-hidden": "true",
  });
  chartSvg("path", { d: "M0,58C12,30 22,30 34,52S56,76 68,52S88,30 100,48" }, skeleton);
  chartSvg("path", { class: "ct-skeleton-axis", d: "M6,94h8M28,94h8M50,94h8M72,94h8" }, skeleton);

  const dock = chartHtml("div", "ct-dock", host);
  dock.setAttribute("data-fp-part", "dock");
  const sides = {
    start: chartHtml("div", "ct-side", dock),
    end: chartHtml("div", "ct-side", dock),
  };
  sides.start.dataset.side = "start";
  sides.end.dataset.side = "end";

  const filters = createFilterControls(
    host,
    stage,
    sides,
    definition.filters ?? [],
    () => ({ data: current, options }),
    change,
    signal,
  );

  const zoomer = definition.zoom
    ? createZoomControl(
        sides.start,
        (days) => {
          const zoom = definition.zoom!;
          const total = zoom.total(current);
          const own = windowDays(null, zoom.picked(options), total);
          change({ zoom: days === own ? null : days } as Partial<O>);
        },
        signal,
      )
    : null;

  const legend = createLegendController(
    dock,
    sides.end,
    definition.legendPopover ?? false,
    Boolean(definition.toggle),
    (key) => {
      if (definition.toggle) change(definition.toggle(key, options, current));
    },
    signal,
  );

  const stats = chartHtml("dl", "ct-stats", host);
  stats.setAttribute("data-fp-part", "stats");
  const summary = chartHtml("p", "ct-summary", host);
  summary.setAttribute("data-fp-part", "summary");
  summary.id = `${id}-summary`;

  const selected = (): number =>
    scene?.points.findIndex((point) => point.key === options.selectedKey) ?? -1;

  const highlight = (): void => {
    const at = index >= 0 ? index : selected();
    scene?.mark?.(at);
    plot.toggleAttribute("data-reading", at >= 0);
    const pt = scene?.points[at];
    if (guide && guideNode) {
      guideNode.toggleAttribute("data-on", !!pt);
      guideNode.setAttribute("x", String(pt ? pt.x - (guide.width ?? 1) / 2 : 0));
    }
  };

  const tooltipFor = (pt: FpChartReadPoint): FpChartTooltip =>
    options.tooltip?.(pt.key, { title: pt.title, rows: pt.rows }) ?? pt;

  const describe = (): void => {
    if (!scene || !options.interactive) return;
    const at = index >= 0 ? index : (scene.rest ?? 0);
    const pt = scene.points[at];
    if (!pt) return;
    const tip = tooltipFor(pt);
    plot.setAttribute("aria-valuenow", String(at));
    plot.setAttribute(
      "aria-valuetext",
      `${tip.title}: ${tip.rows.map((row) => row.text).join(", ")}`,
    );
  };

  const paint = (dt: number): void => {
    const still = prefersReducedMotion();
    if (!blobsStaticPainted) {
      for (const blob of blobs) shapeBlob(blob, CHART_STILL_TIME_SEC);
    }
    if (animate && (!still || !blobsStaticPainted)) {
      moving = animate(still ? CHART_STILL_TIME_SEC : time, still);
    }
    blobsStaticPainted = true;
    const pt = index < 0 ? undefined : scene?.points[index];
    overlay.paint(dt, time, pt, floating, drawnWidth, height, tooltipFor);
  };

  const refresh = (): void => {
    paint(0);
    if ((index < 0 && !moving) || prefersReducedMotion()) {
      loop?.dispose();
      loop = null;
      return;
    }
    loop ??= createVisibilityLoop(host, (dt) => {
      time += dt;
      paint(dt);
      return index >= 0 || moving;
    });
    loop.wake();
  };

  const point = (next: number): void => {
    const at = scene && next >= 0 ? Math.min(next, scene.points.length - 1) : -1;
    const key = at >= 0 ? scene!.points[at]!.key : null;
    if (at === index && key === activeKey) return;
    index = at;
    if (key !== activeKey) {
      activeKey = key;
      fire("chart-hover", key);
    }
    highlight();
    describe();
    readout.render(index >= 0 ? index : selected(), scene, floating, !!options.tooltip, tooltipFor);
    refresh();
  };

  const follow = (): void => {
    const target = scene?.points[index];
    if (!target || !plot.hasAttribute("data-scroll")) return;
    const margin = 48;
    if (target.x < plot.scrollLeft + margin) plot.scrollLeft = target.x - margin;
    else if (target.x > plot.scrollLeft + plot.clientWidth - margin) {
      plot.scrollLeft = target.x - plot.clientWidth + margin;
    }
  };

  const configure = (ready: boolean): void => {
    const slider = ready && options.interactive;
    const name = chartName();
    plot.setAttribute("role", slider ? "slider" : "img");
    plot.setAttribute("aria-label", slider ? `${name}, read values` : name);
    plot.setAttribute("aria-describedby", summary.id);
    if (slider) {
      plot.setAttribute("tabindex", "0");
      plot.setAttribute("aria-valuemin", "0");
      plot.setAttribute("aria-valuemax", String((scene?.points.length ?? 1) - 1));
      return;
    }
    for (const attr of ["tabindex", "aria-valuemin", "aria-valuemax", "aria-valuenow"]) {
      plot.removeAttribute(attr);
    }
    plot.removeAttribute("aria-valuetext");
  };

  function resolveState(): FpChartState {
    if (options.loading) return "loading";
    if (options.error) return "error";
    return definition.isEmpty(current) ? "empty" : "ready";
  }

  function build(): void {
    if (signal.aborted || !host.isConnected) return;
    host.setAttribute("aria-label", chartName());
    const heading = chartTitle();
    titleNode.textContent = heading;
    plot.style.inlineSize = definition.size?.(options) ?? "";
    width = plot.clientWidth;
    if (!width) return;
    const state = resolveState();
    host.setAttribute("data-state", state);
    if (state === "loading") host.setAttribute("aria-busy", "true");
    else host.removeAttribute("aria-busy");
    toolbar?.sync(options, current);
    for (const filter of filters) filter.sync();
    if (zoomer) {
      const zoom = definition.zoom!;
      const total = state === "ready" ? zoom.total(current) : 0;
      zoomer.sync(
        state === "ready"
          ? {
              days: windowDays(options.zoom, zoom.picked(options), total),
              total,
              zoomed: options.zoom != null,
            }
          : null,
      );
    }
    footer?.remove();
    footer = null;
    overlay.clear();
    overlay.setMarker(null);
    canvas.replaceChildren();
    blobs = [];
    animate = undefined;
    moving = false;
    canvas.style.inlineSize = "";
    plot.removeAttribute("data-scroll");

    if (state !== "ready") {
      scene = null;
      index = -1;
      if (activeKey !== null) fire("chart-hover", null);
      activeKey = null;
      const text =
        state === "loading"
          ? "Loading"
          : state === "error"
            ? options.error || "Could not load this chart"
            : options.empty || "No data yet";
      message.textContent = text;
      message.setAttribute("role", state === "error" ? "alert" : "status");
      hint.textContent = CHART_STATE_HINTS[state] ?? "";
      plot.style.blockSize = `${height}px`;
      canvas.setAttribute("height", "0");
      if (height >= CHART_SKELETON_MIN_HEIGHT) plot.append(skeleton);
      else skeleton.remove();
      plot.append(notice);
      renderStatsBlock(stats, []);
      readout.setSkeleton();
      legend.draw([]);
      summary.textContent = text;
      note.textContent = "";
      note.hidden = true;
      head.hidden = !heading;
      configure(false);
      plot.removeAttribute("data-reading");
      refresh();
      return;
    }

    notice.remove();
    skeleton.remove();
    const drawing = definition.draw({
      canvas,
      width,
      id,
      data: current,
      options,
      change,
      emit: fire,
    });
    scene = drawing.scene;
    blobs = drawing.blobs ?? [];
    animate = drawing.animate;
    blobsStaticPainted = false;
    host.toggleAttribute("data-inset", !!drawing.inset);
    for (const side of ["start", "end"] as const) {
      if (drawing.inset) {
        host.style.setProperty(`--ct-inset-${side}`, `${drawing.inset[side]}px`);
      } else host.style.removeProperty(`--ct-inset-${side}`);
    }
    height = drawing.height;
    drawnWidth = drawing.width ?? width;
    guide = drawing.guide;
    guideNode = null;
    if (guide) {
      guideNode = chartSvg("rect", {
        class: guide.kind === "line" ? "ct-crosshair" : "ct-column",
        x: 0,
        y: guide.top,
        width: guide.width ?? 1,
        height: guide.bottom - guide.top,
      });
      guideNode.style.setProperty("--ct-guide-width", `${guide.width ?? 1}px`);
      if (guide.kind === "line") canvas.append(guideNode);
      else canvas.prepend(guideNode);
    }
    overlay.setMarker(chartSvg("g", { class: "ct-marker" }, canvas));
    canvas.setAttribute("viewBox", `0 0 ${drawnWidth} ${height}`);
    canvas.setAttribute("height", String(height));
    plot.style.blockSize = `${height}px`;
    if (drawnWidth > width) {
      canvas.style.inlineSize = `${drawnWidth}px`;
      plot.setAttribute("data-scroll", "");
      plot.scrollLeft = drawnWidth;
    }
    summary.textContent = drawing.summary;
    note.textContent = drawing.note ?? "";
    note.hidden = !drawing.note;
    head.hidden = !heading && note.hidden;
    renderStatsBlock(stats, drawing.stats ?? []);
    legend.draw(drawing.legend ?? []);
    footer = drawing.footer ?? definition.footer?.(options) ?? null;
    if (footer) dock.before(footer);
    readout.prepare(drawing.head, scene, floating, !!options.tooltip, tooltipFor);
    configure(true);
    index = scene.points.findIndex((item) => item.key === activeKey);
    if (activeKey !== null && index < 0) {
      activeKey = null;
      fire("chart-hover", null);
    }
    highlight();
    describe();
    readout.render(index >= 0 ? index : selected(), scene, floating, !!options.tooltip, tooltipFor);
    refresh();
  }

  const locate = (event: MouseEvent): number => {
    const box = canvas.getBoundingClientRect();
    return scene?.find(event.clientX - box.left, event.clientY - box.top) ?? -1;
  };
  const activate = (at: number): void => {
    if (at < 0 || !scene) return;
    if (scene.choose?.(at)) return;
    fire("chart-select", scene.points[at]!.key);
  };
  const read = (event: PointerEvent): void => {
    if (options.interactive) point(locate(event));
  };

  plot.addEventListener("pointermove", read, { signal });
  plot.addEventListener("pointerdown", read, { signal });
  plot.addEventListener(
    "click",
    (event) => {
      if (options.interactive) activate(locate(event));
    },
    { signal },
  );
  plot.addEventListener(
    "pointerleave",
    (event) => {
      if (event.pointerType !== "touch") point(-1);
    },
    { signal },
  );
  plot.addEventListener("pointercancel", () => point(-1), { signal });
  plot.addEventListener(
    "focus",
    () => {
      if (index < 0 && options.interactive && plot.matches(":focus-visible")) {
        point(scene?.rest ?? 0);
        follow();
      }
    },
    { signal },
  );
  plot.addEventListener("blur", () => point(-1), { signal });
  plot.addEventListener(
    "keydown",
    (event) => {
      if (!scene || !options.interactive) return;
      if (event.key === "Escape") {
        if (!scene.back?.()) point(-1);
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activate(index);
        return;
      }
      const last = scene.points.length - 1;
      const from = index < 0 ? (scene.rest ?? 0) : index;
      const to =
        scene.step?.(from, event.key) ??
        {
          ArrowLeft: from - 1,
          ArrowDown: from - 1,
          ArrowRight: from + 1,
          ArrowUp: from + 1,
          Home: 0,
          End: last,
        }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      point(Math.max(0, Math.min(last, to)));
      follow();
    },
    { signal },
  );

  const resize = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (plot.clientWidth !== width) build();
    });
  });
  resize.observe(plot);
  const unwatch = watchReducedMotion(() => {
    blobsStaticPainted = false;
    refresh();
  });
  build();
  if (document.fonts && document.fonts.status !== "loaded") {
    void document.fonts.ready.then(() => {
      if (!signal.aborted) build();
    });
  }

  return {
    update(next) {
      if (next.data !== undefined) current = next.data;
      const incoming: Partial<O> & { range?: unknown } = next.options ?? {};
      const held: O & { range?: unknown } = options;
      change(incoming, "range" in incoming && incoming.range !== held.range);
    },
    hover(key) {
      point(scene?.points.findIndex((item) => item.key === key) ?? -1);
    },
    get activeKey() {
      return activeKey;
    },
    get options() {
      return options;
    },
    get animating() {
      return loop?.running ?? false;
    },
    dispose() {
      abort.abort();
      resize.disconnect();
      unwatch();
      loop?.dispose();
      loop = null;
      cancelAnimationFrame(frame);
      readout.stop();
      host.replaceChildren();
    },
  };
}

const CHART_COMPACT_FORMAT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});
const CHART_GROUPED_FORMAT = new Intl.NumberFormat("en-US");

function tokenTone(tokenStandard: string): FpChartTone {
  if (tokenStandard === ZNN_TOKEN_STANDARD) return "znn";
  if (tokenStandard === QSR_TOKEN_STANDARD) return "qsr";
  if (!tokenStandard) return "neutral";
  let hash = 0;
  for (let i = 0; i < tokenStandard.length; i++) hash += tokenStandard.charCodeAt(i);
  return hash % 2 ? "alt1" : "alt2";
}

function decimalString(raw: string, decimals: number): string {
  const negative = raw.startsWith("-");
  const digits = (negative ? raw.slice(1) : raw).padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = decimals ? `.${digits.slice(digits.length - decimals)}` : "";
  return `${negative ? "-" : ""}${whole}${fraction}`;
}

function toChartNumber(raw: string, decimals: number): number {
  return Number(decimalString(raw, decimals));
}

function formatChartAmount(raw: string, decimals: number): string {
  return formatAmount(raw, decimals) ?? raw;
}

function compactChartAmount(raw: string, decimals: number): string {
  return CHART_COMPACT_FORMAT.format(decimalString(raw, decimals) as Intl.StringNumericLiteral);
}

function compactNumber(value: number): string {
  return CHART_COMPACT_FORMAT.format(value);
}

function groupedNumber(value: number): string {
  return CHART_GROUPED_FORMAT.format(value);
}

function sumRaw(values: readonly string[]): string {
  return String(values.reduce((sum, value) => sum + BigInt(value), 0n));
}

function shareOf(part: string, total: string): number {
  const whole = BigInt(total);
  if (whole === 0n) return 0;
  return Number((BigInt(part) * 1_000_000n) / whole) / 1_000_000;
}

function formatPercent(share: number, places = 1): string {
  const value = share * 100;
  if (value > 0 && value < 10 ** -places) return `Under ${10 ** -places}%`;
  return `${value.toFixed(places)}%`;
}

function truncateMiddle(text: string, side: number): string {
  if (!side || text.length <= side * 2 + 1) return text;
  return `${text.slice(0, side)}…${text.slice(-side)}`;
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

/**
 * Registers `<fp-pillar-table-chart>` and exports the corresponding element class.
 *
 * @module
 */

/** Expected and actual production during one epoch. */
export interface FpPillarEpochRow {
  /** Epoch number for this sample. */
  epoch: number;
  /** Momentums the pillar produced. */
  producedMomentums: string | null;
  /** Momentums the pillar was expected to produce. */
  expectedMomentums: string | null;
}

/** Pillar weight and production history for one table row. */
export interface FpPillarRow {
  /** Name identifying this entry. */
  name: string;
  /** Pillar weight used for comparison. */
  weight: string;
  /** Production history by epoch. */
  epochs: FpPillarEpochRow[];
}

interface PillarStripOptions extends FpChartCommonOptions {
  tone: FpChartTone;
  gap: number;
  radius: number;
  height: number;
  formatEpoch(row: FpPillarEpochRow): string;
}

interface PillarWeight {
  value: string;
  max: string;
  decimals: number;
}

interface PillarWeightOptions extends FpChartCommonOptions {
  tone: FpChartTone;
  height: number;
  formatWeight(raw: string, decimals: number): string;
  formatCell(raw: string, decimals: number): string;
}

interface PillarWeightLiquid {
  show(plot: HTMLElement, share: number, tone: FpChartTone): void;
  enter(): void;
  replay(): void;
  dispose(): void;
}

interface PillarTableLine {
  element: HTMLTableRowElement;
  text: HTMLElement;
  bar: HTMLElement;
  liquid: PillarWeightLiquid;
  meter: FpChartHandle<PillarWeight, PillarWeightOptions>;
  strip: FpChartHandle<FpPillarEpochRow[], PillarStripOptions>;
  raw: string;
}

const PILLAR_STAGGER_MS = 70;

function defaultFormatEpoch(row: FpPillarEpochRow): string {
  if (row.producedMomentums === null) return "No observation";
  return row.producedMomentums === "0"
    ? `Missed all ${row.expectedMomentums} momentums`
    : `${row.producedMomentums} of ${row.expectedMomentums} momentums`;
}

function createStripDefinition(
  pillar: string,
): FpChartDefinition<FpPillarEpochRow[], PillarStripOptions> {
  return {
    name: `${pillar}, momentums in the last 8 epochs`,
    defaults: {
      ...CHART_COMMON_DEFAULTS,
      tone: "znn",
      gap: 4,
      radius: 1,
      height: 20,
      formatEpoch: defaultFormatEpoch,
    },
    isEmpty: (rows) => rows.length === 0,
    draw({ canvas, width, data: rows, options }) {
      const { height, gap } = options;
      const size = Math.max(2, (width - gap * (rows.length - 1)) / rows.length);
      const bars = rows.map((row, i) => {
        const x = i * (size + gap);
        const group = chartSvg("g", { class: "ct-item" }, canvas);
        group.dataset.tone = options.tone;
        const produced = row.producedMomentums === null ? null : Number(row.producedMomentums);
        const share =
          produced === null || !row.expectedMomentums
            ? null
            : Math.min(1, shareOf(row.producedMomentums!, row.expectedMomentums));
        const tall = share === null || share === 0 ? 2 : Math.max(2, share * height);
        if (share === null) {
          chartSvg("rect", { class: "ct-nodata", x, y: height - 2, width: size, height: 2 }, group);
        } else if (share === 0) {
          chartSvg("rect", { class: "ct-missed", x, y: height - 2, width: size, height: 2 }, group);
        } else {
          const d = roundedBarPath(x, height - tall, size, height, options.radius, true);
          chartSvg("path", { class: "ct-bar", d }, group);
        }
        return { group, x: x + size / 2, y: height - tall };
      });
      let prevActive = -1;
      return {
        height,
        summary: rows.map((row) => `Epoch ${row.epoch}: ${options.formatEpoch(row)}`).join(". "),
        scene: {
          rest: rows.length - 1,
          points: rows.map((row, i) => ({
            key: String(row.epoch),
            x: bars[i]!.x,
            y: bars[i]!.y,
            title: `Epoch ${row.epoch}`,
            rows: [
              {
                text: options.formatEpoch(row),
                tone: row.producedMomentums === "0" ? "loss" : "znn",
              },
            ],
          })),
          find: (px) => Math.max(0, Math.min(rows.length - 1, Math.floor(px / (size + gap)))),
          mark: (index) => {
            if (prevActive === index) return;
            if (prevActive >= 0) bars[prevActive]?.group.removeAttribute("data-active");
            if (index >= 0) bars[index]?.group.setAttribute("data-active", "");
            prevActive = index;
          },
        },
      };
    },
  };
}

function createWeightLiquid(host: HTMLElement): PillarWeightLiquid {
  let handle: LiquidProgressHandle | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let target = 0;
  let entered = false;
  let painted: FpChartTone | null = null;
  const flow = (): void => {
    if (!handle || handle.value === target) return;
    const falling = target < (handle.value ?? 0);
    handle.setValue(target);
    if (falling) handle.replay();
  };
  return {
    show(plot, share, tone) {
      target = share > 0 ? Math.max(share, 0.005) : 0;
      host.dataset.tone = tone;
      if (canvas?.parentElement !== plot) {
        handle?.dispose();
        canvas?.remove();
        canvas = chartHtml("canvas", "ct-liquid", plot);
        canvas.setAttribute("aria-hidden", "true");
        const value = prefersReducedMotion() ? target : 0;
        handle = mountLiquidProgress(canvas, { value, settle: true, contain: true });
      } else if (painted !== tone) handle?.recolour();
      painted = tone;
      if (entered) flow();
    },
    enter() {
      entered = true;
      flow();
    },
    replay() {
      handle?.replay();
    },
    dispose() {
      handle?.dispose();
      canvas?.remove();
      handle = null;
      canvas = null;
    },
  };
}

function createWeightDefinition(
  pillar: string,
  liquid: PillarWeightLiquid,
): FpChartDefinition<PillarWeight, PillarWeightOptions> {
  return {
    name: `${pillar} delegated weight`,
    defaults: {
      ...CHART_COMMON_DEFAULTS,
      interactive: false,
      tone: "znn",
      height: 10,
      formatWeight: formatChartAmount,
      formatCell: compactChartAmount,
    },
    isEmpty: () => false,
    draw({ canvas, data, options }) {
      const share = shareOf(data.value, data.max);
      liquid.show(canvas.parentElement!, share, options.tone);
      const text = `${options.formatWeight(data.value, data.decimals)} ZNN`;
      return {
        height: options.height,
        summary: `${text}, ${Math.round(share * 100)}% of the largest pillar.`,
        scene: {
          points: [{ key: "weight", x: 0, y: 0, title: pillar, rows: [{ text }] }],
          find: () => 0,
        },
      };
    },
  };
}

/**
 * Pillars comparison table pairing a liquid delegated-weight bar and an
 * eight-epoch momentum production strip in every row.
 *
 * @event chart-hover - Fired when an epoch bar in a row is hovered or focused. `detail.key` is the epoch number or null.
 * @event chart-select - Fired when an epoch bar is clicked or activated. `detail.key` is the epoch number.
 */
export class FpPillarTableChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-pillar-table-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "tone",
    "gap",
    "radius",
    "decimals",
    "legend",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Accessible name of the table figure. @property */
  label: string = "Pillar table bars";
  /** Token colour family for the bars. @property */
  tone: FpChartTone = "znn";
  /** Gap in pixels between epoch bars. @property */
  gap: number = 4;
  /** Corner radius in pixels for epoch bars. @property */
  radius: number = 1;
  /** Number of decimal places in raw weight strings. @property */
  decimals: number = 8;
  /** Shows the key for produced, missed and missing epochs below the table. @property */
  legend: boolean = false;
  /** Enables pointer and keyboard readings on the epoch strips. @property */
  interactive: boolean = true;
  /** Shows the loading message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no pillar rows. @property */
  empty: string = "No data yet";
  /** Pillar rows with weight and recent epochs, as an array or JSON attribute. @property */
  data: FpPillarRow[] = [];

  /** Custom formatter for weight tooltips. */
  formatWeight: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom formatter for compact weight cell text. */
  formatCell: (raw: string, decimals: number) => string = compactChartAmount;
  /** Custom formatter for epoch tooltips. */
  formatEpoch: (row: FpPillarEpochRow) => string = defaultFormatEpoch;

  #lines = new Map<string, PillarTableLine>();
  #lineByBar = new WeakMap<Element, PillarTableLine>();
  #timers = new Set<number>();
  #observer: IntersectionObserver | null = null;
  #unwatch: (() => void) | null = null;
  #table: HTMLTableElement | null = null;
  #body: HTMLTableSectionElement | null = null;
  #scale: HTMLElement | null = null;
  #notice: HTMLElement | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#init();
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#dispose();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.isConnected) return;
    if (!this.#table) this.#init();
    this.#sync();
  }

  #rows(): FpPillarRow[] {
    return Array.isArray(this.data) ? this.data : [];
  }

  #init(): void {
    if (this.#table) return;
    this.setAttribute("role", "figure");
    this.setAttribute("aria-label", this.label || "Pillar table bars");
    this.#observer = new IntersectionObserver((entries) => {
      let order = 0;
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        this.#observer?.unobserve(target);
        const line = this.#lineByBar.get(target);
        if (line) this.#enter(line.liquid, order++ * PILLAR_STAGGER_MS);
      }
    });
    this.#unwatch = watchReducedMotion((reduced) => {
      if (reduced) for (const line of this.#lines.values()) line.liquid.enter();
    });
    this.#table = chartHtml("table", "ct-table", this);
    const head = chartHtml("tr", "", chartHtml("thead", "", this.#table));
    for (const text of ["Pillar", "Weight (ZNN)", "Last 8 epochs"]) {
      chartHtml("th", "", head, text).scope = "col";
    }
    this.#body = chartHtml("tbody", "", this.#table);
    this.#scale = chartHtml("div", "ct-scale", this);
    this.#scale.hidden = !this.legend;
    for (const [className, text] of [
      ["ct-made", "Produced"],
      ["ct-zero", "Missed the whole epoch"],
      ["ct-absent", "No observation"],
    ]) {
      const entry = chartHtml("span", "ct-key", this.#scale);
      chartHtml("span", `ct-swatch ${className}`, entry);
      chartHtml("span", "", entry, text);
    }
  }

  #enter(liquid: PillarWeightLiquid, delay: number): void {
    const timer = window.setTimeout(() => {
      this.#timers.delete(timer);
      liquid.enter();
    }, delay);
    this.#timers.add(timer);
  }

  #stripOptions(): Partial<PillarStripOptions> {
    return {
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      interactive: this.interactive,
      tone: this.tone,
      gap: Number.isFinite(Number(this.gap)) ? Number(this.gap) : 4,
      radius: Number.isFinite(Number(this.radius)) ? Number(this.radius) : 1,
      formatEpoch: this.formatEpoch,
    };
  }

  #weightOptions(): Partial<PillarWeightOptions> {
    return {
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      tone: this.tone,
      formatWeight: this.formatWeight,
      formatCell: this.formatCell,
    };
  }

  #drop(name: string): void {
    const line = this.#lines.get(name);
    if (!line) return;
    this.#observer?.unobserve(line.bar);
    line.meter.dispose();
    line.strip.dispose();
    line.liquid.dispose();
    line.element.remove();
    this.#lines.delete(name);
  }

  #sync(): void {
    if (!this.#table || !this.#body || !this.#scale) return;
    this.setAttribute("aria-label", this.label || "Pillar table bars");
    const rows = this.#rows();
    const state = this.loading
      ? "loading"
      : this.error
        ? "error"
        : rows.length === 0
          ? "empty"
          : "ready";
    this.setState(state);
    if (state === "loading") this.setAttribute("aria-busy", "true");
    else this.removeAttribute("aria-busy");

    if (state !== "ready") {
      for (const name of [...this.#lines.keys()]) this.#drop(name);
      this.#table.hidden = true;
      this.#scale.hidden = true;
      if (!this.#notice) this.#notice = chartHtml("p", "ct-table-notice", this);
      this.#notice.setAttribute("data-fp-part", "notice");
      this.#notice.setAttribute("role", state === "error" ? "alert" : "status");
      this.#notice.textContent =
        state === "loading"
          ? "Loading"
          : state === "error"
            ? this.error
            : this.empty || "No data yet";
      return;
    }

    this.#notice?.remove();
    this.#notice = null;
    this.#table.hidden = false;
    this.#scale.hidden = !this.legend;

    const decimals = Number(this.decimals) || 8;
    const names = new Set(rows.map((row) => row.name));
    for (const name of [...this.#lines.keys()]) if (!names.has(name)) this.#drop(name);
    const top = rows.reduce(
      (best, row) => (BigInt(row.weight) > BigInt(best) ? row.weight : best),
      "0",
    );
    const stripOpts = this.#stripOptions();
    const weightOpts = this.#weightOptions();
    rows.forEach((row, at) => {
      const weightData: PillarWeight = { value: row.weight, max: top, decimals };
      let line = this.#lines.get(row.name);
      if (line) {
        line.raw = row.weight;
        line.meter.update({ data: weightData, options: weightOpts });
        line.strip.update({ data: row.epochs, options: stripOpts });
      } else {
        const element = chartHtml("tr", "", this.#body!);
        chartHtml("th", "", element, row.name).scope = "row";
        const weight = chartHtml("div", "ct-weight", chartHtml("td", "", element));
        const bar = chartHtml("div", "ct-micro ct-weight-bar", weight);
        const text = chartHtml("span", "ct-weight-value", weight);
        const liquid = createWeightLiquid(bar);
        const meter = mountChartEngine(
          bar,
          createWeightDefinition(row.name, liquid),
          weightData,
          weightOpts,
        );
        const cell = chartHtml("div", "ct-micro ct-strip", chartHtml("td", "", element));
        const strip = mountChartEngine(
          cell,
          createStripDefinition(row.name),
          row.epochs,
          stripOpts,
        );
        element.addEventListener("pointerenter", () => liquid.replay());
        element.addEventListener("focusin", (event) => {
          if (!element.contains(event.relatedTarget as Node | null)) liquid.replay();
        });
        line = { element, text, bar, liquid, meter, strip, raw: row.weight };
        this.#lineByBar.set(bar, line);
        this.#observer?.observe(bar);
        this.#lines.set(row.name, line);
      }
      line.text.textContent = this.formatCell(line.raw, decimals);
      if (this.#body!.children[at] !== line.element) {
        this.#body!.insertBefore(line.element, this.#body!.children[at] ?? null);
      }
    });
  }

  #dispose(): void {
    this.#observer?.disconnect();
    this.#observer = null;
    this.#unwatch?.();
    this.#unwatch = null;
    for (const name of [...this.#lines.keys()]) this.#drop(name);
    for (const timer of this.#timers) window.clearTimeout(timer);
    this.#timers.clear();
    this.#table = null;
    this.#body = null;
    this.#scale = null;
    this.#notice = null;
    this.replaceChildren();
  }
}

FpPillarTableChart.define();
