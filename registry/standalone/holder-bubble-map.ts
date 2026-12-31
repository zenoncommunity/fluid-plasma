import { Elena, html, nothing } from "@elenajs/core";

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

const iconArrowsOut: FpIconData = {
  name: "arrows-out",
  paths: {
    regular: [
      {
        d: "M216,48V96a8,8,0,0,1-16,0V67.31l-42.34,42.35a8,8,0,0,1-11.32-11.32L188.69,56H160a8,8,0,0,1,0-16h48A8,8,0,0,1,216,48ZM98.34,146.34,56,188.69V160a8,8,0,0,0-16,0v48a8,8,0,0,0,8,8H96a8,8,0,0,0,0-16H67.31l42.35-42.34a8,8,0,0,0-11.32-11.32ZM208,152a8,8,0,0,0-8,8v28.69l-42.34-42.35a8,8,0,0,0-11.32,11.32L188.69,200H160a8,8,0,0,0,0,16h48a8,8,0,0,0,8-8V160A8,8,0,0,0,208,152ZM67.31,56H96a8,8,0,0,0,0-16H48a8,8,0,0,0-8,8V96a8,8,0,0,0,16,0V67.31l42.34,42.35a8,8,0,0,0,11.32-11.32Z",
      },
    ],
  },
};

const iconMagnifyingGlassMinus: FpIconData = {
  name: "magnifying-glass-minus",
  paths: {
    regular: [
      {
        d: "M152,112a8,8,0,0,1-8,8H80a8,8,0,0,1,0-16h64A8,8,0,0,1,152,112Zm77.66,117.66a8,8,0,0,1-11.32,0l-50.06-50.07a88.11,88.11,0,1,1,11.31-11.31l50.07,50.06A8,8,0,0,1,229.66,229.66ZM112,184a72,72,0,1,0-72-72A72.08,72.08,0,0,0,112,184Z",
      },
    ],
  },
};

const iconMagnifyingGlassPlus: FpIconData = {
  name: "magnifying-glass-plus",
  paths: {
    regular: [
      {
        d: "M152,112a8,8,0,0,1-8,8H120v24a8,8,0,0,1-16,0V120H80a8,8,0,0,1,0-16h24V80a8,8,0,0,1,16,0v24h24A8,8,0,0,1,152,112Zm77.66,117.66a8,8,0,0,1-11.32,0l-50.06-50.07a88.11,88.11,0,1,1,11.31-11.31l50.07,50.06A8,8,0,0,1,229.66,229.66ZM112,184a72,72,0,1,0-72-72A72.08,72.08,0,0,0,112,184Z",
      },
    ],
  },
};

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
 * Front-chain sibling circle packing and smallest enclosing circle, ported from
 * d3-hierarchy 3.1.3 (`src/pack/siblings.js`, `src/pack/enclose.js`,
 * `src/lcg.js`, `src/array.js`), https://github.com/d3/d3-hierarchy.
 *
 * @license
 * ISC License
 *
 * Copyright 2010-2026 Mike Bostock
 *
 * Permission to use, copy, modify, and/or distribute this software for any purpose
 * with or without fee is hereby granted, provided that the above copyright notice
 * and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
 * REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
 * FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
 * INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
 * OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
 * TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
 * THIS SOFTWARE.
 */

interface PackCircle {
  x: number;
  y: number;
  r: number;
}

interface PackChainNode {
  circle: PackCircle;
  next: PackChainNode;
  previous: PackChainNode;
}

function packRandomSource(): () => number {
  let state = 1;
  return () => (state = (1_664_525 * state + 1_013_904_223) % 4_294_967_296) / 4_294_967_296;
}

function packShuffle<T>(items: T[], random: () => number): T[] {
  let length = items.length;
  while (length) {
    const i = (random() * length--) | 0;
    const held = items[length]!;
    items[length] = items[i]!;
    items[i] = held;
  }
  return items;
}

function packPlace(b: PackCircle, a: PackCircle, c: PackCircle): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  if (!d2) {
    c.x = a.x + c.r;
    c.y = a.y;
    return;
  }
  const a2 = (a.r + c.r) ** 2;
  const b2 = (b.r + c.r) ** 2;
  if (a2 > b2) {
    const x = (d2 + b2 - a2) / (2 * d2);
    const y = Math.sqrt(Math.max(0, b2 / d2 - x * x));
    c.x = b.x - x * dx - y * dy;
    c.y = b.y - x * dy + y * dx;
  } else {
    const x = (d2 + a2 - b2) / (2 * d2);
    const y = Math.sqrt(Math.max(0, a2 / d2 - x * x));
    c.x = a.x + x * dx - y * dy;
    c.y = a.y + x * dy + y * dx;
  }
}

function packIntersects(a: PackCircle, b: PackCircle): boolean {
  const dr = a.r + b.r - 1e-6;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dr > 0 && dr * dr > dx * dx + dy * dy;
}

function packScore({ circle: a, next }: PackChainNode): number {
  const b = next.circle;
  const ab = a.r + b.r;
  const dx = (a.x * b.r + b.x * a.r) / ab;
  const dy = (a.y * b.r + b.y * a.r) / ab;
  return dx * dx + dy * dy;
}

const packNodeOf = (circle: PackCircle): PackChainNode => {
  const node = { circle } as PackChainNode;
  node.next = node.previous = node;
  return node;
};

