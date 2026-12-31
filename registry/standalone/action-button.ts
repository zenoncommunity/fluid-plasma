import { Elena, html } from "@elenajs/core";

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

const iconArrowUp: FpIconData = {
  name: "arrow-up",
  paths: {
    regular: [
      {
        d: "M205.66,117.66a8,8,0,0,1-11.32,0L136,59.31V216a8,8,0,0,1-16,0V59.31L61.66,117.66a8,8,0,0,1-11.32-11.32l72-72a8,8,0,0,1,11.32,0l72,72A8,8,0,0,1,205.66,117.66Z",
      },
    ],
  },
};

const iconWarning: FpIconData = {
  name: "warning",
  paths: {
    regular: [
      {
        d: "M236.8,188.09,149.35,36.22h0a24.76,24.76,0,0,0-42.7,0L19.2,188.09a23.51,23.51,0,0,0,0,23.72A24.35,24.35,0,0,0,40.55,224h174.9a24.35,24.35,0,0,0,21.33-12.19A23.51,23.51,0,0,0,236.8,188.09ZM222.93,203.8a8.5,8.5,0,0,1-7.48,4.2H40.55a8.5,8.5,0,0,1-7.48-4.2,7.59,7.59,0,0,1,0-7.72L120.52,44.21a8.75,8.75,0,0,1,15,0l87.45,151.87A7.59,7.59,0,0,1,222.93,203.8ZM120,144V104a8,8,0,0,1,16,0v40a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,180Z",
      },
    ],
  },
};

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

const EASE_KNOB = bezier(0, 0.51, 0.36, 1);
const EASE_LABEL = bezier(0, 0.48, 0.36, 1);
const EASE_ARROW = bezier(0.37, 0, 0.1, 1);

const BUTTON_FRAGMENT =
  GLSL_COMMON +
  `
uniform sampler2D uMask;
uniform vec4 uPill;
uniform vec4 uKnob;
uniform float uGrow;
void main() {
  vec2 p = point();
  vec4 c = vec4(0.);
  vec3 mask = texture(uMask, gl_FragCoord.xy / uSize * vec2(1., -1.) + vec2(0., 1.)).rgb;
  vec2 centre = vec2(220.5, 58.);
  vec2 q = centre + (p - centre) / uPill.x;

  float wavePill = wobble(q.x, 0., 441., uPill.y, uPill.z);
  float pill = capsule(q, 0., 441., 58., 58. + uGrow) - wavePill;
  over(c, uInk, cover(pill));

  float pillAbove = capsule(q - vec2(0., 1.8), 0., 441., 58., 58. + uGrow) - wavePill;
  float rim = cover(pill) * (1. - cover(pillAbove));
  over(c, uRim, rim * .85);

  float along = (q.x - uPill.w) * .8 + (q.y - 58.) * .6;
  float shine = exp(-along * along / 700.);
  over(c, mix(uInkText, uShine, shine), mask.r);

  float amp = wobble(q.x, 17., mix(uKnob.x, 426., uKnob.y), uKnob.z, uKnob.w);
  float inner = capsule(q, 17., 426., 58., 41. + uGrow) - wavePill * .6;
  float body = bridge(q, uKnob.x - 41., 426. - 41., 58., 41. + uGrow, uKnob.y, amp, 0., 1.);
  float left = capsule(q, 17., max(uKnob.x, 99.) + uGrow, 58., 41. + uGrow);
  if (uKnob.y < .001) body = left - amp * .5;
  else if (q.x < uKnob.x - 41.) body = left - amp;
  float lime = max(inner, body);
  float t = clamp(dot(q - vec2(30., 39.), vec2(118., 47.)) / dot(vec2(118., 47.), vec2(118., 47.)), 0., 1.);
  vec3 limeColor = mix(uLimeA, uLimeB, t);
  over(c, limeColor, cover(lime));
  over(c, uOnLime, mask.g * cover(lime));

  frag = c;
}`;

const ORIGIN: [number, number] = [-44, -36];
const SIZE: [number, number] = [529, 188];
const GROW = 0.25 * 58;
const PRESS_FRAMES = 34;
const END_FRAMES = 126;

