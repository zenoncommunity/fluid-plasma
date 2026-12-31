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

/**
 * Squarified treemap layout, ported from Bklit UI (commit
 * a71feb4cd05a830388902c2e16de6d6e0a2345ec).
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

interface ChartBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

function squarifyWorstAspect(
  minArea: number,
  maxArea: number,
  rowArea: number,
  side: number,
): number {
  const side2 = side * side;
  const area2 = rowArea * rowArea;
  return Math.max((side2 * maxArea) / area2, area2 / (side2 * minArea));
}

function squarify(weights: readonly number[], frame: ChartBounds): ChartBounds[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const scale = total > 0 ? (frame.width * frame.height) / total : 0;
  const areas = weights.map((weight) => weight * scale);
  const result: ChartBounds[] = [];
  let { x, y, width, height } = frame;
  let index = 0;
  while (index < areas.length) {
    const side = Math.min(width, height);
    let count = 1;
    let rowArea = areas[index]!;
    let rowMin = rowArea;
    let rowMax = rowArea;
    let worst = squarifyWorstAspect(rowMin, rowMax, rowArea, side);
    while (index + count < areas.length) {
      const next = areas[index + count]!;
      const nextMin = next < rowMin ? next : rowMin;
      const nextMax = next > rowMax ? next : rowMax;
      const nextArea = rowArea + next;
      const nextWorst = squarifyWorstAspect(nextMin, nextMax, nextArea, side);
      if (nextWorst > worst) break;
      count++;
      rowArea = nextArea;
      rowMin = nextMin;
      rowMax = nextMax;
      worst = nextWorst;
    }
    const thickness = side > 0 ? rowArea / side : 0;
    let offset = 0;
    for (let i = 0; i < count; i++) {
      const area = areas[index + i]!;
      const length = thickness > 0 ? area / thickness : 0;
      result.push(
        width >= height
          ? { x, y: y + offset, width: thickness, height: length }
          : { x: x + offset, y, width: length, height: thickness },
      );
      offset += length;
    }
    if (width >= height) {
      x += thickness;
      width -= thickness;
    } else {
      y += thickness;
      height -= thickness;
    }
    index += count;
  }
  return result;
}

/** Zenon token identity rendered by `fp-zts`. */
type ZtsToken = "znn" | "qsr" | "zts";
/** Visual illustration variant rendered by `fp-zts`. */
type ZtsDesign = "coin" | "column" | "ring" | "plates" | "vault";

interface ZtsShape {
  readonly d: string;
  readonly fill?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly evenOdd?: boolean;
  readonly opacity?: number;
}

interface ZtsArt {
  readonly viewBox: string;
  readonly shapes: readonly ZtsShape[];
  readonly glyph?: ZtsShape;
  readonly ring?: {
    readonly segments: readonly (readonly string[])[];
    readonly lit: readonly string[];
    readonly unlit: readonly string[];
  };
}