function packSiblings(circles: PackCircle[]): number {
  const count = circles.length;
  if (!count) return 0;
  const random = packRandomSource();

  const first = circles[0]!;
  first.x = 0;
  first.y = 0;
  if (count === 1) return first.r;

  const second = circles[1]!;
  first.x = -second.r;
  second.x = first.r;
  second.y = 0;
  if (count === 2) return first.r + second.r;

  packPlace(second, first, circles[2]!);

  let a = packNodeOf(first);
  let b = packNodeOf(second);
  let c = packNodeOf(circles[2]!);
  a.next = c.previous = b;
  b.next = a.previous = c;
  c.next = b.previous = a;

  pack: for (let i = 3; i < count; ++i) {
    packPlace(a.circle, b.circle, circles[i]!);
    c = packNodeOf(circles[i]!);

    let j = b.next;
    let k = a.previous;
    let sj = b.circle.r;
    let sk = a.circle.r;
    do {
      if (sj <= sk) {
        if (packIntersects(j.circle, c.circle)) {
          b = j;
          a.next = b;
          b.previous = a;
          --i;
          continue pack;
        }
        sj += j.circle.r;
        j = j.next;
      } else {
        if (packIntersects(k.circle, c.circle)) {
          a = k;
          a.next = b;
          b.previous = a;
          --i;
          continue pack;
        }
        sk += k.circle.r;
        k = k.previous;
      }
    } while (j !== k.next);

    c.previous = a;
    c.next = b;
    a.next = b.previous = b = c;

    let best = packScore(a);
    while ((c = c.next) !== b) {
      const next = packScore(c);
      if (next < best) {
        a = c;
        best = next;
      }
    }
    b = a.next;
  }

  const front = [b.circle];
  for (let node = b.next; node !== b; node = node.next) front.push(node.circle);
  const outer = packEnclose(front, random);
  for (const circle of circles) {
    circle.x -= outer.x;
    circle.y -= outer.y;
  }
  return outer.r;
}

function packEnclose(circles: PackCircle[], random: () => number): PackCircle {
  const shuffled = packShuffle([...circles], random);
  let basis: PackCircle[] = [];
  let outer: PackCircle | undefined;
  let i = 0;
  while (i < shuffled.length) {
    const next = shuffled[i]!;
    if (outer && packEnclosesWeak(outer, next)) ++i;
    else {
      basis = packExtendBasis(basis, next);
      outer = packEncloseBasis(basis);
      i = 0;
    }
  }
  return outer!;
}

function packExtendBasis(basis: PackCircle[], p: PackCircle): PackCircle[] {
  if (packEnclosesWeakAll(p, basis)) return [p];
  for (const a of basis) {
    if (packEnclosesNot(p, a) && packEnclosesWeakAll(packEncloseBasis2(a, p), basis)) return [a, p];
  }
  for (let i = 0; i < basis.length - 1; ++i) {
    for (let j = i + 1; j < basis.length; ++j) {
      const a = basis[i]!;
      const b = basis[j]!;
      if (
        packEnclosesNot(packEncloseBasis2(a, b), p) &&
        packEnclosesNot(packEncloseBasis2(a, p), b) &&
        packEnclosesNot(packEncloseBasis2(b, p), a) &&
        packEnclosesWeakAll(packEncloseBasis3(a, b, p), basis)
      ) {
        return [a, b, p];
      }
    }
  }
  throw new Error("No enclosing circle");
}

function packEnclosesNot(a: PackCircle, b: PackCircle): boolean {
  const dr = a.r - b.r;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dr < 0 || dr * dr < dx * dx + dy * dy;
}

function packEnclosesWeak(a: PackCircle, b: PackCircle): boolean {
  const dr = a.r - b.r + Math.max(a.r, b.r, 1) * 1e-9;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dr > 0 && dr * dr > dx * dx + dy * dy;
}

const packEnclosesWeakAll = (a: PackCircle, basis: PackCircle[]): boolean =>
  basis.every((b) => packEnclosesWeak(a, b));

function packEncloseBasis(basis: PackCircle[]): PackCircle {
  const [a, b, c] = basis;
  if (c && b && a) return packEncloseBasis3(a, b, c);
  if (b && a) return packEncloseBasis2(a, b);
  return { x: a!.x, y: a!.y, r: a!.r };
}

function packEncloseBasis2(a: PackCircle, b: PackCircle): PackCircle {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dr = b.r - a.r;
  const length = Math.sqrt(dx * dx + dy * dy);
  return {
    x: (a.x + b.x + (dx / length) * dr) / 2,
    y: (a.y + b.y + (dy / length) * dr) / 2,
    r: (length + a.r + b.r) / 2,
  };
}