/** Configuration for liquid button. */
interface LiquidButtonOptions {
  /** Display text for this entry. */
  label?: string;
  /** Confirmation text shown on completion. */
  done?: string;
  /** Direction of the action arrow. */
  arrow?: "up" | "down";
  /** Largest CSS px per design unit. */
  maxScale?: number;
  /** 1 is the source animation's pace. */
  tempo?: number;
  /** Called when the action is pressed. */
  onPress?: () => void;
}

/** Current stage of an animated button press. */
type LiquidButtonState = "rest" | "pressed" | "done";

/** Controls and live state for the liquid button. */
interface LiquidButtonHandle {
  /** Starts the button press animation. */
  press(): void;
  /** Returns the button to its resting state. */
  reset(): void;
  /** Stops pending work and releases resources. */
  dispose(): void;
  /** Current stage of the button animation. */
  readonly state: LiquidButtonState;
  /** Rendering path selected for this device. */
  readonly mode: "webgl" | "static";
}

interface Press {
  at: number;
  knob: number;
}

interface ButtonRenderer {
  mode: "webgl" | "static";
  press(): void;
  reset(): void;
  dispose(): void;
}

interface ButtonShared {
  stage: HTMLElement;
  button: HTMLButtonElement;
  label: string;
  done: string;
  arrow: "up" | "down";
  maxScale: number;
  tempo: number;
  setState(state: LiquidButtonState): void;
}

function mountStatic(shared: ButtonShared): ButtonRenderer {
  const scope = createScope();
  const { button, done } = shared;
  let timer = 0;
  let held: ChildNode[] | null = null;
  const height = Math.round(116 * shared.maxScale);
  const width = Math.round(441 * shared.maxScale);
  scope.style(button, {
    display: "inline-flex",
    "align-items": "center",
    "justify-content": "center",
    gap: "8px",
    height: `${height}px`,
    "min-width": `min(100%, ${width}px)`,
    padding: "0 28px",
    border: "0",
    "border-radius": "var(--fp-radius-pill)",
    background: "var(--fp-ink)",
    color: "var(--fp-ink-text-strong)",
    "box-shadow": "var(--fp-top-light)",
    cursor: "pointer",
  });
  const restore = (): void => {
    window.clearTimeout(timer);
    if (held) button.replaceChildren(...held);
    held = null;
    button.style.background = "var(--fp-ink)";
    button.style.color = "var(--fp-ink-text-strong)";
  };
  scope.add(restore);
  return {
    mode: "static",
    press() {
      held = [...button.childNodes];
      button.replaceChildren(done);
      button.style.background = "var(--fp-button-accent-from)";
      button.style.color = "var(--fp-button-on-accent)";
      shared.setState("done");
      const wait = (END_FRAMES / 60 / shared.tempo / getMotionSpeed()) * 1000;
      timer = window.setTimeout(() => {
        restore();
        shared.setState("rest");
      }, wait);
    },
    reset() {
      restore();
      shared.setState("rest");
    },
    dispose: scope.dispose,
  };
}