const ZTS_ART: Readonly<Record<ZtsDesign, Readonly<Partial<Record<ZtsToken, ZtsArt>>>>> = {
  coin: {
    znn: {
      viewBox: "0 0 64 64",
      shapes: [
        {
          d: "M61 34C61 50.02 48.02 63 32 63C15.98 63 3 50.02 3 34C3 17.98 15.98 5 32 5C48.02 5 61 17.98 61 34Z",
          fill: "#2F8A1B",
        },
        {
          d: "M61 30C61 46.02 48.02 59 32 59C15.98 59 3 46.02 3 30C3 13.98 15.98 1 32 1C48.02 1 61 13.98 61 30Z",
          fill: "var(--fp-accent-brand)",
        },
        {
          d: "M5.5 26C7.97 13.32 19.08 4.17 32 4.17C44.92 4.17 56.03 13.32 58.5 26",
          stroke: "#D2FFC2",
          strokeWidth: 2.5,
        },
      ],
      glyph: {
        d: "M42.4 14L21.59 14L21.59 18.02L35.23 18.02L21.59 26.43L21.59 26.98L21.59 31.04L21.59 46L25.61 46L25.61 35.54L38.38 46L42.4 46L42.4 44.9L42.4 26.42L29.26 26.42L42.4 18.02L42.4 14ZM38.38 30.44L38.38 40.96L26.02 30.44L38.38 30.44Z",
        fill: "#06210A",
        evenOdd: true,
      },
    },
    qsr: {
      viewBox: "0 0 64 64",
      shapes: [
        {
          d: "M61 34C61 50.02 48.02 63 32 63C15.98 63 3 50.02 3 34C3 17.98 15.98 5 32 5C48.02 5 61 17.98 61 34Z",
          fill: "#1D55A8",
        },
        {
          d: "M61 30C61 46.02 48.02 59 32 59C15.98 59 3 46.02 3 30C3 13.98 15.98 1 32 1C48.02 1 61 13.98 61 30Z",
          fill: "var(--fp-accent-secondary-brand)",
        },
        {
          d: "M5.5 26C7.97 13.32 19.08 4.17 32 4.17C44.92 4.17 56.03 13.32 58.5 26",
          stroke: "#CBE2FF",
          strokeWidth: 2.5,
        },
      ],
      glyph: {
        d: "M25.15 19.73L25.15 14L36.82 14L40.84 18.02L40.84 41.98L44.87 46L39.18 46L38 44.82L36.82 46L25.15 46L21.13 41.98L21.13 19.73L25.15 19.73ZM29.18 18.02L29.18 23.71L25.15 23.71L25.15 40.31L26.82 41.98L35.15 41.98L31.13 37.95L32.8 37.95L36.82 37.95L36.82 19.69L35.15 18.02L29.18 18.02Z",
        fill: "#04152E",
        evenOdd: true,
      },
    },
    zts: {
      viewBox: "0 0 64 64",
      shapes: [
        {
          d: "M61 34C61 50.02 48.02 63 32 63C15.98 63 3 50.02 3 34C3 17.98 15.98 5 32 5C48.02 5 61 17.98 61 34Z",
          fill: "#8A2070",
        },
        {
          d: "M61 30C61 46.02 48.02 59 32 59C15.98 59 3 46.02 3 30C3 13.98 15.98 1 32 1C48.02 1 61 13.98 61 30Z",
          fill: "var(--fp-accent-tertiary-brand)",
        },
        {
          d: "M5.5 26C7.97 13.32 19.08 4.17 32 4.17C44.92 4.17 56.03 13.32 58.5 26",
          stroke: "#FFD0F0",
          strokeWidth: 2.5,
        },
      ],
      glyph: {
        d: "M24.05 43.24L24.05 18.42L32.52 18.42Q35.14 18.42 37.09 19.41Q39.05 20.39 40.12 22.16Q41.19 23.93 41.19 26.31Q41.19 28.65 40.1 30.44Q39.01 32.22 37.07 33.21Q35.14 34.2 32.52 34.2L29.15 34.2L29.15 43.24ZM29.15 29.78L32.52 29.78Q34.15 29.78 35.12 28.79Q36.09 27.8 36.09 26.31Q36.09 24.81 35.12 23.83Q34.15 22.84 32.52 22.84L29.15 22.84Z",
        fill: "#2E0418",
      },
    },
  },
  column: {
    znn: {
      viewBox: "0 0 64 66",
      shapes: [
        { d: "M11.67 47.38L11.67 38.62L11.67 44.62L11.67 53.38L11.67 47.38Z", fill: "#2C6E19" },
        { d: "M52.33 47.38L40.42 53.57L40.42 59.57L52.33 53.38L52.33 47.38Z", fill: "#2C6E19" },
        { d: "M23.58 53.57L40.42 53.57L40.42 59.57L23.58 59.57Z", fill: "#4DB02C" },
        { d: "M23.58 53.57L11.67 47.38L11.67 53.38L23.58 59.57L23.58 53.57Z", fill: "#4DB02C" },
        {
          d: "M52.33 47.38L40.42 53.57L23.58 53.57L11.67 47.38L11.67 38.62L23.58 32.43L40.42 32.43L52.33 38.62L52.33 47.38Z",
          fill: "var(--fp-accent-brand)",
        },
        { d: "M11.67 38.38L11.67 29.62L11.67 35.62L11.67 44.38L11.67 38.38Z", fill: "#2C6E19" },
        { d: "M52.33 38.38L40.42 44.57L40.42 50.57L52.33 44.38L52.33 38.38Z", fill: "#2C6E19" },
        { d: "M23.58 44.57L40.42 44.57L40.42 50.57L23.58 50.57Z", fill: "#4DB02C" },
        { d: "M23.58 44.57L11.67 38.38L11.67 44.38L23.58 50.57L23.58 44.57Z", fill: "#4DB02C" },
        {
          d: "M52.33 38.38L40.42 44.57L23.58 44.57L11.67 38.38L11.67 29.62L23.58 23.43L40.42 23.43L52.33 29.62L52.33 38.38Z",
          fill: "var(--fp-accent-brand)",
        },
        { d: "M11.67 29.38L11.67 20.62L11.67 26.62L11.67 35.38L11.67 29.38Z", fill: "#2C6E19" },
        { d: "M52.33 29.38L40.42 35.57L40.42 41.57L52.33 35.38L52.33 29.38Z", fill: "#2C6E19" },
        { d: "M23.58 35.57L40.42 35.57L40.42 41.57L23.58 41.57Z", fill: "#4DB02C" },
        { d: "M23.58 35.57L11.67 29.38L11.67 35.38L23.58 41.57L23.58 35.57Z", fill: "#4DB02C" },
        {
          d: "M52.33 29.38L40.42 35.57L23.58 35.57L11.67 29.38L11.67 20.62L23.58 14.43L40.42 14.43L52.33 20.62L52.33 29.38Z",
          fill: "var(--fp-accent-brand)",
        },
        { d: "M11.67 20.38L11.67 11.62L11.67 17.62L11.67 26.38L11.67 20.38Z", fill: "#2C6E19" },
        { d: "M52.33 20.38L40.42 26.57L40.42 32.57L52.33 26.38L52.33 20.38Z", fill: "#2C6E19" },
        { d: "M23.58 26.57L40.42 26.57L40.42 32.57L23.58 32.57Z", fill: "#4DB02C" },
        { d: "M23.58 26.57L11.67 20.38L11.67 26.38L23.58 32.57L23.58 26.57Z", fill: "#4DB02C" },
        {
          d: "M52.33 20.38L40.42 26.57L23.58 26.57L11.67 20.38L11.67 11.62L23.58 5.43L40.42 5.43L52.33 11.62L52.33 20.38Z",
          fill: "var(--fp-accent-brand)",
        },
        {
          d: "M37.53 11.32L26.47 11.32L26.47 12.5L33.72 12.5L26.47 14.96L26.47 15.12L26.47 16.3L26.47 20.68L28.61 20.68L28.61 17.62L35.39 20.68L37.53 20.68L37.53 20.35L37.53 14.95L30.54 14.95L37.53 12.5L37.53 11.32ZM35.39 16.13L35.39 19.2L28.83 16.13L35.39 16.13Z",
          fill: "#06210A",
        },
      ],
    },
    qsr: {
      viewBox: "0 0 64 66",
      shapes: [
        { d: "M11.67 47.38L11.67 38.62L11.67 44.62L11.67 53.38L11.67 47.38Z", fill: "#1D4C8C" },
        { d: "M52.33 47.38L40.42 53.57L40.42 59.57L52.33 53.38L52.33 47.38Z", fill: "#1D4C8C" },
        { d: "M23.58 53.57L40.42 53.57L40.42 59.57L23.58 59.57Z", fill: "#2F74D0" },
        { d: "M23.58 53.57L11.67 47.38L11.67 53.38L23.58 59.57L23.58 53.57Z", fill: "#2F74D0" },
        {
          d: "M52.33 47.38L40.42 53.57L23.58 53.57L11.67 47.38L11.67 38.62L23.58 32.43L40.42 32.43L52.33 38.62L52.33 47.38Z",
          fill: "var(--fp-accent-secondary-brand)",
        },
        { d: "M11.67 38.38L11.67 29.62L11.67 35.62L11.67 44.38L11.67 38.38Z", fill: "#1D4C8C" },
        { d: "M52.33 38.38L40.42 44.57L40.42 50.57L52.33 44.38L52.33 38.38Z", fill: "#1D4C8C" },
        { d: "M23.58 44.57L40.42 44.57L40.42 50.57L23.58 50.57Z", fill: "#2F74D0" },
        { d: "M23.58 44.57L11.67 38.38L11.67 44.38L23.58 50.57L23.58 44.57Z", fill: "#2F74D0" },
        {
          d: "M52.33 38.38L40.42 44.57L23.58 44.57L11.67 38.38L11.67 29.62L23.58 23.43L40.42 23.43L52.33 29.62L52.33 38.38Z",
          fill: "var(--fp-accent-secondary-brand)",
        },
        { d: "M11.67 29.38L11.67 20.62L11.67 26.62L11.67 35.38L11.67 29.38Z", fill: "#1D4C8C" },
        { d: "M52.33 29.38L40.42 35.57L40.42 41.57L52.33 35.38L52.33 29.38Z", fill: "#1D4C8C" },
        { d: "M23.58 35.57L40.42 35.57L40.42 41.57L23.58 41.57Z", fill: "#2F74D0" },
        { d: "M23.58 35.57L11.67 29.38L11.67 35.38L23.58 41.57L23.58 35.57Z", fill: "#2F74D0" },
        {
          d: "M52.33 29.38L40.42 35.57L23.58 35.57L11.67 29.38L11.67 20.62L23.58 14.43L40.42 14.43L52.33 20.62L52.33 29.38Z",
          fill: "var(--fp-accent-secondary-brand)",
        },
        { d: "M11.67 20.38L11.67 11.62L11.67 17.62L11.67 26.38L11.67 20.38Z", fill: "#1D4C8C" },
        { d: "M52.33 20.38L40.42 26.57L40.42 32.57L52.33 26.38L52.33 20.38Z", fill: "#1D4C8C" },
        { d: "M23.58 26.57L40.42 26.57L40.42 32.57L23.58 32.57Z", fill: "#2F74D0" },
        { d: "M23.58 26.57L11.67 20.38L11.67 26.38L23.58 32.57L23.58 26.57Z", fill: "#2F74D0" },
        {
          d: "M52.33 20.38L40.42 26.57L23.58 26.57L11.67 20.38L11.67 11.62L23.58 5.43L40.42 5.43L52.33 11.62L52.33 20.38Z",
          fill: "var(--fp-accent-secondary-brand)",
        },
        {
          d: "M27.83 13L27.83 11.32L34.03 11.32L36.17 12.5L36.17 19.5L38.3 20.68L35.28 20.68L34.66 20.33L34.03 20.68L27.83 20.68L25.7 19.5L25.7 13L27.83 13ZM29.97 12.5L29.97 14.16L27.83 14.16L27.83 19.01L28.72 19.5L33.15 19.5L31.01 18.32L31.89 18.32L34.03 18.32L34.03 12.99L33.15 12.5L29.97 12.5Z",
          fill: "#04142B",
        },
      ],
    },
  },
  ring: {
    znn: {
      viewBox: "0 0 64 66",
      shapes: [
        { d: "M17 23L17 30C17 34.14 23.72 37.5 32 37.5L32 23L17 23Z", fill: "#4DB02C" },
        { d: "M32 23L32 37.5C40.28 37.5 47 34.14 47 30L47 23L32 23Z", fill: "#2C6E19" },
        {
          d: "M47 23C47 27.14 40.28 30.5 32 30.5C23.72 30.5 17 27.14 17 23C17 18.86 23.72 15.5 32 15.5C40.28 15.5 47 18.86 47 23Z",
          fill: "var(--fp-accent-brand)",
        },
        {
          d: "M36.88 18.88L27.12 18.88L27.12 19.91L33.52 19.91L27.12 22.08L27.12 22.22L27.12 23.27L27.12 27.12L29.01 27.12L29.01 24.43L34.99 27.12L36.88 27.12L36.88 26.84L36.88 22.08L30.72 22.08L36.88 19.91L36.88 18.88ZM34.99 23.11L34.99 25.83L29.2 23.11L34.99 23.11Z",
          fill: "#06210A",
        },
      ],
      ring: {
        segments: [
          [
            "M29.98 45.91L19.29 44.34L19.29 49.34L29.98 50.91L29.98 45.91Z",
            "M29.98 45.91L24.49 45.41L19.29 44.34L22.36 40.88L26.31 41.69L30.47 42.07L29.98 45.91Z",
          ],
          [
            "M15.78 43.22L7.96 38.92L7.96 43.92L15.78 48.22L15.78 43.22Z",
            "M15.78 43.22L11.49 41.28L7.96 38.92L13.76 36.77L16.44 38.56L19.7 40.03L15.78 43.22Z",
          ],
          [
            "M5.93 36.99L3.07 31.11L3.07 36.11L5.93 41.99L5.93 36.99Z",
            "M5.93 36.99L3.99 34.13L3.07 31.11L10.05 30.84L10.75 33.13L12.23 35.3L5.93 36.99Z",
          ],
          [
            "M3.07 28.89L5.93 23.01L5.93 28.01L3.07 33.89L3.07 28.89Z",
            "M3.07 28.89L3.99 25.87L5.93 23.01L12.23 24.7L10.75 26.87L10.05 29.16L3.07 28.89Z",
          ],
          [
            "M7.96 21.08L15.78 16.78L15.78 21.78L7.96 26.08L7.96 21.08Z",
            "M7.96 21.08L11.49 18.72L15.78 16.78L19.7 19.97L16.44 21.44L13.76 23.23L7.96 21.08Z",
          ],
          [
            "M19.29 15.66L29.98 14.09L29.98 19.09L19.29 20.66L19.29 15.66Z",
            "M19.29 15.66L24.49 14.59L29.98 14.09L30.47 17.93L26.31 18.31L22.36 19.12L19.29 15.66Z",
          ],
          [
            "M34.02 14.09L44.71 15.66L44.71 20.66L34.02 19.09L34.02 14.09Z",
            "M34.02 14.09L39.51 14.59L44.71 15.66L41.64 19.12L37.69 18.31L33.53 17.93L34.02 14.09Z",
          ],
          [
            "M48.22 16.78L56.04 21.08L56.04 26.08L48.22 21.78L48.22 16.78Z",
            "M48.22 16.78L52.51 18.72L56.04 21.08L50.24 23.23L47.56 21.44L44.3 19.97L48.22 16.78Z",
          ],
          [
            "M58.07 23.01L60.93 28.89L60.93 33.89L58.07 28.01L58.07 23.01Z",
            "M58.07 23.01L60.01 25.87L60.93 28.89L53.95 29.16L53.25 26.87L51.77 24.7L58.07 23.01Z",
          ],
          [
            "M60.93 31.11L58.07 36.99L58.07 41.99L60.93 36.11L60.93 31.11Z",
            "M60.93 31.11L60.01 34.13L58.07 36.99L51.77 35.3L53.25 33.13L53.95 30.84L60.93 31.11Z",
          ],
          [
            "M56.04 38.92L48.22 43.22L48.22 48.22L56.04 43.92L56.04 38.92Z",
            "M56.04 38.92L52.51 41.28L48.22 43.22L44.3 40.03L47.56 38.56L50.24 36.77L56.04 38.92Z",
          ],
          [
            "M44.71 44.34L34.02 45.91L34.02 50.91L44.71 49.34L44.71 44.34Z",
            "M44.71 44.34L39.51 45.41L34.02 45.91L33.53 42.07L37.69 41.69L41.64 40.88L44.71 44.34Z",
          ],
        ],
        lit: ["#2C6E19", "var(--fp-accent-brand)"],
        unlit: ["#1A1D1B", "#2C302D"],
      },
    },
    qsr: {
      viewBox: "0 0 64 66",
      shapes: [
        { d: "M17 23L17 30C17 34.14 23.72 37.5 32 37.5L32 23L17 23Z", fill: "#2F74D0" },
        { d: "M32 23L32 37.5C40.28 37.5 47 34.14 47 30L47 23L32 23Z", fill: "#1D4C8C" },
        {
          d: "M47 23C47 27.14 40.28 30.5 32 30.5C23.72 30.5 17 27.14 17 23C17 18.86 23.72 15.5 32 15.5C40.28 15.5 47 18.86 47 23Z",
          fill: "var(--fp-accent-secondary-brand)",
        },
        {
          d: "M28.32 20.35L28.32 18.88L33.79 18.88L35.68 19.91L35.68 26.09L37.56 27.12L34.9 27.12L34.34 26.82L33.79 27.12L28.32 27.12L26.44 26.09L26.44 20.35L28.32 20.35ZM30.21 19.91L30.21 21.38L28.32 21.38L28.32 25.66L29.1 26.09L33.01 26.09L31.12 25.05L31.91 25.05L33.79 25.05L33.79 20.34L33.01 19.91L30.21 19.91Z",
          fill: "#04142B",
        },
      ],
      ring: {
        segments: [
          [
            "M29.98 45.91L19.29 44.34L19.29 49.34L29.98 50.91L29.98 45.91Z",
            "M29.98 45.91L24.49 45.41L19.29 44.34L22.36 40.88L26.31 41.69L30.47 42.07L29.98 45.91Z",
          ],
          [
            "M15.78 43.22L7.96 38.92L7.96 43.92L15.78 48.22L15.78 43.22Z",
            "M15.78 43.22L11.49 41.28L7.96 38.92L13.76 36.77L16.44 38.56L19.7 40.03L15.78 43.22Z",
          ],
          [
            "M5.93 36.99L3.07 31.11L3.07 36.11L5.93 41.99L5.93 36.99Z",
            "M5.93 36.99L3.99 34.13L3.07 31.11L10.05 30.84L10.75 33.13L12.23 35.3L5.93 36.99Z",
          ],
          [
            "M3.07 28.89L5.93 23.01L5.93 28.01L3.07 33.89L3.07 28.89Z",
            "M3.07 28.89L3.99 25.87L5.93 23.01L12.23 24.7L10.75 26.87L10.05 29.16L3.07 28.89Z",
          ],
          [
            "M7.96 21.08L15.78 16.78L15.78 21.78L7.96 26.08L7.96 21.08Z",
            "M7.96 21.08L11.49 18.72L15.78 16.78L19.7 19.97L16.44 21.44L13.76 23.23L7.96 21.08Z",
          ],
          [
            "M19.29 15.66L29.98 14.09L29.98 19.09L19.29 20.66L19.29 15.66Z",
            "M19.29 15.66L24.49 14.59L29.98 14.09L30.47 17.93L26.31 18.31L22.36 19.12L19.29 15.66Z",
          ],
          [
            "M34.02 14.09L44.71 15.66L44.71 20.66L34.02 19.09L34.02 14.09Z",
            "M34.02 14.09L39.51 14.59L44.71 15.66L41.64 19.12L37.69 18.31L33.53 17.93L34.02 14.09Z",
          ],
          [
            "M48.22 16.78L56.04 21.08L56.04 26.08L48.22 21.78L48.22 16.78Z",
            "M48.22 16.78L52.51 18.72L56.04 21.08L50.24 23.23L47.56 21.44L44.3 19.97L48.22 16.78Z",
          ],
          [
            "M58.07 23.01L60.93 28.89L60.93 33.89L58.07 28.01L58.07 23.01Z",
            "M58.07 23.01L60.01 25.87L60.93 28.89L53.95 29.16L53.25 26.87L51.77 24.7L58.07 23.01Z",
          ],
          [
            "M60.93 31.11L58.07 36.99L58.07 41.99L60.93 36.11L60.93 31.11Z",
            "M60.93 31.11L60.01 34.13L58.07 36.99L51.77 35.3L53.25 33.13L53.95 30.84L60.93 31.11Z",
          ],
          [
            "M56.04 38.92L48.22 43.22L48.22 48.22L56.04 43.92L56.04 38.92Z",
            "M56.04 38.92L52.51 41.28L48.22 43.22L44.3 40.03L47.56 38.56L50.24 36.77L56.04 38.92Z",
          ],
          [
            "M44.71 44.34L34.02 45.91L34.02 50.91L44.71 49.34L44.71 44.34Z",
            "M44.71 44.34L39.51 45.41L34.02 45.91L33.53 42.07L37.69 41.69L41.64 40.88L44.71 44.34Z",
          ],
        ],
        lit: ["#1D4C8C", "var(--fp-accent-secondary-brand)"],
        unlit: ["#1A1D1B", "#2C302D"],
      },
    },
  },
  plates: {
    znn: {
      viewBox: "0 0 64 66",
      shapes: [
        { d: "M7 44L32 56.5L32 60.5L7 48L7 44Z", fill: "#4DB02C" },
        { d: "M32 56.5L57 44L57 48L32 60.5L32 56.5Z", fill: "#2C6E19" },
        { d: "M32 31.5L57 44L32 56.5L7 44L32 31.5Z", fill: "#2C6E19" },
        { d: "M7 32L32 44.5L32 48.5L7 36L7 32Z", fill: "#4DB02C" },
        { d: "M32 44.5L57 32L57 36L32 48.5L32 44.5Z", fill: "#2C6E19" },
        { d: "M32 19.5L57 32L32 44.5L7 32L32 19.5Z", fill: "#4DB02C" },
        { d: "M7 19L32 31.5L32 35.5L7 23L7 19Z", fill: "#4DB02C" },
        { d: "M32 31.5L57 19L57 23L32 35.5L32 31.5Z", fill: "#2C6E19" },
        { d: "M32 6.5L57 19L32 31.5L7 19L32 6.5Z", fill: "var(--fp-accent-brand)" },
        {
          d: "M37.53 14.32L26.47 14.32L26.47 15.5L33.72 15.5L26.47 17.96L26.47 18.12L26.47 19.3L26.47 23.68L28.61 23.68L28.61 20.62L35.39 23.68L37.53 23.68L37.53 23.35L37.53 17.95L30.54 17.95L37.53 15.5L37.53 14.32ZM35.39 19.13L35.39 22.2L28.83 19.13L35.39 19.13Z",
          fill: "#06210A",
        },
      ],
    },
    qsr: {
      viewBox: "0 0 64 66",
      shapes: [
        { d: "M7 44L32 56.5L32 60.5L7 48L7 44Z", fill: "#2F74D0" },
        { d: "M32 56.5L57 44L57 48L32 60.5L32 56.5Z", fill: "#1D4C8C" },
        { d: "M32 31.5L57 44L32 56.5L7 44L32 31.5Z", fill: "#1D4C8C" },
        { d: "M7 32L32 44.5L32 48.5L7 36L7 32Z", fill: "#2F74D0" },
        { d: "M32 44.5L57 32L57 36L32 48.5L32 44.5Z", fill: "#1D4C8C" },
        { d: "M32 19.5L57 32L32 44.5L7 32L32 19.5Z", fill: "#2F74D0" },
        { d: "M7 19L32 31.5L32 35.5L7 23L7 19Z", fill: "#2F74D0" },
        { d: "M32 31.5L57 19L57 23L32 35.5L32 31.5Z", fill: "#1D4C8C" },
        { d: "M32 6.5L57 19L32 31.5L7 19L32 6.5Z", fill: "var(--fp-accent-secondary-brand)" },
        {
          d: "M27.83 16L27.83 14.32L34.03 14.32L36.17 15.5L36.17 22.5L38.3 23.68L35.28 23.68L34.66 23.33L34.03 23.68L27.83 23.68L25.7 22.5L25.7 16L27.83 16ZM29.97 15.5L29.97 17.16L27.83 17.16L27.83 22.01L28.72 22.5L33.15 22.5L31.01 21.32L31.89 21.32L34.03 21.32L34.03 15.99L33.15 15.5L29.97 15.5Z",
          fill: "#04142B",
        },
      ],
    },
  },
  vault: {
    znn: {
      viewBox: "0 0 64 66",
      shapes: [
        { d: "M7 17L32 30L32 56L7 43L7 17Z", fill: "light-dark(var(--fp-zen-3), #14330C)" },
        { d: "M32 30L57 17L57 43L32 56L32 30Z", fill: "light-dark(var(--fp-silica-3), #101312)" },
        { d: "M7 43L32 30L57 43", stroke: "light-dark(var(--fp-zen-4), #2C6E19)", strokeWidth: 1 },
        { d: "M32 4L32 30", stroke: "light-dark(var(--fp-zen-4), #2C6E19)", strokeWidth: 1 },
        {
          d: "M32 4L57 17L57 43L32 56L7 43L7 17L32 4Z",
          stroke: "var(--fp-accent-brand)",
          strokeWidth: 1.8,
        },
        { d: "M7 17L32 30L57 17", stroke: "var(--fp-accent-brand)", strokeWidth: 1.8 },
        { d: "M32 30L32 56", stroke: "var(--fp-accent-brand)", strokeWidth: 1.8 },
      ],
    },
    qsr: {
      viewBox: "0 0 64 66",
      shapes: [
        { d: "M7 17L32 30L32 56L7 43L7 17Z", fill: "light-dark(var(--fp-quasar-3), #0D2340)" },
        { d: "M32 30L57 17L57 43L32 56L32 30Z", fill: "light-dark(var(--fp-silica-3), #101312)" },
        {
          d: "M7 43L32 30L57 43",
          stroke: "light-dark(var(--fp-quasar-4), #1D4C8C)",
          strokeWidth: 1,
        },
        { d: "M32 4L32 30", stroke: "light-dark(var(--fp-quasar-4), #1D4C8C)", strokeWidth: 1 },
        {
          d: "M32 4L57 17L57 43L32 56L7 43L7 17L32 4Z",
          stroke: "var(--fp-accent-secondary-brand)",
          strokeWidth: 1.8,
        },
        { d: "M7 17L32 30L57 17", stroke: "var(--fp-accent-secondary-brand)", strokeWidth: 1.8 },
        { d: "M32 30L32 56", stroke: "var(--fp-accent-secondary-brand)", strokeWidth: 1.8 },
      ],
    },
  },
};