function packEncloseBasis3(a: PackCircle, b: PackCircle, c: PackCircle): PackCircle {
  const { x: x1, y: y1, r: r1 } = a;
  const { x: x2, y: y2, r: r2 } = b;
  const { x: x3, y: y3, r: r3 } = c;
  const a2 = x1 - x2;
  const a3 = x1 - x3;
  const b2 = y1 - y2;
  const b3 = y1 - y3;
  const c2 = r2 - r1;
  const c3 = r3 - r1;
  const d1 = x1 * x1 + y1 * y1 - r1 * r1;
  const d2 = d1 - x2 * x2 - y2 * y2 + r2 * r2;
  const d3 = d1 - x3 * x3 - y3 * y3 + r3 * r3;
  const ab = a3 * b2 - a2 * b3;
  const xa = (b2 * d3 - b3 * d2) / (ab * 2) - x1;
  const xb = (b3 * c2 - b2 * c3) / ab;
  const ya = (a3 * d2 - a2 * d3) / (ab * 2) - y1;
  const yb = (a2 * c3 - a3 * c2) / ab;
  const qa = xb * xb + yb * yb - 1;
  const qb = 2 * (r1 + xa * xb + ya * yb);
  const qc = xa * xa + ya * ya - r1 * r1;
  const r = -(Math.abs(qa) > 1e-6 ? (qb + Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa) : qc / qb);
  return { x: x1 + xa + xb * r, y: y1 + ya + yb * r, r };
}

/**
 * Registers `<fp-button-group>` and exports the corresponding element class.
 *
 * @module
 */

/**
 * Related buttons read as one control. `attached` joins them in one ink body,
 * `dispersed` keeps them apart.
 *
 * Anatomy from `01.05 Button group` in `design/fluid-plasma.figcraft`.
 *
 * @slot - `fp-button` and `fp-icon-button` elements.
 */
class FpButtonGroup extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-button-group";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label", "orientation", "variant"];

  /** Accessible name of the group. @property */
  label: string = "Actions";
  /** Direction of the row. @property */
  orientation: "horizontal" | "vertical" = "horizontal";
  /** One joined body, or separate buttons. @property */
  variant: "attached" | "dispersed" = "attached";

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#sync();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #sync(): void {
    setAttr(this, "role", "group");
    setAttr(this, "aria-label", this.getAttribute("aria-labelledby") ? null : this.label);
  }
}

FpButtonGroup.define();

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

/**
 * Registers `<fp-holders-treemap-chart>` and exports the corresponding element class.
 *
 * @module
 */

/** Address and token balance represented by one treemap cell. */
interface FpHolder {
  /** Zenon address of the holder. */
  address: string;
  /** Token balance in base units. */
  balance: string;
}

/** A group of individual holders or an aggregate balance and count. */
type FpHolderGroup = {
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
class FpHoldersTreemapChart extends FpBase {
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
 * Registers `<fp-button>` and exports the corresponding element class.
 *
 * @module
 */

const NAME_ATTRIBUTES = ["aria-label", "aria-labelledby"];
const STATE_ATTRIBUTES = ["aria-controls", "aria-expanded", "aria-pressed"];
const FORWARDED_ATTRIBUTES = [...NAME_ATTRIBUTES, ...STATE_ATTRIBUTES];

/**
 * A button. Renders a native `<button>`, so it submits and resets forms
 * without extra wiring. With `href` it renders a link instead.
 *
 * `aria-label`, `aria-labelledby`, `aria-controls`, `aria-expanded` and
 * `aria-pressed` on the host are forwarded to the native control.
 *
 * Anatomy from `01.02 Button` and `01.03 Nested button` in
 * `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the button is activated.
 * @cssprop --fp-button-radius - Corner radius.
 */
class FpButton extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-button";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "variant",
    "size",
    "type",
    "name",
    "value",
    "icon",
    "trailing",
    "href",
    "disabled",
    "loading",
  ];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "button, a";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["focus", "blur"];

  /** Host attributes that trigger attributeChangedCallback. */
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, ...FORWARDED_ATTRIBUTES];
  }

  /** Visual emphasis. Use one primary per view. @property */
  variant: "primary" | "secondary" | "destructive" | "outline" | "ghost" | "nested" = "primary";
  /** Height: 32px, then 40px, 48px and 56px at the smallest viewport. @property */
  size: "s" | "m" | "l" | "xl" = "m";
  /** Role inside a form. @property */
  type: "button" | "submit" | "reset" = "button";
  /** Name sent with the form when this button submits it. @property */
  name: string = "";
  /** Value sent with `name`. @property */
  value: string = "";
  /** Name of an fp-icon shown before the text. @property */
  icon: string = "";
  /** Name of an fp-icon shown after the text. @property */
  trailing: string = "";
  /** Renders a link to this URL instead of a button. @property */
  href: string = "";
  /** Prevents activation. @property */
  disabled: boolean = false;
  /** Shows a spinner and blocks activation while keeping the width. @property */
  loading: boolean = false;

  #spinner: BlobSpinnerHandle | null = null;
  #canvas: HTMLCanvasElement | null = null;
  #description = "";

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (FORWARDED_ATTRIBUTES.includes(name)) {
      if (oldValue === newValue) return;
      if (this.element) this.#syncForwarded();
      else this.requestUpdate();
      return;
    }
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#blockWhileInert, { capture: true });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#blockWhileInert, { capture: true });
    this.#disposeSpinner();
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return this.renderControl(html`
      ${this.icon ? html`<fp-icon name="${this.icon}"></fp-icon>` : nothing}
      ${this.text ? html`<span>${this.text}</span>` : nothing}
      ${this.trailing ? html`<fp-icon name="${this.trailing}"></fp-icon>` : nothing}
    `);
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#syncForwarded();
    this.#syncSpinner();
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.hasAccessibleName()) this.warnMissingAccessibleName();
  }

  /** Wraps the supplied content in the interactive control. */
  protected renderControl(content: unknown): ReturnType<typeof html> {
    const rendered = this.element;
    if (rendered) this.#description = rendered.getAttribute("aria-describedby") ?? "";
    if (this.href) {
      return this.disabled || this.loading
        ? html`<a
            role="link"
            aria-disabled="true"
            ${this.loading ? html`aria-busy="true"` : nothing}
          >
            ${content}
          </a>`
        : html`<a href="${this.href}">${content}</a>`;
    }
    return html`
      <button
        type="${this.type}"
        ${this.name ? html`name="${this.name}" value="${this.value}"` : nothing}
        ${this.disabled ? "disabled" : nothing}
        ${this.loading ? html`aria-busy="true"` : nothing}
      >
        ${content}
      </button>
    `;
  }

  /** Returns the accessible label for the inner control. */
  protected accessibleLabel(): string {
    return this.getAttribute("aria-label") ?? "";
  }

  /** Checks for text or labeling attributes that name this control. */
  protected hasAccessibleName(): boolean {
    return Boolean(
      this.text.trim() || this.accessibleLabel().trim() || this.getAttribute("aria-labelledby"),
    );
  }

  #syncForwarded(): void {
    const control = this.element;
    if (!control) return;
    for (const attribute of STATE_ATTRIBUTES) {
      setAttr(control, attribute, this.getAttribute(attribute) || null);
    }
    setAttr(control, "aria-label", this.accessibleLabel() || null);
    setAttr(control, "aria-labelledby", this.getAttribute("aria-labelledby") || null);
    setAttr(control, "aria-describedby", this.#description || null);
  }

  #spinnerTone(): BlobSpinnerTone {
    if (this.variant === "primary") return "on-accent";
    if (this.variant === "secondary" || this.variant === "nested") return "accent";
    return "current";
  }

  #syncSpinner(): void {
    const control = this.element;
    if (!this.loading || !control || !this.isConnected) {
      this.#disposeSpinner();
      return;
    }
    const size = this.size === "l" || this.size === "xl" ? 18 : 16;
    const mounted =
      this.#canvas?.parentElement === control && this.#canvas.hasAttribute("data-fp-motion");
    if (mounted) {
      this.#spinner?.update({ tone: this.#spinnerTone(), size });
      return;
    }
    this.#disposeSpinner();
    const canvas = document.createElement("canvas");
    canvas.setAttribute("data-fp-part", "spinner");
    canvas.setAttribute("aria-hidden", "true");
    control.append(canvas);
    this.#canvas = canvas;
    this.#spinner = mountBlobSpinner(canvas, { variant: "moon", tone: this.#spinnerTone(), size });
  }

  #disposeSpinner(): void {
    this.#spinner?.dispose();
    this.#spinner = null;
    this.#canvas?.remove();
    this.#canvas = null;
  }

  #blockWhileInert = (event: Event): void => {
    if (!this.loading && !(this.disabled && this.href)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
}