function mountLiquid(
  shared: ButtonShared,
  scope: Scope,
  canvas: HTMLCanvasElement,
  layer: CanvasLayer,
): ButtonRenderer {
  const { stage, button, label: text, done, arrow } = shared;
  const mask = createMask();
  const pill = createLiquidBody();
  const knobBody = createLiquidBody();
  let scale = 1;
  let time = 0;
  let hovering = false;
  let hoverAt = -1e3;
  let shineAt = 0;
  let leaveFrom: { knob: number; label: number } | null = null;
  let click: Press | null = null;
  let pinched = false;
  let palette = readPalette(stage);
  const family = getComputedStyle(stage).fontFamily || "system-ui, sans-serif";

  scope.style(stage, { position: "relative", flex: "none" });
  scope.style(canvas, { display: "block", width: "100%", height: "100%" });
  scope.style(button, {
    position: "absolute",
    margin: "0",
    padding: "0",
    border: "0",
    "border-radius": "var(--fp-radius-pill)",
    background: "transparent",
    cursor: "pointer",
    color: "transparent",
    "font-size": "0",
    "-webkit-tap-highlight-color": "transparent",
  });

  const layout = (): void => {
    const room = stage.parentElement?.clientWidth || Infinity;
    const unit = Math.min(shared.maxScale, room / SIZE[0]);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    scope.style(stage, { width: `${SIZE[0] * unit}px`, height: `${SIZE[1] * unit}px` });
    canvas.width = Math.round(SIZE[0] * unit * dpr);
    canvas.height = Math.round(SIZE[1] * unit * dpr);
    scale = canvas.width / SIZE[0];
    scope.style(button, {
      left: `${-ORIGIN[0] * unit}px`,
      top: `${-ORIGIN[1] * unit}px`,
      width: `${441 * unit}px`,
      height: `${116 * unit}px`,
    });
  };

  const resting = (): { knob: number; label: number } => {
    const since = (time - hoverAt) * 60;
    if (hovering) {
      return {
        knob: track(
          [
            [0, 161],
            [26, 181, EASE_KNOB],
          ],
          since,
        ),
        label: track(
          [
            [0, 288],
            [28, 297, EASE_LABEL],
          ],
          since,
        ),
      };
    }
    if (leaveFrom) {
      const out = EASE_IN_OUT(clampRange((time - hoverAt) / 0.34, 0, 1));
      if (out < 1) {
        return { knob: mix(leaveFrom.knob, 161, out), label: mix(leaveFrom.label, 288, out) };
      }
    }
    return { knob: 161, label: 288 };
  };

  const pointer = (cx: number, frame: number, alpha: number): void => {
    if (alpha <= 0.001) return;
    const travel = track(
      [
        [0, 0],
        [20, 23, EASE_IN_OUT],
        [21, -22],
        [28, -22],
        [66, 0, EASE_ARROW],
        [90, 0],
      ],
      frame,
    );
    const seen = track(
      [
        [0, 1],
        [10, 1],
        [20, 0],
        [28, 0],
        [46, 1],
        [90, 1],
      ],
      frame,
    );
    const y = 58 + (arrow === "up" ? -travel : travel);
    paintIcon(mask.ctx, arrow, cx, y, 46, 1, alpha * seen);
  };

  const render = (): void => {
    let { knob, label } = resting();
    let grow = 0;
    let flood = 0;
    let press = 1;
    let labelAlpha = 1;
    let arrowAlpha = 1;
    let checkAlpha = 0;
    let arrowX = knob / 2 + 8.5;
    let checkX = 87;

    if (click) {
      const f = (time - click.at) * 60;
      if (f >= END_FRAMES) {
        click = null;
        if (hovering) hoverAt = time - 1;
        else leaveFrom = null;
        shared.setState("rest");
      } else {
        press = track(
          [
            [0, 1],
            [12, 0.975, EASE_FLOAT],
            [28, 1.01, EASE_FLOAT],
            [44, 1, EASE_FLOAT],
          ],
          f,
        );
        flood = track(
          [
            [0, 0],
            [38, 1, EASE_FLOAT],
            [86, 1],
            [126, 0, EASE_FLOAT],
          ],
          f,
        );
        grow = track(
          [
            [4, 0],
            [46, 1, EASE_FLOAT],
            [86, 1],
            [126, 0, EASE_FLOAT],
          ],
          f,
        );
        knob = track(
          [
            [0, click.knob],
            [86, click.knob],
            [126, 161, EASE_IN_OUT],
          ],
          f,
        );
        label = track(
          [
            [0, 297],
            [32, 341, EASE_FLOAT],
            [86, 341],
            [126, 288, EASE_FLOAT],
          ],
          f,
        );
        labelAlpha = track(
          [
            [0, 1],
            [32, 0, EASE_FLOAT],
            [86, 0],
            [126, 1, EASE_FLOAT],
          ],
          f,
        );
        arrowAlpha = track(
          [
            [0, 1],
            [14, 0],
            [104, 0],
            [126, 1],
          ],
          f,
        );
        arrowX = track(
          [
            [0, click.knob / 2 + 8.5],
            [30, 218, EASE_FLOAT],
            [86, 218],
            [126, 89, EASE_FLOAT],
          ],
          f,
        );
        checkX = track(
          [
            [0, 87],
            [30, 228, EASE_FLOAT],
            [46, 220.5, EASE_FLOAT],
            [86, 220.5],
            [126, 87, EASE_FLOAT],
          ],
          f,
        );
        checkAlpha = track(
          [
            [14, 0],
            [32, 1, EASE_FLOAT],
            [86, 1],
            [102, 0],
          ],
          f,
        );
        if (f >= PRESS_FRAMES && !pinched) {
          pinched = true;
          pill.kick(2.2, 0.6);
          shared.setState("done");
        }
        if (f >= 86 && f < 88) {
          knobBody.kick(2.4, 1.6);
          pill.kick(2.2, 1);
        }
      }
    }

    const shineFrame = (time - shineAt) * 60;
    const shineX = hovering
      ? track(
          [
            [0, 150],
            [106, 524, EASE_IN_OUT],
          ],
          shineFrame % 200,
        )
      : -200;

    mask.clear(canvas.width, canvas.height, scale, ORIGIN);
    const ctx = mask.ctx;
    ctx.font = `450 37px ${family}`;
    ctx.fillStyle = channel(0, labelAlpha);
    ctx.fillText(text, label, 70);
    pointer(click ? arrowX : knob / 2 + 8.5, click ? 0 : (time * 60) % 90, arrowAlpha);
    if (checkAlpha > 0.001) {
      const iconSize = 42;
      const gap = 14;
      ctx.font = `500 37px ${family}`;
      const doneWidth = ctx.measureText(done).width;
      const startX = checkX - (iconSize + gap + doneWidth) / 2;
      paintIcon(ctx, "check", startX + iconSize / 2, 58, iconSize, 1, checkAlpha);
      ctx.fillStyle = channel(1, checkAlpha);
      ctx.fillText(done, startX + iconSize + gap + doneWidth / 2, 70);
    }

    layer.begin(scale, ORIGIN, time, palette);
    layer.upload(0, "uMask", mask.canvas);
    const gl = layer.gl;
    gl.uniform4f(layer.loc("uPill"), press, pill.a.value(), pill.b.value(), shineX);
    gl.uniform4f(layer.loc("uKnob"), knob, flood, knobBody.a.value(), knobBody.b.value());
    gl.uniform1f(layer.loc("uGrow"), GROW * grow);
    layer.draw();
  };

  scope.listen(button, "pointerenter", (e) => {
    if (e.pointerType === "touch") return;
    hovering = true;
    hoverAt = time;
    shineAt = time;
  });
  scope.listen(button, "pointerleave", (e) => {
    if (e.pointerType === "touch" || !hovering) return;
    leaveFrom = resting();
    hovering = false;
    hoverAt = time;
  });

  layout();
  const loop = createVisibilityLoop(stage, (dt) => {
    const step = dt * shared.tempo;
    time += step;
    pill.step(step);
    knobBody.step(step);
    render();
  });
  scope.add(() => loop.dispose());
  if (stage.parentElement) watchWidth(scope, stage.parentElement, layout);
  scope.add(
    watchTheme(() => {
      palette = readPalette(stage);
    }),
  );
  render();

  return {
    mode: "webgl",
    press() {
      click = { at: time, knob: resting().knob };
      pinched = false;
      pill.kick(3.6, 1.6);
      knobBody.kick(3, 2);
      loop.wake();
    },
    reset() {
      click = null;
      leaveFrom = null;
      shared.setState("rest");
    },
    dispose: scope.dispose,
  };
}