/**
 * Registers `<fp-zts>` and exports the corresponding element class.
 *
 * @module
 */

const TOKENS: readonly ZtsToken[] = ["znn", "qsr", "zts"];
const GENERIC_SYMBOL = "P";

const SYMBOL = { x: "32", y: "43.25", "font-size": "34", "text-anchor": "middle" } as const;

function paint(node: SVGPathElement, shape: ZtsShape): void {
  setAttr(node, "d", shape.d);
  node.style.fill = shape.fill ?? "none";
  node.style.stroke = shape.stroke ?? "";
  setAttr(node, "stroke-width", shape.stroke ? String(shape.strokeWidth) : null);
  setAttr(node, "stroke-linecap", shape.stroke ? "round" : null);
  setAttr(node, "stroke-linejoin", shape.stroke ? "round" : null);
  setAttr(node, "fill-rule", shape.evenOdd ? "evenodd" : null);
  setAttr(node, "opacity", shape.opacity === undefined ? null : String(shape.opacity));
}

/**
 * A Zenon token mark: the ZNN, QSR or generic ZTS coin, or one of four staked
 * designs.
 *
 * Art from the `Coin` and `Staked` components in `design/fluid-plasma.figcraft`.
 */
class FpZts extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-zts";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["token", "design", "size", "symbol", "share", "label"];

  /** `zts` stands for any other token. Only the coin draws it. @property */
  token: ZtsToken = "znn";
  /** The coin, or what a staked amount looks like. @property */
  design: ZtsDesign = "coin";
  /** `s` is 24px, `m` 40px, `l` 64px and `xl` 96px. @property */
  size: "s" | "m" | "l" | "xl" = "m";
  /** Letter on the `zts` coin. Empty draws the P of the art. @property */
  symbol: string = "";
  /** Part of the `ring` that is lit, from 0 to 1. Empty lights one twelfth. @property */
  share: string = "";
  /** Accessible name. Empty marks the mark as decoration. @property */
  label: string = "";

  #drawnKey = "";

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#drawnKey = "";
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  #token(): ZtsToken {
    if (TOKENS.includes(this.token)) return this.token;
    devWarn(FpZts, `unknown token "${this.token}", showing zts`);
    return "zts";
  }

  #art(token: ZtsToken): ZtsArt {
    const designs = ZTS_ART[this.design];
    if (!designs) devWarn(FpZts, `unknown design "${this.design}", showing coin`);
    const art = designs?.[token];
    if (designs && !art) devWarn(FpZts, `the ${this.design} design has no ${token} art`);
    return art ?? ZTS_ART.coin[token]!;
  }

  #lit(count: number): number {
    if (this.share === "") return 1;
    const share = Number(this.share);
    if (!Number.isFinite(share)) return 1;
    const part = Math.min(1, Math.max(0, share));
    return part > 0 ? Math.max(1, Math.round(part * count)) : 0;
  }

  #shapes(art: ZtsArt): ZtsShape[] {
    const ring = art.ring;
    if (!ring) return [...art.shapes];
    const lit = this.#lit(ring.segments.length);
    const segments = ring.segments.flatMap((segment, i) => {
      const paints = i < lit ? ring.lit : ring.unlit;
      return segment.map((d, face) => ({ d, fill: paints[face] }));
    });
    return [...segments, ...art.shapes];
  }

  #build(): void {
    if (!this.isConnected) return;
    const token = this.#token();
    const art = this.#art(token);
    const letter = token === "zts" ? ([...this.symbol.trim()][0] ?? "") : "";
    const typed = letter !== "" && letter !== GENERIC_SYMBOL;
    let svg = this.querySelector<SVGSVGElement>(":scope > svg");
    if (!svg) {
      svg = svgNode("svg", "art");
      svg.setAttribute("aria-hidden", "true");
      this.append(svg);
      this.#drawnKey = "";
    }
    const lit = art.ring ? this.#lit(art.ring.segments.length) : -1;
    const drawKey = `${token}|${this.design}|${typed ? letter : ""}|${lit}`;
    if (this.#drawnKey !== drawKey) {
      setAttr(svg, "viewBox", art.viewBox);

      const shapes = this.#shapes(art);
      if (art.glyph && !typed) shapes.push(art.glyph);
      const paths = [...svg.querySelectorAll("path")];
      for (const extra of paths.splice(shapes.length)) extra.remove();
      while (paths.length < shapes.length) paths.push(svg.appendChild(svgNode("path", "shape")));
      shapes.forEach((shape, i) => paint(paths[i]!, shape));

      let text = svg.querySelector("text");
      if (art.glyph && typed) {
        if (!text) {
          text = svgNode("text", "symbol");
          for (const [name, value] of Object.entries(SYMBOL)) text.setAttribute(name, value);
        }
        text.style.fill = art.glyph.fill ?? "";
        setText(text, letter);
        if (text !== svg.lastElementChild) svg.append(text);
      } else {
        text?.remove();
      }
      this.#drawnKey = drawKey;
    }

    setAttr(this, "role", this.label ? "img" : null);
    setAttr(this, "aria-label", this.label || null);
    setAttr(this, "aria-hidden", this.label ? null : "true");
  }
}