FpButton.define();

/** Supported values of `FpButton.variant`. */
type FpButtonVariant = FpButton["variant"];
/** Supported values of `FpButton.size`. */
type FpButtonSize = FpButton["size"];
/** Supported values of `FpButton.type`. */
type FpButtonType = FpButton["type"];

/**
 * Registers `<fp-icon-button>` and exports the corresponding element class.
 *
 * @module
 */

/**
 * A round button that shows only an icon. `label` is required: it becomes the
 * accessible name. `aria-label` or `aria-labelledby` on the host win over it.
 *
 * Anatomy from `01.04 Icon button` in `design/fluid-plasma.figcraft`.
 */
class FpIconButton extends FpButton {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-icon-button";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [...FpButton.props, "label"];

  /** Accessible name for the button. @property */
  label: string = "";

  #customIcon: Element | null = null;

  /** Captures a custom icon child before the first light-DOM render. */
  override connectedCallback(): void {
    if (!this.#customIcon && !this.hasAttribute("hydrated")) {
      const child = this.firstElementChild;
      if (child && child.tagName !== "BUTTON" && child.tagName !== "A") {
        this.#customIcon = child;
      }
    }
    super.connectedCallback();
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return this.renderControl(this.icon ? html`<fp-icon name="${this.icon}"></fp-icon>` : nothing);
  }