/**
 * The action button as zero-g water: it swells to 125% on press, floods Zen green and lets a done
 * note rise. Without WebGL2, or under reduced motion, it is a static ink button.
 */
function mountLiquidButton(
  stage: HTMLElement,
  options: LiquidButtonOptions = {},
): LiquidButtonHandle {
  const scope = createScope();
  const existing = stage.querySelector("button");
  const label = options.label ?? existing?.textContent?.trim() ?? "Send";
  const button = existing ?? scope.append(stage, document.createElement("button"));
  if (!existing) button.textContent = label;
  scope.attribute(button, "type", "button");
  addClass(scope, button, "fp-focus-ring--ink");
  scope.attribute(stage, "data-fp-motion", "liquid-button");
  const announce = createStatus(scope, stage);
  const done = options.done ?? "Sent";
  let state: LiquidButtonState = "rest";
  let renderer: ButtonRenderer | null = null;

  const shared: ButtonShared = {
    stage,
    button,
    label,
    done,
    arrow: options.arrow ?? "up",
    maxScale: options.maxScale ?? 0.8,
    tempo: options.tempo ?? 0.55,
    setState(next) {
      if (next === state) return;
      state = next;
      stage.setAttribute("data-state", next);
      if (next === "done") announce(done);
      if (next === "rest") announce("");
    },
  };

  const build = (): ButtonRenderer => {
    if (prefersReducedMotion()) return mountStatic(shared);
    const own = createScope();
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const layer = createCanvasLayer(canvas, BUTTON_FRAGMENT);
    if (!layer) return mountStatic(shared);
    own.add(() => layer.dispose());
    own.append(stage, canvas, stage.firstChild);
    return mountLiquid(shared, own, canvas, layer);
  };
  const press = (): void => {
    if (state !== "rest") return;
    shared.setState("pressed");
    renderer?.press();
    options.onPress?.();
  };

  const priorState = stage.getAttribute("data-state");
  renderer = build();
  scope.listen(button, "click", press);
  scope.add(
    watchReducedMotion(() => {
      renderer?.reset();
      renderer?.dispose();
      renderer = build();
    }),
  );

  return {
    press,
    reset() {
      renderer?.reset();
    },
    dispose() {
      renderer?.dispose();
      renderer = null;
      scope.dispose();
      if (priorState === null) stage.removeAttribute("data-state");
      else stage.setAttribute("data-state", priorState);
    },
    get state() {
      return state;
    },
    get mode() {
      return renderer?.mode ?? "static";
    },
  };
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
 * Registers `<fp-spinner>` and exports the corresponding element class.
 *
 * @module
 */

const PIXELS = { s: 16, m: 24, l: 40, xl: 72 } as const;

/** Supported spinner size values for `fp-spinner`. */
type FpSpinnerSize = keyof typeof PIXELS;
/** Supported spinner variant values for `fp-spinner`. */
type FpSpinnerVariant = BlobSpinnerVariant;
/** Supported spinner tone values for `fp-spinner`. */
type FpSpinnerTone = BlobSpinnerTone;

/**
 * A liquid loading indicator on a 2D canvas. It holds one still frame under
 * reduced motion.
 *
 * Anatomy from `09.03 Spinner` in `design/fluid-plasma.figcraft`.
 */
class FpSpinner extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-spinner";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["variant", "size", "tone", "label"];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "canvas";

  /** One drop, a drop with a moon, or a Zen and Quasar pair. @property */
  variant: FpSpinnerVariant = "moon";
  /** 16, 24, 40 or 72 pixels. @property */
  size: FpSpinnerSize = "m";
  /** `current` paints in the surrounding text colour. @property */
  tone: FpSpinnerTone = "accent";
  /** Accessible name. @property */
  label: string = "Loading";

  #handle: BlobSpinnerHandle | null = null;

  /** True while the frame loop runs. */
  get animating(): boolean {
    return this.#handle?.animating ?? false;
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#handle?.dispose();
    this.#handle = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    const canvas = this.element as HTMLCanvasElement | null;
    if (!canvas || !this.isConnected) return;
    const options = {
      variant: this.variant,
      tone: this.tone,
      size: PIXELS[this.size] ?? PIXELS.m,
    };
    if (this.#handle) this.#handle.update(options);
    else this.#handle = mountBlobSpinner(canvas, options);
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return html`<canvas role="img" aria-label="${this.label}"></canvas>`;
  }
}

FpSpinner.define();

/**
 * Registers `<fp-action-button>` and exports the corresponding element class.
 *
 * @module
 */

FpIcon.provide([iconArrowUp, iconWarning]);

const SCALE = { m: 0.39, l: 0.47, xl: 0.8 } as const;

/** Lifecycle of the action, from idle through completion or failure. */
export type FpActionButtonState = "idle" | "pending" | "done" | "error";
/** Supported action button size values for `fp-action-button`. */
export type FpActionButtonSize = keyof typeof SCALE;

/**
 * The primary action as a liquid pill. A press swells it, floods it Zen green
 * and lets a note rise. A listener that sets `state="pending"` holds it on a
 * spinner until the work reports `done` or `error`.
 *
 * Under reduced motion, or without WebGL2, it is a static ink button.
 *
 * Anatomy from `01.01 Action button` in `design/fluid-plasma.figcraft`; motion
 * from `spikes/fluid-button/liquid.js`.
 *
 * @event action - Fired when the reader presses the button.
 */
export class FpActionButton extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-action-button";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label", "done", "error", "state", "size", "disabled"];

  /** Text on the button. @property */
  label: string = "Send";
  /** Note that rises when the action succeeds. @property */
  done: string = "Sent";
  /** Message shown in the error state. @property */
  error: string = "Something went wrong";
  /** Where the action stands. @property */
  state: FpActionButtonState = "idle";
  /** 45, 54 or 92 pixels tall. @property */
  size: FpActionButtonSize = "m";
  /** Prevents activation. @property */
  disabled: boolean = false;

  #liquid: LiquidButtonHandle | null = null;
  #signature = "";
  #observer: MutationObserver | null = null;
  #playing = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    if (
      !this.hasAttribute("label") &&
      this.textContent?.trim() &&
      !this.querySelector("[data-fp-part]")
    ) {
      this.label = this.textContent.trim();
      this.textContent = "";
    }
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#unmount();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #unmount(): void {
    this.#observer?.disconnect();
    this.#observer = null;
    this.#liquid?.dispose();
    this.#liquid = null;
    this.#signature = "";
    this.#playing = false;
    removePart(this, "stage");
  }

  #sync(): void {
    if (!this.isConnected) return;
    const liquid = !this.disabled && (this.state === "idle" || this.state === "done");
    if (liquid) this.#syncLiquid();
    else this.#syncStill();
    const message = ensurePart(this, "p", "message");
    message.setAttribute("role", "alert");
    setText(message, this.state === "error" ? this.error : "");
    if (this.lastElementChild !== message) this.append(message);
  }

  #syncLiquid(): void {
    removePart(this, "still");
    const signature = `${this.label}\0${this.done}\0${this.size}`;
    if (signature !== this.#signature) {
      this.#unmount();
      this.#signature = signature;
      const stage = ensurePart(this, "div", "stage");
      this.#liquid = mountLiquidButton(stage, {
        label: this.label,
        done: this.done,
        maxScale: SCALE[this.size] ?? SCALE.m,
      });
      this.#observer = new MutationObserver(() => this.#settle(stage));
      this.#observer.observe(stage, { attributes: true, attributeFilter: ["data-state"] });
    }
    if (this.state === "done" && !this.#playing) {
      this.#playing = true;
      this.#liquid?.press();
    }
  }

  #settle(stage: HTMLElement): void {
    if (stage.getAttribute("data-state") !== "rest") return;
    if (!this.#playing) return;
    this.#playing = false;
    if (this.state === "done") this.state = "idle";
  }

  #syncStill(): void {
    this.#unmount();
    const button = ensurePart(this, "button", "still");
    button.type = "button";
    const knob = ensurePart(button, "span", "knob");
    knob.setAttribute("aria-hidden", "true");
    if (this.state === "pending" && !this.disabled) {
      if (!knob.querySelector(FpSpinner.tagName)) {
        const spinner = document.createElement(FpSpinner.tagName);
        spinner.setAttribute("variant", "moon");
        spinner.setAttribute("tone", "on-accent");
        spinner.setAttribute("size", "s");
        knob.replaceChildren(spinner);
      }
    } else {
      knob.querySelector(FpSpinner.tagName)?.remove();
      ensureGlyph(knob, "glyph", this.state === "error" ? "warning" : "arrow-up");
    }
    setText(ensurePart(button, "span", "text"), this.label);
    button.disabled = this.disabled;
    setAttr(button, "aria-busy", this.state === "pending" ? "true" : null);
  }

  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest("button");
    if (!button || this.disabled) return;
    if (button.getAttribute("data-fp-part") === "still") {
      if (this.state !== "error") return;
      this.state = "idle";
      this.#sync();
    } else if (this.#playing) {
      return;
    } else {
      this.#playing = true;
    }
    emit(this, "action");
    if (this.state !== "idle") this.#sync();
  };
}

FpActionButton.define();
