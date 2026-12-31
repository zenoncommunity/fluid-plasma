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

const internalsCache = new WeakMap<HTMLElement, ElementInternals>();

/** Returns cached element internals or null if the host cannot attach them. */
function internals(host: HTMLElement): ElementInternals | null {
  const cached = internalsCache.get(host);
  if (cached) return cached;
  if (typeof host.attachInternals !== "function") {
    devWarn(host.constructor as unknown as ComponentConstructor, "ElementInternals unsupported");
    return null;
  }
  try {
    const attached = host.attachInternals();
    internalsCache.set(host, attached);
    return attached;
  } catch {
    devWarn(
      host.constructor as unknown as ComponentConstructor,
      "attachInternals failed — declare static formAssociated = true",
    );
    return null;
  }
}

/** Sets the submitted form value and optional state for restoration. */
function setFormValue(
  host: HTMLElement,
  value: string | FormData | null,
  state?: string | FormData | null,
): void {
  internals(host)?.setFormValue(value, state ?? undefined);
}

/** Updates constraint flags, validation message and optional focus anchor. */
function setValidity(
  host: HTMLElement,
  flags: ValidityStateFlags,
  message?: string,
  anchor?: HTMLElement,
): void {
  internals(host)?.setValidity(flags, message, anchor);
}

/** Adds or removes a named state for CSS :state() selectors. */
function toggleCustomState(host: HTMLElement, name: string, on: boolean): void {
  const states = internals(host)?.states;
  if (!states || states.has(name) === on) return;
  if (on) states.add(name);
  else states.delete(name);
}

/** Checks form constraints and returns whether the control is valid. */
function checkValidity(host: HTMLElement): boolean {
  return internals(host)?.checkValidity() ?? true;
}

/** Checks constraints and asks the browser to present any validation error. */
function reportValidity(host: HTMLElement): boolean {
  return internals(host)?.reportValidity() ?? true;
}

/**
 * The morphing drop thumbs of `spikes/fluid-button/slider.js`. Each thumb is a
 * drop drawn as a path. When two drops come close they become one field, so
 * they join with a neck, and only the pixels around them are computed.
 */

/** Radius of a thumb drop in CSS px. */
const DROP_RADIUS = 10;
/** Halo radius around a drop in each pointer state. */
const DROP_HALO = { rest: 14, hover: 17, drag: 19 } as const;
/** Canvas overhang on each side of the rail. */
const DROP_PAD = 26;
/** Canvas height. */
const DROP_TALL = 52;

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

interface DropThumb {
  /** Centre along the rail in CSS px. */
  x: number;
  /** Speed in px per second, which stretches the drop. */
  velocity: number;
  halo: number;
}