FpZts.define();

/** Supported values of `FpZts.size`. */
type FpZtsSize = FpZts["size"];

/**
 * Registers `<fp-amount>` and exports the corresponding element class.
 *
 * @module
 */

const sizeOf = (text: string): number => Number.parseFloat(text.replaceAll(",", "")) || 0;

/**
 * A token amount, or the name of a token. The ticker follows the number. Without
 * a `value` it names the token: mark, then ticker. Any token but ZNN and QSR,
 * told apart by token standard, also shows a short token standard.
 *
 * Put no mark on amounts in text or headline values. Set `mark` only in tables
 * that mix tokens. In a column of one token, put the ticker in the header and
 * set `bare` on the cells. Set `short` only in tables and chart axes.
 */
class FpAmount extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-amount";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "value",
    "decimals",
    "symbol",
    "token",
    "mark",
    "bare",
    "short",
    "roll",
  ];

  /** Exact integer in base units. Empty names the token. @property */
  value: string = "";
  /** Decimals of the token, 0 to 18. Required with a `value`. @property */
  decimals: string = "";
  /** Ticker of the token. @property */
  symbol: string = "";
  /** Token standard. It tells ZNN and QSR from tokens that share a symbol. @property */
  token: string = "";
  /** Shows the token mark after the amount, for tables that mix tokens. @property */
  mark: boolean = false;
  /** Shows the number alone, for a column whose header names the token. @property */
  bare: boolean = false;
  /** Shortens the number. The full value stays in the title and for screen readers. @property */
  short: boolean = false;
  /** Moves the digits that change. Off under reduced motion. @property */
  roll: boolean = false;

  readonly #digits = createDigitRoll();
  #shown = "";

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#build();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#digits.stop();
  }

  #build(): void {
    if (!this.isConnected) return;
    if (!this.querySelector(":scope > [data-fp-part]")) this.replaceChildren();
    const value = String(this.value);
    const standard = this.token;
    if (!standard) devWarn(FpAmount, "set token, so a shared symbol cannot pass for another token");
    const named = value === "";
    if (named) this.#clearNumber();
    else this.#number(value);
    if (!named && this.bare) {
      for (const node of this.querySelectorAll(":scope > :not([data-fp-part='number'])")) {
        node.remove();
      }
      for (const node of [...this.childNodes]) {
        if (node.nodeType === Node.TEXT_NODE) node.remove();
      }
      return;
    }
    this.#name(standard, named);
  }

  #clearNumber(): void {
    this.#digits.stop();
    this.#shown = "";
    removePart(this, "number");
    this.removeAttribute("title");
  }

  #number(value: string): void {
    const decimals = String(this.decimals) === "" ? Number.NaN : Number(this.decimals);
    const full = formatAmount(value, decimals);
    if (full === null) devWarn(FpAmount, "value must be an integer string and decimals 0 to 18");
    const text =
      (full !== null && this.short ? formatAmount(value, decimals, { short: true }) : full) ??
      "Unavailable";
    let box = this.querySelector<HTMLElement>(':scope > [data-fp-part="number"]');
    if (!box) {
      box = document.createElement("span");
      box.setAttribute("data-fp-part", "number");
      this.prepend(box);
    }
    const digits = ensurePart(box, "span", "digits");
    const before = this.#shown;
    setText(digits, text);
    this.#shown = text;
    const clipped = full !== null && text !== full;
    setAttr(digits, "aria-hidden", clipped ? "true" : null);
    if (clipped) setText(ensurePart(box, "span", "exact"), full);
    else removePart(box, "exact");
    setAttr(this, "title", clipped ? `${full} ${this.symbol}`.trim() : null);
    if (this.roll && full !== null) {
      this.#digits.update(digits, before, text, sizeOf(text) < sizeOf(before) ? -9 : 9);
    } else this.#digits.stop();
  }

  #name(standard: string, named: boolean): void {
    const marked = named || this.mark;
    let glyph = this.querySelector<FpZts>(`:scope > ${FpZts.tagName}`);
    if (marked) {
      if (!glyph) {
        glyph = document.createElement(FpZts.tagName) as FpZts;
        glyph.setAttribute("size", "s");
      }
      setAttr(
        glyph,
        "token",
        standard === ZNN_TOKEN_STANDARD ? "znn" : standard === QSR_TOKEN_STANDARD ? "qsr" : "zts",
      );
      setAttr(glyph, "symbol", this.symbol);
    } else glyph?.remove();

    let name = this.querySelector<HTMLElement>(':scope > [data-fp-part="name"]');
    if (!name) {
      name = document.createElement("span");
      name.setAttribute("data-fp-part", "name");
      this.append(name);
    }
    setText(ensurePart(name, "span", "ticker"), this.symbol);
    if (standard && !isNativeToken(standard)) {
      const address = ensurePart(name, "span", "token");
      setText(address, shortTokenStandard(standard));
      setAttr(address, "title", standard);
      if (!name.querySelector(":scope > [data-fp-part='gap']")) {
        const gap = document.createElement("span");
        gap.setAttribute("data-fp-part", "gap");
        gap.textContent = " ";
        address.before(gap);
      }
    } else {
      removePart(name, "token");
      removePart(name, "gap");
    }
    this.#order(named, marked ? glyph : null, name);
  }

  #order(named: boolean, glyph: FpZts | null, name: HTMLElement): void {
    const number = this.querySelector(':scope > [data-fp-part="number"]');
    const wanted: (Node | null)[] = named ? [glyph, name] : [number, name, glyph];
    const parts = wanted.filter((node): node is Node => node !== null);
    const nodes = parts.flatMap((node, i) => (i ? [" ", node] : [node]));
    const current = [...this.childNodes];
    const same =
      current.length === nodes.length &&
      nodes.every((node, i) =>
        typeof node === "string" ? current[i]!.textContent === node : current[i] === node,
      );
    if (!same) this.replaceChildren(...nodes);
  }
}

