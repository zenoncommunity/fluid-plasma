import { Elena } from "@elenajs/core";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

interface DayParts {
  year: number;
  month: number;
  day: number;
}

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function utcDay(year: number, month: number, day: number): Date {
  const date = new Date(Date.UTC(2000, month, day));
  date.setUTCFullYear(year, month, day);
  return date;
}

/** Reads a `YYYY-MM-DD` key, rejecting days the month does not have. */
function parseDay(key: string): Date | null {
  const found = DAY_PATTERN.exec(key);
  if (!found) return null;
  const date = utcDay(Number(found[1]), Number(found[2]) - 1, Number(found[3]));
  return dayKey(date) === key ? date : null;
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function todayKey(now = new Date()): string {
  return dayKey(utcDay(now.getFullYear(), now.getMonth(), now.getDate()));
}

function addDays(date: Date, days: number): Date {
  return utcDay(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days);
}

function addMonths(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const last = utcDay(year, month + 1, 0).getUTCDate();
  return utcDay(year, month, Math.min(date.getUTCDate(), last));
}

function mondayIndex(date: Date): number {
  return (date.getUTCDay() + 6) % 7;
}

function longDay(date: Date): string {
  return `${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function shortMonth(month: number): string {
  return MONTH_NAMES[month].slice(0, 3);
}

function shortDay(date: Date): string {
  return `${date.getUTCDate()} ${shortMonth(date.getUTCMonth())} ${date.getUTCFullYear()}`;
}

/** Splits a `start/end` interval into its two days. */
function parseRange(value: string): [string, string] | null {
  const [start = "", end = ""] = value.split("/");
  if (!parseDay(start) || !parseDay(end)) return null;
  return start <= end ? [start, end] : [end, start];
}

function formatRange(start: Date, end: Date): string {
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  if (sameYear && start.getUTCMonth() === end.getUTCMonth()) {
    return `${start.getUTCDate()} to ${shortDay(end)}`;
  }
  const first = sameYear
    ? `${start.getUTCDate()} ${shortMonth(start.getUTCMonth())}`
    : shortDay(start);
  return `${first} to ${shortDay(end)}`;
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

/** Sides of an anchor in clockwise order. */
const OVERLAY_SIDES = ["top", "right", "bottom", "left"] as const;

/** Supported values of `(typeof OVERLAY_SIDES).number`. */
type OverlaySide = (typeof OVERLAY_SIDES)[number];

/** Alignment along the chosen edge of an anchor. */
type OverlayAlign = "start" | "center" | "end";

/** Anchor side with an optional start or end alignment. */
type OverlayPlacement = OverlaySide | `${OverlaySide}-start` | `${OverlaySide}-end`;

/** Resolved anchor side and alignment. */
interface ParsedPlacement {
  /** Edge of the anchor to use. */
  side: OverlaySide;
  /** Alignment along that edge. */
  align: OverlayAlign;
}

/** Configuration for overlay position. */
interface OverlayPositionOptions {
  /** Gap between the anchor and overlay in pixels. */
  margin?: number;
  /** Clearance from the viewport edges in pixels. */
  padding?: number;
  /** Allows the overlay to switch sides when space is limited. */
  flip?: boolean;
}

/** Viewport coordinates and final placement after collision handling. */
interface OverlayPosition {
  /** Horizontal offset from the viewport’s left edge in pixels. */
  left: number;
  /** Vertical offset from the viewport’s top edge in pixels. */
  top: number;
  /** Final side and alignment after collision handling. */
  placement: OverlayPlacement;
  /** Whether the panel switched sides to fit. */
  flipped: boolean;
}

const OPPOSITE_SIDE: Record<OverlaySide, OverlaySide> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

const SIDES: readonly OverlaySide[] = OVERLAY_SIDES;

/** Checks whether a string names a supported anchor placement. */
function isOverlayPlacement(value: string): value is OverlayPlacement {
  const side = value.split("-")[0] ?? "";
  const align = value.split("-")[1];
  return (
    SIDES.includes(side as OverlaySide) &&
    (align === undefined || align === "start" || align === "end")
  );
}

/** Splits a placement into side and alignment, using the fallback for invalid input. */
function parseOverlayPlacement(
  value: string,
  fallback: OverlayPlacement = "bottom",
): ParsedPlacement {
  const resolved = isOverlayPlacement(value)
    ? value
    : isOverlayPlacement(fallback)
      ? fallback
      : "bottom";
  const [side, align] = resolved.split("-");
  return { side: side as OverlaySide, align: (align as OverlayAlign) ?? "center" };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function alignCross(
  align: OverlayAlign,
  anchorStart: number,
  anchorSize: number,
  floatingSize: number,
): number {
  if (align === "start") return anchorStart;
  if (align === "end") return anchorStart + anchorSize - floatingSize;
  return anchorStart + (anchorSize - floatingSize) / 2;
}

function place(
  side: OverlaySide,
  align: OverlayAlign,
  anchor: DOMRect,
  size: { width: number; height: number },
  margin: number,
): { left: number; top: number } {
  switch (side) {
    case "top":
      return {
        left: alignCross(align, anchor.left, anchor.width, size.width),
        top: anchor.top - size.height - margin,
      };
    case "bottom":
      return {
        left: alignCross(align, anchor.left, anchor.width, size.width),
        top: anchor.bottom + margin,
      };
    case "left":
      return {
        left: anchor.left - size.width - margin,
        top: alignCross(align, anchor.top, anchor.height, size.height),
      };
    case "right":
    default:
      return {
        left: anchor.right + margin,
        top: alignCross(align, anchor.top, anchor.height, size.height),
      };
  }
}

function overflowsMainAxis(
  side: OverlaySide,
  point: { left: number; top: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  padding: number,
): boolean {
  switch (side) {
    case "top":
      return point.top < padding;
    case "bottom":
      return point.top + size.height > viewport.height - padding;
    case "left":
      return point.left < padding;
    case "right":
    default:
      return point.left + size.width > viewport.width - padding;
  }
}

/** Places a floating element against an anchor while keeping it within the viewport. */
function computeOverlayPosition(
  anchor: DOMRect,
  floating: {
    /** Width in local drawing units. */
    width: number;
    /** Height in local drawing units. */
    height: number;
  },
  requested: OverlayPlacement,
  options: OverlayPositionOptions = {},
): OverlayPosition {
  const margin = options.margin ?? 8;
  const padding = options.padding ?? 8;
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const parsed = parseOverlayPlacement(requested);

  let side = parsed.side;
  let point = place(side, parsed.align, anchor, floating, margin);

  if (options.flip !== false && overflowsMainAxis(side, point, floating, viewport, padding)) {
    const flippedSide = OPPOSITE_SIDE[side];
    const flippedPoint = place(flippedSide, parsed.align, anchor, floating, margin);
    if (!overflowsMainAxis(flippedSide, flippedPoint, floating, viewport, padding)) {
      side = flippedSide;
      point = flippedPoint;
    }
  }

  const left = clamp(point.left, 0, viewport.width - floating.width);
  const top = clamp(point.top, 0, viewport.height - floating.height);
  const placement = (
    parsed.align === "center" ? side : `${side}-${parsed.align}`
  ) as OverlayPlacement;

  return {
    left: Math.round(left),
    top: Math.round(top),
    placement,
    flipped: placement !== requested,
  };
}

/** Returns the available vertical space in pixels for an anchored panel. */
function overlayAvailableHeight(
  anchor: DOMRect,
  requested: OverlayPlacement,
  options: OverlayPositionOptions = {},
): number {
  const margin = options.margin ?? 8;
  const padding = options.padding ?? 8;
  const viewportHeight = window.innerHeight;
  const { side } = parseOverlayPlacement(requested);
  switch (side) {
    case "top":
      return Math.max(0, anchor.top - margin - padding);
    case "bottom":
      return Math.max(0, viewportHeight - anchor.bottom - margin - padding);
    default:
      return Math.max(0, viewportHeight - padding * 2);
  }
}

const RETRACT_MS = 900;
const VIEWPORT_GUTTER = 8;

/** Panel coordinates and placement relative to the trigger. */
interface AnchoredPoint {
  /** Horizontal offset from the viewport’s left edge in pixels. */
  left: number;
  /** Vertical offset from the viewport’s top edge in pixels. */
  top: number;
  /** Resolved side and alignment for the panel. */
  placement: OverlayPlacement;
}

/** Configuration for anchored. */
interface AnchoredOptions {
  /** Element that owns the floating panel. */
  host: HTMLElement;
  /** A `popover` element for the top layer, or the panel itself to stay in the page. */
  layer: HTMLElement;
  /** Floating element containing the panel content. */
  panel: HTMLElement;
  /** Element the panel follows. */
  trigger: HTMLElement;
  /** Visual treatment to render. */
  variant: DropPopoverVariant;
  /** Corner radius in CSS pixels. */
  corner: number;
  /** Enables looping panel motion. */
  loop?: boolean;
  /** Whether to animate a droplet as the panel closes. */
  blobExit?: boolean;
  /** Distance from the trigger in pixels. */
  gap: number;
  /** Reads the preferred placement before each layout. */
  placement: () => OverlayPlacement;
  /** Replaces the default anchoring to the trigger. Viewport coordinates. */
  position?: (size: {
    /** Width in local drawing units. */
    width: number;
    /** Height in local drawing units. */
    height: number;
  }) => AnchoredPoint;
  /** Sizes the panel just before each placement. */
  fit?: () => void;
}

/** A panel anchored to a trigger that pours out of it and retracts into it. */
class Anchored {
  /** Configuration for positioning and animating the panel. */
  readonly options: AnchoredOptions;
  #drop: DropPopoverHandle | null = null;
  #open = false;
  #rest = 0;
  #frame = 0;
  #repositionFrame = 0;
  #listening = false;

  /** Creates a panel controller for the supplied elements. */
  constructor(options: AnchoredOptions) {
    this.options = options;
  }

  /** Whether the panel is currently open. */
  get isOpen(): boolean {
    return this.#open;
  }

  /** Whether the panel uses the WebGL animation. */
  get liquid(): boolean {
    return this.#drop?.mode === "webgl";
  }

  /** Opens the panel. */
  show(): void {
    const { host, layer, panel, trigger, variant, corner, loop, blobExit } = this.options;
    window.clearTimeout(this.#rest);
    this.#open = true;
    layer.setAttribute("data-shown", "");
    layer.removeAttribute("data-closing");
    const top = layer.hasAttribute("popover");
    if (top && !layer.matches(":popover-open")) layer.showPopover();
    const side = this.place();
    const vertical = side.startsWith("top") || side.startsWith("bottom");
    if (vertical && !prefersReducedMotion()) {
      this.#drop ??= mountDropPopover(trigger, panel, {
        variant,
        corner,
        loop: loop ?? false,
        blobExit: blobExit ?? false,
        wire: false,
        describing: variant !== "bud",
        container: top ? layer : host,
      });
      const liquid = String(this.#drop.mode === "webgl");
      layer.dataset.liquid = liquid;
      host.dataset.liquid = liquid;
      this.#drop.open();
    } else {
      this.#dispose();
    }
    this.#listen(true);
  }

  /** Closes the panel. */
  hide(immediate: boolean = false): void {
    if (!this.#open && !immediate) return;
    this.#open = false;
    window.clearTimeout(this.#rest);
    cancelAnimationFrame(this.#frame);
    this.#listen(false);
    this.options.layer.setAttribute("data-closing", "");
    this.#drop?.close();
    if (immediate || !this.liquid) this.#settle();
    else this.#rest = window.setTimeout(() => this.#settle(), RETRACT_MS / getMotionSpeed());
  }

  /** Recalculates the panel position relative to its trigger. */
  place(): OverlayPlacement {
    this.options.fit?.();
    const { host, layer, panel, trigger, gap, placement, position } = this.options;
    const size = { width: panel.offsetWidth, height: panel.offsetHeight };
    const point =
      position?.(size) ??
      computeOverlayPosition(trigger.getBoundingClientRect(), size, placement(), {
        margin: gap,
        padding: VIEWPORT_GUTTER,
      });
    let { left, top } = point;
    if (!layer.hasAttribute("popover")) {
      const frame = host.getBoundingClientRect();
      left -= frame.left + host.clientLeft;
      top -= frame.top + host.clientTop;
    }
    layer.style.left = `${left}px`;
    layer.style.top = `${top}px`;
    layer.dataset.side = point.placement.split("-")[0];
    this.#drop?.place();
    return point.placement;
  }

  /** Focuses `target` once the pouring panel can be seen. */
  focus(target: HTMLElement | undefined | null, tries: number = 90): void {
    cancelAnimationFrame(this.#frame);
    if (!target) return;
    if (getComputedStyle(target).visibility === "visible") target.focus({ preventScroll: true });
    else if (tries) this.#frame = requestAnimationFrame(() => this.focus(target, tries - 1));
  }

  /** Stops pending work and releases resources. */
  dispose(): void {
    this.#open = false;
    window.clearTimeout(this.#rest);
    cancelAnimationFrame(this.#frame);
    this.#listen(false);
    this.#settle();
  }

  #dispose(): void {
    this.#drop?.dispose();
    this.#drop = null;
    delete this.options.layer.dataset.liquid;
    delete this.options.host.dataset.liquid;
  }

  #settle(): void {
    const { layer } = this.options;
    this.#dispose();
    layer.removeAttribute("data-shown");
    layer.removeAttribute("data-closing");
    if (layer.isConnected && layer.matches("[popover]:popover-open")) layer.hidePopover?.();
  }

  #listen(on: boolean): void {
    if (on === this.#listening) return;
    this.#listening = on;
    if (on) {
      window.addEventListener("scroll", this.#reposition, { capture: true, passive: true });
      window.addEventListener("resize", this.#reposition, { passive: true });
    } else {
      cancelAnimationFrame(this.#repositionFrame);
      this.#repositionFrame = 0;
      window.removeEventListener("scroll", this.#reposition, { capture: true });
      window.removeEventListener("resize", this.#reposition);
    }
  }

  #reposition = (): void => {
    if (this.#repositionFrame) return;
    this.#repositionFrame = requestAnimationFrame(() => {
      this.#repositionFrame = 0;
      if (this.#open) this.place();
    });
  };
}

/** The native control behind a trigger, such as the button inside `fp-button`. */
function triggerControl(trigger: HTMLElement): HTMLElement {
  if (trigger.matches("button, a[href], input")) return trigger;
  return trigger.querySelector<HTMLElement>("button, a[href], input") ?? trigger;
}

/** Writes ARIA state on the trigger and on the control it renders. */
function setTriggerState(trigger: HTMLElement, name: string, value: string): void {
  for (const node of new Set([trigger, triggerControl(trigger)])) {
    if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }
}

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

let fieldIds = 0;

/** Value and constraint state passed to the form internals. */
interface FieldSubmission {
  /** Value associated with this entry. */
  value: string | FormData | null;
  /** Element to focus for invalid input. */
  anchor: HTMLElement;
  /** Message used when `required` and nothing is picked. */
  missing?: string;
  /** Message used when the entry cannot be accepted. */
  invalid?: string;
}

/**
 * Shared behavior for form-associated composite fields built in light DOM:
 * the label, the message, form reset and disabling, validity, and a panel
 * that pours out of the field.
 */
abstract class FpFieldBase extends FpBase {
  /** Opts this custom element into native form association. */
  static formAssociated: boolean = true;

  /** Name sent with the form. @property */
  name: string = "";
  /** Current value. The first one is what a form reset restores. @property */
  value: string = "";
  /** Visible label above the field. @property */
  label: string = "";
  /** Hint shown with the field. @property */
  help: string = "";
  /** Error message; marks the field invalid while set. @property */
  error: string = "";
  /** Prevents interaction and leaves the value out of the form. @property */
  disabled: boolean = false;
  /** Requires a value before the form submits. @property */
  required: boolean = false;
  /** Marks the field as optional beside its label. @property */
  optional: boolean = false;

  /** Unique prefix for field and message IDs. */
  protected readonly uid: string = `fp-field-${++fieldIds}`;

  #default: string | null = null;
  #formDisabled = false;
  #observer: MutationObserver | null = null;
  #anchored: Anchored | null = null;
  #poured = false;

  /** Form that owns this control, if any. */
  get form(): HTMLFormElement | null {
    return internals(this)?.form ?? null;
  }

  /** Current browser constraint state, when available. */
  get validity(): ValidityState | undefined {
    return internals(this)?.validity;
  }

  /** Browser validation message or an empty string when valid. */
  get validationMessage(): string {
    return internals(this)?.validationMessage ?? "";
  }

  /** Checks form constraints and returns whether the control is valid. */
  checkValidity(): boolean {
    return internals(this)?.checkValidity() ?? true;
  }

  /** Checks constraints and asks the browser to present any validation error. */
  reportValidity(): boolean {
    return internals(this)?.reportValidity() ?? true;
  }

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (name === "value" && this.#default !== null) this.#default = newValue ?? "";
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.#default ??= this.getAttribute("value") ?? this.value;
    super.connectedCallback();
    this.addEventListener("focusout", this.#onLeave);
    document.addEventListener("pointerdown", this.#onOutside, true);
    this.#observer = new MutationObserver(() => this.sync());
    this.#observer.observe(this, { childList: true });
    this.sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("focusout", this.#onLeave);
    document.removeEventListener("pointerdown", this.#onOutside, true);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#anchored?.dispose();
    this.#anchored = null;
    this.#poured = false;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.sync();
  }

  /** Restores the initial field state when its form resets. */
  formResetCallback(): void {
    this.value = this.#default ?? "";
    this.restore();
    this.sync();
  }

  /** Applies the disabled state inherited from the form or fieldset. */
  formDisabledCallback(disabled: boolean): void {
    this.#formDisabled = disabled;
    this.sync();
  }

  /** Whether the field is disabled. */
  protected get off(): boolean {
    return this.disabled || this.#formDisabled;
  }

  /** Brings the light DOM up to date with the properties. */
  protected abstract sync(): void;

  /** Drops typed state after a form reset. */
  protected restore(): void {}

  /** Closes any panel once the reader has left. */
  protected dismiss(): void {}

  /** Dispatches a field event with the supplied detail. */
  protected announce(name: string, detail: unknown): void {
    emit(this, name, { detail });
  }

  /** Updates the field label and associates it with the supplied control ID. */
  protected syncLabel(forId: string | null): HTMLElement | null {
    if (!this.label) {
      removePart(this, "label-row");
      return null;
    }
    const row = ensurePart(this, "div", "label-row");
    if (this.firstElementChild !== row) this.prepend(row);
    const label = ensurePart(row, "label", "label");
    label.id = `${this.uid}-label`;
    setAttr(label, "for", forId);
    setText(label, this.label);
    if (this.optional) setText(ensurePart(row, "span", "optional"), "Optional");
    else removePart(row, "optional");
    return label;
  }

  /** Writes the help or error line and returns its id while it has text. */
  protected syncMessage(): string | null {
    const message = ensurePart(this, "p", "message");
    message.id = `${this.uid}-message`;
    setText(message, this.error || this.help);
    message.toggleAttribute("data-error", Boolean(this.error));
    if (this.lastElementChild !== message) this.append(message);
    this.toggleAttribute("data-invalid", Boolean(this.error));
    this.toggleAttribute("data-off", this.off);
    return this.error || this.help ? message.id : null;
  }

  /** Updates the submitted value and validation state. */
  protected submit({ value, anchor, missing, invalid }: FieldSubmission): void {
    setFormValue(this, this.off ? null : value, this.value);
    if (this.off) setValidity(this, {});
    else if (this.error) setValidity(this, { customError: true }, this.error, anchor);
    else if (invalid) setValidity(this, { customError: true }, invalid, anchor);
    else if (this.required && missing) setValidity(this, { valueMissing: true }, missing, anchor);
    else setValidity(this, {});
  }

  /** Creates or reuses the overlay layer and its panel. */
  protected ensureLayer(): {
    /** Overlay container for the panel. */
    layer: HTMLElement;
    /** Floating element containing the panel content. */
    panel: HTMLElement;
  } {
    const layer = ensurePart(this, "div", "layer");
    setAttr(layer, "popover", "manual");
    return { layer, panel: ensurePart(layer, "div", "panel") };
  }

  /** Opens, places or retracts the panel to match `open`. */
  protected pour(open: boolean, trigger: HTMLElement, corner: number): void {
    const { layer, panel } = this.ensureLayer();
    this.#anchored ??= new Anchored({
      host: this,
      layer,
      panel,
      trigger,
      variant: "fall",
      corner,
      gap: 8,
      placement: () => "bottom",
    });
    if (open && !this.#poured) {
      this.#poured = true;
      this.#anchored.show();
    } else if (!open && this.#poured) {
      this.#poured = false;
      this.#anchored.hide();
    } else if (open) {
      this.#anchored.place();
    }
  }

  /** Focuses the target once the panel becomes visible. */
  protected focusWhenShown(target: HTMLElement | null | undefined): void {
    this.#anchored?.focus(target);
  }

  #onLeave = (event: FocusEvent): void => {
    if (event.relatedTarget && !this.contains(event.relatedTarget as Node)) this.dismiss();
  };

  #onOutside = (event: Event): void => {
    if (event.target instanceof Node && this.contains(event.target)) return;
    if (!event.composedPath().includes(this)) this.dismiss();
  };
}

const iconQuestion: FpIconData = {
  name: "question",
  paths: {
    regular: [
      {
        d: "M140,180a12,12,0,1,1-12-12A12,12,0,0,1,140,180ZM128,72c-22.06,0-40,16.15-40,36v4a8,8,0,0,0,16,0v-4c0-11,10.77-20,24-20s24,9,24,20-10.77,20-24,20a8,8,0,0,0-8,8v8a8,8,0,0,0,16,0v-.72c18.24-3.35,32-17.9,32-35.28C168,88.15,150.06,72,128,72Zm104,56A104,104,0,1,1,128,24,104.11,104.11,0,0,1,232,128Zm-16,0a88,88,0,1,0-88,88A88.1,88.1,0,0,0,216,128Z",
      },
    ],
  },
};

const FP_ICON_TAG = "fp-icon";

const WEIGHTS = ["thin", "light", "regular", "bold", "fill", "duotone", "color"] as const;

type FpIconWeight = (typeof WEIGHTS)[number];

interface FpIconPath {
  readonly d: string;
  readonly opacity?: number;
  readonly fill?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly fillRule?: "evenodd";
}

type FpIconPaths = Readonly<Partial<Record<FpIconWeight, readonly FpIconPath[]>>>;

interface FpIconData {
  readonly name: string;
  readonly paths: FpIconPaths;
}

const FP_ICON_DEFAULT_WEIGHT: FpIconWeight = "regular";
const FP_ICON_DEFAULT_SIZE = "1em";
const FP_ICON_FALLBACK_ICON = "question";

const ICON_SVG_NS = "http://www.w3.org/2000/svg";
const SIZE_PATTERN =
  /^(?:0|[0-9]*\.?[0-9]+(?:px|em|rem|ex|ch|cap|ic|lh|rlh|vw|vh|vi|vb|vmin|vmax|%|cm|mm|q|in|pt|pc|cqw|cqh|cqi|cqb|cqmin|cqmax)|calc\([-0-9a-z.+*/() ]+\))$/;

const warned = new Set<string>();
const registered = new Map<string, FpIconData>([[iconQuestion.name, iconQuestion]]);
const connected = new Set<FpIcon>();

const VIEW_BOX = "0 0 256 256";
const OWNED_ATTRS = ["name", "weight", "size", "mirror", "label"] as const;

type OwnedAttrs = Record<(typeof OWNED_ATTRS)[number], string | null>;

/** Writes only when the value differs, so a re-render touches nothing it does not have to. */
function setAttrIfChanged(element: Element, name: string, value: string): void {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

function warnUnlessRegistered(message: string, arrived: () => boolean): void {
  queueMicrotask(() => {
    if (!arrived()) warnOnce(message);
  });
}

function warnOnce(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(`[fp-icon] ${message}`);
}

function isIconWeight(value: string): value is FpIconWeight {
  return (WEIGHTS as readonly string[]).includes(value);
}

const HostElement =
  typeof HTMLElement === "undefined" ? (class {} as typeof HTMLElement) : HTMLElement;

class FpIcon extends HostElement {
  /** Adds icons or weights to what every fp-icon can draw, and redraws those on the page. */
  static register(icons: readonly FpIconData[]): void {
    FpIcon.#add(icons, true);
  }

  /** Like register, but keeps any weight that is already registered. */
  static provide(icons: readonly FpIconData[]): void {
    FpIcon.#add(icons, false);
  }

  static #add(icons: readonly FpIconData[], replace: boolean): void {
    const defined = globalThis.customElements?.get(FP_ICON_TAG) as typeof FpIcon | undefined;
    if (defined && defined !== FpIcon) {
      if (replace) defined.register(icons);
      else defined.provide(icons);
      return;
    }
    const names = new Set<string>();
    for (const icon of icons) {
      const known = registered.get(icon.name)?.paths;
      const paths = replace ? { ...known, ...icon.paths } : { ...icon.paths, ...known };
      registered.set(icon.name, { name: icon.name, paths });
      names.add(icon.name);
    }
    for (const element of connected) {
      const name = element.getAttribute("name");
      if (name !== null && names.has(name)) {
        element.#renderedPaths = null;
        element.#render();
      }
    }
  }

  static get observedAttributes(): readonly string[] {
    return OWNED_ATTRS;
  }

  #renderedAttrs: OwnedAttrs | null = null;

  #renderedPaths: readonly FpIconPath[] | null = null;

  #observer: MutationObserver | null = null;

  #renderFailed = false;

  constructor() {
    super();
    for (const name of ["name", "weight", "size", "mirror"] as const) {
      if (!Object.hasOwn(this, name)) continue;
      const value = this[name];
      Reflect.deleteProperty(this, name);
      Object.assign(this, { [name]: value });
    }
  }

  connectedCallback(): void {
    connected.add(this);
    this.#renderFailed = false;
    this.#render();
    this.#watch();
  }

  disconnectedCallback(): void {
    connected.delete(this);
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /**
   * A framework that re-renders its template sees an empty fp-icon there and
   * removes the svg. Draw it again when that happens.
   */
  #watch(): void {
    const Observer = this.ownerDocument.defaultView?.MutationObserver;
    if (!Observer || this.#observer) return;
    this.#observer = new Observer(() => {
      if (this.isConnected && !this.#renderFailed && !this.firstElementChild) {
        this.#renderedPaths = null;
        this.#render();
      }
    });
    this.#observer.observe(this, { childList: true });
  }

  attributeChangedCallback(): void {
    if (!this.isConnected) return;
    this.#renderFailed = false;
    if (this.#renderedAttrs !== null && this.#attrsUnchanged()) return;
    this.#render();
  }

  #attrsUnchanged(): boolean {
    const rendered = this.#renderedAttrs;
    if (rendered === null) return false;
    for (const attr of OWNED_ATTRS) {
      if (this.getAttribute(attr) !== rendered[attr]) return false;
    }
    return true;
  }

  #snapshotAttrs(): OwnedAttrs {
    return {
      name: this.getAttribute("name"),
      weight: this.getAttribute("weight"),
      size: this.getAttribute("size"),
      mirror: this.getAttribute("mirror"),
      label: this.getAttribute("label"),
    };
  }

  get name(): string | null {
    return this.getAttribute("name");
  }

  set name(value: string | null) {
    if (value === null) this.removeAttribute("name");
    else this.setAttribute("name", value);
  }

  get weight(): string | null {
    return this.getAttribute("weight");
  }

  set weight(value: string | null) {
    if (value === null) this.removeAttribute("weight");
    else this.setAttribute("weight", value);
  }

  get size(): string | null {
    return this.getAttribute("size");
  }

  set size(value: string | null) {
    if (value === null) this.removeAttribute("size");
    else this.setAttribute("size", value);
  }

  get mirror(): boolean {
    return this.hasAttribute("mirror");
  }

  set mirror(value: boolean) {
    this.toggleAttribute("mirror", value);
  }

  #resolveData(): { data: FpIconData | undefined; weight: FpIconWeight } {
    const rawWeight = (this.getAttribute("weight") ?? FP_ICON_DEFAULT_WEIGHT).toLowerCase();
    let weight: FpIconWeight = FP_ICON_DEFAULT_WEIGHT;
    if (isIconWeight(rawWeight)) weight = rawWeight;
    else if (this.getAttribute("weight") !== null) {
      warnOnce(`unknown weight "${rawWeight}" — expected one of ${WEIGHTS.join(", ")}`);
    }

    const name = this.getAttribute("name");
    let data = name === null ? undefined : registered.get(name);
    if (data === undefined) {
      if (name === null) warnOnce("missing name attribute — rendering the fallback icon");
      else {
        const unknown = `unknown icon "${name}" — register it with FpIcon.register(), import @znn/fp-icons/all, load the colour art module if it is colour art, or add it to the icon set. Rendering the fallback icon`;
        warnUnlessRegistered(unknown, () => registered.has(name));
      }
      data = registered.get(FP_ICON_FALLBACK_ICON);
      weight = FP_ICON_DEFAULT_WEIGHT;
      return { data, weight };
    }
    if (data.paths[weight] === undefined) {
      const fallback = data.paths.regular === undefined ? "color" : FP_ICON_DEFAULT_WEIGHT;
      if (this.getAttribute("weight") !== null) {
        const missing = `icon "${data.name}" has no ${weight} weight — falling back to ${fallback}`;
        const known = data.name;
        if (weight === "color") {
          warnUnlessRegistered(missing, () => registered.get(known)?.paths.color !== undefined);
        } else warnOnce(missing);
      }
      weight = fallback;
    }
    return { data, weight };
  }

  #resolveSize(): string {
    const raw = this.getAttribute("size");
    if (raw === null) return FP_ICON_DEFAULT_SIZE;
    const value = raw.trim().toLowerCase();
    if (!SIZE_PATTERN.test(value)) {
      warnOnce(
        `invalid size "${raw}" — expected a CSS length such as "1.5em"; using ${FP_ICON_DEFAULT_SIZE}`,
      );
      return FP_ICON_DEFAULT_SIZE;
    }
    return value;
  }

  #render(): void {
    const rendered = this.#snapshotAttrs();
    const { data, weight } = this.#resolveData();
    const size = this.#resolveSize();
    this.#syncAccessibility();
    this.#renderedAttrs = rendered;

    if (data === undefined) {
      this.#renderFailed = true;
      this.#renderedPaths = null;
      warnOnce("fallback icon is not in the registry — regenerate with npm run icons");
      this.replaceChildren();
      return;
    }
    this.#renderFailed = false;

    const svg = this.#ensureSvg();
    setAttrIfChanged(svg, "viewBox", VIEW_BOX);
    setAttrIfChanged(svg, "fill", "currentColor");
    setAttrIfChanged(svg, "aria-hidden", "true");
    this.#applySize(svg, size);
    this.#applyMirror(svg);
    const paths = data.paths[weight] ?? data.paths[FP_ICON_DEFAULT_WEIGHT] ?? [];
    if (this.#renderedPaths !== paths || svg.childElementCount !== paths.length) {
      this.#applyPaths(svg, paths);
      this.#renderedPaths = paths;
    }
  }

  /** Reuses the existing svg when there is one, so the icon keeps its DOM identity across renders. */
  #ensureSvg(): SVGSVGElement {
    const existing = this.firstElementChild;
    if (existing instanceof SVGSVGElement) {
      if (this.childElementCount > 1) this.replaceChildren(existing);
      return existing;
    }
    const svg = document.createElementNS(ICON_SVG_NS, "svg");
    this.replaceChildren(svg);
    this.#renderedPaths = null;
    return svg;
  }

  #applySize(svg: SVGSVGElement, size: string): void {
    if (svg.style.width !== size || svg.style.height !== size) {
      svg.style.width = size;
      svg.style.height = size;
    }
    if (svg.style.width === "" || svg.style.height === "") {
      warnOnce(`size "${size}" was rejected by CSSOM — using ${FP_ICON_DEFAULT_SIZE}`);
      svg.style.width = FP_ICON_DEFAULT_SIZE;
      svg.style.height = FP_ICON_DEFAULT_SIZE;
    }
  }

  #applyMirror(svg: SVGSVGElement): void {
    const transform = this.hasAttribute("mirror") ? "scaleX(-1)" : "";
    if (svg.style.transform !== transform) svg.style.transform = transform;
  }

  /** Rewrites path data in place, adding or removing nodes only when the count changes. */
  #applyPaths(svg: SVGSVGElement, paths: readonly FpIconPath[]): void {
    let next = svg.firstElementChild;
    for (const pathData of paths) {
      let path: SVGPathElement;
      let fresh: boolean;
      if (next instanceof SVGPathElement) {
        path = next;
        fresh = false;
      } else {
        path = svg.insertBefore(document.createElementNS(ICON_SVG_NS, "path"), next);
        fresh = true;
      }
      setAttrIfChanged(path, "d", pathData.d);
      this.#applyPaint(path, pathData, fresh);
      next = path.nextElementSibling;
    }
    while (next) {
      const trailing = next.nextElementSibling;
      next.remove();
      next = trailing;
    }
  }

  #applyPaint(path: SVGPathElement, data: FpIconPath, fresh: boolean): void {
    const stroked = data.stroke !== undefined;
    if (
      fresh &&
      data.opacity === undefined &&
      data.strokeWidth === undefined &&
      !stroked &&
      data.fillRule === undefined &&
      data.fill === undefined
    ) {
      return;
    }
    this.#syncOptionalAttr(path, "opacity", data.opacity, fresh);
    this.#syncOptionalAttr(path, "stroke-width", data.strokeWidth, fresh);
    this.#syncOptionalAttr(path, "stroke-linecap", stroked ? "round" : undefined, fresh);
    this.#syncOptionalAttr(path, "stroke-linejoin", stroked ? "round" : undefined, fresh);
    this.#syncOptionalAttr(path, "fill-rule", data.fillRule, fresh);
    this.#syncPaintChannel(path, "fill", data.fill, fresh);
    this.#syncPaintChannel(path, "stroke", data.stroke, fresh);
    if (!fresh && path.hasAttribute("style") && path.getAttribute("style") === "") {
      path.removeAttribute("style");
    }
  }

  #syncOptionalAttr(
    path: SVGPathElement,
    name: string,
    value: string | number | undefined,
    fresh: boolean,
  ): void {
    if (value === undefined) {
      if (!fresh && path.hasAttribute(name)) path.removeAttribute(name);
    } else {
      setAttrIfChanged(path, name, String(value));
    }
  }

  #syncPaintChannel(
    path: SVGPathElement,
    name: "fill" | "stroke",
    value: string | undefined,
    fresh: boolean,
  ): void {
    const token = value?.startsWith("var(") ?? false;
    if (value === undefined || token) {
      if (!fresh && path.hasAttribute(name)) path.removeAttribute(name);
    } else {
      setAttrIfChanged(path, name, value);
    }
    if (token) {
      if (path.style[name] !== value!) path.style[name] = value!;
    } else if (!fresh && path.style[name] !== "") {
      path.style[name] = "";
    }
  }

  #managedA11y = false;

  #syncAccessibility(): void {
    const label = this.getAttribute("label");
    if (label !== null) {
      setAttrIfChanged(this, "role", "img");
      setAttrIfChanged(this, "aria-label", label);
      this.#managedA11y = true;
      return;
    }
    if (this.#managedA11y) {
      this.#managedA11y = false;
      this.removeAttribute("role");
      this.removeAttribute("aria-label");
    }
  }
}

if (typeof customElements !== "undefined" && !customElements.get(FP_ICON_TAG)) {
  customElements.define(FP_ICON_TAG, FpIcon);
}

const iconCalendarBlank: FpIconData = {
  name: "calendar-blank",
  paths: {
    regular: [
      {
        d: "M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM72,48v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24V80H48V48ZM208,208H48V96H208V208Z",
      },
    ],
  },
};

const iconCaretLeft: FpIconData = {
  name: "caret-left",
  paths: {
    regular: [
      {
        d: "M165.66,202.34a8,8,0,0,1-11.32,11.32l-80-80a8,8,0,0,1,0-11.32l80-80a8,8,0,0,1,11.32,11.32L91.31,128Z",
      },
    ],
  },
};

const iconCaretRight: FpIconData = {
  name: "caret-right",
  paths: {
    regular: [
      {
        d: "M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z",
      },
    ],
  },
};

/**
 * Registers `<fp-calendar>` and `<fp-calendar-day>` and exports the corresponding element classes.
 *
 * @module
 */

FpIcon.provide([iconCaretLeft, iconCaretRight]);

/** Day position within the selected date range. */
type FpCalendarRange = "" | "start" | "middle" | "end";
/** Whether the calendar selects one day or a range. */
type FpCalendarMode = "single" | "range";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEKS = 6;

let calendarIds = 0;

/**
 * One day in a calendar grid: today carries a bar, the picked day and the ends
 * of a range fill with Zen green, and a day out of reach is struck through.
 *
 * Anatomy from `04.01 Calendar day` in `design/fluid-plasma.figcraft`.
 *
 * @event calendar-day-select - Fired when an enabled day is pressed. `detail.date`.
 */
class FpCalendarDay extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-calendar-day";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "date",
    "selected",
    "range",
    "today",
    "outside",
    "disabled",
    "current",
  ];

  /** The day as `YYYY-MM-DD`. @property */
  date: string = "";
  /** Marks the picked day. @property */
  selected: boolean = false;
  /** Place of the day inside a picked range. @property */
  range: FpCalendarRange = "";
  /** Marks today. @property */
  today: boolean = false;
  /** Dims a day of the month before or after. @property */
  outside: boolean = false;
  /** Strikes the day through and ignores presses. @property */
  disabled: boolean = false;
  /** Makes this the day that Tab reaches. @property */
  current: boolean = false;

  #syncedDate: string | null = null;
  #syncedState = "";
  #buttonEl: HTMLButtonElement | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#buttonEl = null;
    this.#syncedDate = null;
    this.#syncedState = "";
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.sync();
  }

  /** The button that takes focus. */
  get button(): HTMLButtonElement | null {
    return (this.#buttonEl ??= this.querySelector<HTMLButtonElement>(
      ':scope > [data-fp-part="day"]',
    ));
  }

  /** Brings the day button up to date at once. */
  sync(): void {
    if (!this.isConnected) return;
    const state = `${this.date}\0${this.disabled ? 1 : 0}${this.today ? 1 : 0}${this.current ? 1 : 0}${this.selected ? 1 : 0}${this.outside ? 1 : 0}\0${this.range}`;
    if (state === this.#syncedState && this.#buttonEl?.parentElement === this) return;
    this.#syncedState = state;
    const button =
      this.#buttonEl?.parentElement === this
        ? this.#buttonEl
        : (this.#buttonEl = ensurePart(this, "button", "day"));
    if (button.type !== "button") button.type = "button";
    if (this.#syncedDate !== this.date) {
      this.#syncedDate = this.date;
      const date = parseDay(this.date);
      setText(button, date ? String(date.getUTCDate()) : "");
      setAttr(button, "aria-label", date ? longDay(date) : null);
    }
    setAttr(button, "aria-disabled", this.disabled ? "true" : null);
    setAttr(button, "aria-current", this.today ? "date" : null);
    const nextTab = this.current ? 0 : -1;
    if (button.tabIndex !== nextTab) button.tabIndex = nextTab;
    this.toggleAttribute("data-selected", Boolean(this.selected));
    this.toggleAttribute("data-today", Boolean(this.today));
    this.toggleAttribute("data-outside", Boolean(this.outside));
    this.toggleAttribute("data-off", Boolean(this.disabled));
    setAttr(this, "data-range", this.range || null);
  }

  #onClick = (): void => {
    if (!this.disabled) emit(this, "calendar-day-select", { detail: { date: this.date } });
  };
}

FpCalendarDay.define();

/**
 * A month grid that picks one day or a range. Weeks start on Monday.
 *
 * Arrow keys move by day and week, Page Up and Page Down by month, with Shift by
 * year, and Home and End jump to the ends of the week. Enter or Space picks.
 *
 * Anatomy from `04.02 Calendar` in `design/fluid-plasma.figcraft`.
 *
 * @event change - Fired when a day or a whole range is picked. `detail.value`.
 */
class FpCalendar extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-calendar";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "mode",
    { name: "value", reflect: false },
    "month",
    "min",
    "max",
    "today",
    "disabled",
  ];

  /** Picks one day or a span of days. @property */
  mode: FpCalendarMode = "single";
  /** `YYYY-MM-DD`, or `start/end` in range mode. @property */
  value: string = "";
  /** Month on show as `YYYY-MM`. Defaults to the picked day, then today. @property */
  month: string = "";
  /** Earliest day that can be picked. @property */
  min: string = "";
  /** Latest day that can be picked. @property */
  max: string = "";
  /** Overrides which day is marked as today. @property */
  today: string = "";
  /** Prevents picking any day. @property */
  disabled: boolean = false;

  #id = `fp-calendar-${++calendarIds}`;
  #focus = "";
  #pending = "";
  #preview = "";
  #seen: string | null = null;
  #days: FpCalendarDay[] = [];
  #weeks: HTMLElement[] = [];

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("calendar-day-select", this.#onSelect);
    this.addEventListener("pointerover", this.#onPointerOver);
    this.addEventListener("focusin", this.#onPointerOver);
    this.sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("calendar-day-select", this.#onSelect);
    this.removeEventListener("pointerover", this.#onPointerOver);
    this.removeEventListener("focusin", this.#onPointerOver);
    this.#pending = "";
    this.#preview = "";
    this.#days = [];
    this.#weeks = [];
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.sync();
  }

  /** The day button that keyboard focus belongs on. */
  get focusTarget(): HTMLButtonElement | null {
    return this.querySelector<HTMLButtonElement>('[data-fp-part="day"][tabindex="0"]');
  }

  /** Forgets a half-picked range and shows the picked month again. */
  reset(): void {
    this.#pending = "";
    this.#preview = "";
    this.#focus = "";
    this.month = "";
    this.#seen = null;
    this.sync();
  }

  get #today(): string {
    return parseDay(this.today) ? this.today : todayKey();
  }

  get #picked(): [string, string] | null {
    if (this.#pending) {
      const end = this.#preview || this.#pending;
      return end < this.#pending ? [end, this.#pending] : [this.#pending, end];
    }
    if (this.mode === "range") return parseRange(this.value);
    return parseDay(this.value) ? [this.value, this.value] : null;
  }

  #shownMonth(): Date {
    const found = parseDay(`${this.month}-01`);
    if (found) return found;
    const anchor = parseDay(this.#focus) ?? parseDay(this.#today)!;
    return utcDay(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1);
  }

  #outOfReach(key: string): boolean {
    return (
      this.disabled || (this.min !== "" && key < this.min) || (this.max !== "" && key > this.max)
    );
  }

  /** Redraws the month at once. */
  sync(): void {
    if (!this.isConnected) return;
    if (this.#seen !== this.value) {
      this.#seen = this.value;
      this.#pending = "";
      this.#preview = "";
      const start = this.value.split("/")[0];
      if (parseDay(start)) {
        this.#focus = start;
        this.month = start.slice(0, 7);
      }
    }
    const today = this.#today;
    const first = this.#shownMonth();
    const month = first.getUTCMonth();
    const firstKey = dayKey(first);
    const shownMonth = firstKey.slice(0, 7);
    if (this.#focus.slice(0, 7) !== shownMonth) {
      this.#focus = today.slice(0, 7) === shownMonth ? today : firstKey;
    }

    const head = ensurePart(this, "div", "head");
    const previous = this.#arrow(head, "previous", "Previous month", "caret-left");
    const title = ensurePart(head, "span", "title");
    title.id = `${this.#id}-title`;
    setAttr(title, "aria-live", "polite");
    setText(title, `${MONTH_NAMES[month]} ${first.getUTCFullYear()}`);
    const next = this.#arrow(head, "next", "Next month", "caret-right");
    previous.disabled = this.disabled;
    next.disabled = this.disabled;

    const grid = ensurePart(this, "div", "grid");
    setAttr(grid, "role", "grid");
    setAttr(grid, "aria-labelledby", title.id);
    setAttr(grid, "aria-multiselectable", this.mode === "range" ? "true" : null);
    if (!grid.childElementCount) {
      this.#days = [];
      this.#weeks = [];
      this.#build(grid);
    } else if (!this.#days.length) {
      this.#days = [...grid.querySelectorAll<FpCalendarDay>(FpCalendarDay.tagName)];
      this.#weeks = [...grid.querySelectorAll<HTMLElement>('[data-fp-part="week"]')];
    }

    const start = addDays(first, -mondayIndex(first));
    const picked = this.#picked;
    const weeks = Math.ceil(
      (mondayIndex(first) + addDays(addMonths(first, 1), -1).getUTCDate()) / 7,
    );
    for (let index = 0; index < this.#days.length; index++) {
      const day = this.#days[index]!;
      const date = addDays(start, index);
      const key = dayKey(date);
      const inside = picked !== null && key >= picked[0] && key <= picked[1];
      const edge = picked !== null && (key === picked[0] || key === picked[1]);
      let range: FpCalendarRange = "";
      if (inside && picked[0] !== picked[1]) {
        range = key === picked[0] ? "start" : key === picked[1] ? "end" : "middle";
      }
      const isToday = key === today;
      const isOutside = date.getUTCMonth() !== month;
      const isDisabled = this.#outOfReach(key);
      const isCurrent = key === this.#focus;
      let dirty = !day.button;
      if (day.date !== key) {
        day.date = key;
        dirty = true;
      }
      if (day.range !== range) {
        day.range = range;
        dirty = true;
      }
      if (day.selected !== edge) {
        day.selected = edge;
        dirty = true;
      }
      if (day.today !== isToday) {
        day.today = isToday;
        dirty = true;
      }
      if (day.outside !== isOutside) {
        day.outside = isOutside;
        dirty = true;
      }
      if (day.disabled !== isDisabled) {
        day.disabled = isDisabled;
        dirty = true;
      }
      if (day.current !== isCurrent) {
        day.current = isCurrent;
        dirty = true;
      }
      setAttr(day, "role", "gridcell");
      setAttr(day, "aria-selected", String(inside));
      if (dirty) day.sync();
    }
    for (let index = 0; index < this.#weeks.length; index++) {
      const row = this.#weeks[index]!;
      const hide = index >= weeks;
      if (row.hidden !== hide) row.hidden = hide;
    }
  }

  #build(grid: HTMLElement): void {
    const names = document.createElement("div");
    names.setAttribute("data-fp-part", "weekdays");
    names.setAttribute("role", "row");
    for (const name of WEEKDAYS) {
      const cell = document.createElement("span");
      cell.setAttribute("role", "columnheader");
      cell.setAttribute("aria-label", name);
      cell.textContent = name.slice(0, 2);
      names.append(cell);
    }
    grid.append(names);
    for (let week = 0; week < WEEKS; week++) {
      const row = document.createElement("div");
      row.setAttribute("data-fp-part", "week");
      row.setAttribute("role", "row");
      for (let day = 0; day < WEEKDAYS.length; day++) {
        const cell = document.createElement(FpCalendarDay.tagName) as FpCalendarDay;
        this.#days.push(cell);
        row.append(cell);
      }
      this.#weeks.push(row);
      grid.append(row);
    }
  }

  #arrow(head: HTMLElement, part: string, label: string, icon: string): HTMLButtonElement {
    const button = ensurePart(head, "button", part);
    button.type = "button";
    setAttr(button, "aria-label", label);
    ensureGlyph(button, "glyph", icon);
    return button;
  }

  #show(date: Date): void {
    this.#focus = dayKey(date);
    this.month = this.#focus.slice(0, 7);
    this.sync();
  }

  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest<HTMLElement>(
      '[data-fp-part="previous"], [data-fp-part="next"]',
    );
    if (!button) return;
    const step = button.dataset.fpPart === "next" ? 1 : -1;
    this.#show(addMonths(parseDay(this.#focus)!, step));
  };

  #onSelect = (event: Event): void => {
    event.stopPropagation();
    const key = (event as CustomEvent<{ date: string }>).detail.date;
    this.#focus = key;
    this.month = key.slice(0, 7);
    if (this.mode !== "range") {
      this.#commit(key);
    } else if (!this.#pending) {
      this.#pending = key;
      this.#preview = key;
      this.sync();
    } else {
      const [start, end] = [this.#pending, key].sort();
      this.#pending = "";
      this.#preview = "";
      this.#commit(`${start}/${end}`);
    }
  };

  #commit(value: string): void {
    const changed = value !== this.value;
    this.value = value;
    this.#seen = value;
    this.sync();
    if (changed || this.mode === "single") emit(this, "change", { detail: { value } });
  }

  #onPointerOver = (event: Event): void => {
    if (!this.#pending) return;
    const day = (event.target as Element).closest<FpCalendarDay>(FpCalendarDay.tagName);
    if (!day || day.disabled || day.date === this.#preview) return;
    this.#preview = day.date;
    this.sync();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (!(event.target as Element).matches('[data-fp-part="day"]')) return;
    const date = parseDay(this.#focus)!;
    const byMonth = event.shiftKey ? 12 : 1;
    let next: Date;
    switch (event.key) {
      case "ArrowLeft":
        next = addDays(date, -1);
        break;
      case "ArrowRight":
        next = addDays(date, 1);
        break;
      case "ArrowUp":
        next = addDays(date, -7);
        break;
      case "ArrowDown":
        next = addDays(date, 7);
        break;
      case "Home":
        next = addDays(date, -mondayIndex(date));
        break;
      case "End":
        next = addDays(date, 6 - mondayIndex(date));
        break;
      case "PageUp":
        next = addMonths(date, -byMonth);
        break;
      case "PageDown":
        next = addMonths(date, byMonth);
        break;
      default:
        return;
    }
    event.preventDefault();
    this.#show(next);
    if (this.#pending) this.#preview = this.#focus;
    this.sync();
    this.focusTarget?.focus();
  };
}

FpCalendar.define();

/**
 * Registers `<fp-date-picker>` and exports the corresponding element class.
 *
 * @module
 */

FpIcon.provide([iconCalendarBlank]);

/**
 * A field that opens a calendar, for one day or a range. The calendar pours from
 * the field as a liquid drop.
 *
 * Enter, Space or Arrow Down opens it and focuses the picked day. Escape closes
 * it and returns to the field.
 *
 * Anatomy from `04.03 Date picker` in `design/fluid-plasma.figcraft`.
 *
 * @event change - Fired when the picked value changes. `detail.value`.
 * @event date-picker-toggle - Fired when the calendar opens or closes. `detail.open`.
 */
class FpDatePicker extends FpFieldBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-date-picker";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "placeholder",
    "mode",
    "month",
    "min",
    "max",
    "today",
    "disabled",
    "required",
    "optional",
    "open",
  ];

  /** Picks one day or a span of days. @property */
  mode: FpCalendarMode = "single";
  /** Text shown while nothing is picked. @property */
  placeholder: string = "";
  /** Month the calendar opens on, as `YYYY-MM`. @property */
  month: string = "";
  /** Earliest day that can be picked. @property */
  min: string = "";
  /** Latest day that can be picked. @property */
  max: string = "";
  /** Overrides which day is marked as today. @property */
  today: string = "";
  /** Whether the calendar shows. @property */
  open: boolean = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("change", this.#onPick, true);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("change", this.#onPick, true);
    this.open = false;
  }

  /** Opens the calendar and moves focus into it. */
  show(): void {
    if (this.off || this.open) return;
    this.open = true;
    this.#calendar()?.reset();
    this.sync();
    this.focusWhenShown(this.#calendar()?.focusTarget);
    this.announce("date-picker-toggle", { open: true });
  }

  /** Closes the calendar, returning focus to the field when asked. */
  hide(returnFocus: boolean = false): void {
    if (!this.open) return;
    this.open = false;
    this.sync();
    if (returnFocus) this.#field()?.focus();
    this.announce("date-picker-toggle", { open: false });
  }

  /** Closes any active popup for this field. */
  protected override dismiss(): void {
    this.hide();
  }

  /** Restores the field’s initial state. */
  protected override restore(): void {
    this.hide();
  }

  #field(): HTMLButtonElement | null {
    return this.querySelector<HTMLButtonElement>(':scope > [data-fp-part="field"]');
  }

  #calendar(): FpCalendar | null {
    return this.querySelector<FpCalendar>(FpCalendar.tagName);
  }

  #text(): string {
    if (this.mode === "range") {
      const range = parseRange(this.value);
      return range ? formatRange(parseDay(range[0])!, parseDay(range[1])!) : "";
    }
    const day = parseDay(this.value);
    return day ? shortDay(day) : "";
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    const id = `${this.uid}-control`;
    const label = this.syncLabel(id);
    const field = ensurePart(this, "button", "field");
    field.type = "button";
    field.id = id;
    field.disabled = this.off;
    const value = ensurePart(field, "span", "value");
    value.id = `${this.uid}-value`;
    const text = this.#text();
    const fallback = this.mode === "range" ? "Pick dates" : "Pick a date";
    setText(value, text || this.placeholder || fallback);
    value.toggleAttribute("data-empty", !text);
    ensureGlyph(field, "glyph", "calendar-blank");

    const { panel } = this.ensureLayer();
    setAttr(panel, "role", "dialog");
    setAttr(panel, "aria-label", this.label || this.getAttribute("aria-label") || "Calendar");
    panel.id = `${this.uid}-panel`;
    if (this.open) {
      let calendar = panel.querySelector<FpCalendar>(':scope > [data-fp-part="calendar"]');
      const fresh = !calendar;
      if (!calendar) {
        calendar = document.createElement(FpCalendar.tagName) as FpCalendar;
        calendar.setAttribute("data-fp-part", "calendar");
      }
      calendar.mode = this.mode;
      calendar.min = this.min;
      calendar.max = this.max;
      calendar.today = this.today;
      calendar.value = this.value;
      if (this.month && !this.value) calendar.month = this.month;
      if (fresh) panel.append(calendar);
      calendar.sync();
    }

    const describedBy = this.syncMessage();
    setAttr(field, "aria-haspopup", "dialog");
    setAttr(field, "aria-controls", panel.id);
    setAttr(field, "aria-expanded", String(this.open));
    setAttr(field, "aria-describedby", describedBy);
    const named = label ? label.id : null;
    setAttr(field, "aria-labelledby", named ? `${named} ${value.id}` : null);
    const own = this.getAttribute("aria-label");
    setAttr(field, "aria-label", named || !own ? null : `${own}, ${value.textContent}`);

    this.setState(this.open ? "open" : "closed");
    this.pour(this.open, field, 24);
    this.submit({
      value: this.value || null,
      anchor: field,
      missing: this.value ? "" : "Pick a date",
      invalid: this.#outOfBounds() ? "Pick a date in range" : "",
    });
  }

  #outOfBounds(): boolean {
    return this.value
      .split("/")
      .filter(Boolean)
      .some((day) => (this.min !== "" && day < this.min) || (this.max !== "" && day > this.max));
  }

  #onClick = (event: Event): void => {
    const field = this.#field();
    if (!field?.contains(event.target as Node)) return;
    if (this.open) this.hide();
    else this.show();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && this.open) {
      event.preventDefault();
      event.stopPropagation();
      this.hide(true);
    } else if (event.key === "ArrowDown" && event.target === this.#field()) {
      event.preventDefault();
      this.show();
    }
  };

  #onPick = (event: Event): void => {
    const calendar = this.#calendar();
    if (!calendar || event.target !== calendar) return;
    event.stopPropagation();
    const value = (event as CustomEvent<{ value: string }>).detail.value;
    const changed = value !== this.value;
    this.value = value;
    this.hide(true);
    this.sync();
    if (changed) this.announce("change", { value });
  };
}

