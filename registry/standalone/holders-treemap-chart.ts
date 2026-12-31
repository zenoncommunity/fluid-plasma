import { Elena } from "@elenajs/core";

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
 * Registers `<fp-holders-treemap-chart>` and exports the corresponding element class.
 *
 * @module
 */

/** Address and token balance represented by one treemap cell. */
export interface FpHolder {
  /** Zenon address of the holder. */
  address: string;
  /** Token balance in base units. */
  balance: string;
}

/** A group of individual holders or an aggregate balance and count. */
export type FpHolderGroup = {
  /** Stable identifier for this entry. */
  key: string;
  /** Name identifying this entry. */
  name: string;
} & (
  | {
      /** Individual holders in this group. */
      holders: FpHolder[];
    }
  | {
      /** Token balance in base units. */
      balance: string;
      /** Number of items represented by this entry. */
      count: number;
    }
);

interface HoldersCell {
  key: string;
  address: string | null;
  balance: string;
  text: string;
  title: string;
}

const HOLDERS_COUNT_FORMAT = new Intl.NumberFormat("en-US");
const HOLDERS_CHAR_WIDTH = 6.7;
const HOLDERS_LABEL_PAD = 12;
const HOLDERS_LABEL_HEIGHT = 22;
const HOLDERS_BUBBLE_GAP = 8;
const HOLDERS_STACKED_REM = 22;

let holdersSerial = 0;

function holdersGroupBalance(group: FpHolderGroup): string {
  return "holders" in group ? sumRaw(group.holders.map((holder) => holder.balance)) : group.balance;
}

function holdersCellsOf(group: FpHolderGroup, total: string, foldAfter: number): HoldersCell[] {
  const share = (balance: string): string => formatPercent(shareOf(balance, total));
  if (!("holders" in group)) {
    return [
      {
        key: group.key,
        address: null,
        balance: group.balance,
        text: `${HOLDERS_COUNT_FORMAT.format(group.count)} holders`,
        title: `${group.name}, ${HOLDERS_COUNT_FORMAT.format(group.count)} holders`,
      },
    ];
  }
  const sorted = [...group.holders].sort((a, b) =>
    BigInt(b.balance) > BigInt(a.balance) ? 1 : -1,
  );
  const folded = foldAfter > 0 && sorted.length > foldAfter + 1 ? sorted.slice(foldAfter) : [];
  const cells = sorted.slice(0, sorted.length - folded.length).map((holder): HoldersCell => ({
    key: holder.address,
    address: holder.address,
    balance: holder.balance,
    text: share(holder.balance),
    title: holder.address,
  }));
  if (folded.length) {
    cells.push({
      key: `${group.key}-more`,
      address: null,
      balance: sumRaw(folded.map((holder) => holder.balance)),
      text: `${folded.length} more`,
      title: `${folded.length} more in ${group.name}`,
    });
  }
  return cells;
}

/**
 * Three-column squarified token holder treemap grouped by rank, with clickable
 * holder links, roving tabindex inside each group, hover/focus tooltip and
 * stacked narrow-screen layout.
 *
 * @event chart-hover - Fired when a holder cell is hovered or focused. `detail.key` is the cell key or null.
 * @event chart-select - Fired when a holder link is activated. `detail.key` is the account address.
 */