FpAmount.define();

/**
 * Registers `<fp-treemap-chart>` and exports the corresponding element class.
 *
 * @module
 */

FpAmount.define();

/** A treemap entry with a value or nested children. */
export interface FpTreeNode {
  /** Stable identifier for this entry. */
  key: string;
  /** Name identifying this entry. */
  name: string;
  /** Value associated with this entry. */
  value?: string;
  /** Nested entries in this branch. */
  children?: FpTreeNode[];
  /** Marks the aggregate of remaining entries. */
  other?: boolean;
}

/** How cells are grouped by color. */
export type FpTreemapColorBy = "none" | "rank" | "group";
/** Text shown inside each treemap cell. */
export type FpTreemapLabels = "name-value" | "name" | "none";

interface TreemapPayload {
  root: FpTreeNode;
  decimals: number;
  symbol: string;
  tokenStandard: string;
}

interface TreemapEngineOptions extends FpChartCommonOptions {
  sort: boolean;
  depth: 1 | 2;
  focusKey: string | null;
  gap: number;
  groupGap: number;
  groupPadding: number;
  radius: number;
  colorBy: FpTreemapColorBy;
  otherBelow: number;
  labels: FpTreemapLabels;
  truncate: number;
  height: number;
  formatValue(raw: string, decimals: number): string;
}