interface DropFrame {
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
function dropsTouch(a: number, b: number): boolean {
  return Math.abs(b - a) < DROP_HALO.drag * 2.6 + JOIN;
}

/** Clears the canvas and draws every drop, joined with a neck when two are close. */
function drawDrops(ctx: CanvasRenderingContext2D, frame: DropFrame): void {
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
 * Registers `<fp-slider>` and exports the corresponding element class.
 *
 * @module
 */

const HOVER_REACH = 22;
const PAGE_STEPS = 10;
const REST_SECONDS = 4;
const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
  PageDown: -PAGE_STEPS,
  PageUp: PAGE_STEPS,
};

interface Thumb {
  x: number | null;
  velocity: number;
  halo: number;
}

let sliders = 0;

/**
 * A slider with one thumb, or two for a range. The thumbs are liquid drops
 * that stretch as they move and neck together when a range closes.
 *
 * Arrow keys step by one, Page keys by ten, Home and End jump to the ends.
 *
 * Anatomy from `02.16 Slider` in `design/fluid-plasma.figcraft`; motion from
 * `spikes/fluid-button/slider.js`.
 *
 * @event input - Fired on every change while dragging or keying.
 * @event change - Fired when a change is committed. `detail.value` and `detail.values`.
 */
export class FpSlider extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-slider";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "min",
    "max",
    "step",
    "label",
    "unit",
    "tone",
    "disabled",
  ];
  /** Opts this custom element into native form association. */
  static formAssociated: boolean = true;

  /** Name sent with the form. A range sends it twice. @property */
  name: string = "";
  /** One number, or two separated by a comma for a range. @property */
  value: string = "0";
  /** Lowest value. @property */
  min: string = "0";
  /** Highest value. @property */
  max: string = "100";
  /** Distance between values. @property */
  step: string = "1";
  /** Visible name of the slider. @property */
  label: string = "";
  /** Unit written after the value. @property */
  unit: string = "";
  /** Zen green or Quasar blue. @property */
  tone: "zen" | "quasar" = "zen";
  /** Prevents changes and leaves the value out of the form. @property */
  disabled: boolean = false;

  #id = `fp-slider-${++sliders}`;
  #seed = sliders * 1.9;
  #default: string | null = null;
  #formDisabled = false;
  #thumbs: Thumb[] = [];
  #active = -1;
  #hover = -1;
  #focused = -1;
  #pressed: number | null = null;
  #committed = "";
  #time = 0;
  #width = 0;
  #loop: VisibilityLoop | null = null;
  #idle = 0;
  #resize: ResizeObserver | null = null;
  #unwatch: (() => void)[] = [];
  #tone: Rgb = [0, 0, 0];
  #ring: Rgb = [0, 0, 0];
  #still = false;
  #railEl: HTMLElement | null = null;
  #fillEl: HTMLElement | null = null;
  #canvasEl: HTMLCanvasElement | null = null;
  #ctx: CanvasRenderingContext2D | null = null;
  #bubbleEl: HTMLElement | null = null;
  #thumbEls: HTMLElement[] = [];
  #cachedValues: number[] = [];
  #cachedBounds: [number, number] = [0, 100];
  #lastThumbLeft: number[] = [];
  #lastFillLeft = NaN;
  #lastFillWidth = NaN;
  #lastBubbleOn: boolean | null = null;
  #lastBubbleX = NaN;
  #drawThumbs: { x: number; velocity: number; halo: number }[] = [];

  /** The values as numbers, lowest first. */
  get values(): number[] {
    const [low, high] = this.#bounds();
    const given = String(this.value)
      .split(",")
      .slice(0, 2)
      .map((part) => Number(part.trim()));
    const numbers = given.map((n) => this.#snap(Number.isFinite(n) ? n : low, low, high));
    return numbers.sort((a, b) => a - b);
  }

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (name === "value" && this.#default !== null) this.#default = newValue ?? "0";
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.#default ??= this.getAttribute("value") ?? this.value;
    super.connectedCallback();
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.addEventListener("pointermove", this.#onPointerMove);
    this.addEventListener("pointerup", this.#onPointerUp);
    this.addEventListener("pointercancel", this.#onPointerUp);
    this.addEventListener("pointerleave", this.#onPointerLeave);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("focusin", this.#onFocusIn);
    this.addEventListener("focusout", this.#onFocusOut);
    this.#build();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.removeEventListener("pointermove", this.#onPointerMove);
    this.removeEventListener("pointerup", this.#onPointerUp);
    this.removeEventListener("pointercancel", this.#onPointerUp);
    this.removeEventListener("pointerleave", this.#onPointerLeave);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("focusin", this.#onFocusIn);
    this.removeEventListener("focusout", this.#onFocusOut);
    this.#loop?.dispose();
    this.#loop = null;
    this.#resize?.disconnect();
    this.#resize = null;
    for (const stop of this.#unwatch.splice(0)) stop();
    this.#active = this.#hover = this.#focused = -1;
    this.#pressed = null;
    this.#railEl = null;
    this.#fillEl = null;
    this.#canvasEl = null;
    this.#ctx = null;
    this.#bubbleEl = null;
    this.#thumbEls = [];
    this.#lastThumbLeft = [];
    this.#lastFillLeft = NaN;
    this.#lastFillWidth = NaN;
    this.#lastBubbleOn = null;
    this.#lastBubbleX = NaN;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.label && !this.getAttribute("aria-label")) this.warnMissingAccessibleName();
  }

  /** Restores the initial field state when its form resets. */
  formResetCallback(): void {
    this.value = this.#default ?? "0";
    this.#build();
  }

  /** Applies the disabled state inherited from the form or fieldset. */
  formDisabledCallback(disabled: boolean): void {
    this.#formDisabled = disabled;
    this.#build();
  }

  /** Form that owns this control, if any. */
  get form(): HTMLFormElement | null {
    return internals(this)?.form ?? null;
  }

  get #off(): boolean {
    return this.disabled || this.#formDisabled;
  }

  #bounds(): [number, number] {
    const low = Number(this.min) || 0;
    const high = Number(this.max);
    return [low, Number.isFinite(high) && high > low ? high : low + 100];
  }

  get #unitStep(): number {
    return Number(this.step) > 0 ? Number(this.step) : 1;
  }

  #snap(value: number, low: number, high: number): number {
    const step = this.#unitStep;
    const places = String(step).split(".")[1]?.length ?? 0;
    const origin = this.#bounds()[0];
    const snapped = Number((Math.round((value - origin) / step) * step + origin).toFixed(places));
    return Math.min(high, Math.max(low, snapped));
  }

  #write(value: number): string {
    return this.unit ? `${value} ${this.unit}` : String(value);
  }

  #rail(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > [data-fp-part="rail"]');
  }

  #nodes(): HTMLElement[] {
    return [
      ...this.querySelectorAll<HTMLElement>(':scope > [data-fp-part="rail"] > [role="slider"]'),
    ];
  }

  #build(): void {
    if (!this.isConnected) return;
    const head = ensurePart(this, "div", "head");
    const name = ensurePart(head, "span", "label");
    name.id = `${this.#id}-label`;
    setText(name, this.label);
    ensurePart(head, "output", "output");
    const rail = ensurePart(this, "div", "rail");
    ensurePart(rail, "div", "track");
    const fill = ensurePart(rail, "div", "fill");
    const canvas = ensurePart(rail, "canvas", "drops");
    canvas.setAttribute("aria-hidden", "true");
    const bubble = ensurePart(rail, "span", "bubble");
    bubble.setAttribute("aria-hidden", "true");

    this.#railEl = rail;
    this.#fillEl = fill;
    if (this.#canvasEl !== canvas) {
      this.#canvasEl = canvas;
      this.#ctx = canvas.getContext("2d");
    }
    this.#bubbleEl = bubble;
    this.#still = prefersReducedMotion();
    this.#cachedBounds = this.#bounds();
    this.#cachedValues = this.values;

    const count = this.#cachedValues.length;
    const thumbEls: HTMLElement[] = [];
    for (const index of [0, 1]) {
      if (index >= count) removePart(rail, `thumb-${index}`);
      else {
        const el = ensurePart(rail, "span", `thumb-${index}`);
        el.setAttribute("role", "slider");
        thumbEls.push(el);
      }
    }
    this.#thumbEls = thumbEls;
    if (this.#thumbs.length !== count) {
      this.#thumbs = Array.from({ length: count }, () => ({
        x: null,
        velocity: 0,
        halo: DROP_HALO.rest,
      }));
      this.#drawThumbs = Array.from({ length: count }, () => ({
        x: 0,
        velocity: 0,
        halo: DROP_HALO.rest,
      }));
      this.#lastThumbLeft = Array.from({ length: count }, () => NaN);
    }
    this.#say();

    if (!this.#resize) {
      this.#resize = new ResizeObserver(() => this.#measure());
      this.#resize.observe(rail);
      this.#unwatch.push(
        watchTheme(() => this.#recolour()),
        watchReducedMotion(() => {
          this.#still = prefersReducedMotion();
          this.#wake();
        }),
      );
      this.#loop = createVisibilityLoop(this, (dt) => this.#draw(dt));
    }
    this.#recolour();
    this.#measure();
  }

  #say(): void {
    const values = this.values;
    this.#cachedValues = values;
    this.#cachedBounds = this.#bounds();
    const range = values.length > 1;
    const [low, high] = this.#cachedBounds;
    const output = this.querySelector('[data-fp-part="output"]');
    if (output) {
      setText(
        output,
        range ? `${values[0]} to ${this.#write(values[1]!)}` : this.#write(values[0]!),
      );
    }
    const subject = this.label || this.getAttribute("aria-label") || "Value";
    this.#thumbEls.forEach((node, i) => {
      node.tabIndex = this.#off ? -1 : 0;
      setAttr(node, "aria-disabled", this.#off ? "true" : null);
      setAttr(node, "aria-label", range ? `${subject}, ${i ? "maximum" : "minimum"}` : subject);
      setAttr(node, "aria-valuemin", String(range && i ? values[0] : low));
      setAttr(node, "aria-valuemax", String(range && !i ? values[1] : high));
      setAttr(node, "aria-valuenow", String(values[i]));
      setAttr(node, "aria-valuetext", this.#write(values[i]!));
    });
    this.#send(values);
    this.toggleAttribute("data-off", this.#off);
  }

  #send(values: number[]): void {
    if (this.#off) {
      setFormValue(this, null);
    } else if (values.length > 1) {
      const data = new FormData();
      if (this.name) for (const value of values) data.append(this.name, String(value));
      setFormValue(this, data, values.join(","));
    } else {
      setFormValue(this, String(values[0]));
    }
  }

  #recolour(): void {
    const token = this.#off
      ? "--fp-text-inactive"
      : this.tone === "quasar"
        ? "--fp-accent-secondary-brand"
        : "--fp-accent-brand";
    this.#tone = readTokenRgb(token, this);
    this.#ring = readTokenRgb("--fp-focus-ring", this);
    this.#wake();
  }

  #measure(): void {
    const rail = this.#railEl;
    const canvas = this.#canvasEl;
    if (!rail || !canvas || !rail.clientWidth) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const wide = Math.round((rail.clientWidth + 2 * DROP_PAD) * dpr);
    const tall = Math.round(DROP_TALL * dpr);
    if (this.#width !== rail.clientWidth || canvas.width !== wide || canvas.height !== tall) {
      this.#width = rail.clientWidth;
      canvas.width = wide;
      canvas.height = tall;
      canvas.style.width = `${this.#width + 2 * DROP_PAD}px`;
      for (const thumb of this.#thumbs) thumb.x = null;
      this.#lastThumbLeft.fill(NaN);
      this.#lastFillLeft = NaN;
      this.#lastFillWidth = NaN;
    }
    this.#draw(0);
    this.#wake();
  }

  #at(value: number): number {
    const [low, high] = this.#cachedBounds;
    return ((value - low) / (high - low)) * this.#width;
  }

  #wake(): void {
    this.#idle = 0;
    this.#loop?.wake();
  }

  #draw(dt: number): boolean {
    const canvas = this.#canvasEl;
    const ctx = this.#ctx;
    if (!canvas || !ctx || !this.#width) return false;
    const still = this.#still;
    this.#time += dt;
    const values = this.#cachedValues;
    let moving = false;
    const nodes = this.#thumbEls;
    const [lowBound, highBound] = this.#cachedBounds;
    const span = highBound - lowBound;
    for (let i = 0; i < this.#thumbs.length; i++) {
      const thumb = this.#thumbs[i]!;
      const goal = ((values[i]! - lowBound) / span) * this.#width;
      const held = this.#active === i;
      if (thumb.x === null || still) {
        thumb.x = goal;
        thumb.velocity = 0;
      } else {
        const k = held ? 900 : 170;
        const c = held ? 52 : 19;
        for (let left = dt; left > 1e-6; left -= 1 / 240) {
          const h = Math.min(left, 1 / 240);
          thumb.velocity += (k * (goal - thumb.x) - c * thumb.velocity) * h;
          thumb.x += thumb.velocity * h;
        }
      }
      const mode = held ? "drag" : this.#hover === i || this.#focused === i ? "hover" : "rest";
      const halo = DROP_HALO[mode];
      thumb.halo = still || !dt ? halo : thumb.halo + (halo - thumb.halo) * Math.min(1, dt * 9);
      if (Math.abs(goal - thumb.x) > 0.05) moving = true;
      const node = nodes[i];
      if (node && this.#lastThumbLeft[i] !== thumb.x) {
        this.#lastThumbLeft[i] = thumb.x;
        node.style.left = `${thumb.x}px`;
      }
      const out = this.#drawThumbs[i]!;
      out.x = thumb.x;
      out.velocity = thumb.velocity;
      out.halo = thumb.halo;
    }

    const last = this.#thumbs.length - 1;
    const low = last > 0 ? this.#thumbs[0]!.x! : 0;
    const fillWidth = Math.max(0, this.#thumbs[last]!.x! - low);
    const fill = this.#fillEl;
    if (fill) {
      if (this.#lastFillLeft !== low) {
        this.#lastFillLeft = low;
        fill.style.left = `${low}px`;
      }
      if (this.#lastFillWidth !== fillWidth) {
        this.#lastFillWidth = fillWidth;
        fill.style.width = `${fillWidth}px`;
      }
    }
    const bubble = this.#bubbleEl;
    if (bubble) {
      const bubbleOn = this.#active >= 0;
      if (this.#lastBubbleOn !== bubbleOn) {
        this.#lastBubbleOn = bubbleOn;
        bubble.toggleAttribute("data-on", bubbleOn);
      }
      if (bubbleOn) {
        setText(bubble, String(values[this.#active]));
        const bx = this.#thumbs[this.#active]!.x!;
        if (this.#lastBubbleX !== bx) {
          this.#lastBubbleX = bx;
          bubble.style.left = `${bx}px`;
        }
      }
    }
    drawDrops(ctx, {
      thumbs: this.#drawThumbs,
      time: this.#time,
      seed: this.#seed,
      dpr: canvas.width / (this.#width + 2 * DROP_PAD),
      focused: this.#focused,
      still,
      disabled: this.#off,
      tone: this.#tone,
      focus: this.#ring,
    });
    this.#idle += dt;
    if (this.#off || still) return moving;
    return moving || this.#active >= 0 || this.#idle < REST_SECONDS;
  }

  #set(index: number, value: number): void {
    const values = this.values;
    const [min, max] = this.#bounds();
    const range = values.length > 1;
    const low = range && index ? values[0]! : min;
    const high = range && !index ? values[1]! : max;
    const next = this.#snap(value, low, high);
    if (next === values[index]) return;
    values[index] = next;
    this.value = values.join(",");
    this.#say();
    this.#wake();
    emit(this, "input", { detail: { value: this.value, values } });
  }

  #commit(): void {
    const value = this.values.join(",");
    if (value === this.#committed) return;
    this.#committed = value;
    emit(this, "change", { detail: { value, values: this.values } });
  }

  #x(event: PointerEvent): number {
    return event.clientX - (this.#rail()?.getBoundingClientRect().left ?? 0);
  }

  #valueAt(px: number): number {
    const [low, high] = this.#bounds();
    return low + (px / this.#width) * (high - low);
  }

  #nearest(px: number): number {
    const values = this.values;
    if (values.length < 2) return 0;
    const [a, b] = values.map((value) => this.#at(value)) as [number, number];
    return Math.abs(px - a) < Math.abs(px - b) || (a === b && px < a) ? 0 : 1;
  }

  #grab(index: number): void {
    this.#nodes()[index]?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
  }

  #onPointerDown = (event: PointerEvent): void => {
    const rail = this.#rail();
    if (!rail?.contains(event.target as Node) || event.button || this.#off) return;
    event.preventDefault();
    const px = this.#x(event);
    try {
      rail.setPointerCapture(event.pointerId);
    } catch {}
    const values = this.values;
    this.#committed = values.join(",");
    const stacked =
      values.length > 1 &&
      values[0] === values[1] &&
      Math.abs(px - this.#at(values[0]!)) < DROP_RADIUS * 2;
    this.#pressed = stacked ? px : null;
    this.#active = this.#nearest(px);
    if (!stacked) this.#set(this.#active, this.#valueAt(px));
    this.#grab(this.#active);
    this.#wake();
  };

  #onPointerMove = (event: PointerEvent): void => {
    if (this.#off) return;
    this.#wake();
    const px = this.#x(event);
    if (this.#active >= 0) {
      if (this.#pressed !== null) {
        if (Math.abs(px - this.#pressed) < 3) return;
        this.#active = px > this.#pressed ? 1 : 0;
        this.#grab(this.#active);
        this.#pressed = null;
      }
      this.#set(this.#active, this.#valueAt(px));
      return;
    }
    const nearest = this.#nearest(px);
    const near = Math.abs(px - (this.#thumbs[nearest]?.x ?? Infinity)) < HOVER_REACH;
    const nextHover = near ? nearest : -1;
    if (nextHover !== this.#hover) {
      this.#hover = nextHover;
    }
  };

  #onPointerUp = (): void => {
    if (this.#active < 0) return;
    this.#active = -1;
    this.#pressed = null;
    this.#wake();
    this.#commit();
  };

  #onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    this.#hover = -1;
    this.#wake();
  };

  #onFocusIn = (event: FocusEvent): void => {
    const index = this.#nodes().indexOf(event.target as HTMLElement);
    if (index < 0) return;
    this.#focused = (event.target as Element).matches(":focus-visible") ? index : -1;
    this.#wake();
  };

  #onFocusOut = (): void => {
    this.#focused = -1;
    this.#wake();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const index = this.#thumbEls.indexOf(event.target as HTMLElement);
    if (index < 0 || this.#off) return;
    const steps = KEY_STEPS[event.key];
    const [low, high] = this.#bounds();
    this.#committed = this.values.join(",");
    if (steps) this.#set(index, this.values[index]! + steps * this.#unitStep);
    else if (event.key === "Home") this.#set(index, low);
    else if (event.key === "End") this.#set(index, high);
    else return;
    event.preventDefault();
    this.#focused = index;
    this.#wake();
    this.#commit();
  };
}

FpSlider.define();