export class FpHoldersTreemapChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-holders-treemap-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "symbol",
    "decimals",
    "fold",
    "gap",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Accessible name of the figure; defaults to `Who holds <symbol>`. @property */
  label: string = "";
  /** Token ticker shown with amounts. @property */
  symbol: string = "ZNN";
  /** Number of decimal places in raw balance strings. @property */
  decimals: number = 8;
  /** Number of individual holders kept per group before folding remaining holders; zero shows all. @property */
  fold: number = 0;
  /** Space in pixels between cells. @property */
  gap: number = 2;
  /** Treemap height in pixels on wide viewports. @property */
  height: number = 180;
  /** Enables pointer and keyboard tooltips and selection. @property */
  interactive: boolean = true;
  /** Shows the loading message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when total balance is zero. @property */
  empty: string = "No data yet";
  /** Ranked holder groups, as an array or JSON attribute. @property */
  data: FpHolderGroup[] = [];

  /** Builds the link `href` for an individual holder address. */
  accountHref: (address: string) => string = (address) => `#account-${address}`;
  /** Custom formatter for base-unit integer strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #id = `fp-hm-${++holdersSerial}`;
  #abort: AbortController | null = null;
  #resize: ResizeObserver | null = null;
  #frame = 0;
  #map: HTMLElement | null = null;
  #summary: HTMLElement | null = null;
  #bubble: HTMLElement | null = null;
  #total = "0";
  #cells = new Map<string, HoldersCell>();
  #nodes = new Map<string, HTMLElement>();
  #bodies: { element: HTMLElement; cells: HoldersCell[] }[] = [];
  #active: HTMLElement | null = null;
  #armed: HTMLElement | null = null;
  #pointer = "";

  /** Key of the hovered or focused cell, or null. */
  get activeKey(): string | null {
    return this.#active?.dataset.key ?? null;
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#init();
    this.#render();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#dispose();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.isConnected) return;
    if (!this.#map) this.#init();
    this.#render();
  }

  #groups(): FpHolderGroup[] {
    return Array.isArray(this.data) ? this.data : [];
  }

  #amount(balance: string): string {
    const decimals = Number.isFinite(Number(this.decimals)) ? Number(this.decimals) : 8;
    return `${this.formatValue(balance, decimals)} ${this.symbol}`;
  }

  #tooltipFor(cell: HoldersCell): FpChartTooltip {
    const tip: FpChartTooltip = {
      title: cell.title,
      rows: [
        { text: this.#amount(cell.balance) },
        { text: `${formatPercent(shareOf(cell.balance, this.#total))} of supply` },
      ],
    };
    return this.tooltip?.(cell.key, tip) ?? tip;
  }

  #hide(): void {
    this.#bubble?.remove();
    this.#map?.removeAttribute("data-reading");
    if (!this.#active) return;
    this.#active.removeAttribute("data-active");
    this.#active = null;
    emit(this, "chart-hover", { detail: { key: null } });
  }

  #place(node: HTMLElement): void {
    if (!this.#map || !this.#bubble) return;
    const outer = this.#map.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const width = this.#bubble.offsetWidth;
    const height = this.#bubble.offsetHeight;
    const centre = box.left - outer.left + (box.width - width) / 2;
    const above = box.top - outer.top - height - HOLDERS_BUBBLE_GAP;
    const fits = box.top - height - HOLDERS_BUBBLE_GAP > 0;
    this.#bubble.style.insetInlineStart = `${Math.max(0, Math.min(outer.width - width, centre))}px`;
    this.#bubble.style.insetBlockStart = `${fits ? above : box.bottom - outer.top + HOLDERS_BUBBLE_GAP}px`;
  }

  #show(node: HTMLElement): void {
    if (!this.#map || !this.#bubble) return;
    const cell = this.#cells.get(node.dataset.key ?? "");
    if (!cell) return;
    const changed = this.#active !== node;
    this.#active?.removeAttribute("data-active");
    this.#active = node;
    node.setAttribute("data-active", "");
    this.#map.setAttribute("data-reading", "");
    const tip = this.#tooltipFor(cell);
    this.#bubble.replaceChildren();
    chartHtml("span", "ct-moment", this.#bubble, tip.title);
    for (const row of tip.rows) chartHtml("span", "ct-value", this.#bubble, row.text);
    this.#map.append(this.#bubble);
    this.#place(node);
    if (changed) emit(this, "chart-hover", { detail: { key: cell.key } });
  }

  #cellNode(cell: HoldersCell): HTMLElement {
    const tag = cell.address === null ? "div" : "a";
    let node = this.#nodes.get(cell.key);
    if (!node || node.localName !== tag) {
      node = chartHtml(tag, "hm-cell");
      node.dataset.key = cell.key;
      node.tabIndex = -1;
      chartHtml("span", "hm-label", node).setAttribute("aria-hidden", "true");
    }
    if (cell.address === null) node.setAttribute("role", "img");
    else {
      node.setAttribute("href", this.accountHref(cell.address));
      node.dataset.address = cell.address;
    }
    const tip = this.#tooltipFor(cell);
    node.setAttribute("aria-label", [tip.title, ...tip.rows.map((row) => row.text)].join(", "));
    return node;
  }

  #layout = (): void => {
    const gap = Number.isFinite(Number(this.gap)) ? Number(this.gap) : 2;
    for (const body of this.#bodies) {
      const width = body.element.clientWidth;
      const height = body.element.clientHeight;
      if (!width || !height) continue;
      const boxes = squarify(
        body.cells.map((cell) => shareOf(cell.balance, this.#total) || 1e-6),
        { x: 0, y: 0, width: width + gap, height: height + gap },
      );
      body.cells.forEach((cell, i) => {
        const node = this.#nodes.get(cell.key)!;
        const box = boxes[i]!;
        const inner = {
          width: Math.max(1, box.width - gap),
          height: Math.max(1, box.height - gap),
        };
        Object.assign(node.style, {
          insetInlineStart: `${box.x}px`,
          insetBlockStart: `${box.y}px`,
          inlineSize: `${inner.width}px`,
          blockSize: `${inner.height}px`,
        });
        const text =
          cell.address === null &&
          inner.width < cell.text.length * HOLDERS_CHAR_WIDTH + HOLDERS_LABEL_PAD
            ? cell.text.split(" ")[0]!
            : cell.text;
        const fits =
          inner.width >= text.length * HOLDERS_CHAR_WIDTH + HOLDERS_LABEL_PAD &&
          inner.height >= HOLDERS_LABEL_HEIGHT;
        node.firstElementChild!.textContent = fits ? text : "";
      });
    }
    if (this.#active) this.#place(this.#active);
  };

  #init(): void {
    if (this.#map) return;
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    this.setAttribute("role", "figure");
    this.#map = chartHtml("div", "hm-map", this);
    this.#map.setAttribute("data-fp-part", "plot");
    this.#summary = chartHtml("p", "ct-summary", this);
    this.#summary.setAttribute("data-fp-part", "summary");
    this.#bubble = chartHtml("div", "ct-bubble hm-bubble");
    this.#bubble.setAttribute("data-fp-part", "bubble");
    this.#bubble.setAttribute("aria-hidden", "true");

    const cellFrom = (event: Event): HTMLElement | null =>
      this.interactive ? (event.target as Element).closest<HTMLElement>(".hm-cell") : null;

    this.#map.addEventListener(
      "pointerdown",
      (event) => {
        this.#pointer = event.pointerType;
      },
      { signal },
    );
    this.#map.addEventListener(
      "pointerover",
      (event) => {
        const node = cellFrom(event);
        if (node && event.pointerType !== "touch") this.#show(node);
      },
      { signal },
    );
    this.#map.addEventListener(
      "pointerleave",
      (event) => {
        if (event.pointerType === "touch") return;
        const focused = this.#map?.querySelector<HTMLElement>(".hm-cell:focus-visible");
        if (focused) this.#show(focused);
        else this.#hide();
      },
      { signal },
    );
    this.#map.addEventListener(
      "focusin",
      (event) => {
        const node = cellFrom(event);
        if (node) this.#show(node);
      },
      { signal },
    );
    this.#map.addEventListener(
      "focusout",
      (event) => {
        if (this.#map?.contains(event.relatedTarget as Node | null)) return;
        this.#armed = null;
        this.#hide();
      },
      { signal },
    );
    this.#map.addEventListener(
      "click",
      (event) => {
        const node = cellFrom(event);
        const touched = this.#pointer === "touch";
        this.#pointer = "";
        if (!node) return;
        if (touched && this.#armed !== node) {
          event.preventDefault();
          this.#armed = node;
          this.#show(node);
          return;
        }
        if (node.dataset.address) {
          emit(this, "chart-select", { detail: { key: node.dataset.address } });
        }
      },
      { signal },
    );
    this.#map.addEventListener(
      "keydown",
      (event) => {
        const node = cellFrom(event);
        if (!node) return;
        if (event.key === "Escape") {
          this.#hide();
          return;
        }
        const list = [...node.parentElement!.children] as HTMLElement[];
        const from = list.indexOf(node);
        const to = {
          ArrowLeft: from - 1,
          ArrowUp: from - 1,
          ArrowRight: from + 1,
          ArrowDown: from + 1,
          Home: 0,
          End: list.length - 1,
        }[event.key];
        if (to === undefined) return;
        event.preventDefault();
        const next = list[Math.max(0, Math.min(list.length - 1, to))]!;
        node.tabIndex = -1;
        next.tabIndex = 0;
        next.focus();
      },
      { signal },
    );

    this.#resize = new ResizeObserver(() => {
      cancelAnimationFrame(this.#frame);
      this.#frame = requestAnimationFrame(this.#layout);
    });
    this.#resize.observe(this.#map);
  }

  #render(): void {
    if (!this.#map || !this.#summary || !this.#bubble) return;
    const groups = this.#groups();
    const focused = this.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.key
      : undefined;
    const shown = this.#active?.dataset.key;
    this.#active = null;
    this.#armed = null;
    this.#bubble.remove();
    this.#map.removeAttribute("data-reading");
    this.#total = sumRaw(groups.map(holdersGroupBalance));
    const state = this.loading
      ? "loading"
      : this.error
        ? "error"
        : BigInt(this.#total) === 0n
          ? "empty"
          : "ready";
    this.setState(state);
    this.setAttribute("aria-label", this.label || `Who holds ${this.symbol}`);
    if (state === "loading") this.setAttribute("aria-busy", "true");
    else this.removeAttribute("aria-busy");
    this.#map.replaceChildren();
    this.#bodies = [];
    this.#cells = new Map();
    const next = new Map<string, HTMLElement>();
    const height = Number(this.height) || 180;

    if (state !== "ready") {
      const text =
        state === "loading"
          ? "Loading"
          : state === "error"
            ? this.error
            : this.empty || "No data yet";
      const notice = chartHtml("p", "hm-notice", this.#map, text);
      notice.setAttribute("data-fp-part", "notice");
      notice.setAttribute("role", state === "error" ? "alert" : "status");
      notice.style.blockSize = `${height}px`;
      this.#summary.textContent = "";
      this.#nodes = next;
      return;
    }

    const fold = Number.isFinite(Number(this.fold)) ? Number(this.fold) : 0;
    const spoken: string[] = [];
    const columns: string[] = [];
    groups.forEach((group, i) => {
      const balance = holdersGroupBalance(group);
      const share = shareOf(balance, this.#total);
      const list = holdersCellsOf(group, this.#total, fold);
      const section = chartHtml("div", "hm-group", this.#map!);
      section.setAttribute("role", "group");
      section.dataset.rank = String(i);
      const head = chartHtml("div", "hm-head", section);
      head.id = `${this.#id}-group-${group.key}`;
      section.setAttribute("aria-labelledby", head.id);
      chartHtml("span", "hm-name", head, group.name);
      const figures = chartHtml("span", "hm-figures", head);
      chartHtml("span", "", figures, this.#amount(balance));
      chartHtml("span", "", figures, formatPercent(share));
      const body = chartHtml("div", "hm-body", section);
      body.style.setProperty("--_stacked", `${Math.max(5, share * HOLDERS_STACKED_REM)}rem`);
      list.forEach((cell) => {
        this.#cells.set(cell.key, cell);
        const node = this.#cellNode(cell);
        next.set(cell.key, node);
        body.append(node);
        if (cell.address === null && "holders" in group) node.dataset.fold = "";
        else delete node.dataset.fold;
      });
      const entry = list.find((cell) => cell.key === focused) ?? list[0];
      for (const cell of list) next.get(cell.key)!.tabIndex = cell === entry ? 0 : -1;
      this.#bodies.push({ element: body, cells: list });
      columns.push(`minmax(7.5rem, ${Math.max(share, 0.001) * 100}fr)`);
      spoken.push(`${group.name} hold ${this.#amount(balance)}, ${formatPercent(share)}.`);
    });
    this.#nodes = next;
    this.#map.style.setProperty("--_columns", columns.join(" "));
    this.#map.style.setProperty("--_height", `${height}px`);
    this.#summary.textContent = spoken.join(" ");
    this.#layout();
    if (focused) this.#nodes.get(focused)?.focus();
    else if (shown && this.#nodes.has(shown)) this.#show(this.#nodes.get(shown)!);
  }

  #dispose(): void {
    this.#abort?.abort();
    this.#abort = null;
    this.#resize?.disconnect();
    this.#resize = null;
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#map = null;
    this.#summary = null;
    this.#bubble = null;
    this.#active = null;
    this.#armed = null;
    this.#cells.clear();
    this.#nodes.clear();
    this.#bodies = [];
    this.replaceChildren();
  }
}

FpHoldersTreemapChart.define();