FpDatePicker.define();

const iconClock: FpIconData = {
  name: "clock",
  paths: {
    regular: [
      {
        d: "M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm64-88a8,8,0,0,1-8,8H128a8,8,0,0,1-8-8V72a8,8,0,0,1,16,0v48h48A8,8,0,0,1,192,128Z",
      },
    ],
  },
};

const iconX: FpIconData = {
  name: "x",
  paths: {
    regular: [
      {
        d: "M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z",
      },
    ],
  },
};

/**
 * Registers `<fp-time-input>` and exports the corresponding element class.
 *
 * @module
 */

FpIcon.provide([iconClock, iconX]);

const TIME_PATTERN = /^(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?(?:m\.?)?$/i;
const DAY_MINUTES = 24 * 60;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function toKey(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Reads typed time as `HH:MM`, or nothing when it is not a time of day. */
function parseTime(text: string, hour12: boolean = false): string {
  const found = TIME_PATTERN.exec(text.trim());
  if (!found) return "";
  let hours = Number(found[1]);
  const minutes = Number(found[2] ?? 0);
  const half = found[3]?.toLowerCase();
  if (half) {
    if (!hour12 || hours < 1 || hours > 12) return "";
    hours = (hours % 12) + (half === "p" ? 12 : 0);
  }
  return hours > 23 || minutes > 59 ? "" : toKey(hours * 60 + minutes);
}

/** Formats a time for display using a 12-hour or 24-hour clock. */
function formatTime(value: string, hour12: boolean = false): string {
  if (!value || !hour12) return value;
  const [hours, minutes] = value.split(":").map(Number);
  return `${hours % 12 || 12}:${pad(minutes)} ${hours < 12 ? "AM" : "PM"}`;
}

/**
 * A time field with a list of times that pours from it.
 *
 * Type a time, or use Arrow Up and Arrow Down to step the hour or the minute
 * under the caret. Alt with Arrow Down, or a click, opens the list; the arrows
 * then move through it, Enter picks and Escape closes. The value is always
 * `HH:MM` on a 24 hour clock.
 *
 * Anatomy from `04.04 Time input` in `design/fluid-plasma.figcraft`.
 *
 * @event input - Fired as the reader types. `detail.value`.
 * @event change - Fired when the time changes. `detail.value`.
 */
class FpTimeInput extends FpFieldBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-time-input";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "placeholder",
    "hour12",
    "step",
    "min",
    "max",
    "disabled",
    "required",
    "optional",
    "open",
  ];

  /** Text shown while empty. @property */
  placeholder: string = "";
  /** Shows and reads times on a 12 hour clock. @property */
  hour12: boolean = false;
  /** Minutes between the listed times. @property */
  step: number = 30;
  /** Earliest accepted time, as `HH:MM`. @property */
  min: string = "";
  /** Latest accepted time, as `HH:MM`. @property */
  max: string = "";
  /** Whether the list shows. @property */
  open: boolean = false;

  #shown: string | null = null;
  #active = 0;
  #lastActive = -1;
  #committed = "";

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("input", this.#onInput, true);
    this.addEventListener("change", this.#onNativeChange, true);
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.addEventListener("focusin", this.#onFocusIn);
    this.#committed = this.value;
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("input", this.#onInput, true);
    this.removeEventListener("change", this.#onNativeChange, true);
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.removeEventListener("focusin", this.#onFocusIn);
    this.open = false;
  }

  /** Opens the list of times. */
  show(): void {
    if (this.off || this.open) return;
    this.open = true;
    const times = this.#times();
    const at = times.findIndex((time) => time >= this.value);
    this.#active = Math.max(0, at);
    this.sync();
  }

  /** Closes the list. */
  hide(): void {
    if (!this.open) return;
    this.open = false;
    this.sync();
  }

  /** Closes any active popup for this field. */
  protected override dismiss(): void {
    this.hide();
  }

  /** Restores the field’s initial state. */
  protected override restore(): void {
    this.#shown = null;
    this.#committed = this.value;
    const input = this.#input();
    if (input) input.value = "";
    this.hide();
  }

  #input(): HTMLInputElement | null {
    return this.querySelector<HTMLInputElement>('[data-fp-part="input"]');
  }

  #times(): string[] {
    const step = Math.max(1, Math.floor(Number(this.step)) || 30);
    const times: string[] = [];
    for (let minutes = 0; minutes < DAY_MINUTES; minutes += step) {
      const time = toKey(minutes);
      if (!this.#outOfBounds(time)) times.push(time);
    }
    return times;
  }

  #outOfBounds(time: string): boolean {
    return (this.min !== "" && time < this.min) || (this.max !== "" && time > this.max);
  }

  #problem(input: HTMLInputElement): string {
    const typed = input.value.trim();
    if (typed && !parseTime(typed, this.hour12)) {
      return this.hour12 ? "Use a time like 2:30 PM" : "Use 24 hour time";
    }
    return this.value && this.#outOfBounds(this.value) ? "Pick a time in range" : "";
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    const id = `${this.uid}-control`;
    this.syncLabel(id);
    const field = ensurePart(this, "div", "field");
    ensureGlyph(field, "lead", "clock");
    const input = ensurePart(field, "input", "input");
    input.id = id;
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.disabled = this.off;
    input.placeholder = this.placeholder || (this.hour12 ? "hh:mm AM" : "hh:mm");

    const shown = `${this.value}|${this.hour12}`;
    if (this.#shown !== shown) {
      this.#shown = shown;
      if (this.value || parseTime(input.value, this.hour12)) {
        input.value = formatTime(this.value, this.hour12);
      }
    }

    if (input.value && !this.off) {
      const clear = ensurePart(field, "button", "clear");
      clear.type = "button";
      setAttr(clear, "aria-label", "Clear time");
      ensureGlyph(clear, "glyph", "x");
    } else {
      removePart(field, "clear");
    }

    const { panel } = this.ensureLayer();
    const list = ensurePart(panel, "div", "list");
    list.id = `${this.uid}-list`;
    setAttr(list, "role", "listbox");
    setAttr(list, "aria-label", "Times");
    const times = this.open ? this.#times() : [];
    if (this.open) {
      while (list.childElementCount > times.length) list.lastElementChild!.remove();
      this.#active = Math.min(Math.max(0, this.#active), Math.max(0, times.length - 1));
      times.forEach((time, index) => {
        let option = list.children[index] as HTMLElement | undefined;
        if (!option) {
          option = document.createElement("div");
          option.setAttribute("data-fp-part", "option");
          option.setAttribute("role", "option");
          list.append(option);
        }
        option.id = `${list.id}-${index}`;
        option.dataset.value = time;
        setText(option, formatTime(time, this.hour12));
        setAttr(option, "aria-selected", String(time === this.value));
        option.toggleAttribute("data-active", index === this.#active);
      });
    }

    const describedBy = this.syncMessage();
    const problem = this.#problem(input);
    setAttr(input, "role", "combobox");
    setAttr(input, "aria-autocomplete", "none");
    setAttr(input, "aria-controls", list.id);
    setAttr(input, "aria-expanded", String(this.open));
    setAttr(input, "aria-describedby", describedBy);
    setAttr(input, "aria-invalid", this.error || problem ? "true" : null);
    setAttr(input, "aria-required", this.required ? "true" : null);
    setAttr(input, "aria-label", this.label ? null : this.getAttribute("aria-label"));
    setAttr(input, "aria-activedescendant", times.length ? `${list.id}-${this.#active}` : null);
    this.toggleAttribute("data-bad", Boolean(problem));

    this.setState(this.open ? "open" : "closed");
    this.pour(this.open, field, 22);
    if (this.open) {
      if (this.#lastActive !== this.#active) {
        this.#lastActive = this.#active;
        (list.children[this.#active] as HTMLElement | undefined)?.scrollIntoView({
          block: "nearest",
        });
      }
    } else {
      this.#lastActive = -1;
    }
    this.submit({
      value: this.value || null,
      anchor: input,
      missing: this.value ? "" : "Enter a time",
      invalid: problem,
    });
  }

  #commit(): void {
    if (this.value === this.#committed) return;
    this.#committed = this.value;
    this.announce("change", { value: this.value });
  }

  #pick(value: string): void {
    this.value = value;
    const input = this.#input();
    if (input) input.value = formatTime(value, this.hour12);
    this.sync();
    this.#commit();
  }

  #stepSegment(input: HTMLInputElement, by: number): void {
    const colon = input.value.indexOf(":");
    const hours = colon < 0 || (input.selectionStart ?? 0) <= colon;
    const [hour, minute] = (parseTime(input.value, this.hour12) || "00:00").split(":").map(Number);
    const next = hours
      ? ((hour + by + 24) % 24) * 60 + minute
      : hour * 60 + ((minute + by + 60) % 60);
    this.#pick(toKey(next));
    const at = input.value.indexOf(":");
    if (hours) input.setSelectionRange(0, at);
    else input.setSelectionRange(at + 1, at + 3);
  }

  #onInput = (event: Event): void => {
    const input = this.#input();
    if (!input || event.target !== input) return;
    event.stopPropagation();
    this.value = parseTime(input.value, this.hour12);
    this.#shown = `${this.value}|${this.hour12}`;
    this.sync();
    this.announce("input", { value: this.value });
  };

  #onNativeChange = (event: Event): void => {
    const input = this.#input();
    if (!input || event.target !== input) return;
    event.stopPropagation();
    if (this.value) input.value = formatTime(this.value, this.hour12);
    this.sync();
    this.#commit();
  };

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-fp-part="clear"]')) {
      const input = this.#input()!;
      input.value = "";
      this.value = "";
      this.hide();
      this.sync();
      this.#commit();
      input.focus();
      return;
    }
    const option = target.closest<HTMLElement>('[data-fp-part="option"]');
    if (option) {
      this.#pick(option.dataset.value!);
      this.hide();
      return;
    }
    if (target.closest('[data-fp-part="field"]') && !this.off) {
      this.#input()?.focus();
      this.show();
    }
  };

  #onFocusIn = (event: FocusEvent): void => {
    if (!this.contains(event.relatedTarget as Node | null)) this.#committed = this.value;
  };

  #onPointerDown = (event: Event): void => {
    if ((event.target as Element).closest('[data-fp-part="layer"]')) event.preventDefault();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const input = this.#input();
    if (!input || event.target !== input || this.off) return;
    const arrow = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (arrow && event.altKey) {
      event.preventDefault();
      if (arrow > 0) this.show();
      else this.hide();
    } else if (arrow && this.open) {
      event.preventDefault();
      const count = this.#times().length;
      this.#active = (this.#active + arrow + count) % Math.max(1, count);
      this.sync();
    } else if (arrow) {
      event.preventDefault();
      this.#stepSegment(input, -arrow);
    } else if (event.key === "Enter" && this.open) {
      event.preventDefault();
      const time = this.#times()[this.#active];
      if (time) this.#pick(time);
      this.hide();
    } else if (event.key === "Escape" && this.open) {
      event.preventDefault();
      event.stopPropagation();
      this.hide();
    } else if (event.key === "Tab") {
      this.hide();
    }
  };
}