interface TreemapLeaf {
  node: FpTreeNode;
  box: ChartBounds;
  element: SVGGElement;
  parent: FpTreeNode;
}

const TREEMAP_PAD = 8;
const TREEMAP_HEADER = 18;
const TREEMAP_GROUP_TONES: FpChartTone[] = ["znn", "qsr", "alt1", "alt2"];

const treemapValueCache = new WeakMap<FpTreeNode, string>();

function treemapValueOf(node: FpTreeNode): string {
  if (node.value !== undefined) return node.value;
  let cached = treemapValueCache.get(node);
  if (cached === undefined) {
    cached = sumRaw((node.children ?? []).map(treemapValueOf));
    treemapValueCache.set(node, cached);
  }
  return cached;
}

function treemapChildrenOf(node: FpTreeNode, options: TreemapEngineOptions): FpTreeNode[] {
  let list = node.children ?? [];
  if (options.sort) {
    list = [...list].sort((a, b) =>
      BigInt(treemapValueOf(b)) > BigInt(treemapValueOf(a)) ? 1 : -1,
    );
  }
  if (!options.otherBelow) return list;
  const total = treemapValueOf(node);
  const small = list.filter((child) => shareOf(treemapValueOf(child), total) < options.otherBelow);
  if (small.length < 2 || small.length === list.length) return list;
  return [
    ...list.filter((child) => !small.includes(child)),
    {
      key: `${node.key}/other`,
      name: `Other (${small.length})`,
      children: small,
      other: true,
    },
  ];
}