  /** Keeps a slotted custom icon mounted inside the rendered button. */
  override updated(): void {
    super.updated();
    const control = this.element;
    if (!this.icon && this.#customIcon && control && this.#customIcon.parentElement !== control) {
      control.prepend(this.#customIcon);
    }
  }

  /** Returns the accessible label for the inner control. */
  protected override accessibleLabel(): string {
    return this.getAttribute("aria-label") ?? this.label;
  }

  /** Checks for text or labeling attributes that name this control. */
  protected override hasAccessibleName(): boolean {
    return Boolean(this.accessibleLabel().trim() || this.getAttribute("aria-labelledby"));
  }
}

FpIconButton.define();

/**
 * Registers `<fp-holder-bubble-map>` and exports the corresponding element class.
 *
 * @module
 */

FpIcon.provide([iconArrowsOut, iconMagnifyingGlassMinus, iconMagnifyingGlassPlus]);
FpButtonGroup.define();
FpIconButton.define();

/** Connection between two holders in the bubble map. */
export interface FpHolderLink {
  /** Source holder of the connection. */
  from: string;
  /** Destination holder of the connection. */
  to: string;
}

interface BubblePayload {
  symbol: string;
  decimals: number;
  groups: FpHolderGroup[];
  others?: FpHolder[];
  links?: FpHolderLink[];
}

interface BubbleEngineOptions extends FpChartCommonOptions {
  links: boolean;
  formatValue(raw: string, decimals: number): string;
}

interface BubbleItem {
  address: string;
  balance: string;
  share: number;
  rank: number;
  group: number;
}

interface PlacedBubble extends BubbleItem {
  x: number;
  y: number;
  radius: number;
  drawn: number;
  time: number;
  seed: number;
}

const BUBBLE_STEP = 1.8;
const BUBBLE_CLOSEST = 8;
const BUBBLE_DRAG = 4;
const BUBBLE_SLACK = 8;
const BUBBLE_GAP = 3;
const BUBBLE_RING = 4;
const BUBBLE_LABEL_RADIUS = 17;
const BUBBLE_TOOLS = 48;
const BUBBLE_TRIM = 0.6;
const BUBBLE_COUNT_FMT = new Intl.NumberFormat("en-US");

function bubbleHash(text: string): number {
  let value = 2_166_136_261;
  for (let i = 0; i < text.length; i++) {
    value = Math.imul(value ^ text.charCodeAt(i), 16_777_619);
  }
  return value >>> 0;
}

function bubbleFormOf(address: string): {
  time: number;
  seed: number;
  area: number;
  reach: number;
} {
  const code = bubbleHash(address);
  const seed = (code % 6283) / 1000;
  const time = ((code >>> 13) % 2000) / 100;
  const path = dropletPath(0, 0, 100, time, seed);
  const points = [...path.matchAll(/(?:M|C\S+ \S+ )(-?[\d.]+),(-?[\d.]+)/g)].map(
    (match) => [Number(match[1]) / 100, Number(match[2]) / 100] as const,
  );
  let twice = 0;
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]!;
    twice += x * ny - nx * y;
  });
  return {
    seed,
    time,
    area: Math.abs(twice) / 2 / Math.PI,
    reach: Math.max(...points.map(([x, y]) => Math.hypot(x, y))),
  };
}

const bubbleOutline = (bubble: PlacedBubble, extra = 0, scale = 1): string =>
  dropletPath(0, 0, bubble.drawn * scale + extra, bubble.time, bubble.seed);

const bubbleListedOf = (data: BubblePayload, group: FpHolderGroup): FpHolder[] =>
  "holders" in group ? group.holders : (data.others ?? []);

const bubbleGroupBalance = (group: FpHolderGroup): string =>
  "holders" in group ? sumRaw(group.holders.map((holder) => holder.balance)) : group.balance;

function collectBubbles(data: BubblePayload): { bubbles: BubbleItem[]; total: string } {
  const total = sumRaw(data.groups.map(bubbleGroupBalance));
  const bubbles = data.groups
    .flatMap((group, at) =>
      bubbleListedOf(data, group).map((holder) => ({
        ...holder,
        share: shareOf(holder.balance, total),
        rank: 0,
        group: Math.min(at, 2),
      })),
    )
    .filter((bubble) => BigInt(bubble.balance) > 0n)
    .sort((a, b) => {
      const difference = BigInt(b.balance) - BigInt(a.balance);
      return difference > 0n ? 1 : difference < 0n ? -1 : a.address.localeCompare(b.address);
    });
  bubbles.forEach((bubble, i) => (bubble.rank = i + 1));
  return { bubbles, total };
}

function arrangeBubbles(bubbles: BubbleItem[], width: number, height: number): PlacedBubble[] {
  const forms = bubbles.map((bubble) => bubbleFormOf(bubble.address));
  const weights = bubbles.map((bubble) => Math.sqrt(bubble.share) || 1e-3);
  const solve = (scale: number) => {
    const circles: PackCircle[] = weights.map((weight, i) => ({
      x: 0,
      y: 0,
      r: ((weight * scale) / Math.sqrt(forms[i]!.area)) * forms[i]!.reach + BUBBLE_GAP / 2,
    }));
    return { circles, outer: packSiblings(circles) };
  };
  const room = Math.min(width, height) / 2 - BUBBLE_RING - 2;
  const unit = solve(1000);
  let scale = (1000 * room) / unit.outer;
  let packed = solve(scale);
  if (packed.outer > room) {
    scale *= room / packed.outer;
    packed = solve(scale);
  }
  const fit = Math.min(1, room / packed.outer);
  return bubbles.map((bubble, i) => {
    const radius = weights[i]! * scale * fit;
    return {
      ...bubble,
      x: width / 2 + packed.circles[i]!.x * fit,
      y: height / 2 + packed.circles[i]!.y * fit,
      radius,
      drawn: radius / Math.sqrt(forms[i]!.area),
      time: forms[i]!.time,
      seed: forms[i]!.seed,
    };
  });
}

function bubbleSwatch(seed: string): SVGSVGElement {
  const mark = chartSvg("svg", {
    class: "hb-swatch",
    viewBox: "-12 -12 24 24",
    "aria-hidden": "true",
  });
  const form = bubbleFormOf(seed);
  chartSvg("path", { d: dropletPath(0, 0, 10, form.time, form.seed) }, mark);
  return mark;
}