FpTimeInput.define();

/**
 * Registers `<fp-date-time-input>` and exports the corresponding element class.
 *
 * @module
 */

/**
 * A day and a time picked together. The value is `YYYY-MM-DDTHH:MM` once both
 * are set.
 *
 * Anatomy from `04.05 Date time input` in `design/fluid-plasma.figcraft`.
 *
 * @event change - Fired when the day or the time changes. `detail.value`.
 */
export class FpDateTimeInput extends FpFieldBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-date-time-input";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "name",
    { name: "value", reflect: false },
    "label",
    "help",
    "error",
    "hour12",
    "step",
    "min",
    "max",
    "today",
    "disabled",
    "required",
    "optional",
  ];

  /** Shows and reads times on a 12 hour clock. @property */
  hour12: boolean = false;
  /** Minutes between the listed times. @property */
  step: number = 30;
  /** Earliest accepted moment, as `YYYY-MM-DDTHH:MM`. @property */
  min: string = "";
  /** Latest accepted moment, as `YYYY-MM-DDTHH:MM`. @property */
  max: string = "";
  /** Overrides which day is marked as today. @property */
  today: string = "";

  #date = "";
  #time = "";
  #seen: string | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("change", this.#onPart, true);
    this.addEventListener("input", this.#onPart, true);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("change", this.#onPart, true);
    this.removeEventListener("input", this.#onPart, true);
  }

  /** Restores the field’s initial state. */
  protected override restore(): void {
    this.#seen = null;
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    if (this.#seen !== this.value) {
      this.#seen = this.value;
      const [date = "", time = ""] = this.value.split("T");
      this.#date = parseDay(date) ? date : "";
      this.#time = parseTime(time.slice(0, 5));
    }
    const label = this.syncLabel(null);
    const group = ensurePart(this, "div", "parts");
    setAttr(group, "role", "group");
    setAttr(group, "aria-labelledby", label?.id ?? null);
    setAttr(group, "aria-label", label ? null : this.getAttribute("aria-label"));

    const picker = ensurePart(
      group,
      FpDatePicker.tagName as "div",
      "date",
    ) as HTMLElement as FpDatePicker;
    setAttr(picker, "aria-label", "Date");
    picker.value = this.#date;
    picker.min = this.min.split("T")[0];
    picker.max = this.max.split("T")[0];
    picker.today = this.today;
    picker.disabled = this.off;

    const time = ensurePart(
      group,
      FpTimeInput.tagName as "div",
      "time",
    ) as HTMLElement as FpTimeInput;
    setAttr(time, "aria-label", "Time");
    time.hour12 = this.hour12;
    time.step = this.step;
    time.value = this.#time;
    time.disabled = this.off;

    const describedBy = this.syncMessage();
    setAttr(group, "aria-describedby", describedBy);
    const out =
      this.value !== "" &&
      ((this.min !== "" && this.value < this.min) || (this.max !== "" && this.value > this.max));
    const partial = Boolean(this.#date) !== Boolean(this.#time);
    this.submit({
      value: this.value || null,
      anchor: picker.querySelector<HTMLElement>('[data-fp-part="field"]') ?? group,
      missing: this.value ? "" : "Pick a date and a time",
      invalid: partial ? "Pick a date and a time" : out ? "Pick a moment in range" : "",
    });
  }

  #onPart = (event: Event): void => {
    const picker = this.querySelector<FpDatePicker>(FpDatePicker.tagName);
    const time = this.querySelector<FpTimeInput>(FpTimeInput.tagName);
    if (!picker || !time || (event.target !== picker && event.target !== time)) return;
    event.stopPropagation();
    this.#date = picker.value;
    this.#time = time.value;
    const value = this.#date && this.#time ? `${this.#date}T${this.#time}` : "";
    const changed = value !== this.value;
    this.value = value;
    this.#seen = value;
    this.sync();
    if (changed) this.announce("change", { value });
  };
}

FpDateTimeInput.define();