function treemapPathTo(
  node: FpTreeNode,
  key: string,
  options: TreemapEngineOptions,
): FpTreeNode[] | null {
  if (node.key === key) return [node];
  for (const child of treemapChildrenOf(node, options)) {
    const rest = treemapPathTo(child, key, options);
    if (rest) return [node, ...rest];
  }
  return null;
}

const TREEMAP_DEFINITION: FpChartDefinition<TreemapPayload, TreemapEngineOptions> = {
  name: "Treemap",
  title: "Treemap",
  defaults: {
    ...CHART_COMMON_DEFAULTS,
    sort: true,
    depth: 2,
    focusKey: null,
    gap: 2,
    groupGap: 8,
    groupPadding: 0,
    radius: 6,
    colorBy: "rank",
    otherBelow: 0.025,
    labels: "name-value",
    truncate: 6,
    height: 280,
    formatValue: formatChartAmount,
  },
  isEmpty: (data) => BigInt(treemapValueOf(data.root)) === 0n,
  readout: true,
  toolbar(change) {
    const element = chartHtml("nav", "ct-crumbs");
    element.setAttribute("aria-label", "Treemap level");
    return {
      element,
      sync(options, data) {
        const path = (options.focusKey && treemapPathTo(data.root, options.focusKey, options)) || [
          data.root,
        ];
        element.replaceChildren();
        element.hidden = options.loading || Boolean(options.error) || path.length < 2;
        path.forEach((node, i) => {
          const button = chartHtml("button", "", element, node.name);
          button.type = "button";
          if (i === path.length - 1) button.setAttribute("aria-current", "location");
          button.addEventListener("click", () => {
            const focusKey = i === 0 ? null : node.key;
            emit(element, "chart-focus", { detail: { key: focusKey } });
            change({ focusKey });
            element.parentElement?.querySelector<HTMLElement>('[data-fp-part="plot"]')?.focus();
          });
        });
      },
    };
  },
  draw({ canvas, width, data, options, change, emit: fire }) {
    const height = width < 420 ? options.height + 40 : options.height;
    const path = (options.focusKey && treemapPathTo(data.root, options.focusKey, options)) || [
      data.root,
    ];
    const focus = path[path.length - 1]!;
    const total = treemapValueOf(focus);
    const leaves: TreemapLeaf[] = [];
    const inset = (box: ChartBounds, gap: number): ChartBounds => ({
      x: box.x,
      y: box.y,
      width: Math.max(1, box.width - gap),
      height: Math.max(1, box.height - gap),
    });
    const layout = (list: FpTreeNode[], frame: ChartBounds, gap: number): ChartBounds[] =>
      squarify(
        list.map((child) => shareOf(treemapValueOf(child), total) || 1e-6),
        { ...frame, width: frame.width + gap, height: frame.height + gap },
      ).map((box) => inset(box, gap));
    const pendingLabels: { nodes: SVGTextElement[]; maxWidth: number }[] = [];
    const cell = (
      node: FpTreeNode,
      box: ChartBounds,
      parent: FpTreeNode,
      tone: FpChartTone,
      rank: number,
    ): void => {
      const element = chartSvg("g", { class: "ct-item ct-cell" }, canvas);
      element.dataset.tone = node.other ? "neutral" : tone;
      const rect = chartSvg("rect", { class: "ct-tile", ...box }, element);
      rect.setAttribute("rx", String(Math.min(options.radius, box.width / 2, box.height / 2)));
      const mix = options.colorBy === "rank" ? Math.max(16, 52 - rank * 5) : 30;
      rect.style.setProperty("--_share", `${mix}%`);
      const name = node.name.startsWith("z1")
        ? truncateMiddle(node.name, options.truncate)
        : node.name;
      const lines: [string, string, number][] =
        options.labels === "none"
          ? []
          : [
              [name, "ct-tile-name", 18],
              ...(options.labels === "name-value"
                ? [
                    [formatPercent(shareOf(treemapValueOf(node), total)), "ct-tile-value", 34] as [
                      string,
                      string,
                      number,
                    ],
                  ]
                : []),
            ];
      const created: SVGTextElement[] = [];
      for (const [text, className, offset] of lines) {
        if (box.height < offset + 6) break;
        created.push(chartLabel(element, text, box.x + TREEMAP_PAD, box.y + offset, className));
      }
      if (created.length) {
        pendingLabels.push({ nodes: created, maxWidth: box.width - TREEMAP_PAD * 2 });
      }
      leaves.push({ node, box, element, parent });
    };
    const top = treemapChildrenOf(focus, options);
    const nested = options.depth === 2 && top.some((child) => child.children && !child.other);
    const frame = { x: 0, y: 0, width, height };
    const boxes = layout(top, frame, nested ? options.groupGap : options.gap);
    const groupTitles: { node: SVGTextElement; maxWidth: number }[] = [];
    top.forEach((child, i) => {
      const box = boxes[i]!;
      const tone =
        options.colorBy === "group"
          ? TREEMAP_GROUP_TONES[i % TREEMAP_GROUP_TONES.length]!
          : tokenTone(data.tokenStandard);
      if (!nested || !child.children || child.other) {
        cell(child, box, focus, tone, i);
        return;
      }
      const pad = options.groupPadding;
      const header = box.height > TREEMAP_HEADER * 2 ? TREEMAP_HEADER : 0;
      if (header) {
        const title = chartLabel(canvas, child.name, box.x + pad + 2, box.y + 12, "ct-tile-name");
        groupTitles.push({ node: title, maxWidth: box.width - 4 });
      }
      const inner = {
        x: box.x + pad,
        y: box.y + header + pad,
        width: Math.max(1, box.width - pad * 2),
        height: Math.max(1, box.height - header - pad * 2),
      };
      const list = treemapChildrenOf(child, options);
      layout(list, inner, options.gap).forEach((part, j) => cell(list[j]!, part, child, tone, j));
    });
    const titleWidths = groupTitles.map(({ node }) => node.getComputedTextLength());
    const labelWidths = pendingLabels.map(({ nodes }) =>
      nodes.map((node) => node.getComputedTextLength()),
    );
    for (let i = 0; i < groupTitles.length; i++) {
      if (titleWidths[i]! > groupTitles[i]!.maxWidth) groupTitles[i]!.node.remove();
    }
    for (let i = 0; i < pendingLabels.length; i++) {
      const { nodes, maxWidth } = pendingLabels[i]!;
      const widths = labelWidths[i]!;
      let overflowed = false;
      for (let j = 0; j < nodes.length; j++) {
        if (overflowed || widths[j]! > maxWidth) {
          nodes[j]!.remove();
          overflowed = true;
        }
      }
    }
    const go = (focusKey: string | null): void => {
      fire("chart-focus", focusKey);
      change({ focusKey });
    };
    let prevActive = -1;
    const largest = [...top].sort((a, b) =>
      BigInt(treemapValueOf(b)) > BigInt(treemapValueOf(a)) ? 1 : -1,
    )[0]!;
    return {
      height,
      head: {
        rest: {
          figures: [
            {
              text: options.formatValue(total, data.decimals),
              amount: {
                raw: total,
                decimals: data.decimals,
                symbol: data.symbol,
                token: data.tokenStandard,
              },
            },
          ],
          moment: focus.name,
        },
      },
      stats: [
        [nested ? "Groups" : "Entries", String(top.length)],
        ["Largest share", formatPercent(shareOf(treemapValueOf(largest), total))],
      ],
      summary: `${focus.name}: ${options.formatValue(total, data.decimals)} ${data.symbol} across ${top.length} entries. ${largest.name} is the largest at ${formatPercent(shareOf(treemapValueOf(largest), total))}.`,
      scene: {
        points: leaves.map(({ node, box, parent }) => ({
          key: node.key,
          x: box.x + box.width / 2,
          y: box.y + box.height / 2,
          title: node.name.startsWith("z1")
            ? truncateMiddle(node.name, options.truncate)
            : node.name,
          rows: [
            {
              text: `${options.formatValue(treemapValueOf(node), data.decimals)} ${data.symbol}`,
              tone: node.other ? "neutral" : tokenTone(data.tokenStandard),
            },
            {
              text: `${formatPercent(shareOf(treemapValueOf(node), total))} of ${focus.name.toLowerCase()}`,
            },
            ...(parent === focus ? [] : [{ text: parent.name }]),
            ...(node.children ? [{ text: "Press Enter to open" }] : []),
          ],
        })),
        find: (x, y) =>
          leaves.findIndex(
            ({ box }) =>
              x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height,
          ),
        mark: (index) => {
          if (prevActive === index) return;
          if (prevActive >= 0) leaves[prevActive]?.element.removeAttribute("data-active");
          if (index >= 0) leaves[index]?.element.setAttribute("data-active", "");
          prevActive = index;
        },
        choose(index) {
          const { node, parent } = leaves[index]!;
          if (node.children) go(node.key);
          else if (parent !== focus) go(parent.key);
          else return false;
          return true;
        },
        back() {
          if (path.length < 2) return false;
          go(path.length === 2 ? null : path[path.length - 2]!.key);
          return true;
        },
      },
    };
  },
};