function bubbleLegend(data: BubblePayload, total: string, linked: boolean): HTMLElement {
  const node = chartHtml("div", "hb-legend");
  data.groups.forEach((group, at) => {
    const entry = chartHtml("span", "ct-key hb-key", node);
    entry.dataset.group = String(Math.min(at, 2));
    entry.append(bubbleSwatch(`legend-${group.key}`));
    chartHtml("span", "", entry, group.name);
    if ("holders" in group) return;
    const shown = bubbleListedOf(data, group).length;
    const share = formatPercent(shareOf(group.balance, total));
    chartHtml(
      "span",
      "hb-count",
      entry,
      shown
        ? `${BUBBLE_COUNT_FMT.format(shown)} of ${BUBBLE_COUNT_FMT.format(group.count)} shown`
        : `${BUBBLE_COUNT_FMT.format(group.count)} holders, ${share}, not shown`,
    );
  });
  if (linked) {
    const entry = chartHtml("span", "ct-key hb-key", node);
    chartHtml("span", "hb-line", entry);
    chartHtml("span", "", entry, `${data.symbol} moved between holders`);
  }
  return node;
}

/**
 * Packed liquid-droplet holder bubble map sized by balance share, with
 * optional transfer links, zoom and pan controls, selection ring, keyboard
 * stepping by rank and a legend below.
 *
 * @event chart-hover - Fired when the hovered or focused holder changes. `detail.key` is the address or null.
 * @event chart-select - Fired when a holder bubble is clicked or activated with Enter or Space. `detail.key` is the address.
 */
export class FpHolderBubbleMap extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-holder-bubble-map";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "symbol",
    "decimals",
    "selected",
    "links",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "others", reflect: false },
    { name: "transfers", reflect: false },
    { name: "data", reflect: false },
  ];

  /** Accessible name of the bubble map; defaults to `<symbol> holder bubble map`. @property */
  label: string = "";
  /** Token ticker shown in tooltips and legend. @property */
  symbol: string = "ZNN";
  /** Number of decimal places in raw balance strings. @property */
  decimals: number = 8;
  /** Address of the currently selected holder drawn with a selection ring. @property */
  selected: string = "";
  /** Draws transfer link lines between visible holders when `transfers` are supplied. @property */
  links: boolean = true;
  /** Enables pointer, drag pan and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no positive-balance holders. @property */
  empty: string = "No data yet";
  /** Optional individual holders from the aggregate group, as an array or JSON attribute. @property */
  others: FpHolder[] = [];
  /** Optional pairs of connected holder addresses, as an array or JSON attribute. @property */
  transfers: FpHolderLink[] = [];
  /** Ranked holder groups, as an array or JSON attribute. @property */
  data: FpHolderGroup[] = [];

  /** Custom formatter for base-unit integer strings. */
  formatValue: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<BubblePayload, BubbleEngineOptions> | null = null;
  #abort: AbortController | null = null;
  #mountedSymbol = "";

  /** Address of the bubble being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** Moves the active reading to the given address, or clears it with null. */
  hover(key: string | null): void {
    this.#handle?.hover(key);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#mount();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#dispose();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.#handle || this.#mountedSymbol !== this.symbol) {
      this.#dispose();
      this.#mount();
      return;
    }
    this.#handle.update({ data: this.#payload(), options: this.#options() });
  }

  #payload(): BubblePayload {
    return {
      symbol: this.symbol || "ZNN",
      decimals: Number.isFinite(Number(this.decimals)) ? Number(this.decimals) : 8,
      groups: Array.isArray(this.data) ? this.data : [],
      others: Array.isArray(this.others) ? this.others : [],
      links: Array.isArray(this.transfers) ? this.transfers : [],
    };
  }

  #options(): Partial<BubbleEngineOptions> {
    return {
      label: this.label || undefined,
      selectedKey: this.selected || null,
      links: this.links,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      formatValue: this.formatValue,
      tooltip: this.tooltip,
    };
  }

  #dispose(): void {
    this.#abort?.abort();
    this.#abort = null;
    this.#handle?.dispose();
    this.#handle = null;
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#mountedSymbol = this.symbol;
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    const view = { k: 1, x: 0.5, y: 0.5 };
    let size = { width: 0, height: 0 };
    let apply = (): void => {};
    let restore = (): void => {};
    let focus: [number, number] | null = null;
    let handle: FpChartHandle<BubblePayload, BubbleEngineOptions> | null = null;

    const group = document.createElement("fp-button-group");
    group.className = "ct-zoom hb-zoom";
    group.setAttribute("label", "Zoom");
    const button = (icon: string, label: string, run: () => void): HTMLElement => {
      const node = document.createElement("fp-icon-button");
      node.setAttribute("size", "s");
      node.setAttribute("icon", icon);
      node.setAttribute("label", label);
      node.addEventListener(
        "click",
        () => {
          if (!node.hasAttribute("disabled")) run();
        },
        { signal },
      );
      group.append(node);
      return node;
    };

    const clamp = (): void => {
      const half = 0.5 / view.k;
      view.x = Math.max(half, Math.min(1 - half, view.x));
      view.y = Math.max(half, Math.min(1 - half, view.y));
    };
    const zoomTo = (k: number, centre?: [number, number]): void => {
      view.k = Math.max(1, Math.min(BUBBLE_CLOSEST, k));
      if (centre && size.width) {
        view.x = centre[0] / size.width;
        view.y = centre[1] / size.height;
      }
      clamp();
      apply();
    };
    const fit = (): void => {
      view.x = view.y = 0.5;
      zoomTo(1);
    };
    const zoomOut = button("magnifying-glass-minus", "Zoom out", () =>
      zoomTo(view.k / BUBBLE_STEP),
    );
    const zoomFit = button("arrows-out", "Fit", fit);
    const zoomIn = button("magnifying-glass-plus", "Zoom in", () =>
      zoomTo(view.k * BUBBLE_STEP, view.k === 1 ? (focus ?? undefined) : undefined),
    );

    const definition: FpChartDefinition<BubblePayload, BubbleEngineOptions> = {
      name: `${this.symbol || "ZNN"} holder bubble map`,
      defaults: { ...CHART_COMMON_DEFAULTS, links: true, formatValue: formatChartAmount },
      isEmpty: (next) => collectBubbles(next).bubbles.length === 0,
      toolbar: () => ({
        element: group,
        sync(options, next) {
          group.hidden =
            options.loading || Boolean(options.error) || collectBubbles(next).bubbles.length === 0;
        },
      }),
      draw({ canvas, width, data: next, options }) {
        const side = Math.round(Math.max(300, Math.min(620, width * 0.9)));
        const height = side + BUBBLE_TOOLS;
        size = { width, height };
        const { bubbles, total } = collectBubbles(next);
        const placed = arrangeBubbles(bubbles, width, side);
        for (const bubble of placed) bubble.y += BUBBLE_TOOLS;
        const at = new Map(placed.map((bubble, i) => [bubble.address, i]));
        const links = options.links
          ? (next.links ?? []).flatMap(({ from, to }) => {
              const a = at.get(from);
              const b = at.get(to);
              return a === undefined || b === undefined || a === b ? [] : [[a, b] as const];
            })
          : [];
        const lineOf = ([a, b]: readonly [number, number]): Record<string, number> => ({
          x1: placed[a]!.x,
          y1: placed[a]!.y,
          x2: placed[b]!.x,
          y2: placed[b]!.y,
        });
        const trimmed = ([a, b]: readonly [number, number]): Record<string, number> => {
          const [from, to] = [placed[a]!, placed[b]!];
          const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
          const [ux, uy] = [(to.x - from.x) / length, (to.y - from.y) / length];
          return {
            x1: from.x + ux * from.radius * BUBBLE_TRIM,
            y1: from.y + uy * from.radius * BUBBLE_TRIM,
            x2: to.x - ux * to.radius * BUBBLE_TRIM,
            y2: to.y - uy * to.radius * BUBBLE_TRIM,
          };
        };

        const world = chartSvg("g", { class: "hb-world" }, canvas);
        const under = chartSvg("g", { class: "hb-links" }, world);
        for (const link of links) chartSvg("line", lineOf(link), under);
        const layer = chartSvg("g", { class: "hb-blobs" }, world);
        const nodes = placed.map((bubble) =>
          chartSvg(
            "path",
            {
              class: "hb-blob",
              "data-group": bubble.group,
              "data-address": bubble.address,
              transform: `translate(${bubble.x} ${bubble.y})`,
              d: bubbleOutline(bubble),
            },
            layer,
          ),
        );
        const over = chartSvg("g", { class: "hb-links hb-links-read" }, world);
        const ring = chartSvg("path", { class: "hb-ring" }, world);
        const labels = chartSvg("g", { class: "hb-labels" }, canvas);
        const texts = placed.map((bubble) => {
          const node = chartSvg(
            "text",
            {
              class: "hb-label",
              "data-group": bubble.group,
              "text-anchor": "middle",
              dy: "0.35em",
            },
            labels,
          );
          node.textContent = formatPercent(bubble.share);
          return node;
        });

        const points: FpChartReadPoint[] = placed.map((bubble) => ({
          key: bubble.address,
          x: bubble.x,
          y: bubble.y,
          title: bubble.address,
          rows: [
            { text: `${formatPercent(bubble.share, 2)} of supply` },
            { text: `${options.formatValue(bubble.balance, next.decimals)} ${next.symbol}` },
          ],
        }));

        const offset = (): [number, number] => [
          width / 2 - view.x * width * view.k,
          height / 2 - view.y * height * view.k,
        ];
        const screen = (bubble: PlacedBubble): [number, number] => {
          const [tx, ty] = offset();
          return [bubble.x * view.k + tx, bubble.y * view.k + ty];
        };
        restore = () => {
          points.forEach((point, i) => ([point.x, point.y] = screen(placed[i]!)));
        };
        apply = () => {
          const [tx, ty] = offset();
          world.style.transform = `translate(${tx}px, ${ty}px) scale(${view.k})`;
          placed.forEach((bubble, i) => {
            const [x, y] = screen(bubble);
            texts[i]!.style.transform = `translate(${x}px, ${y}px)`;
            texts[i]!.toggleAttribute("data-fits", bubble.radius * view.k >= BUBBLE_LABEL_RADIUS);
          });
          restore();
          canvas.parentElement!.toggleAttribute("data-zoomed", view.k > 1);
          zoomIn.toggleAttribute("disabled", view.k >= BUBBLE_CLOSEST);
          zoomOut.toggleAttribute("disabled", view.k <= 1);
          zoomFit.toggleAttribute("disabled", view.k <= 1);
        };
        apply();

        const selected = options.selectedKey === null ? undefined : at.get(options.selectedKey);
        if (selected !== undefined) {
          const bubble = placed[selected]!;
          ring.setAttribute("d", bubbleOutline(bubble, BUBBLE_RING));
          ring.setAttribute("transform", `translate(${bubble.x} ${bubble.y})`);
        }
        focus = placed.length ? [placed[selected ?? 0]!.x, placed[selected ?? 0]!.y] : null;

        const find = (x: number, y: number): number => {
          const [tx, ty] = offset();
          let best = -1;
          let near = BUBBLE_SLACK;
          placed.forEach((bubble, i) => {
            const [sx, sy] = [bubble.x * view.k + tx, bubble.y * view.k + ty];
            const distance = Math.hypot(sx - x, sy - y) - bubble.radius * view.k;
            if (distance < near) {
              best = i;
              near = distance;
            }
          });
          if (best >= 0) [points[best]!.x, points[best]!.y] = screen(placed[best]!);
          return best;
        };

        const last = placed.length - 1;
        const step = (from: number, key: string): number | undefined => {
          if (key === "+" || key === "=" || key === "-" || key === "0") {
            if (key === "0") fit();
            else {
              zoomTo(key === "-" ? view.k / BUBBLE_STEP : view.k * BUBBLE_STEP, [
                placed[from]!.x,
                placed[from]!.y,
              ]);
            }
            queueMicrotask(() => {
              const active = handle?.activeKey ?? null;
              handle?.hover(null);
              handle?.hover(active);
            });
            return from;
          }
          const to = {
            ArrowLeft: from - 1,
            ArrowUp: from - 1,
            ArrowRight: from + 1,
            ArrowDown: from + 1,
            Home: 0,
            End: last,
          }[key];
          if (to === undefined) return undefined;
          const nextIdx = Math.max(0, Math.min(last, to));
          restore();
          const [x, y] = screen(placed[nextIdx]!);
          if (x < 0 || x > width || y < 0 || y > height) {
            zoomTo(view.k, [placed[nextIdx]!.x, placed[nextIdx]!.y]);
          }
          return nextIdx;
        };

        return {
          height,
          summary: next.groups
            .map((item) => {
              const balance = bubbleGroupBalance(item);
              const share = formatPercent(shareOf(balance, total));
              return `${item.name} hold ${options.formatValue(balance, next.decimals)} ${next.symbol}, ${share}.`;
            })
            .join(" "),
          footer: bubbleLegend(next, total, links.length > 0),
          scene: {
            points,
            rest: selected ?? 0,
            find,
            step,
            mark(index) {
              if (index >= 0) focus = [placed[index]!.x, placed[index]!.y];
              const mine = links.filter(([a, b]) => a === index || b === index);
              const near = new Set(mine.flat());
              const reading = index >= 0 && handle?.activeKey === placed[index]!.address;
              world.toggleAttribute("data-dim", reading);
              nodes.forEach((node, i) => {
                node.toggleAttribute("data-active", i === index);
                node.toggleAttribute("data-linked", near.has(i));
              });
              texts.forEach((node, i) =>
                node.toggleAttribute("data-faded", reading && i !== index && !near.has(i)),
              );
              over.replaceChildren();
              for (const link of mine) chartSvg("line", trimmed(link), over);
            },
          },
        };
      },
    };

    handle = mountChartEngine(this, definition, this.#payload(), this.#options());
    this.#handle = handle;
    const plot = this.querySelector<HTMLElement>(".ct-plot")!;
    let drag: { x: number; y: number; moved: boolean } | null = null;
    let dragged = false;
    plot.addEventListener("focus", () => restore(), { signal });
    plot.addEventListener(
      "pointerdown",
      (event) => {
        dragged = false;
        if (view.k > 1 && event.button === 0)
          drag = { x: event.clientX, y: event.clientY, moved: false };
      },
      { signal },
    );
    plot.addEventListener(
      "pointermove",
      (event) => {
        if (!drag) return;
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (!drag.moved) {
          if (Math.hypot(dx, dy) < BUBBLE_DRAG) return;
          drag.moved = dragged = true;
          plot.setPointerCapture(event.pointerId);
          plot.setAttribute("data-dragging", "");
        }
        handle?.hover(null);
        drag.x = event.clientX;
        drag.y = event.clientY;
        view.x -= dx / (size.width * view.k);
        view.y -= dy / (size.height * view.k);
        clamp();
        apply();
      },
      { signal },
    );
    const drop = (): void => {
      drag = null;
      plot.removeAttribute("data-dragging");
    };
    plot.addEventListener("pointerup", drop, { signal });
    plot.addEventListener("pointercancel", drop, { signal });
    this.addEventListener(
      "click",
      (event) => {
        if (!dragged || !plot.contains(event.target as Node)) return;
        dragged = false;
        event.stopPropagation();
      },
      { capture: true, signal },
    );
  }
}

FpHolderBubbleMap.define();