/**
 * Squarified hierarchical treemap supporting one or two simultaneous levels,
 * drill-down navigation with breadcrumbs, an automatic Other bucket for small
 * siblings and address middle-truncation.
 *
 * @event chart-hover - Fired when the hovered or focused tile changes. `detail.key` is the node key or null.
 * @event chart-select - Fired when a leaf tile is clicked or activated. `detail.key` is the node key.
 * @event chart-focus - Fired when drilling into or out of a group. `detail.key` is the focused node key or null for root.
 */
export class FpTreemapChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-treemap-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "symbol",
    "token",
    "decimals",
    "sort",
    "depth",
    "focused",
    "gap",
    "groupgap",
    "grouppadding",
    "radius",
    "colorby",
    "otherbelow",
    "labels",
    "truncate",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the chart. @property */
  label: string = "Treemap";
  /** Token ticker shown with amounts. @property */
  symbol: string = "";
  /** Token standard identifier for colour tone and amount display. @property */
  token: string = "";
  /** Number of decimal places in raw integer values. @property */
  decimals: number = 8;
  /** Places larger siblings before smaller ones. @property */
  sort: boolean = true;
  /** Number of hierarchy levels shown together: `1` or `2`. @property */
  depth: 1 | 2 = 2;
  /** Key of the currently focused group node, or empty for root. @property */
  focused: string = "";
  /** Space in pixels between sibling tiles. @property */
  gap: number = 2;
  /** Space in pixels between top-level groups. @property */
  groupgap: number = 8;
  /** Inset padding in pixels inside each group. @property */
  grouppadding: number = 0;
  /** Corner radius in pixels for tiles. @property */
  radius: number = 6;
  /** How tiles are shaded: by rank, by group or one uniform tone. @property */
  colorby: FpTreemapColorBy = "rank";
  /** Minimum fraction below which small siblings fold into an Other group; zero disables folding. @property */
  otherbelow: number = 0.025;
  /** Which labels are drawn inside tiles that fit them. @property */
  labels: FpTreemapLabels = "name-value";
  /** Characters kept at each end of `z1…` addresses; zero keeps the full address. @property */
  truncate: number = 6;
  /** Plot height in pixels. @property */
  height: number = 280;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when total value is zero. @property */
  empty: string = "No data yet";
  /** Root `FpTreeNode` or array of child `FpTreeNode` entries, as a property or JSON attribute. @property */
  data: FpTreeNode | FpTreeNode[] | null = null;

  /** Custom value formatter for base-unit integer strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<TreemapPayload, TreemapEngineOptions> | null = null;
  #syncing = false;

  /** Key of the tile being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** Moves the active reading to the tile with the given key, or clears it with null. */
  hover(key: string | null): void {
    this.#handle?.hover(key);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.addEventListener("chart-focus", this.#onFocus);
    super.connectedCallback();
    this.#mount();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("chart-focus", this.#onFocus);
    this.#handle?.dispose();
    this.#handle = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (this.#syncing) return;
    if (!this.#handle) {
      this.#mount();
      return;
    }
    this.#handle.update({ data: this.#payload(), options: this.#options() });
  }

  #payload(): TreemapPayload {
    const emptyRoot: FpTreeNode = {
      key: "root",
      name: this.label || "All",
      value: "0",
      children: [],
    };
    let root = emptyRoot;
    if (Array.isArray(this.data)) {
      root = { key: "root", name: this.label || "All", children: this.data };
    } else if (this.data && typeof this.data === "object") {
      root = this.data;
    }
    return {
      root,
      symbol: this.symbol,
      tokenStandard: this.token,
      decimals: Number.isFinite(Number(this.decimals)) ? Number(this.decimals) : 8,
    };
  }

  #options(): Partial<TreemapEngineOptions> {
    return {
      label: this.label,
      sort: this.sort,
      depth: Number(this.depth) === 1 ? 1 : 2,
      focusKey: this.focused || null,
      gap: Number.isFinite(Number(this.gap)) ? Number(this.gap) : 2,
      groupGap: Number.isFinite(Number(this.groupgap)) ? Number(this.groupgap) : 8,
      groupPadding: Number.isFinite(Number(this.grouppadding)) ? Number(this.grouppadding) : 0,
      radius: Number.isFinite(Number(this.radius)) ? Number(this.radius) : 6,
      colorBy: this.colorby,
      otherBelow: Number.isFinite(Number(this.otherbelow)) ? Number(this.otherbelow) : 0.025,
      labels: this.labels,
      truncate: Number.isFinite(Number(this.truncate)) ? Number(this.truncate) : 6,
      height: Number(this.height) || 280,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      formatValue: this.formatValue,
      tooltip: this.tooltip,
    };
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#handle = mountChartEngine(this, TREEMAP_DEFINITION, this.#payload(), this.#options());
  }

  #onFocus = (event: Event): void => {
    const detail = (event as CustomEvent<{ key?: string | null }>).detail;
    this.#syncing = true;
    this.focused = detail?.key ?? "";
    this.#syncing = false;
  };
}

FpTreemapChart.define();
