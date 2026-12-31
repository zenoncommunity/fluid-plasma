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

const iconFunnel: FpIconData = {
  name: "funnel",
  paths: {
    regular: [
      {
        d: "M230.6,49.53A15.81,15.81,0,0,0,216,40H40A16,16,0,0,0,28.19,66.76l.08.09L96,139.17V216a16,16,0,0,0,24.87,13.32l32-21.34A16,16,0,0,0,160,194.66V139.17l67.74-72.32.08-.09A15.8,15.8,0,0,0,230.6,49.53ZM40,56h0Zm106.18,74.58A8,8,0,0,0,144,136v58.66L112,216V136a8,8,0,0,0-2.16-5.47L40,56H216Z",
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

const CHART_DAY_MS = 86_400_000;

const CHART_SHORT_DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const CHART_MONTH_NAME = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const CHART_LONG_DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function dayTime(utcDay: string): number {
  return Date.parse(`${utcDay}T00:00:00Z`);
}

function isoDay(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

function shortDay(time: number): string {
  return CHART_SHORT_DAY.format(time);
}

function monthName(time: number): string {
  return CHART_MONTH_NAME.format(time);
}

function longDay(time: number): string {
  return CHART_LONG_DAY.format(time);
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
 * Registers `<fp-option>` and exports the corresponding element class.
 *
 * @module
 */

/** Selectable item, separator or group heading. */
type FpOptionType = "item" | "divider" | "title";

/** One row of an `fp-select` menu. A selected row shows a check mark. */
class FpOption extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-option";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["value", "type", "disabled", "selected"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Value submitted when this option is selected. */
  value: string = "";
  /** Row role within the list of options. */
  type: FpOptionType = "item";
  /** Prevents user interaction. */
  disabled: boolean = false;
  /** Whether the option is selected. */
  selected: boolean = false;

  /** Trimmed text of the option. */
  get label(): string {
    return (this.textContent ?? "").trim();
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.tabIndex = -1;
    this._syncSemantics();
  }

  /** Prepares component state before Elena updates the DOM. */
  override willUpdate(): void {
    this._syncSemantics();
  }

  /** Returns true for a selectable row rather than a title or divider. */
  isItem(): boolean {
    return this.type === "item";
  }

  /** Reflects the row role and selection in ARIA attributes. */
  private _syncSemantics(): void {
    if (this.type === "divider") {
      this.setAttribute("role", "separator");
      this.removeAttribute("aria-selected");
      this.removeAttribute("aria-disabled");
      return;
    }
    if (this.type === "title") {
      this.setAttribute("role", "presentation");
      this.removeAttribute("aria-selected");
      this.removeAttribute("aria-disabled");
      return;
    }
    this.setAttribute("role", "option");
    this.setAttribute("aria-selected", this.selected ? "true" : "false");
    this.setAttribute("aria-disabled", this.disabled ? "true" : "false");
  }
}

FpOption.define();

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
 * Moves the authored children of `host` to where `route` sends them. Parts the
 * component made, and the canvas that liquid motion draws on, stay put.
 */
function adoptChildren(
  host: Element,
  route: (node: ChildNode, slot: string | null) => Element | null,
): void {
  for (const node of [...host.childNodes]) {
    if (node instanceof Element) {
      if (node.hasAttribute("data-fp-part") || node.localName === "canvas") continue;
      route(node, node.getAttribute("slot"))?.append(node);
    } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      route(node, null)?.append(node);
    }
  }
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

/**
 * Registers `<fp-popover>` and exports the corresponding element class.
 *
 * @module
 */

FpIcon.provide([iconX]);

const POINTER_PATH =
  "M0 0C5.4 0 7.4 2 8 4C8.5 5.3 7.3 6.1 7.3 7.3C7.3 8.8 8.5 10 10 10C11.5 10 12.7 8.8 12.7 7.3C12.7 6.1 11.5 5.3 12 4C12.6 2 14.6 0 20 0Z";
const SVG_NS = "http://www.w3.org/2000/svg";

let popoverIds = 0;

/**
 * A small panel anchored to its trigger. Above or below, it pours from the
 * trigger as a liquid drop that keeps one morphing bead on the move. Beside it,
 * or under reduced motion, a still drop points back at the trigger.
 *
 * Escape and a click outside close it and focus returns to the trigger.
 *
 * Anatomy from `08.03 Popover` in `design/fluid-plasma.figcraft`.
 *
 * @event popover-toggle - Fired when the panel opens or closes. `detail.open`.
 * @slot trigger - The control that opens the panel.
 * @slot - The panel content.
 */
class FpPopover extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-popover";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["open", "heading", "label", "placement"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "trigger"];

  /** Whether the panel is showing. @property */
  open: boolean = false;
  /** Title of the panel, with a close button beside it. @property */
  heading: string = "";
  /** Accessible name when there is no heading. @property */
  label: string = "Details";
  /** Preferred side of the trigger. It flips when there is no room. @property */
  placement: OverlayPlacement = "bottom";

  /** Controller for panel positioning and transitions. */
  protected anchored: Anchored | null = null;
  /** Floating element containing the panel content. */
  protected panel: HTMLElement | null = null;

  #observer: MutationObserver | null = null;
  #wasOpen = false;
  #wantsFocus = false;
  #docListening = false;
  #timer = 0;
  #id = `fp-popover-${++popoverIds}`;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("pointerover", this.#onPointerOver);
    this.addEventListener("pointerout", this.#onPointerOut);
    this.addEventListener("focusin", this.#onFocusIn);
    this.addEventListener("focusout", this.#onFocusOut);
    this.#observer = new MutationObserver(() => this.sync());
    this.#observer.observe(this, { childList: true });
    this.sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("pointerover", this.#onPointerOver);
    this.removeEventListener("pointerout", this.#onPointerOut);
    this.removeEventListener("focusin", this.#onFocusIn);
    this.removeEventListener("focusout", this.#onFocusOut);
    this.#setDocListeners(false);
    this.#observer?.disconnect();
    this.#observer = null;
    window.clearTimeout(this.#timer);
    this.anchored?.dispose();
    this.anchored = null;
    this.#wasOpen = false;
    this.#wantsFocus = false;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.sync();
  }

  /** Opens the panel. `focus` moves into it. */
  show(focus: boolean = false): void {
    window.clearTimeout(this.#timer);
    this.#wantsFocus = focus;
    if (this.open) {
      this.sync();
      return;
    }
    this.open = true;
    this.sync();
    emit(this, "popover-toggle", { detail: { open: true } });
  }

  /** Closes the panel, and returns focus to the trigger when asked. */
  hide(returnFocus: boolean = false): void {
    window.clearTimeout(this.#timer);
    if (!this.open) return;
    this.open = false;
    this.sync();
    if (returnFocus) this.#focusTrigger();
    emit(this, "popover-toggle", { detail: { open: false } });
  }

  /** Switches between the open and closed states. */
  toggle(): void {
    if (this.open) this.hide();
    else this.show();
  }

  /** Finds the element that activates this panel. */
  protected resolveTrigger(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > [slot="trigger"]');
  }

  /** Delays for opening on hover and focus. Null keeps the panel on click only. */
  protected hoverDelays(): {
    /** Delay before opening. */
    open: number;
    /** Delay before closing. */
    close: number;
  } | null {
    return null;
  }

  /** Returns the panel corner radius in pixels. */
  protected panelCorner(): number {
    return 20;
  }

  /** Returns the ARIA role for the panel. */
  protected panelRole(): string {
    return "dialog";
  }

  /** Whether the panel includes a close button. */
  protected closeable(): boolean {
    return this.heading !== "";
  }

  /** What a keyboard user lands on when the panel opens. */
  protected focusTarget(panel: HTMLElement): HTMLElement | null {
    return (
      panel.querySelector<HTMLElement>(
        '[data-fp-part="body"] :is(a[href], button, input, select, textarea, [tabindex])',
      ) ?? panel.querySelector<HTMLElement>('[data-fp-part="close"]')
    );
  }

  /** Builds the panel structure and returns the container for its content. */
  protected fill(panel: HTMLElement): Element {
    if (this.heading) {
      const head = ensurePart(panel, "div", "head");
      if (panel.firstElementChild !== head) panel.prepend(head);
      const title = ensurePart(head, "strong", "title");
      setAttr(title, "id", `${this.#id}-title`);
      setText(title, this.heading);
      if (this.closeable()) {
        const close = ensurePart(head, "button", "close");
        close.type = "button";
        setAttr(close, "aria-label", "Close");
        ensureGlyph(close, "glyph", "x");
      }
    } else {
      removePart(panel, "head");
    }
    return ensurePart(panel, "div", "body");
  }

  /** Reconciles the control and its DOM with the current state. */
  protected sync(): void {
    if (!this.isConnected) return;
    const panel = this.#build();
    const body = this.fill(panel);
    adoptChildren(this, (_, slot) => (slot === "trigger" ? null : body));
    setAttr(panel, "role", this.panelRole());
    if (this.heading) {
      setAttr(panel, "aria-labelledby", `${this.#id}-title`);
      panel.removeAttribute("aria-label");
    } else {
      setAttr(panel, "aria-label", this.label);
      panel.removeAttribute("aria-labelledby");
    }

    const trigger = this.resolveTrigger();
    if (!trigger) return;
    if (this.panelRole() === "dialog") setTriggerState(trigger, "aria-haspopup", "dialog");
    setTriggerState(trigger, "aria-controls", panel.id);

    if (this.anchored && this.anchored.options.trigger !== trigger) {
      this.anchored.dispose();
      this.anchored = null;
      this.#wasOpen = false;
    }
    this.anchored ??= new Anchored({
      host: this,
      layer: panel.parentElement!,
      panel,
      trigger,
      variant: "fall",
      loop: true,
      corner: this.panelCorner(),
      gap: 15,
      placement: () => (isOverlayPlacement(this.placement) ? this.placement : "bottom"),
    });
    if (this.open && !this.#wasOpen) {
      this.#wasOpen = true;
      this.#setDocListeners(true);
      this.anchored.show();
    } else if (!this.open && this.#wasOpen) {
      this.#wasOpen = false;
      this.#setDocListeners(false);
      this.anchored.hide();
    } else if (this.open) {
      this.anchored.place();
    }
    setTriggerState(trigger, "aria-expanded", String(this.open));
    if (this.open && this.#wantsFocus) {
      this.#wantsFocus = false;
      this.anchored.focus(this.focusTarget(panel));
    }
    this.#observer?.takeRecords();
  }

  #setDocListeners(on: boolean): void {
    if (on === this.#docListening) return;
    this.#docListening = on;
    if (on) {
      document.addEventListener("pointerdown", this.#onOutside, true);
      if (this.hoverDelays()) document.addEventListener("keydown", this.#onDocumentKey);
    } else {
      document.removeEventListener("pointerdown", this.#onOutside, true);
      document.removeEventListener("keydown", this.#onDocumentKey);
    }
  }

  #build(): HTMLElement {
    let layer = this.querySelector<HTMLElement>(':scope > [data-fp-part="layer"]');
    if (!layer) {
      layer = document.createElement("div");
      layer.setAttribute("data-fp-part", "layer");
      layer.setAttribute("popover", "manual");
      const panel = document.createElement("div");
      panel.setAttribute("data-fp-part", "panel");
      panel.id = `${this.#id}-panel`;
      const pointer = document.createElementNS(SVG_NS, "svg");
      pointer.setAttribute("data-fp-part", "pointer");
      pointer.setAttribute("viewBox", "0 0 20 10");
      pointer.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", POINTER_PATH);
      pointer.append(path);
      layer.append(panel, pointer);
      this.append(layer);
    }
    this.panel = layer.querySelector<HTMLElement>(':scope > [data-fp-part="panel"]')!;
    return this.panel;
  }

  #focusTrigger(): void {
    const trigger = this.resolveTrigger();
    if (trigger) triggerControl(trigger).focus();
  }

  #inside(node: EventTarget | null): boolean {
    if (!(node instanceof Node)) return false;
    const trigger = this.resolveTrigger();
    const layer = this.panel?.parentElement;
    return Boolean(trigger?.contains(node) || layer?.contains(node));
  }

  #later(open: boolean, delay: number): void {
    window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => {
      if (!this.isConnected) return;
      if (open) this.show();
      else this.hide();
    }, delay);
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (this.heading && this.panel?.querySelector('[data-fp-part="close"]')?.contains(target)) {
      this.hide(true);
      return;
    }
    if (!this.resolveTrigger()?.contains(target)) return;
    const keyboard = (event as MouseEvent).detail === 0;
    if (this.open && !this.hoverDelays()) this.hide();
    else this.show(keyboard && !this.hoverDelays());
  };

  #onPointerOver = (event: PointerEvent): void => {
    const delays = this.hoverDelays();
    if (!delays || event.pointerType === "touch" || !this.#inside(event.target)) return;
    if (this.#inside(event.relatedTarget)) return;
    this.#later(true, this.open ? 0 : delays.open);
  };

  #onPointerOut = (event: PointerEvent): void => {
    const delays = this.hoverDelays();
    if (!delays || event.pointerType === "touch" || !this.#inside(event.target)) return;
    if (this.#inside(event.relatedTarget)) return;
    this.#later(false, delays.close);
  };

  #onFocusIn = (event: FocusEvent): void => {
    if (!this.hoverDelays() || !this.#inside(event.target)) return;
    if ((event.target as Element).matches(":focus-visible")) this.show();
  };

  #onFocusOut = (event: FocusEvent): void => {
    if (this.#inside(event.relatedTarget)) return;
    if (this.hoverDelays()) this.#later(false, 120);
    else if (event.relatedTarget && !this.contains(event.relatedTarget as Node)) this.hide();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !this.open || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    this.#focusTrigger();
    this.hide();
  };

  #onDocumentKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && this.open && this.hoverDelays() && !event.defaultPrevented) {
      this.hide();
    }
  };

  #onOutside = (event: Event): void => {
    if (this.open && !event.composedPath().includes(this)) this.hide();
  };
}

FpPopover.define();

/**
 * Registers `<fp-tooltip>` and exports the corresponding element class.
 *
 * @module
 */

function supportsTipPopover(el: HTMLElement): boolean {
  return typeof el.showPopover === "function";
}

const TOOLTIP_MARGIN = 12;
const TIP_VIEWPORT_PADDING = 8;
const SKIP_DELAY_WINDOW_MS = 300;
const TIP_RETRACT_MS = 420;

let tooltipSequence = 0;
let lastHiddenAt = 0;

/**
 * A short description on hover or focus, on an ink bubble with a hanging drop
 * as its pointer. Below its trigger the bubble falls in as a liquid drop,
 * except under reduced motion.
 *
 * Anatomy from `08.01 Tooltip` in `design/fluid-plasma.figcraft`.
 */
class FpTooltip extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-tooltip";
  /** Enables rendering into a shadow root. */
  static override shadow = "open" as const;
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "content",
    "placement",
    "trigger",
    "disabled",
    "open",
    "arrow",
  ];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "[data-fp-part='tooltip']";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["show", "hide"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "content"];

  /** Text of the tooltip. Use `slot="content"` for rich text. @property */
  content: string = "";
  /** Preferred side. It flips when there is no room. @property */
  placement: OverlayPlacement = "top";
  /** What opens it: `hover`, `focus` or both, separated by a space. @property */
  trigger: string = "hover focus";
  /** Keeps the tooltip closed. @property */
  disabled: boolean = false;
  /** Whether the tooltip shows. @property */
  open: boolean = false;
  /** Shows the pointer toward the trigger. @property */
  arrow: boolean = true;

  /** Wait before opening, in milliseconds. */
  openDelay: number = 150;
  /** Wait before closing, in milliseconds. */
  closeDelay: number = 0;

  private tipRef: HTMLDivElement | null = null;
  private triggerSlotRef: HTMLSlotElement | null = null;
  private presented = false;
  private showTimer = 0;
  private hideTimer = 0;
  private placeFrame = 0;
  private reposition: (() => void) | null = null;
  private onDocumentPointerDown: ((event: Event) => void) | null = null;
  private onDocumentKeyDown: ((event: KeyboardEvent) => void) | null = null;

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    return html`
      <style>
        :host {
          display: inline-flex;
        }
        .tip {
          position: fixed;
          inset: auto;
          margin: 0;
          padding: 0;
          border: 0;
          background: transparent;
          overflow: visible;
          display: none;
          pointer-events: none;
        }
        .bubble {
          display: block;
          box-sizing: border-box;
          min-block-size: 2rem;
          max-inline-size: min(20rem, calc(100vw - 2rem));
          padding: 0.4375rem 0.75rem;
          border-radius: var(--fp-radius-s);
          corner-shape: var(--fp-corner-shape);
          outline: 1px solid transparent;
          background: var(--fp-ink);
          box-shadow: var(--fp-top-light);
          color: var(--fp-ink-text-strong);
          font-family: var(--fp-font-body);
          font-size: var(--fp-ui-fsize-caption);
          line-height: 1.5;
        }
        .tip[data-open],
        .tip:popover-open {
          display: block;
        }
        :host([hydrated]) .tip {
          transition:
            opacity var(--fp-motion-fast) var(--fp-motion-ease-out),
            translate var(--fp-motion-fast) var(--fp-motion-ease-out),
            display var(--fp-motion-fast) allow-discrete,
            overlay var(--fp-motion-fast) allow-discrete;
        }
        @starting-style {
          .tip:popover-open {
            opacity: 0;
            translate: 0 2px;
          }
        }
        .arrow {
          position: absolute;
          inline-size: 1.25rem;
          block-size: 0.625rem;
          overflow: visible;
          fill: var(--fp-ink);
        }
        .arrow .light {
          fill: none;
        }
        .tip[data-arrow="false"] .arrow,
        .tip[data-liquid="true"] .arrow {
          display: none;
        }
        .tip[data-liquid="true"] .bubble {
          box-shadow: none;
        }
        .tip[data-placement^="top"] .arrow {
          inset-block-start: calc(100% - 1px);
          inset-inline-start: calc(50% - 0.625rem);
        }
        .tip[data-placement^="bottom"] .arrow {
          inset-block-start: calc(1.5px - 0.625rem);
          inset-inline-start: calc(50% - 0.625rem);
          rotate: 180deg;
        }
        .tip[data-placement^="bottom"] .arrow .light {
          stroke: var(--fp-ink-rim);
          stroke-opacity: 0.35;
          stroke-width: 1;
        }
        .tip[data-placement^="left"] .arrow {
          inset-inline-start: calc(100% - 0.3125rem - 1px);
          inset-block-start: calc(50% - 0.3125rem);
          rotate: -90deg;
        }
        .tip[data-placement^="right"] .arrow {
          inset-inline-start: calc(1px - 0.9375rem);
          inset-block-start: calc(50% - 0.3125rem);
          rotate: 90deg;
        }
        .tip[data-placement="top-start"] .arrow,
        .tip[data-placement="bottom-start"] .arrow {
          inset-inline-start: 0.5rem;
        }
        .tip[data-placement="top-end"] .arrow,
        .tip[data-placement="bottom-end"] .arrow {
          inset-inline-start: calc(100% - 1.75rem);
        }
        .tip[data-placement="left-start"] .arrow,
        .tip[data-placement="right-start"] .arrow {
          inset-block-start: 0.6875rem;
        }
        .tip[data-placement="left-end"] .arrow,
        .tip[data-placement="right-end"] .arrow {
          inset-block-start: calc(100% - 1.3125rem);
        }
      </style>
      <slot data-fp-part="trigger-slot"></slot>
      <div
        class="tip"
        part="tip"
        popover="hint"
        data-fp-part="tooltip"
        tabindex="-1"
        aria-hidden="true"
        data-arrow="${this.arrow}"
        data-placement="${this.placement}"
      >
        <span class="bubble" part="bubble">
          <span class="body"><slot name="content">${this.content}</slot></span>
          <svg class="arrow" part="arrow" viewBox="0 0 20 10" aria-hidden="true">
            <path
              d="M0 0C5.4 0 7.4 2 8 4C8.5 5.3 7.3 6.1 7.3 7.3C7.3 8.8 8.5 10 10 10C11.5 10 12.7 8.8 12.7 7.3C12.7 6.1 11.5 5.3 12 4C12.6 2 14.6 0 20 0Z"
            />
            <path
              class="light"
              d="M0 0C5.4 0 7.4 2 8 4C8.5 5.3 7.3 6.1 7.3 7.3C7.3 8.8 8.5 10 10 10C11.5 10 12.7 8.8 12.7 7.3C12.7 6.1 11.5 5.3 12 4C12.6 2 14.6 0 20 0"
            />
          </svg>
        </span>
      </div>
    `;
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    const root = this.shadowRoot!;
    const tip = root.querySelector<HTMLDivElement>("[data-fp-part='tooltip']")!;
    const triggerSlot = root.querySelector<HTMLSlotElement>("[data-fp-part='trigger-slot']")!;
    this.tipRef = tip;
    this.triggerSlotRef = triggerSlot;
    if (supportsTipPopover(tip)) {
      tip.setAttribute("popover", "hint");
    }
    tip.addEventListener("toggle", (event: Event) => {
      const toggle = event as ToggleEvent;
      if (toggle.newState === "closed" && this.presented) {
        this.open = false;
      }
    });
    triggerSlot.addEventListener("slotchange", () => this.bindTrigger());
    root
      .querySelector("slot[name='content']")
      ?.addEventListener("slotchange", () => this.syncDescription());
    this.bindTrigger();
    this.bindHostListeners();
    this.warnEmptyContent();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.reassertTip();
    this.syncDescription();
    if (this.disabled && this.open) {
      this.open = false;
      return;
    }
    const tip = this.tipRef;
    if (this.open && !this.presented && tip) {
      this.presented = true;
      window.clearTimeout(this.retractTimer);
      this.bindGlobalListeners();
      if (this.drop && tip.matches(":popover-open")) {
        this.positionTip();
        this.drop.open();
        emit(this, "show", { detail: {} });
        return;
      }
      if (supportsTipPopover(tip)) {
        tip.showPopover();
      } else {
        tip.setAttribute("data-open", "");
      }
      this.positionTip();
      this.mountDrop();
      emit(this, "show", { detail: {} });
    } else if (!this.open && this.presented) {
      this.presented = false;
      lastHiddenAt = Date.now();
      this.unbindGlobalListeners();
      if (this.drop?.mode === "webgl" && tip && !prefersReducedMotion()) {
        this.drop.close();
        this.retractTimer = window.setTimeout(
          () => this.finishHide(),
          TIP_RETRACT_MS / getMotionSpeed(),
        );
      } else {
        this.finishHide();
      }
      emit(this, "hide", { detail: {} });
    }
  }

  /** Restores tooltip visibility after rendering. */
  private reassertTip(): void {
    const tip = this.tipRef;
    if (!tip) return;
    if (supportsTipPopover(tip)) {
      if (tip.getAttribute("popover") !== "hint") tip.setAttribute("popover", "hint");
    } else {
      tip.toggleAttribute("data-open", this.open);
    }
    if (this.presented) {
      this.positionTip();
      this.drop?.place();
    }
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.clearTimers();
    window.clearTimeout(this.retractTimer);
    this.disposeDrop();
    if (this.presented) {
      this.presented = false;
      this.unbindGlobalListeners();
    }
  }

  /** Opens the tooltip. `immediate` skips the wait. */
  show(
    options: {
      /** Skips the delay when true. */
      immediate?: boolean;
    } = {},
  ): void {
    if (this.disabled || this.open) return;
    window.clearTimeout(this.hideTimer);
    window.clearTimeout(this.showTimer);
    const delay = options.immediate ? 0 : this.skipDelay() ? 0 : this.openDelay;
    if (delay === 0) {
      this.open = true;
      return;
    }
    this.showTimer = window.setTimeout(() => {
      if (!this.disabled && !this.open) this.open = true;
    }, delay);
  }

  /** Closes the tooltip. `immediate` skips the wait. */
  hide(
    options: {
      /** Skips the delay when true. */
      immediate?: boolean;
    } = {},
  ): void {
    this.clearTimers();
    const delay = options.immediate ? 0 : this.closeDelay;
    if (delay === 0) {
      if (this.open) this.open = false;
      return;
    }
    this.hideTimer = window.setTimeout(() => {
      if (this.open) this.open = false;
    }, delay);
  }

  /** Opens the tooltip when closed, and closes it when open. */
  toggle(): void {
    if (this.open) {
      this.hide({ immediate: true });
    } else {
      this.show({ immediate: true });
    }
  }

  /** Element that activates the tooltip. */
  get triggerElement(): HTMLElement | null {
    const assigned = this.triggerSlotRef?.assignedElements({ flatten: true }) ?? [];
    return assigned.find((el): el is HTMLElement => el instanceof HTMLElement) ?? null;
  }

  /** Checks whether another tooltip was hidden recently. */
  private skipDelay(): boolean {
    return Date.now() - lastHiddenAt < SKIP_DELAY_WINDOW_MS;
  }

  private description: HTMLSpanElement | null = null;
  private drop: DropPopoverHandle | null = null;
  private retractTimer = 0;

  /** Connects the tooltip to its assigned trigger. */
  private bindTrigger(): void {
    const trigger = this.triggerElement;
    if (!trigger) return;
    this.description ??= Object.assign(document.createElement("span"), {
      id: `fp-tooltip-${++tooltipSequence}`,
      hidden: true,
    });
    this.syncDescription();
    if (this.description.parentNode !== this) this.append(this.description);
    const focusable =
      trigger.querySelector<HTMLElement>("button, a[href], input, select, textarea, [tabindex]") ??
      trigger;
    focusable.setAttribute("aria-describedby", this.description.id);
  }

  /** Updates the trigger’s accessible description. */
  private syncDescription(): void {
    if (!this.description) return;
    const slot = this.shadowRoot?.querySelector<HTMLSlotElement>("slot[name='content']");
    const slotted = slot?.assignedNodes() ?? [];
    const text = slotted.length
      ? slotted
          .map((node) => node.textContent)
          .join("")
          .trim()
      : this.content;
    if (this.description.textContent !== text) this.description.textContent = text;
  }

  /** Initializes the animated tooltip transition. */
  private mountDrop(): void {
    this.disposeDrop();
    const tip = this.tipRef;
    const trigger = this.triggerElement;
    const bubble = tip?.querySelector<HTMLElement>(".bubble");
    if (!tip || !trigger || !bubble) return;
    const placement = tip.dataset.placement ?? "";
    const vertical = placement.startsWith("bottom") || placement.startsWith("top");
    if (!vertical || prefersReducedMotion()) return;
    this.drop = mountDropPopover(trigger, bubble, {
      variant: "fall",
      loop: true,
      wire: false,
      describing: true,
      container: tip,
      corner: 8,
    });
    tip.dataset.liquid = String(this.drop.mode === "webgl");
    this.drop.open();
  }

  /** Takes the bubble off screen once its drop has drawn back. */
  private finishHide(): void {
    this.disposeDrop();
    const tip = this.tipRef;
    if (!tip) return;
    if (!supportsTipPopover(tip)) tip.removeAttribute("data-open");
    else if (tip.matches(":popover-open")) tip.hidePopover();
  }

  /** Releases the tooltip transition controller. */
  private disposeDrop(): void {
    this.drop?.dispose();
    this.drop = null;
    if (this.tipRef) delete this.tipRef.dataset.liquid;
  }

  /** Warns when the tooltip has no descriptive text. */
  private warnEmptyContent(): void {
    const contentSlot = this.shadowRoot?.querySelector<HTMLSlotElement>("slot[name='content']");
    if (this.content === "" && (contentSlot?.assignedElements().length ?? 0) === 0) {
      this.warnMissingAccessibleName();
    }
  }

  /** Attaches input handlers to the host. */
  private bindHostListeners(): void {
    const on = (kind: string, act: () => void) => () => {
      if (this.trigger.split(" ").includes(kind)) act();
    };
    this.addEventListener(
      "pointerenter",
      on("hover", () => this.show()),
    );
    this.addEventListener(
      "pointerleave",
      on("hover", () => this.hide()),
    );
    this.addEventListener(
      "focusin",
      on("focus", () => this.show()),
    );
    this.addEventListener(
      "focusout",
      on("focus", () => this.hide({ immediate: true })),
    );
  }

  /** Observes interactions and layout changes outside the host. */
  private bindGlobalListeners(): void {
    this.reposition = () => {
      if (this.placeFrame) return;
      this.placeFrame = requestAnimationFrame(() => {
        this.placeFrame = 0;
        if (!this.presented) return;
        this.positionTip();
        this.drop?.place();
      });
    };
    window.addEventListener("scroll", this.reposition, { capture: true, passive: true });
    window.addEventListener("resize", this.reposition, { passive: true });
    const popoverMode = this.tipRef ? supportsTipPopover(this.tipRef) : false;
    if (!popoverMode) {
      this.onDocumentPointerDown = (event: Event) => {
        if (!event.composedPath().includes(this)) this.hide({ immediate: true });
      };
      document.addEventListener("pointerdown", this.onDocumentPointerDown, true);
    }
    this.onDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && this.open) {
        event.preventDefault();
        this.hide({ immediate: true });
      }
    };
    document.addEventListener("keydown", this.onDocumentKeyDown, true);
  }

  /** Removes document and viewport listeners. */
  private unbindGlobalListeners(): void {
    if (this.placeFrame) {
      cancelAnimationFrame(this.placeFrame);
      this.placeFrame = 0;
    }
    if (this.reposition) {
      window.removeEventListener("scroll", this.reposition, { capture: true });
      window.removeEventListener("resize", this.reposition);
      this.reposition = null;
    }
    if (this.onDocumentPointerDown) {
      document.removeEventListener("pointerdown", this.onDocumentPointerDown, true);
      this.onDocumentPointerDown = null;
    }
    if (this.onDocumentKeyDown) {
      document.removeEventListener("keydown", this.onDocumentKeyDown, true);
      this.onDocumentKeyDown = null;
    }
  }

  /** Aligns the tooltip with its trigger. */
  private positionTip(): void {
    const tip = this.tipRef;
    const trigger = this.triggerElement;
    if (!tip || !trigger) return;
    const triggerRect = trigger.getBoundingClientRect();
    const placement = isOverlayPlacement(this.placement) ? this.placement : "top";
    const position = computeOverlayPosition(
      triggerRect,
      { width: tip.offsetWidth, height: tip.offsetHeight },
      placement,
      { margin: TOOLTIP_MARGIN, padding: TIP_VIEWPORT_PADDING },
    );
    tip.style.left = `${position.left}px`;
    tip.style.top = `${position.top}px`;
    tip.dataset.placement = position.placement;
  }

  /** Cancels scheduled visibility changes. */
  private clearTimers(): void {
    window.clearTimeout(this.showTimer);
    window.clearTimeout(this.hideTimer);
  }
}

FpTooltip.define();

const iconInfo: FpIconData = {
  name: "info",
  paths: {
    regular: [
      {
        d: "M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm16-40a8,8,0,0,1-8,8,16,16,0,0,1-16-16V128a8,8,0,0,1,0-16,16,16,0,0,1,16,16v40A8,8,0,0,1,144,176ZM112,84a12,12,0,1,1,12,12A12,12,0,0,1,112,84Z",
      },
    ],
  },
};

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
 * Registers `<fp-select>` and exports the corresponding element class.
 *
 * @module
 */

FpIcon.provide([iconInfo]);

function supportsPopover(el: HTMLElement): boolean {
  return typeof el.showPopover === "function";
}

const TYPEAHEAD_RESET_MS = 1000;
const PAGE_JUMP = 10;
const PANEL_MARGIN = 6;
const POUR_GAP = 15;
const VIEWPORT_PADDING = 8;

let panelSequence = 0;

type InitialFocus = "selected-first" | "first" | "last";

function nextTypeaheadMatch(
  labels: string[],
  search: string,
  currentLabel: string | null,
): string | null {
  if (labels.length === 0 || search === "") return null;
  const isRepeated = search.length > 1 && Array.from(search).every((char) => char === search[0]);
  const needle = (isRepeated ? search[0]! : search).toLowerCase();
  const startIndex = currentLabel ? Math.max(labels.indexOf(currentLabel), 0) : 0;
  let wrapped = labels.map((_, index) => labels[(startIndex + index) % labels.length]!);
  if (needle.length === 1 && currentLabel !== null) {
    wrapped = wrapped.filter((label) => label !== currentLabel);
  }
  return wrapped.find((label) => label.toLowerCase().startsWith(needle)) ?? null;
}

/**
 * Picks one value, or several, from a list of `fp-option`s in an ink menu.
 *
 * Anatomy from `02.11 Select` and `05.03 Menu` in `design/fluid-plasma.figcraft`.
 *
 * @attr {boolean} hide-label - Keeps the label for assistive technology and hides it on screen.
 * @slot - The options.
 * @slot title - A heading above the options.
 * @slot empty - Shown when there is no option. Defaults to "No results".
 */
class FpSelect extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-select";
  /** Enables rendering into a shadow root. */
  static override shadow = "open" as const;
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "value",
    "label",
    "placeholder",
    "placement",
    "multiple",
    "disabled",
    "required",
    "error",
    "open",
    "help",
    "optional",
    "info",
    "size",
    "loading",
  ];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "[data-fp-part='field']";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["change", "open", "close"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default", "title", "empty"];
  /** Opts this custom element into native form association. */
  static formAssociated: boolean = true;

  /** Value of the current selection. */
  value: string = "";
  /** Visible label above the trigger, and its accessible name. @property */
  label: string = "";
  /** Hint displayed while the field is empty. */
  placeholder: string = "";
  /** Preferred side and alignment relative to the trigger. */
  placement: OverlayPlacement = "bottom-start";
  /** Allows more than one selected option. */
  multiple: boolean = false;
  /** Prevents user interaction. */
  disabled: boolean = false;
  /** Requires a value for form submission. */
  required: boolean = false;
  /** Error message; marks the field invalid while set. @property */
  error: string = "";
  /** Whether the panel is open. */
  open: boolean = false;
  /** Hint shown below the trigger. @property */
  help: string = "";
  /** Marks the field as optional beside its label. @property */
  optional: boolean = false;
  /** Extra explanation, shown in a tooltip beside the label. @property */
  info: string = "";
  /** Trigger height. `xs` is the compact 32px that matches a small toggle group. @property */
  size: "xs" | "s" | "m" | "l" = "m";
  /** Shows a spinner while the options load. @property */
  loading: boolean = false;

  private readonly panelId = `fp-select-panel-${++panelSequence}`;
  private readonly messageId = `${this.panelId}-message`;
  private readonly labelInfo = new LabelInfo();
  private readonly triggerSpinner = new SpinnerSlot();
  private readonly panelSpinner = new SpinnerSlot();
  private panelRef: HTMLDivElement | null = null;
  private anchored: Anchored | null = null;
  private firstContent: ReturnType<typeof html> | null = null;
  private contentMarkup = "";
  private itemsSlotRef: HTMLSlotElement | null = null;
  private items: FpOption[] = [];
  private selectedValues: string[] = [];
  private restoreValues: string[] | null = null;
  private presented = false;
  private pendingInitialFocus: InitialFocus | null = null;
  private pendingTypeahead: string | null = null;
  private typeaheadString = "";
  private typeaheadTimer = 0;
  private reposition: (() => void) | null = null;
  private onDocumentPointerDown: ((event: Event) => void) | null = null;
  private onDocumentKeyDown: ((event: KeyboardEvent) => void) | null = null;

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const message = this.error || this.help;
    const list = this.loading ? "loading" : this.items.length > 0 ? "items" : "empty";
    return html`
      <style>
        :host {
          --_height: var(--fp-control-height-s);
          --_radius: var(--fp-radius-m);
          --_pad: 1rem;
          --_font: var(--fp-ui-fsize-field);
          display: inline-grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 0.375rem;
          position: relative;
          vertical-align: top;
          inline-size: var(--fp-select-width, 16rem);
          max-inline-size: 100%;
          color: var(--fp-text-default);
          font-family: var(--fp-font-body);
          font-size: var(--_font);
        }
        :host([size="xs"]) {
          --_height: var(--fp-ui-control-height);
          --_radius: calc(var(--fp-radius-m) * 0.75);
          --_pad: 0.625rem;
          --_font: var(--fp-ui-fsize-caption);
        }
        :host([size="s"]) {
          --_height: var(--fp-ui-row-height);
          --_radius: calc(var(--fp-radius-m) * 0.75);
          --_pad: 0.75rem;
          --_font: var(--fp-ui-fsize-small);
        }
        :host([size="l"]) {
          --_height: var(--fp-control-height-l);
          --_font: var(--fp-fsize-0);
        }
        .label-row {
          display: flex;
          align-items: center;
          gap: 0.25rem;
          min-inline-size: 0;
          font-size: var(--fp-ui-fsize-caption);
          line-height: 1.25;
          color: var(--fp-text-muted);
        }
        .label-row[data-empty="true"],
        .optional[data-show="false"],
        .info-slot:empty,
        .message[data-kind="none"] {
          display: none;
        }
        :host([required]) .label::after {
          content: " *";
          color: var(--fp-status-error);
        }
        :host([hide-label]) .label-row {
          position: absolute;
          inline-size: 1px;
          block-size: 1px;
          overflow: hidden;
          clip-path: inset(50%);
          white-space: nowrap;
        }
        .info {
          display: inline-grid;
          place-items: center;
          padding: 0;
          border: 0;
          border-radius: var(--fp-radius-pill);
          background: transparent;
          color: inherit;
          font-size: 0.875rem;
          cursor: help;
        }
        .info:focus-visible {
          outline: 2px solid transparent;
          box-shadow: var(--fp-halo-page-focus);
        }
        .field {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          box-sizing: border-box;
          inline-size: 100%;
          min-block-size: var(--_height);
          padding: 0.25rem var(--_pad);
          border-radius: var(--_radius);
          corner-shape: var(--fp-corner-shape);
          outline: 1px solid transparent;
          background: var(--fp-ink);
          box-shadow: var(--fp-top-light);
          color: var(--fp-ink-text-strong);
          line-height: 1.4;
          text-align: start;
          cursor: pointer;
          transition:
            box-shadow 180ms var(--fp-motion-ease-snap),
            outline-color 180ms var(--fp-motion-ease-snap),
            background-color 120ms ease;
        }
        .field:hover {
          background: var(--fp-ink-hover);
        }
        .field:focus-visible,
        :host([data-state="open"]) .field {
          outline-width: 2px;
          box-shadow: var(--fp-top-light), var(--fp-halo-ink-focus);
        }
        :host([error]) .field,
        :host([error]) .field:focus-visible {
          box-shadow: var(--fp-top-light), var(--fp-halo-ink-error);
        }
        :host([disabled]) .field {
          background: var(--fp-button-disabled);
          box-shadow: none;
          color: var(--fp-text-inactive);
          cursor: not-allowed;
        }
        .content {
          display: contents;
        }
        .value,
        .placeholder {
          flex: 1;
          min-inline-size: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .placeholder {
          color: var(--fp-ink-text);
        }
        :host([disabled]) .placeholder {
          color: inherit;
        }
        .chips {
          flex: 1;
          min-inline-size: 0;
          display: flex;
          flex-wrap: wrap;
          gap: 0.375rem;
        }
        .chip {
          display: inline-flex;
          align-items: center;
          gap: 0.375rem;
          min-block-size: 1.6875rem;
          padding-inline: 0.625rem 0.5rem;
          border-radius: var(--fp-radius-s);
          corner-shape: var(--fp-corner-shape);
          background: var(--fp-ink-line);
          font-size: var(--fp-ui-fsize-small);
          line-height: 1.2;
        }
        .chip-label {
          text-box: trim-both cap alphabetic;
        }
        .chip-remove {
          display: inline-grid;
          place-items: center;
          padding: 0.0625rem;
          border: 0;
          border-radius: var(--fp-radius-pill);
          background: transparent;
          color: var(--fp-ink-text);
          cursor: pointer;
        }
        .chip-remove:hover {
          color: var(--fp-ink-text-strong);
        }
        .chip-remove:focus-visible {
          outline: 2px solid transparent;
          box-shadow: var(--fp-halo-ink-focus);
        }
        .chip-remove svg {
          inline-size: 0.6875rem;
          block-size: 0.6875rem;
        }
        .caret {
          flex: none;
          color: var(--fp-ink-text);
          transition: rotate 180ms var(--fp-motion-ease-snap);
        }
        :host([data-state="open"]) .caret {
          rotate: 180deg;
        }
        .busy {
          display: none;
          flex: none;
          inline-size: 1rem;
          block-size: 1rem;
        }
        :host([loading]) .busy {
          display: inline-grid;
          place-items: center;
        }
        :host([loading]) .caret {
          display: none;
        }
        .message {
          margin: 0;
          font-size: var(--fp-ui-fsize-caption);
          line-height: 1.25;
          color: var(--fp-text-muted);
        }
        .message[data-kind="error"] {
          color: var(--fp-status-error);
        }
        :host([disabled]) :is(.label-row, .message) {
          color: var(--fp-text-inactive);
        }
        .layer {
          position: fixed;
          inset: auto;
          margin: 0;
          padding: 0;
          border: 0;
          background: transparent;
          overflow: visible;
          display: none;
        }
        .layer[data-open],
        .layer:popover-open {
          display: block;
        }
        .layer[data-closing] {
          pointer-events: none;
        }
        .layer[data-liquid="true"] > .panel {
          box-shadow: none;
        }
        .panel {
          position: relative;
          display: flex;
          flex-direction: column;
          box-sizing: border-box;
          min-inline-size: 10rem;
          max-inline-size: calc(100vw - 1rem);
          padding: 0;
          border: 0;
          border-radius: var(--fp-menu-radius);
          corner-shape: var(--fp-corner-shape);
          outline: 1px solid transparent;
          background: var(--fp-ink);
          box-shadow: var(--fp-top-light);
          color: var(--fp-ink-text-strong);
          color-scheme: dark;
          font-family: var(--fp-font-body);
          font-size: var(--fp-ui-fsize-label);
          overflow: hidden;
        }
        @media (prefers-reduced-motion: reduce) {
          .field,
          .caret {
            transition: none;
          }
        }
        .panel-title {
          padding: 0.625rem 1rem 0;
          font-size: var(--fp-ui-fsize-count);
          color: var(--fp-ink-text);
        }
        .panel-title[hidden] {
          display: none;
        }
        .panel-items {
          flex: 1;
          min-block-size: 0;
          overflow-y: auto;
          overscroll-behavior: contain;
          padding: var(--fp-menu-inset);
          display: flex;
          flex-direction: column;
          gap: 0.125rem;
        }
        .empty,
        .pending {
          display: none;
          align-items: center;
          gap: 0.625rem;
          padding: 1rem 1.125rem;
          color: var(--fp-ink-text);
        }
        .panel[data-list="empty"] .empty,
        .panel[data-list="loading"] .pending {
          display: flex;
        }
        .panel[data-list="empty"] .panel-items,
        .panel[data-list="loading"] .panel-items {
          display: none;
        }
        .pending-spinner {
          display: inline-grid;
          place-items: center;
          inline-size: 1rem;
          block-size: 1rem;
        }
        ::slotted(fp-option) {
          display: flex;
          flex: none;
          align-items: center;
          gap: 0.625rem;
          box-sizing: border-box;
          min-block-size: var(--fp-ui-row-height);
          padding: 0.25rem 0.625rem;
          border-radius: var(--fp-menu-row-radius);
          corner-shape: var(--fp-corner-shape);
          outline: 1px solid transparent;
          line-height: 1.3;
          cursor: pointer;
        }
        ::slotted(fp-option:hover) {
          background: var(--fp-ink-line);
        }
        ::slotted(fp-option:focus-visible) {
          outline-width: 2px;
          box-shadow: var(--fp-halo-ink-focus);
        }
        ::slotted(fp-option[aria-disabled="true"]) {
          background: transparent;
          color: var(--fp-text-inactive);
          cursor: not-allowed;
        }
        ::slotted(fp-option[type="title"]) {
          min-block-size: 1.75rem;
          padding-block: 0.25rem 0;
          background: transparent;
          color: var(--fp-ink-text);
          font-size: var(--fp-ui-fsize-count);
          cursor: default;
        }
        ::slotted(fp-option[type="divider"]) {
          min-block-size: 0;
          block-size: 1px;
          margin: 0.25rem 0.625rem;
          padding: 0;
          border-radius: 0;
          background: var(--fp-ink-line);
          cursor: default;
        }
      </style>
      <div class="label-row" part="label-row" data-empty="${this.label ? "false" : "true"}">
        <span class="label" part="label" data-fp-part="label">${this.label}</span>
        <span class="optional" part="optional" data-show="${this.optional ? "true" : "false"}"
          >Optional</span
        >
        <span class="info-slot"></span>
      </div>
      <div
        class="field"
        part="field"
        data-fp-part="field"
        role="combobox"
        tabindex="${this.disabled ? "-1" : "0"}"
        aria-haspopup="listbox"
        aria-expanded="${this.open ? "true" : "false"}"
        aria-controls="${this.panelId}"
        aria-label="${this.label || this.placeholder || "select"}"
        aria-describedby="${message ? this.messageId : ""}"
        aria-invalid="${this.error ? "true" : "false"}"
        aria-required="${this.required ? "true" : "false"}"
        aria-busy="${this.loading ? "true" : "false"}"
        aria-disabled="${this.disabled ? "true" : "false"}"
      >
        <span class="content">${(this.firstContent ??= this.renderContent())}</span>
        <span class="busy" aria-hidden="true"></span>
        <svg class="caret" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path
            d="M4 6l4 4 4-4"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </div>
      <div class="layer" popover="manual" data-fp-part="layer">
        <div
          class="panel"
          id="${this.panelId}"
          part="panel"
          data-fp-part="panel"
          role="listbox"
          tabindex="-1"
          aria-multiselectable="${this.multiple ? "true" : "false"}"
          data-list="${list}"
          data-placement="${this.placement}"
        >
          <div class="panel-title" part="panel-title" data-fp-part="panel-title" hidden>
            <slot name="title" data-fp-part="title"></slot>
          </div>
          <div class="panel-items" part="panel-items">
            <slot data-fp-part="items"></slot>
          </div>
          <div class="empty" part="empty"><slot name="empty">No results</slot></div>
          <div class="pending" part="loading">
            <span class="pending-spinner" aria-hidden="true"></span>
            Loading
          </div>
        </div>
      </div>
      <p
        class="message"
        part="message"
        id="${this.messageId}"
        data-kind="${this.error ? "error" : this.help ? "help" : "none"}"
      >
        ${message}
      </p>
    `;
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    const root = this.shadowRoot!;
    const panel = root.querySelector<HTMLDivElement>("[data-fp-part='panel']")!;
    const itemsSlot = root.querySelector<HTMLSlotElement>("[data-fp-part='items']")!;
    const titleSlot = root.querySelector<HTMLSlotElement>("[data-fp-part='title']")!;
    this.bindPanel(panel);
    this.bindItems(itemsSlot);
    this.bindTitle(titleSlot);
    this.bindHostListeners();
    if (this.label === "" && this.placeholder === "") {
      this.warnMissingAccessibleName();
    }
    this.refreshItems();
    this.initSelection();
    this.restoreValues = [...this.selectedValues];
    this.updateFormState(false);
  }

  /** Prepares component state before Elena updates the DOM. */
  override willUpdate(): void {
    this.setAttribute("data-shape", this.multiple ? "multi" : "single");
    if (!this.multiple && this.selectedValues.length > 1) {
      this.applyValues(this.selectedValues.slice(0, 1), { emitChange: false });
    }
    this.syncSelectionFromValue();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.syncHostState();
    this.syncFieldParts();
    this.reassertPanel();
    if (this.disabled && this.open) {
      this.open = false;
      return;
    }
    const panel = this.panelElement();
    if (this.open && !this.presented && panel) {
      this.presented = true;
      this.bindGlobalListeners();
      if (supportsPopover(panel)) {
        this.pour(panel).show();
      } else {
        this.layerElement(panel).setAttribute("data-open", "");
        this.positionPanel();
      }
      this.focusInitialOption();
      if (this.pendingTypeahead !== null) {
        const key = this.pendingTypeahead;
        this.pendingTypeahead = null;
        this.runTypeahead(key);
      }
      emit(this, "open", { detail: {} });
    } else if (!this.open && this.presented) {
      this.presented = false;
      this.unbindGlobalListeners();
      this.anchored?.hide();
      if (panel) this.layerElement(panel).removeAttribute("data-open");
      this.resetTypeahead();
      this.pendingTypeahead = null;
      emit(this, "close", { detail: {} });
    }
  }

  /** Chooses single-value or chip markup for the field. */
  private renderContent(): ReturnType<typeof html> {
    return this.multiple ? this.renderChips() : this.renderValue();
  }

  /** Updates field labels, messages and loading indicators. */
  private syncFieldParts(): void {
    if (!this.isConnected) return;
    const root = this.shadowRoot;
    const content = root?.querySelector(".content");
    const markup = String(this.renderContent());
    if (content && markup !== this.contentMarkup) {
      this.contentMarkup = markup;
      const held = root!.activeElement as HTMLElement | null;
      const value = held?.dataset.value;
      const index = [...content.querySelectorAll(".chip-remove")].indexOf(held!);
      content.innerHTML = markup;
      if (index >= 0) {
        const chips = [...content.querySelectorAll<HTMLElement>(".chip-remove")];
        const next =
          chips.find((chip) => chip.dataset.value === value) ??
          chips[Math.min(index, chips.length - 1)];
        (next ?? this.element)?.focus({ preventScroll: true });
      }
    }
    const spinner = { variant: "moon", tone: "accent", size: 16 } as const;
    this.labelInfo.sync(root?.querySelector(".info-slot"), this.info, this.label);
    this.triggerSpinner.sync(this.loading ? (root?.querySelector(".busy") ?? null) : null, spinner);
    this.panelSpinner.sync(
      this.loading && this.open ? (root?.querySelector(".pending-spinner") ?? null) : null,
      spinner,
    );
  }

  /** Restores panel attributes and position after a render. */
  private reassertPanel(): void {
    const panel = this.panelElement();
    if (!panel) return;
    if (supportsPopover(panel)) {
      this.layerElement(panel).setAttribute("popover", "manual");
    } else {
      this.layerElement(panel).removeAttribute("popover");
      this.layerElement(panel).toggleAttribute("data-open", this.open);
    }
    if (this.presented) {
      this.positionPanel();
    }
    const title = this.shadowRoot?.querySelector<HTMLElement>("[data-fp-part='panel-title']");
    if (title) {
      const titleSlot = this.shadowRoot?.querySelector<HTMLSlotElement>("slot[name='title']");
      title.toggleAttribute("hidden", (titleSlot?.assignedElements().length ?? 0) === 0);
    }
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resetTypeahead();
    this.triggerSpinner.dispose();
    this.panelSpinner.dispose();
    this.anchored?.dispose();
    this.anchored = null;
    if (this.presented) {
      this.presented = false;
      this.unbindGlobalListeners();
    }
  }

  /** Values of the currently selected options. */
  get values(): string[] {
    return [...this.selectedValues];
  }

  /** Option elements in the current selection. */
  get selectedOptions(): FpOption[] {
    return this.items.filter((option) => this.selectedValues.includes(option.value));
  }

  /** Opens the options panel. */
  openPanel(): void {
    if (this.disabled || this.open) return;
    this.open = true;
  }

  /** Closes the options panel. */
  closePanel(
    options: {
      /** Returns focus to the trigger. */
      refocus?: boolean;
    } = {},
  ): void {
    if (!this.open) return;
    this.open = false;
    if (options.refocus ?? true) {
      this.element?.focus({ preventScroll: true });
    }
  }

  /** Switches the options panel between open and closed. */
  togglePanel(): void {
    if (this.open) {
      this.closePanel();
    } else {
      this.openPanel();
    }
  }

  /** Checks form constraints and returns whether the control is valid. */
  checkValidity(): boolean {
    return checkValidity(this);
  }

  /** Checks constraints and asks the browser to present any validation error. */
  reportValidity(): boolean {
    return reportValidity(this);
  }

  /** Restores the initial field state when its form resets. */
  formResetCallback(): void {
    this.applyValues(this.restoreValues ?? [], { emitChange: false });
  }

  /** Applies the disabled state inherited from the form or fieldset. */
  formDisabledCallback(disabled: boolean): void {
    this.disabled = disabled;
  }

  /** Restores the value supplied by the browser after navigation or autofill. */
  formStateRestoreCallback(state: string | FormData): void {
    if (typeof state === "string") {
      this.applyValues(state === "" ? [] : state.split(","), { emitChange: false });
      return;
    }
    const values: string[] = [];
    for (const entry of state.entries()) {
      if (typeof entry[1] === "string") values.push(entry[1]);
    }
    this.applyValues(values, { emitChange: false });
  }

  /** Stores the listbox panel reference. */
  private bindPanel(panel: HTMLDivElement): void {
    this.panelRef = panel;
    if (!supportsPopover(panel)) this.layerElement(panel).removeAttribute("popover");
  }

  /** Resolves the panel’s overlay container. */
  private layerElement(panel: HTMLElement): HTMLElement {
    return panel.parentElement!;
  }

  /** Creates or reuses the anchored transition controller. */
  private pour(panel: HTMLDivElement): Anchored {
    return (this.anchored ??= new Anchored({
      host: this,
      layer: this.layerElement(panel),
      panel,
      trigger: this.element!,
      variant: "fall",
      corner: parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 22,
      gap: prefersReducedMotion() ? PANEL_MARGIN : POUR_GAP,
      placement: () => this.overlayPlacement(),
      fit: () => this.fitPanel(),
    }));
  }

  /** Resolves the requested panel placement. */
  private overlayPlacement(): OverlayPlacement {
    return isOverlayPlacement(this.placement) ? this.placement : "bottom-start";
  }

  /** Observes changes to the options slot. */
  private bindItems(slot: HTMLSlotElement): void {
    this.itemsSlotRef = slot;
    slot.addEventListener("slotchange", () => {
      this.refreshItems();
      this.syncOptionSelection();
      this.requestUpdate();
    });
  }

  /** Tracks the slotted panel heading. */
  private bindTitle(slot: HTMLSlotElement): void {
    const title = this.shadowRoot!.querySelector<HTMLElement>("[data-fp-part='panel-title']")!;
    const sync = () => {
      title.toggleAttribute("hidden", slot.assignedElements().length === 0);
    };
    slot.addEventListener("slotchange", sync);
    sync();
  }

  /** Attaches input handlers to the host. */
  private bindHostListeners(): void {
    this.addEventListener("keydown", (event) => this.handleKeydown(event));
    this.addEventListener("click", (event) => this.handleClick(event));
    this.addEventListener("focusout", (event) => this.handleFocusout(event));
  }

  /** Observes interactions and layout changes outside the host. */
  private bindGlobalListeners(): void {
    this.reposition = () => this.positionPanel();
    if (!supportsPopover(this.panelRef!)) {
      window.addEventListener("scroll", this.reposition, { capture: true, passive: true });
      window.addEventListener("resize", this.reposition, { passive: true });
    }
    {
      this.onDocumentPointerDown = (event: Event) => {
        if (!event.composedPath().includes(this)) {
          this.closePanel({ refocus: false });
        }
      };
      this.onDocumentKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape" && this.open) {
          event.preventDefault();
          this.closePanel();
        }
      };
      document.addEventListener("pointerdown", this.onDocumentPointerDown, true);
      document.addEventListener("keydown", this.onDocumentKeyDown, true);
    }
  }

  /** Removes document and viewport listeners. */
  private unbindGlobalListeners(): void {
    if (this.reposition) {
      window.removeEventListener("scroll", this.reposition, { capture: true });
      window.removeEventListener("resize", this.reposition);
      this.reposition = null;
    }
    if (this.onDocumentPointerDown && this.onDocumentKeyDown) {
      document.removeEventListener("pointerdown", this.onDocumentPointerDown, true);
      document.removeEventListener("keydown", this.onDocumentKeyDown, true);
      this.onDocumentPointerDown = null;
      this.onDocumentKeyDown = null;
    }
  }

  /** Reads the current slotted options. */
  private refreshItems(): void {
    const slot = this.itemsSlotRef;
    if (!slot) return;
    this.items = slot
      .assignedElements({ flatten: true })
      .filter((el): el is FpOption => el instanceof FpOption && el.isItem());
  }

  /** Derives the initial selection from options and field values. */
  private initSelection(): void {
    if (this.items.length === 0 && this.value !== "") {
      this.selectedValues = [];
      this.syncSelectionFromValue(true);
      return;
    }
    if (this.value !== "") {
      this.applyValues(
        this.value.split(",").filter((value) => value !== ""),
        { emitChange: false },
      );
      return;
    }
    const marked = this.items.filter((option) => option.selected).map((option) => option.value);
    this.applyValues(this.multiple ? marked : marked.slice(0, 1), { emitChange: false });
  }

  /** Applies the host value to the selection. */
  private syncSelectionFromValue(force: boolean = false): void {
    const current = this.multiple ? this.selectedValues.join(",") : (this.selectedValues[0] ?? "");
    if (!force && current === this.value) return;
    const values = this.value === "" ? [] : this.value.split(",");
    this.selectedValues = this.multiple ? values : values.slice(0, 1);
    this.syncOptionSelection();
    this.updateFormState(false);
  }

  /** Updates selected values and optionally emits a change. */
  private applyValues(values: string[], options: { emitChange?: boolean } = {}): void {
    const available = new Set(this.items.map((option) => option.value));
    const valid = values.filter((value) => available.has(value));
    this.selectedValues = this.multiple ? valid : valid.slice(0, 1);
    this.syncOptionSelection();
    this.value = this.multiple ? this.selectedValues.join(",") : (this.selectedValues[0] ?? "");
    this.updateFormState(options.emitChange ?? false);
    this.requestUpdate();
  }

  /** Reflects selection on each option. */
  private syncOptionSelection(): void {
    const selected = new Set(this.selectedValues);
    for (const option of this.items) {
      option.selected = selected.has(option.value);
    }
  }

  /** Applies a user choice and optionally returns keyboard focus. */
  private selectOption(option: FpOption, options: { refocus?: boolean } = {}): void {
    if (option.disabled) return;
    if (this.multiple) {
      this.applyValues(
        this.selectedValues.includes(option.value)
          ? this.selectedValues.filter((value) => value !== option.value)
          : [...this.selectedValues, option.value],
        { emitChange: true },
      );
      return;
    }
    this.applyValues([option.value], { emitChange: true });
    this.closePanel({ refocus: options.refocus ?? true });
  }

  /** Updates the submitted form value and validation state. */
  private updateFormState(emitChange: boolean): void {
    if (this.multiple) {
      const formData = new FormData();
      const name = this.getAttribute("name") ?? "";
      for (const value of this.selectedValues) {
        formData.append(name, value);
      }
      setFormValue(this, formData);
    } else {
      setFormValue(this, this.selectedValues[0] ?? "");
    }
    this.syncValidity();
    if (emitChange) {
      emit(this, "change", {
        detail: { value: this.value, values: this.values, multiple: this.multiple },
      });
    }
  }

  /** Reflects required selection constraints in element internals. */
  private syncValidity(): void {
    const missing = this.required && this.selectedValues.length === 0;
    const message = this.error || (missing ? "Select an option." : "");
    setValidity(
      this,
      { valueMissing: missing, customError: this.error !== "" },
      message,
      this.element ?? undefined,
    );
  }

  /** Reflects control state on the host. */
  private syncHostState(): void {
    this.syncValidity();
    const state = this.open
      ? "open"
      : this.error !== ""
        ? "error"
        : this.selectedValues.length > 0
          ? "filled"
          : "default";
    this.setState(state);
    const flags: Record<string, boolean> = {
      open: this.open,
      filled: this.selectedValues.length > 0,
      error: this.error !== "",
      disabled: this.disabled,
    };
    const states = internals(this)?.states;
    if (!states) return;
    for (const [name, on] of Object.entries(flags)) {
      if (on) states.add(name);
      else states.delete(name);
    }
  }

  /** Finds the rendered listbox panel. */
  private panelElement(): HTMLDivElement | null {
    this.panelRef ??= this.shadowRoot?.querySelector("[data-fp-part='panel']") ?? null;
    return this.panelRef;
  }

  /** Sizes the panel to the available viewport space. */
  private fitPanel(): { field: DOMRect; margin: number } | null {
    const panel = this.panelElement();
    const field = this.element?.getBoundingClientRect();
    if (!panel || !field) return null;
    const margin = this.anchored?.options.gap ?? PANEL_MARGIN;
    panel.style.minWidth = `${Math.round(field.width)}px`;
    panel.style.maxHeight = "";
    const size = { width: panel.offsetWidth, height: panel.offsetHeight };
    const side = computeOverlayPosition(field, size, this.overlayPlacement(), {
      margin,
      padding: VIEWPORT_PADDING,
    }).placement;
    panel.style.maxHeight = `${Math.max(
      overlayAvailableHeight(field, side, { margin, padding: VIEWPORT_PADDING }),
      48,
    )}px`;
    panel.dataset.placement = side;
    return { field, margin };
  }

  /** Aligns the listbox with the field. */
  private positionPanel(): void {
    const panel = this.panelElement();
    if (!panel) return;
    const layer = this.layerElement(panel);
    if (this.anchored && supportsPopover(panel) && layer.matches(":popover-open")) {
      panel.dataset.placement = this.anchored.place();
      return;
    }
    const fitted = this.fitPanel();
    if (!fitted) return;
    const position = computeOverlayPosition(
      fitted.field,
      { width: panel.offsetWidth, height: panel.offsetHeight },
      this.overlayPlacement(),
      { margin: fitted.margin, padding: VIEWPORT_PADDING },
    );
    layer.style.left = `${position.left}px`;
    layer.style.top = `${position.top}px`;
    panel.dataset.placement = position.placement;
  }

  /** Moves focus into the newly opened listbox. */
  private focusInitialOption(): void {
    if (this.focusedOption()) return;
    const mode = this.pendingInitialFocus ?? "selected-first";
    this.pendingInitialFocus = null;
    const enabled = this.enabledItems();
    if (enabled.length === 0) return;
    if (mode === "first") {
      this.focusOption(enabled[0]!);
      return;
    }
    if (mode === "last") {
      this.focusOption(enabled[enabled.length - 1]!);
      return;
    }
    const selected = this.items.find((option) => option.selected && !option.disabled);
    this.focusOption(selected ?? enabled[0] ?? null);
  }

  /** Filters out disabled options, dividers and headings. */
  private enabledItems(): FpOption[] {
    return this.items.filter((option) => !option.disabled);
  }

  /** Focuses an option and brings it into view. */
  private focusOption(option: FpOption | null): void {
    for (const item of this.items) {
      item.tabIndex = -1;
    }
    if (!option) return;
    option.tabIndex = 0;
    if (this.anchored?.liquid) this.anchored.focus(option);
    else option.focus({ preventScroll: true });
    option.scrollIntoView({ block: "nearest" });
  }

  /** Returns the option that currently has focus. */
  private focusedOption(): FpOption | null {
    return this.items.find((option) => option.matches(":focus")) ?? null;
  }

  /** Navigates enabled options by offset or endpoint. */
  private moveFocus(delta: number | "first" | "last"): void {
    const items = this.enabledItems();
    if (items.length === 0) return;
    const current = this.focusedOption();
    let index: number;
    if (delta === "first") {
      index = 0;
    } else if (delta === "last") {
      index = items.length - 1;
    } else {
      const currentIndex = current ? items.indexOf(current) : -1;
      index = Math.min(Math.max(currentIndex + delta, 0), items.length - 1);
    }
    this.focusOption(items[index]!);
  }

  /** Finds the next option matching the typed prefix. */
  private runTypeahead(key: string): void {
    this.typeaheadString =
      key === "Backspace"
        ? this.typeaheadString.slice(0, -1)
        : this.typeaheadString + key.toLowerCase();
    window.clearTimeout(this.typeaheadTimer);
    this.typeaheadTimer = window.setTimeout(() => this.resetTypeahead(), TYPEAHEAD_RESET_MS);
    if (this.typeaheadString === "") return;
    const enabled = this.enabledItems();
    const match = nextTypeaheadMatch(
      enabled.map((option) => option.label),
      this.typeaheadString,
      this.focusedOption()?.label ?? null,
    );
    if (match === null) return;
    this.focusOption(enabled.find((item) => item.label === match) ?? null);
  }

  /** Clears the search prefix and its timeout. */
  private resetTypeahead(): void {
    this.typeaheadString = "";
    window.clearTimeout(this.typeaheadTimer);
  }

  /** Routes keyboard input to the field or listbox. */
  private handleKeydown(event: KeyboardEvent): void {
    if (this.disabled) return;
    const path = event.composedPath();
    const option = path.find((node): node is FpOption => node instanceof FpOption);
    if (option) {
      if (this.open) this.handleListboxKeydown(event, option);
      return;
    }
    if (this.element && path.includes(this.element)) {
      this.handleFieldKeydown(event);
    }
  }

  /** Handles opening and navigation from the field. */
  private handleFieldKeydown(event: KeyboardEvent): void {
    const key = event.key;
    const printable = key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey;
    if (
      key === "ArrowDown" ||
      key === "ArrowUp" ||
      key === "Enter" ||
      key === " " ||
      key === "Spacebar"
    ) {
      event.preventDefault();
      if (!this.open) {
        this.pendingInitialFocus = key === "ArrowUp" ? "last" : "selected-first";
        this.openPanel();
      }
      return;
    }
    if (key === "Home" || key === "End") {
      event.preventDefault();
      if (!this.open) {
        this.pendingInitialFocus = key === "Home" ? "first" : "last";
        this.openPanel();
      }
      return;
    }
    if (key === "Escape" && this.open) {
      event.preventDefault();
      this.closePanel();
      return;
    }
    if (key === "Backspace" && this.multiple && this.selectedValues.length > 0) {
      event.preventDefault();
      this.applyValues(this.selectedValues.slice(0, -1), { emitChange: true });
      return;
    }
    if (printable) {
      event.preventDefault();
      if (!this.open) {
        this.pendingTypeahead = key;
        this.openPanel();
      } else {
        this.runTypeahead(key);
      }
    }
  }

  /** Handles selection and navigation within the listbox. */
  private handleListboxKeydown(event: KeyboardEvent, option: FpOption): void {
    const key = event.key;
    const printable =
      key.length === 1 && key !== " " && !event.metaKey && !event.ctrlKey && !event.altKey;
    if (key === "ArrowDown") {
      event.preventDefault();
      this.moveFocus(1);
      return;
    }
    if (key === "ArrowUp") {
      event.preventDefault();
      if (event.altKey) {
        this.selectOption(option);
      } else {
        this.moveFocus(-1);
      }
      return;
    }
    if (key === "Home") {
      event.preventDefault();
      this.moveFocus("first");
      return;
    }
    if (key === "End") {
      event.preventDefault();
      this.moveFocus("last");
      return;
    }
    if (key === "PageDown") {
      event.preventDefault();
      this.moveFocus(PAGE_JUMP);
      return;
    }
    if (key === "PageUp") {
      event.preventDefault();
      this.moveFocus(-PAGE_JUMP);
      return;
    }
    if (key === "Enter" || key === " " || key === "Spacebar") {
      event.preventDefault();
      this.selectOption(option);
      return;
    }
    if (key === "Tab") {
      if (!this.multiple) {
        this.selectOption(option, { refocus: false });
      } else {
        this.closePanel({ refocus: false });
      }
      return;
    }
    if (key === "Escape") {
      event.preventDefault();
      this.closePanel();
      return;
    }
    if (key === "Backspace" || printable) {
      event.preventDefault();
      this.runTypeahead(key);
    }
  }

  /** Handles pointer activation of the field and its options. */
  private handleClick(event: MouseEvent): void {
    if (this.disabled) return;
    const path = event.composedPath();
    const chipRemove = path.find(
      (el) => el instanceof HTMLElement && (el as HTMLElement).dataset?.fpPart === "chip-remove",
    ) as HTMLElement | undefined;
    if (chipRemove) {
      const value = chipRemove.dataset.value ?? "";
      this.applyValues(
        this.selectedValues.filter((selected) => selected !== value),
        { emitChange: true },
      );
      return;
    }
    const onLabel = path.some((el) => el instanceof HTMLElement && el.dataset?.fpPart === "label");
    if (onLabel) {
      this.element?.focus();
      return;
    }
    const option = path.find((el): el is FpOption => el instanceof FpOption && el.isItem());
    if (option && this.open) {
      this.selectOption(option, { refocus: !this.multiple });
      return;
    }
    if (this.element && path.includes(this.element)) {
      this.togglePanel();
    }
  }

  /** Checks whether focus has left the control. */
  private handleFocusout(event: FocusEvent): void {
    if (!this.open) return;
    const next = event.relatedTarget;
    if (next === this) return;
    if (next instanceof Node && this.contains(next)) return;
    this.closePanel({ refocus: false });
  }

  /** Loading text or placeholder for an empty selection. */
  private get emptyText(): string {
    return this.loading ? "Loading" : this.placeholder;
  }

  /** Builds the label for a single selected value. */
  private renderValue(): ReturnType<typeof html> {
    const text = this.selectedOptions[0]?.label ?? "";
    if (text === "") {
      return html`<span class="placeholder" part="placeholder">${this.emptyText}</span>`;
    }
    return html`<span class="value" part="value">${text}</span>`;
  }

  /** Builds removable chips for the current selection. */
  private renderChips(): ReturnType<typeof html> {
    const options = this.selectedOptions;
    if (options.length === 0) {
      return html`<span class="chips" part="chips"
        ><span class="placeholder" part="placeholder">${this.emptyText}</span></span
      >`;
    }
    return html`<span class="chips" part="chips">
      ${options.map(
        (option) =>
          html` <span class="chip" part="chip">
            <span class="chip-label" part="chip-label">${option.label}</span>
            <button
              class="chip-remove"
              part="chip-remove"
              type="button"
              data-fp-part="chip-remove"
              data-value="${option.value}"
              aria-label="Remove ${option.label}"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M4.5 4.5l7 7M11.5 4.5l-7 7"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </span>`,
      )}
    </span>`;
  }
}

FpSelect.define();

/** Supported values of `FpSelect.size`. */
type FpSelectSize = FpSelect["size"];

const iconCheck: FpIconData = {
  name: "check",
  paths: {
    regular: [
      {
        d: "M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z",
      },
    ],
  },
};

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

const BIRTH = {
  tau: 0.17,
  swallow: 0.65,
  take: 0.42,
  seed: 0.8,
  growth: 2,
  overshoot: 0.12,
  blend: 70,
  blendFall: 0.95,
  textFrom: 0.6,
};
const FIELD = { x: 12, y: 84, w: 350, h: 60 };
const GAP = 18;
const CORNER = 20;
const SEND_FRAMES = 126;

/** Outline of the action attached to the input. */
type LiquidActionShape = "squircle" | "circle" | "solid" | "large";

/** How the completion animation fills the field. */
type LiquidFill = "pour" | "bloom" | "rise" | "none";

interface Action {
  w: number;
  h: number;
  word: boolean;
  round: boolean;
  solid: boolean;
}

const ACTIONS: Record<LiquidActionShape, Action> = {
  squircle: { w: 124, h: 60, word: true, round: false, solid: false },
  circle: { w: 60, h: 60, word: false, round: true, solid: false },
  solid: { w: 60, h: 60, word: false, round: true, solid: true },
  large: { w: 76, h: 76, word: true, round: true, solid: false },
};

const inputFragment = (FIELD: { x: number; y: number; w: number; h: number }) =>
  GLSL_COMMON +
  GLSL_TOP_LIGHT +
  GLSL_NOTE +
  `
uniform sampler2D uMask;
uniform vec4 uBud;
uniform vec4 uState;
uniform vec4 uWob;
uniform vec3 uSend;
uniform vec2 uFill;

#define CY ${FIELD.y + FIELD.h / 2}.
#define EDGE ${FIELD.x + FIELD.w}.

float squircle(vec2 p, vec2 centre, vec2 half_, float r) {
  vec2 q = abs(p - centre) - half_ + r, m = max(q, 0.);
  return pow(pow(m.x, 2.5) + pow(m.y, 2.5), .4) + min(max(q.x, q.y), 0.) - r;
}
float melt(float a, float b, float k) {
  float h = clamp(.5 + .5 * (b - a) / max(k, .01), 0., 1.);
  return mix(b, a, h) - k * h * (1. - h);
}
vec2 splitDrop() { return vec2(mix(EDGE + ${GAP - 4}., EDGE - 8., uState.y), CY + 8. * sin(3.14159 * uState.y)); }
float budShape(vec2 p, float inset) {
  vec2 half_ = max(uBud.yz - inset, 0.);
  if (uState.w > .5) return length(p - vec2(uBud.x, CY)) - half_.y;
  return squircle(p, vec2(uBud.x, CY), half_, min(${CORNER}. - inset, min(half_.x, half_.y)));
}
float shape(vec2 p) {
  float whole = wobble(p.x, ${FIELD.x}., uBud.x + uBud.y, uWob.z, 0.) * .35;
  float d = squircle(p, vec2(${FIELD.x + FIELD.w / 2}., CY), vec2(${FIELD.w / 2}., ${FIELD.h / 2}.), ${CORNER}.)
    - mix(wobble(p.x, ${FIELD.x}., EDGE, uWob.z, 0.) * .35, whole, uSend.x);
  if (uState.z > .5) {
    float own = wobble(p.x, uBud.x - uBud.y, uBud.x + uBud.y, uWob.x, uWob.y) * .5;
    d = melt(d, budShape(p, 0.) - mix(own, whole, uSend.x), uBud.w);
    float high = ${FIELD.h / 2}. * uSend.x;
    if (high > .5 && uBud.x > EDGE) {
      vec2 span = vec2(EDGE - ${CORNER * 2 + 6}., uBud.x);
      float r = min(${CORNER}., high) * (1. - uState.w);
      d = melt(d, squircle(p, vec2((span.x + span.y) * .5, CY), vec2((span.y - span.x) * .5, high), r) - whole, 24. * (1. - uSend.x));
    }
  }
  if (uState.y > 0. && uState.y < 1.) {
    vec2 o = p - splitDrop();
    float a = atan(o.y, o.x);
    d = melt(d, length(o) - 5. * (1. + .12 * cos(2. * a + uTime * 2.1) + .08 * cos(3. * a - uTime * 1.7)), 5.);
  }
  return d;
}

void main() {
  vec2 p = point();
  vec3 mask = texture(uMask, gl_FragCoord.xy / uSize * vec2(1., -1.) + vec2(0., 1.)).rgb;
  vec4 c = vec4(0.);
  drawNote(c, p, mask.b);
  float d = shape(p);
  float halo = smoothstep(.1, .35, uState.y) * (1. - smoothstep(.65, .95, uState.y));
  over(c, uInk, cover(length(p - splitDrop()) - 9.) * halo * .3);
  over(c, uInk, cover(d));
  over(c, uRim, topLight(d, shape(p - vec2(0., 2.2))) * .8 * (1. - noteLinked(p.x)));

  float wet = 1e3;
  if (uState.z > .5 && uState.x > .001) {
    float inset = uWob.w, halfW = max(uBud.y - inset, 0.);
    float knob = budShape(p, inset) - wobble(p.x, uBud.x - halfW, uBud.x + halfW, uWob.x, uWob.y) * .35;
    wet = max(knob, length(p - vec2(uBud.x - halfW, CY)) - uState.x * (2. * halfW + 14.));
  }
  if (uSend.y < uSend.z) {
    float lean = 26. * pow(clamp(abs(p.y - CY) / 30., 0., 1.), 2.);
    wet = min(wet, max(d + 6., uSend.y + lean - p.x));
  }
  if (uFill.x > 1.5 && uFill.y > .001) {
    float front;
    if (uFill.x < 2.5) {
      vec2 o = p - vec2(${FIELD.x + FIELD.w / 2}., CY);
      front = length(o) - uFill.y * ${FIELD.w / 2 + 30}. * (1. + .03 * sin(3. * atan(o.y, o.x + .001) + uTime * 2.));
    } else {
      front = mix(CY + 30., CY - 30., uFill.y) + 6. * sin(p.x * .035 + uTime * 2.6) * sin(3.14159 * uFill.y) - p.y;
    }
    wet = min(wet, max(d + 6., front));
  }
  over(c, uLimeA, cover(wet));
  over(c, uOnLime, (mask.r + mask.g) * cover(wet));
  frag = c;
}`;

/** Configuration for liquid input group. */
interface LiquidInputGroupOptions {
  /** Shape of the action control. */
  shape?: LiquidActionShape;
  /** How the field floods after the action is swallowed; `none` floods the joined bar instead. */
  fill?: LiquidFill;
  /** Word on the action, for the `squircle` and `large` shapes. */
  label?: string;
  /** Confirmation text shown on completion. */
  done?: string;
  /** Largest permitted drawing scale. */
  maxScale?: number;
  /** Drawn width of the field in design units; narrower fields stay larger in tight rows. */
  fieldWidth?: number;
  /** Playback speed multiplier. */
  tempo?: number;
  /** `send` only reports the value; the owner calls `sent` once its work succeeded. */
  controlled?: boolean;
  /** Fits the visible shapes, not the whole canvas, to the parent; the owner trims the rest. */
  trim?: boolean;
  /** Receives the submitted input value. */
  onSend?: (value: string) => void;
  /** The sent sequence is over, or was cut short. */
  onSettle?: () => void;
}

/** Stage of the input’s send animation. */
type LiquidInputPhase = "hidden" | "born" | "sending";

/** Controls and live state for the liquid input group. */
interface LiquidInputGroupHandle {
  /** Sends the current value; returns false when there is nothing to send. */
  send(): boolean;
  /** Plays the pour and the done note, then clears the field. */
  sent(): void;
  /** Keeps the action out, drops its icon and holds `send` while the owner works. */
  busy(on: boolean): void;
  /** Stops pending work and releases resources. */
  dispose(): void;
  /** Current stage of the input animation. */
  readonly phase: LiquidInputPhase;
  /** 0 while the action is inside the field, 1 once it has fully left it. */
  readonly progress: number;
  /** Rendering path selected for this device. */
  readonly mode: "webgl" | "static";
  /** Empty canvas above and below the field in CSS px, for a caller that lays it out tightly. */
  readonly bleed: [top: number, bottom: number];
}

interface GroupParts {
  root: HTMLElement;
  input: HTMLInputElement;
  button: HTMLButtonElement;
  announce(text: string): void;
  options: Required<Omit<LiquidInputGroupOptions, "onSend" | "onSettle">> &
    Pick<LiquidInputGroupOptions, "onSend" | "onSettle">;
}

interface GroupRenderer {
  mode: "webgl" | "static";
  send(value: string): void;
  busy(on: boolean): void;
  dispose(): void;
  phase(): LiquidInputPhase;
  progress(): number;
  bleed(): [top: number, bottom: number];
}

function sendingChrome(parts: GroupParts): (sending: boolean) => void {
  const { input, button, root } = parts;
  const placeholder = input.getAttribute("placeholder");
  const readOnly = input.readOnly;
  let haloed = false;
  return (sending) => {
    root.toggleAttribute("data-sending", sending);
    input.readOnly = sending || readOnly;
    input.style.caretColor = sending ? "transparent" : "var(--fp-button-accent-from)";
    if (sending) {
      input.removeAttribute("placeholder");
      haloed = input.classList.contains("fp-focus-ring--ink");
      input.classList.remove("fp-focus-ring--ink");
      button.setAttribute("aria-disabled", "true");
    } else {
      if (placeholder !== null) input.setAttribute("placeholder", placeholder);
      if (haloed) input.classList.add("fp-focus-ring--ink");
      haloed = false;
      button.removeAttribute("aria-disabled");
    }
  };
}

function mountStaticGroup(parts: GroupParts): GroupRenderer {
  const scope = createScope();
  const { root, input, button, options } = parts;
  const action = ACTIONS[options.shape];
  const setSending = sendingChrome(parts);
  const color = "var(--fp-button-on-accent)";
  let timer = 0;
  let sending = false;
  let held: ChildNode[] | null = null;
  const unit = options.maxScale;
  addClass(scope, input, "fp-ink-surface");
  scope.style(root, { display: "flex", "align-items": "center", gap: `${GAP * unit}px` });
  scope.style(input, {
    flex: "1",
    "min-width": "0",
    height: `${FIELD.h * unit}px`,
    padding: `0 ${24 * unit}px`,
    border: "0",
    "border-radius": `${CORNER * unit}px`,
    "corner-shape": "var(--fp-corner-shape)",
    "caret-color": "var(--fp-button-accent-from)",
  });
  scope.style(button, {
    flex: "none",
    height: `${action.h * unit}px`,
    "min-width": `${action.w * unit}px`,
    padding: action.word ? "0 16px" : "0",
    border: "0",
    "border-radius": action.round ? "var(--fp-radius-pill)" : `${CORNER * unit}px`,
    background: "var(--fp-button-accent-from)",
    color,
    cursor: "pointer",
  });
  if (!action.word && button.childElementCount === 0 && !button.textContent?.trim()) {
    scope.append(button, document.createTextNode("↑"));
  }
  const finish = (): void => {
    window.clearTimeout(timer);
    if (!sending) return;
    sending = false;
    if (held) button.replaceChildren(...held);
    held = null;
    setSending(false);
    parts.announce("");
    options.onSettle?.();
  };
  scope.add(finish);
  return {
    mode: "static",
    send() {
      sending = true;
      setSending(true);
      held = [...button.childNodes];
      button.replaceChildren(options.done);
      parts.announce(options.done);
      const wait = (SEND_FRAMES / 60 / options.tempo / getMotionSpeed()) * 1000;
      timer = window.setTimeout(finish, wait);
    },
    busy(on) {
      button.style.color = on ? "transparent" : color;
    },
    dispose: scope.dispose,
    phase: () => (sending ? "sending" : "born"),
    progress: () => 1,
    bleed: () => [0, 0],
  };
}

interface Bud {
  x: number;
  w: number;
  h: number;
  reach: number;
}

function mountLiquidGroup(
  parts: GroupParts,
  scope: Scope,
  canvas: HTMLCanvasElement,
  layer: CanvasLayer,
): GroupRenderer {
  const { root, input, button, options } = parts;
  const field = { ...FIELD, w: options.fieldWidth };
  const action = ACTIONS[options.shape];
  const fill = options.fill === "none" ? null : options.fill;
  const mask = createMask();
  const surface = createLiquidBody();
  const edge = createOscillator(1.5, 0.18);
  const note = createOscillator(2.1, 0.15);
  const slot = field.x + field.w + GAP;
  const centre = slot + action.w / 2;
  const end = slot + action.w;
  const middle = (field.x + end) / 2;
  const cy = field.y + field.h / 2;
  const size: [number, number] = [end + 16, field.y + field.h + 20];
  const setSending = sendingChrome(parts);
  const family = getComputedStyle(root).fontFamily || "system-ui, sans-serif";
  let palette = readPalette(root);
  let scale = 1;
  let time = 0;
  let progress = 0;
  let target = 0;
  let pour = 0;
  let drop = 0;
  let waiting = false;
  let hush = 0;
  let joined = true;
  let sentAt: number | null = null;
  let fillAt: number | null = null;
  let jiggled = false;
  let bridge = 0;
  let taken: (Bud & { at: number }) | null = null;

  const away = (): boolean => fill !== null && sentAt !== null;
  const want = (next: boolean): void => {
    const goal = (next || waiting) && !away() ? 1 : 0;
    button.inert = !goal;
    if (goal === target) return;
    target = goal;
    surface.kick(goal ? 2.4 : 1.4, goal ? 1.4 : 0.8);
  };
  const held = (): boolean => root.contains(document.activeElement) || input.value !== "";

  const current = (): Bud => {
    if (taken && away()) {
      const t = clampRange(1 - progress / taken.at, 0, 1);
      const k = easeUnit(Math.min(1, t / 0.8));
      const shrink = 1 - smooth(0.15, 1, t);
      return {
        x: mix(taken.x, field.x + field.w - CORNER - 8, k),
        w: taken.w * shrink,
        h: taken.h * shrink,
        reach: taken.reach * (1 - t) + 22 * Math.sin(Math.PI * Math.min(1, t / 0.6)),
      };
    }
    const travel = easeUnit(progress) * (1 + BIRTH.overshoot * Math.sin(Math.PI * progress));
    const present = smooth(0, 0.18, progress);
    const grow = clampRange(travel, 0, 1) ** BIRTH.growth;
    const start = field.x + field.w - CORNER * 0.7;
    const seed = field.h * BIRTH.seed;
    return {
      x: start + (centre - start) * travel - (1 - present) * 30,
      w: (seed + (action.w - seed) * grow) * present,
      h: (seed + (action.h - seed) * grow) * present,
      reach: BIRTH.blend * (1 - progress) ** BIRTH.blendFall * smooth(0, 0.55, progress),
    };
  };

  const sequence = () => {
    const rest = {
      bridge: 0,
      flood: 0,
      check: 0,
      checkX: fill ? field.x + field.w / 2 : centre,
      words: 1,
      note: { rise: 0, words: 0, drop: 0 },
      frame: -1,
    };
    const startedAt = fill ? fillAt : sentAt;
    if (sentAt === null || startedAt === null) return rest;
    const f = (time - startedAt) * 60;
    const flood = track(
      [
        [fill ? 0 : 6, 0],
        [fill ? 38 : 44, 1, EASE_FLOAT],
        [86, 1],
        [fill ? 126 : 118, 0, EASE_FLOAT],
      ],
      f,
    );
    const check = track(
      [
        [fill ? 14 : 12, 0],
        [30, 1],
        [86, 1],
        [102, 0],
      ],
      f,
    );
    if (fill) return { ...rest, flood, check, note: noteFrames(f), frame: f };
    return {
      bridge: track(
        [
          [0, 0],
          [34, 1, EASE_FLOAT],
          [86, 1],
          [118, 0, EASE_FLOAT],
        ],
        f,
      ),
      flood,
      check,
      checkX: track(
        [
          [0, centre],
          [34, middle, EASE_FLOAT],
          [86, middle],
          [118, centre, EASE_FLOAT],
        ],
        f,
      ),
      words: track(
        [
          [0, 1],
          [12, 0],
          [104, 0],
          [126, 1],
        ],
        f,
      ),
      note: noteFrames(f),
      frame: f,
    };
  };

  const layout = (): void => {
    const room = root.parentElement?.clientWidth || Infinity;
    const drawn = options.trim ? end - field.x : size[0];
    const unit = Math.min(options.maxScale, room / drawn);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    scope.style(root, { width: `${size[0] * unit}px`, height: `${size[1] * unit}px` });
    canvas.width = Math.round(size[0] * unit * dpr);
    canvas.height = Math.round(size[1] * unit * dpr);
    scale = canvas.width / size[0];
    scope.style(input, {
      left: `${field.x * unit}px`,
      top: `${field.y * unit}px`,
      width: `${field.w * unit}px`,
      height: `${field.h * unit}px`,
      "border-radius": `${CORNER * unit}px`,
      "font-size": `${20 * unit}px`,
    });
    scope.style(button, {
      left: `${slot * unit}px`,
      top: `${(cy - action.h / 2) * unit}px`,
      width: `${action.w * unit}px`,
      height: `${action.h * unit}px`,
      "border-radius": action.round ? "50%" : `${CORNER * unit}px`,
    });
  };

  const step = (dt: number): void => {
    const before = progress;
    if (target > progress) {
      progress += (target - progress) * (1 - Math.exp(-dt / BIRTH.tau));
    } else if (target < progress) {
      progress = Math.max(0, progress - dt / (taken && away() ? BIRTH.take : BIRTH.swallow));
    }
    if (Math.abs(target - progress) < 0.002) progress = target;
    const swallowing = away() && fillAt === null;
    if (swallowing && progress <= (taken ? taken.at * 0.35 : 0)) {
      fillAt = time;
      if (!taken) pour = 0;
    }
    if (before > 0 && progress === 0) edge.kick(1.6);
    const pouring = (swallowing && progress > 0) || progress > 0.78;
    pour = clampRange(pour + (pouring ? dt / 0.5 : -dt / 0.5), 0, 1);
    hush = clampRange(hush + (waiting ? dt : -dt) / 0.12, 0, 1);

    const s = sequence();
    if (sentAt !== null) {
      if (s.frame >= 34 && !jiggled) {
        jiggled = true;
        note.kick(5);
        edge.kick(2.2);
        parts.announce(options.done);
      }
      if (s.frame >= SEND_FRAMES) {
        sentAt = null;
        fillAt = null;
        taken = null;
        setSending(false);
        parts.announce("");
        want(held());
        options.onSettle?.();
      }
    }
    const b = current();
    const apart = b.x - b.w / 2 - (field.x + field.w) > b.reach / 2;
    const born = apart && joined && progress > before;
    const split = bridge >= 0.3 && s.bridge < 0.3;
    if (born || split) {
      drop = 0.001;
      surface.kick(3.4, 2.2);
      edge.kick(2.6);
    }
    joined = !apart;
    bridge = s.bridge;
    if (drop > 0) drop = drop + dt / 0.5 >= 1 ? 0 : drop + dt / 0.5;
    if (progress < before) drop = 0;
  };

  const render = (): void => {
    const b = current();
    const s = sequence();
    mask.clear(canvas.width, canvas.height, scale, [0, 0]);
    const ctx = mask.ctx;
    const shown =
      clampRange((progress - BIRTH.textFrom) / (1 - BIRTH.textFrom), 0, 1) ** 2 * s.words;
    if (action.word) {
      ctx.textBaseline = "middle";
      ctx.font = `650 22px ${family}`;
      ctx.fillStyle = channel(1, shown * (1 - hush));
      ctx.fillText(options.label, b.x, cy + 1);
    } else paintIcon(ctx, "up", b.x, cy, 28, 1, shown * (1 - hush));
    if (s.check > 0.001) {
      const y = fill === "rise" ? cy + 14 * (1 - s.flood) : cy;
      paintIcon(ctx, "check", s.checkX, y, 28, 0, s.check);
    }
    const noteX = fill ? field.x + field.w / 2 : middle;
    const at = paintNote(ctx, options.done, noteX, field.y, s.note.rise, family);

    layer.begin(scale, [0, 0], time, palette);
    layer.upload(0, "uMask", mask.canvas);
    setNoteUniforms(layer, at, s.note, note.value());
    const gl = layer.gl;
    gl.uniform4f(layer.loc("uBud"), b.x, b.w / 2, b.h / 2, b.reach);
    gl.uniform4f(layer.loc("uState"), pour, drop, progress > 0.001 ? 1 : 0, action.round ? 1 : 0);
    gl.uniform4f(
      layer.loc("uWob"),
      surface.a.value(),
      surface.b.value(),
      edge.value(),
      action.solid ? 0 : 6,
    );
    let front = end + 12;
    if (!fill) front = mix(end + 12, field.x - 30, s.flood);
    else if (fill === "pour" && s.flood > 0.001) {
      front = mix(field.x + field.w + 12, field.x - 30, s.flood);
    }
    gl.uniform3f(layer.loc("uSend"), s.bridge, front, end);
    gl.uniform2f(layer.loc("uFill"), fill === "bloom" ? 2 : fill === "rise" ? 3 : 0, s.flood);
    layer.draw();
  };

  scope.style(root, { position: "relative", flex: "none" });
  scope.style(canvas, { display: "block", width: "100%", height: "100%" });
  scope.style(input, {
    position: "absolute",
    margin: "0",
    padding: "0 24px",
    border: "0",
    "corner-shape": "var(--fp-corner-shape)",
    background: "transparent",
    color: "var(--fp-ink-text-strong)",
    "caret-color": "var(--fp-button-accent-from)",
    "font-weight": "500",
  });
  scope.style(button, {
    position: "absolute",
    margin: "0",
    padding: "0",
    border: "0",
    "corner-shape": action.round ? "round" : "var(--fp-corner-shape)",
    background: "transparent",
    color: "transparent",
    "font-size": "0",
    cursor: "pointer",
  });

  scope.listen(root, "focusin", () => {
    want(true);
    loop.wake();
  });
  scope.listen(root, "focusout", (e) => {
    if (root.contains(e.relatedTarget as Node | null)) return;
    if (!input.value && sentAt === null) {
      want(false);
      loop.wake();
    }
  });
  scope.listen(input, "input", () => {
    want(true);
    edge.kick(2.4);
    loop.wake();
  });
  scope.listen(button, "pointerdown", (e) => e.preventDefault());
  scope.listen(button, "pointerenter", (e) => {
    if (e.pointerType !== "touch") {
      surface.kick(2.6, 1.6);
      loop.wake();
    }
  });

  const resting = (): boolean => {
    const pouring = progress > 0.78;
    return (
      sentAt === null &&
      fillAt === null &&
      progress === target &&
      drop === 0 &&
      pour === (pouring ? 1 : 0) &&
      hush === (waiting ? 1 : 0) &&
      surface.settled() &&
      edge.settled() &&
      note.settled()
    );
  };

  button.inert = true;
  if (held()) {
    want(true);
    progress = 1;
    pour = 1;
    joined = false;
  }
  layout();
  const loop = createVisibilityLoop(
    root,
    (dt) => {
      const scaled = dt * options.tempo;
      time += scaled;
      surface.step(scaled);
      edge.step(scaled);
      note.step(scaled);
      step(scaled);
      render();
      return !resting();
    },
    false,
  );
  scope.add(() => loop.dispose());
  scope.add(() => {
    if (sentAt === null) return;
    setSending(false);
    options.onSettle?.();
  });
  if (root.parentElement) {
    watchWidth(scope, root.parentElement, () => {
      layout();
      render();
    });
  }
  scope.add(
    watchTheme(() => {
      palette = readPalette(root);
      render();
    }),
  );
  render();
  if (!resting()) loop.wake();

  return {
    mode: "webgl",
    send() {
      if (fill && document.activeElement === button) input.focus({ preventScroll: true });
      taken = fill && action.round && progress > 0 ? { ...current(), at: progress } : null;
      sentAt = time;
      fillAt = null;
      jiggled = false;
      setSending(true);
      surface.kick(3.6, 2);
      edge.kick(3);
      if (fill) want(false);
      loop.wake();
    },
    busy(on) {
      if (on === waiting) return;
      waiting = on;
      want(held());
      loop.wake();
    },
    dispose: scope.dispose,
    phase() {
      if (sentAt !== null) return "sending";
      return target === 1 || progress > 0.001 ? "born" : "hidden";
    },
    progress: () => progress,
    bleed() {
      const unit = root.offsetHeight / size[1];
      return [field.y * unit, (size[1] - field.y - field.h) * unit];
    },
  };
}

/**
 * A field whose action is born from it as a drop, and is swallowed back on send before the accent
 * pours in. `root` holds one input and, optionally, one button. Without WebGL2, or under reduced
 * motion, it is a static field with a visible action.
 */
function mountLiquidInputGroup(
  root: HTMLElement,
  options: LiquidInputGroupOptions = {},
): LiquidInputGroupHandle {
  const scope = createScope();
  const input = root.querySelector("input");
  if (!input) throw new Error("[fp] mountLiquidInputGroup needs an <input> inside the root");
  const existing = root.querySelector("button");
  const button = existing ?? scope.append(root, document.createElement("button"));
  const label = options.label ?? "Send";
  if (!existing) button.setAttribute("aria-label", label);
  scope.attribute(button, "type", "button");
  addClass(scope, input, "fp-focus-ring--ink");
  addClass(scope, input, "fp-ink-placeholder");
  addClass(scope, button, "fp-focus-ring--ink");
  scope.attribute(root, "data-fp-motion", "liquid-input-group");
  const announce = createStatus(scope, root);
  const wasInert = button.inert;
  scope.add(() => {
    button.inert = wasInert;
  });

  const parts: GroupParts = {
    root,
    input,
    button,
    announce,
    options: {
      shape: options.shape ?? "circle",
      fill: options.fill ?? "pour",
      label,
      done: options.done ?? "Sent",
      maxScale: options.maxScale ?? 1,
      fieldWidth: options.fieldWidth ?? FIELD.w,
      tempo: options.tempo ?? 0.55,
      controlled: options.controlled ?? false,
      trim: options.trim ?? false,
      onSend: options.onSend,
      onSettle: options.onSettle,
    },
  };

  let waiting = false;
  const build = (): GroupRenderer => {
    button.inert = false;
    if (prefersReducedMotion()) return mountStaticGroup(parts);
    const own = createScope();
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const layer = createCanvasLayer(
      canvas,
      inputFragment({ ...FIELD, w: parts.options.fieldWidth }),
    );
    if (!layer) return mountStaticGroup(parts);
    own.add(() => layer.dispose());
    own.append(root, canvas, root.firstChild);
    return mountLiquidGroup(parts, own, canvas, layer);
  };
  let renderer: GroupRenderer | null = build();

  const play = (value: string): void => {
    renderer?.send(value);
    input.value = "";
  };
  const busy = (on: boolean): void => {
    waiting = on;
    renderer?.busy(on);
  };
  const send = (): boolean => {
    if (!renderer || waiting || renderer.phase() === "sending") return false;
    const value = input.value;
    if (!value) {
      input.focus();
      return false;
    }
    if (!parts.options.controlled) play(value);
    parts.options.onSend?.(value);
    return true;
  };
  scope.listen(button, "click", send);
  scope.listen(input, "keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing && !e.repeat) send();
  });
  scope.add(
    watchReducedMotion(() => {
      renderer?.dispose();
      renderer = build();
      renderer.busy(waiting);
    }),
  );

  return {
    send,
    sent() {
      if (!renderer || renderer.phase() === "sending") return;
      busy(false);
      play(input.value);
    },
    busy,
    dispose() {
      renderer?.dispose();
      renderer = null;
      scope.dispose();
    },
    get phase() {
      return renderer?.phase() ?? "hidden";
    },
    get progress() {
      return renderer?.progress() ?? 0;
    },
    get mode() {
      return renderer?.mode ?? "static";
    },
    get bleed() {
      return renderer?.bleed() ?? [0, 0];
    },
  };
}

const CHIP_FRAGMENT =
  GLSL_COMMON +
  `
uniform sampler2D uMask;
uniform sampler2D uExtra;
uniform vec4 uBase;
uniform vec4 uChip[3];
uniform vec4 uWave[3];
uniform float uRun;
uniform float uEnd;
uniform float uBeadW;
uniform vec3 uStuck;

#define R 48.
#define CY 60.

float runWave(float x) { return wobble(x, uBase.x, uEnd, uBase.z, uBase.w); }

void main() {
  vec2 p = point();
  vec2 uv = gl_FragCoord.xy / uSize * vec2(1., -1.) + vec2(0., 1.);
  vec3 labels = texture(uMask, uv).rgb;
  vec3 extra = texture(uExtra, uv).rgb;
  vec4 c = vec4(0.);

  float base = capsule(p, uBase.x, uEnd, CY, R) - runWave(p.x);
  over(c, uInk, cover(base));
  float body = base;

  for (int slot = 0; slot < 3; slot++) {
    for (int i = 0; i < 3; i++) {
      if (int(uWave[i].z + .5) != slot) continue;
      vec4 k = uChip[i];
      float q = k.z;
      float wave = mix(wobble(p.x, k.x, k.y, uWave[i].x, uWave[i].y), runWave(p.x), uStuck[i]);
      float shape = capsule(p, k.x, k.y, CY, R) - wave;

      over(c, uPage, cover(shape) * (1. - smoothstep(.9, 1., q)));
      over(c, uOutline, cover(abs(shape + 2.4) - 2.4) * (1. - smoothstep(.8, 1., q)));

      float ink = 1e4;
      if (q > .001) {
        float a = k.w - R, b = k.x + R;
        if (b - a > 1. && uWave[i].w > .001) {
          float neckQ = q * uWave[i].w;
          float neck = bridge(p, a, b, CY, R, min(neckQ * 1.55, 1.), wave * mix(.6, 1., uStuck[i]), 0., .62);
          ink = max(neck, max(a - p.x, length(vec2(max(p.x - b, 0.), p.y - CY)) - R));
        }
        float flood = smoothstep(.24, 1., q);
        if (flood > 0.) {
          float front = mix(k.x - 20., k.y + 4., flood) + 30. * pow(clamp(abs(p.y - CY) / R, 0., 1.), 2.) * (1. - smoothstep(.85, 1., flood));
          ink = -smax(-ink, -max(shape, (p.x - front - wave) * .8), max(16. * (1. - smoothstep(.55, .9, flood)), .01));
        }
        ink = min(ink, mix(1e4, shape, step(.999, q)));
      }
      over(c, uInk, cover(ink));
      body = min(body, ink);

      float label = i == 0 ? labels.r : i == 1 ? labels.g : labels.b;
      vec3 textColor = mix(uOutlineText, uStrong, cover(ink));
      over(c, textColor, label);
    }
  }

  float rim = cover(abs(body + 2.8) - 1.) * smoothstep(CY - 22., CY - 42., p.y) * smoothstep(uBase.x + 8., uBase.x + 60., p.x) * smoothstep(uRun - 8., uRun - 60., p.x);
  over(c, uRim, rim * .7);

  float bead = capsule(p, uBase.x + 14., uBase.x + 14. + uBeadW, CY, R - 14.) - wobble(p.x, uBase.x + 14., uBase.x + 14. + uBeadW, uBase.z * .5, uBase.w * .5);
  float t = clamp((p.x - uBase.x - 14.) / max(uBeadW, 1.) + (p.y - CY) / 160., 0., 1.);
  over(c, mix(uLimeA, uLimeB, t), cover(bead));
  over(c, uOnLime, extra.r);
  over(c, uInkText, extra.g);
  over(c, uInkText, extra.b * .55);

  frag = c;
}`;

/** Filter chip and its contribution to the count. */
interface LiquidChip {
  /** Name identifying this entry. */
  name: string;
  /** How much selecting this chip removes from the total. */
  count: number;
}

/** Configuration for liquid chips. */
interface LiquidChipsOptions {
  /** One to three chips. */
  items: LiquidChip[];
  /** At most 99. */
  total: number;
  /** Unit displayed with the remaining count. */
  unit?: string;
  /** Largest permitted drawing scale. */
  maxScale?: number;
  /** Playback speed multiplier. */
  tempo?: number;
  /** Receives selected chip names and the remaining count. */
  onChange?: (selected: string[], count: number) => void;
}

/** Controls and live state for the liquid chips. */
interface LiquidChipsHandle {
  /** Toggles selection of the chip at the given index. */
  toggle(index: number): void;
  /** Stops pending work and releases resources. */
  dispose(): void;
  /** Names of the selected chips. */
  readonly selected: string[];
  /** Count remaining after selected chips are deducted. */
  readonly count: number;
  /** Rendering path selected for this device. */
  readonly mode: "webgl" | "static";
}

interface ChipParts {
  root: HTMLElement;
  items: LiquidChip[];
  unit: string;
  maxScale: number;
  tempo: number;
  buttons: HTMLButtonElement[];
  picked: number[];
  count(): number;
  toggle(index: number): void;
}

interface ChipRenderer {
  mode: "webgl" | "static";
  changed(index: number, previous: number): void;
  dispose(): void;
}

function mountStaticChips(parts: ChipParts): ChipRenderer {
  const scope = createScope();
  const { root, buttons, unit } = parts;
  scope.style(root, {
    display: "flex",
    "flex-wrap": "wrap",
    "align-items": "center",
    gap: "8px",
  });
  const summary = scope.append(root, document.createElement("span"), buttons[0]);
  summary.setAttribute("aria-hidden", "true");
  summary.style.cssText =
    "padding:8px 16px;border-radius:var(--fp-radius-pill);background:var(--fp-ink);color:var(--fp-ink-text);box-shadow:var(--fp-top-light)";
  for (const button of buttons) {
    scope.style(button, {
      padding: "8px 16px",
      border: "1px solid light-dark(var(--fp-ink), var(--fp-ink-text))",
      "border-radius": "var(--fp-radius-pill)",
      cursor: "pointer",
    });
  }
  const paint = (): void => {
    summary.textContent = `${parts.count()} ${unit}`;
    buttons.forEach((button, index) => {
      const on = parts.picked.includes(index);
      button.style.background = on ? "var(--fp-ink)" : "var(--fp-orbit-0)";
      button.style.color = on ? "var(--fp-ink-text-strong)" : "var(--fp-text-default)";
      button.style.boxShadow = on ? "var(--fp-top-light)" : "";
    });
  };
  scope.add(() => {
    for (const button of buttons) {
      for (const property of ["background", "color", "box-shadow"]) {
        button.style.removeProperty(property);
      }
    }
  });
  paint();
  return { mode: "static", changed: paint, dispose: scope.dispose };
}

function mountLiquidChipCanvas(
  parts: ChipParts,
  scope: Scope,
  canvas: HTMLCanvasElement,
  layer: CanvasLayer,
): ChipRenderer {
  const { root, items, unit, buttons, picked } = parts;
  const R = 48;
  const CY = 60;
  const GAP_X = 34;
  const OVERLAP = 30;
  const PAD = 46;
  const family = getComputedStyle(root).fontFamily || "system-ui, sans-serif";
  const font = `500 36px ${family}`;
  const mask = createMask();
  const extra = createMask();
  const chips = items.map((item, index) => ({
    name: item.name,
    index,
    q: picked.includes(index) ? 1 : 0,
    x: 0,
    v: 0,
    width: 0,
    body: createLiquidBody(),
    button: buttons[index],
  }));
  type Chip = (typeof chips)[number];
  const baseBody = createLiquidBody();
  const origin: [number, number] = [-24, -4];
  let baseWidth = 0;
  let size: [number, number] = [1, 128];
  let unitScale = 1;
  let scale = 1;
  let shift: number | null = null;
  let time = 0;
  let count = { from: parts.count(), to: parts.count(), at: -10 };
  let palette = readPalette(root);
  const chipData = new Float32Array(12);
  const waveData = new Float32Array(12);
  const stuckBuf = new Float32Array(3);
  const lastBox = chips.map(() => "");

  const on = (chip: Chip): boolean => picked.includes(chip.index);
  const layout = (): void => {
    const ctx = mask.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = font;
    for (const chip of chips) chip.width = ctx.measureText(chip.name).width + PAD * 2;
    baseWidth = 14 + 104 + 22 + ctx.measureText(unit).width + 40;
    size = [Math.ceil(baseWidth + chips.reduce((s, c) => s + c.width + GAP_X, 0) + 48), 128];
    const room = root.parentElement?.clientWidth || Infinity;
    unitScale = Math.min(parts.maxScale, room / size[0]);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    scope.style(root, { width: `${size[0] * unitScale}px`, height: `${size[1] * unitScale}px` });
    canvas.width = Math.round(size[0] * unitScale * dpr);
    canvas.height = Math.round(size[1] * unitScale * dpr);
    scale = canvas.width / size[0];
    shift = null;
  };

  const value = (): number =>
    mix(count.from, count.to, EASE_IN_OUT(clampRange((time - count.at) / 0.62, 0, 1)));
  const pickedChips = (): Chip[] => picked.map((index) => chips[index]);
  const targets = () => {
    let x = baseWidth;
    const out = new Map<Chip, number>();
    for (const chip of [...pickedChips(), ...chips.filter((c) => !on(c))]) {
      x += on(chip) ? -OVERLAP : GAP_X;
      out.set(chip, x);
      x += chip.width;
    }
    return { out, offset: (size[0] - 48 - x) / 2 };
  };
  const goalOf = (goals: Map<Chip, number>, chip: Chip): number => goals.get(chip) ?? 0;

  const step = (dt: number): void => {
    const goal = targets();
    if (shift === null) {
      shift = goal.offset;
      for (const chip of chips) {
        chip.x = goalOf(goal.out, chip);
        chip.q = on(chip) ? 1 : 0;
        chip.v = 0;
      }
      return;
    }
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      shift += (goal.offset - shift) * Math.min(1, h * 14);
      for (const chip of chips) {
        chip.v += ((goalOf(goal.out, chip) - chip.x) * 190 - chip.v * 24) * h;
        chip.x += chip.v * h;
      }
    }
    for (const chip of chips) {
      const near = Math.abs(goalOf(goal.out, chip) - chip.x) < 80;
      if (on(chip) && near) chip.q = Math.min(1, chip.q + dt / 0.72);
      if (!on(chip)) chip.q = Math.max(0, chip.q - dt / 0.66);
    }
  };

  const digits = (v: number, cx: number, two: number): void => {
    const ctx = extra.ctx;
    const h = 44;
    const baseline = CY + 13;
    const ones = v % 10;
    const tens = Math.floor(v / 10) + clampRange(ones - 9, 0, 1);
    const spread = 12 * two;
    ctx.font = `650 38px ${family}`;
    ctx.fillStyle = channel(0);
    for (const [position, x, isTens] of [
      [tens, cx - spread, true],
      [ones, cx + spread, false],
    ] as const) {
      if (isTens && position < 0.001) continue;
      const whole = Math.floor(position + 1e-6);
      const part = position - whole;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - 16, CY - h / 2, 32, h);
      ctx.clip();
      ctx.fillText(String(whole % 10), x, baseline + part * h);
      if (part > 0.001) ctx.fillText(String((whole + 1) % 10), x, baseline - h + part * h);
      ctx.restore();
    }
  };

  const render = (): void => {
    const goal = targets();
    const offset = shift ?? goal.offset;
    const x0 = offset;
    const x1 = offset + baseWidth;
    const chosen = pickedChips();
    const joins = chosen.map((chip, i) => {
      const before = chosen[i - 1];
      const edge = before ? offset + before.x + before.width : x1;
      return {
        edge,
        stuck: chip.q * smooth(90, 20, Math.abs(offset + chip.x - (edge - OVERLAP))),
        right: offset + chip.x + chip.width,
      };
    });

    mask.clear(canvas.width, canvas.height, scale, origin);
    mask.ctx.font = font;
    for (const chip of chips) {
      mask.ctx.fillStyle = channel(chip.index);
      mask.ctx.fillText(chip.name, offset + chip.x + chip.width / 2, CY + 12);
    }
    extra.clear(canvas.width, canvas.height, scale, origin);
    const countVal = value();
    const two = smooth(0, 1, Math.floor(countVal / 10) + clampRange((countVal % 10) - 9, 0, 1));
    const beadW = mix(72, 104, two);
    digits(countVal, x0 + 14 + beadW / 2, two);
    extra.ctx.font = font;
    extra.ctx.textAlign = "left";
    extra.ctx.fillStyle = channel(1);
    extra.ctx.fillText(unit, x0 + 14 + beadW + 22, CY + 12);
    for (const { edge, stuck } of joins) {
      if (stuck <= 0.7) continue;
      extra.ctx.fillStyle = channel(2, smooth(0.7, 1, stuck));
      extra.ctx.fillRect(edge - 14, CY - 21, 2.5, 42);
    }

    stuckBuf[0] = 0;
    stuckBuf[1] = 0;
    stuckBuf[2] = 0;
    let end = x1;
    let chain = 1;
    chosen.forEach((chip, i) => {
      stuckBuf[chip.index] = smooth(0.35, 0.9, joins[i]!.stuck);
      chain *= smooth(0.7, 1, joins[i]!.stuck);
      end = mix(end, joins[i]!.right, chain);
    });

    const travel = (c: Chip): boolean =>
      Math.abs(goalOf(goal.out, c) - c.x) > 12 || (c.q > 0 && c.q < 1);
    const rank = (c: Chip): number =>
      (!on(c) && c.q > 0 ? 2 : on(c) && travel(c) ? 1 : 0) * 10 +
      (on(c) ? picked.indexOf(c.index) : 3 + c.index);
    const order = [...chips].sort((a, b) => rank(a) - rank(b));
    for (let i = 0; i < chips.length; i++) {
      const chip = chips[i]!;
      const at = picked.indexOf(chip.index);
      const before = at > 0 ? chosen[at - 1] : at === 0 ? undefined : chosen[chosen.length - 1];
      const predecessor = before ? offset + before.x + before.width : x1;
      const left = offset + chip.x;
      const near = smooth(GAP_X * 3, GAP_X * 1.2, Math.abs(left - predecessor));
      const base = i * 4;
      chipData[base] = left;
      chipData[base + 1] = left + chip.width;
      chipData[base + 2] = chip.q;
      chipData[base + 3] = predecessor;
      waveData[base] = chip.body.a.value();
      waveData[base + 1] = chip.body.b.value();
      waveData[base + 2] = order.indexOf(chip);
      waveData[base + 3] = near;
      const bLeft = `${(left - origin[0]) * unitScale}px`;
      const bTop = `${(CY - R - origin[1]) * unitScale}px`;
      const bW = `${chip.width * unitScale}px`;
      const bH = `${R * 2 * unitScale}px`;
      const boxKey = `${bLeft}|${bTop}|${bW}|${bH}`;
      if (lastBox[i] !== boxKey) {
        lastBox[i] = boxKey;
        scope.style(chip.button, { left: bLeft, top: bTop, width: bW, height: bH });
      }
    }
    for (let i = chips.length; i < 3; i++) {
      const base = i * 4;
      chipData[base] = -1e4;
      chipData[base + 1] = -1e4;
      chipData[base + 2] = 0;
      chipData[base + 3] = -1e4;
      waveData[base] = 0;
      waveData[base + 1] = 0;
      waveData[base + 2] = i;
      waveData[base + 3] = 0;
    }

    layer.begin(scale, origin, time, palette);
    layer.upload(0, "uMask", mask.canvas);
    layer.upload(1, "uExtra", extra.canvas);
    const gl = layer.gl;
    gl.uniform4f(layer.loc("uBase"), x0, x1, baseBody.a.value(), baseBody.b.value());
    gl.uniform4fv(layer.loc("uChip"), chipData);
    gl.uniform4fv(layer.loc("uWave"), waveData);
    gl.uniform1f(
      layer.loc("uRun"),
      joins.reduce((run, j) => Math.max(run, mix(x1, j.right, j.stuck)), x1),
    );
    gl.uniform1f(layer.loc("uEnd"), end);
    gl.uniform1f(layer.loc("uBeadW"), beadW);
    gl.uniform3fv(layer.loc("uStuck"), stuckBuf);
    layer.draw();
  };

  scope.style(root, { position: "relative", flex: "none" });
  scope.style(canvas, { display: "block", width: "100%", height: "100%" });
  for (const chip of chips) {
    const touched = () => (on(chip) ? baseBody : chip.body);
    scope.style(chip.button, {
      position: "absolute",
      margin: "0",
      padding: "0",
      border: "0",
      "border-radius": "var(--fp-radius-pill)",
      background: "transparent",
      color: "transparent",
      "font-size": "0",
      cursor: "pointer",
    });
    scope.listen(chip.button, "pointerenter", (e) => {
      if (e.pointerType !== "touch") {
        touched().kick(3.2, 1.6);
        loop.wake();
      }
    });
    scope.listen(chip.button, "pointerleave", (e) => {
      if (e.pointerType !== "touch") {
        touched().kick(2, 1);
        loop.wake();
      }
    });
    scope.listen(chip.button, "pointermove", (e) => {
      const push = Math.min(Math.hypot(e.movementX, e.movementY) / 7, 2);
      if (e.pointerType !== "touch" && push > 0.01) {
        touched().kick(push, push * 0.5);
        loop.wake();
      }
    });
  }

  const resting = (): boolean => {
    if (shift === null) return false;
    if (time - count.at < 0.62) return false;
    if (!baseBody.settled()) return false;
    const goal = targets();
    if (Math.abs(goal.offset - shift) > 0.05) return false;
    for (let i = 0; i < chips.length; i++) {
      const chip = chips[i]!;
      const wantQ = on(chip) ? 1 : 0;
      if (
        Math.abs(goalOf(goal.out, chip) - chip.x) > 0.05 ||
        Math.abs(chip.v) > 0.5 ||
        chip.q !== wantQ ||
        !chip.body.settled()
      ) {
        return false;
      }
    }
    return true;
  };

  layout();
  const loop = createVisibilityLoop(
    root,
    (dt) => {
      const scaled = dt * parts.tempo;
      time += scaled;
      baseBody.step(scaled);
      for (const chip of chips) chip.body.step(scaled);
      step(scaled);
      render();
      return !resting();
    },
    false,
  );
  scope.add(() => loop.dispose());
  if (root.parentElement) {
    watchWidth(scope, root.parentElement, () => {
      layout();
      step(0);
      render();
    });
  }
  scope.add(
    watchTheme(() => {
      palette = readPalette(root);
      render();
    }),
  );
  let alive = true;
  scope.add(() => {
    alive = false;
  });
  void document.fonts?.ready.then(() => {
    if (!alive) return;
    layout();
    step(0);
    render();
  });
  step(0);
  render();
  if (!resting()) loop.wake();

  return {
    mode: "webgl",
    changed(index, previous) {
      count = { from: previous, to: parts.count(), at: time };
      chips[index].body.kick(3.6, 2.4);
      baseBody.kick(2.4, 1.6);
      loop.wake();
    },
    dispose: scope.dispose,
  };
}

/**
 * Filter chips that flood with ink, neck into the running total and share one body and one top
 * light. Without WebGL2, or under reduced motion, they are static toggle buttons.
 */
function mountLiquidChips(root: HTMLElement, options: LiquidChipsOptions): LiquidChipsHandle {
  const { items, total } = options;
  if (items.length < 1 || items.length > 3) {
    throw new RangeError("[fp] mountLiquidChips takes one to three items");
  }
  if (total < 0 || total > 99) throw new RangeError("[fp] mountLiquidChips total must be 0 to 99");
  const scope = createScope();
  const unit = options.unit ?? "items";
  const picked: number[] = [];
  scope.attribute(root, "data-fp-motion", "liquid-chips");
  if (!root.hasAttribute("role")) scope.attribute(root, "role", "group");
  const buttons = items.map((item) => {
    const button = scope.append(root, document.createElement("button"));
    button.type = "button";
    button.textContent = item.name;
    button.setAttribute("aria-pressed", "false");
    button.className = "fp-focus-ring--ink";
    return button;
  });
  const announce = createStatus(scope, root);
  const count = (): number =>
    picked.reduce((remaining, index) => remaining - items[index].count, total);
  let renderer: ChipRenderer | null = null;

  const parts: ChipParts = {
    root,
    items,
    unit,
    maxScale: options.maxScale ?? 0.58,
    tempo: options.tempo ?? 0.55,
    buttons,
    picked,
    count,
    toggle(index) {
      if (index < 0 || index >= items.length) return;
      const previous = count();
      const at = picked.indexOf(index);
      if (at === -1) picked.push(index);
      else picked.splice(at, 1);
      buttons[index].setAttribute("aria-pressed", String(at === -1));
      renderer?.changed(index, previous);
      announce(`${count()} ${unit}`);
      options.onChange?.(
        picked.map((i) => items[i].name),
        count(),
      );
    },
  };

  const build = (): ChipRenderer => {
    if (prefersReducedMotion()) return mountStaticChips(parts);
    const own = createScope();
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const layer = createCanvasLayer(canvas, CHIP_FRAGMENT);
    if (!layer) return mountStaticChips(parts);
    own.add(() => layer.dispose());
    own.append(root, canvas, root.firstChild);
    return mountLiquidChipCanvas(parts, own, canvas, layer);
  };
  renderer = build();
  buttons.forEach((button, index) => scope.listen(button, "click", () => parts.toggle(index)));
  scope.add(
    watchReducedMotion(() => {
      renderer?.dispose();
      renderer = build();
    }),
  );

  return {
    toggle: parts.toggle,
    dispose() {
      renderer?.dispose();
      renderer = null;
      scope.dispose();
    },
    get selected() {
      return picked.map((index) => items[index].name);
    },
    get count() {
      return count();
    },
    get mode() {
      return renderer?.mode ?? "static";
    },
  };
}

const TOGGLE_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uDpr, uLeft, uTop;
uniform vec3 uInk, uRim, uLimeA, uLimeB;
uniform vec4 uBox;
uniform vec4 uWave;
uniform vec4 uFill;
out vec4 frag;

vec2 point() { return vec2(gl_FragCoord.x - uLeft, uTop - gl_FragCoord.y) / uDpr; }
float cover(float d) { return clamp(.5 - d * uDpr, 0., 1.); }
void over(inout vec4 base, vec3 rgb, float a) { base = vec4(rgb * a, a) + base * (1. - a); }
float capsule(vec2 p, float x0, float x1, float cy, float r) {
  float a = x0 + r, b = max(x1 - r, a);
  return length(vec2(p.x - clamp(p.x, a, b), p.y - cy)) - r;
}
float smax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / k;
  return max(a, b) + h * h * k * .25;
}
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / max(k, .0001);
  return min(a, b) - h * h * k * .25;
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
float bridge(vec2 p, float a, float b, float cy, float r, float q, float wave) {
  float gap = max(b - a, 1.);
  float pull = smoothstep(0., .18, q);
  float lenA = mix(r * .4, gap * .66, smoothstep(0., .5, q));
  float lenB = mix(0., gap * .62, smoothstep(.06, .5, q));
  float hA = tongue(p.x, a, lenA, r * smoothstep(0., .16, q), pull, 1.);
  float rB = r * smoothstep(.04, .22, q);
  float hB = tongue(p.x, b, max(lenB, 1.), rB, smoothstep(.04, .24, q), -1.);
  if (p.x > b) hB = sqrt(max(rB * rB - (p.x - b) * (p.x - b), 0.));
  float h = smax(hA, hB, 5. + 9. * smoothstep(.22, .44, q));
  float u = clamp((p.x - a) / gap, 0., 1.);
  float waist = r * mix(.14, .92, smoothstep(.32, .82, q));
  float hour = r - (r - waist) * pow(sin(3.14159 * u), 2.);
  if (p.x > b) hour = sqrt(max(r * r - (p.x - b) * (p.x - b), 0.));
  h = mix(h, hour, smoothstep(.26, .42, q));
  h = mix(h, r, smoothstep(.72, .98, q));
  if (p.x < a) {
    float rA = r * smoothstep(0., .16, q);
    h = sqrt(max(rA * rA - (a - p.x) * (a - p.x), 0.));
  }
  h = min(h, r);
  return (abs(p.y - cy) - h - wave * smoothstep(0., 5., h) + 1.5 * (1. - smoothstep(0., 2., h))) * .85;
}
float drop(vec2 p, vec2 c, float rad, float phase, float amp) {
  if (rad <= .01) return 1e4;
  vec2 d = p - c;
  float a = atan(d.y, d.x);
  float w = 1. + amp * (cos(2. * a + phase) + .42 * sin(3. * a - phase * 1.3));
  return length(d) - rad * w;
}
float exitDrops(vec2 p, float x0, float x1, float cy, float r, float q, float wa, float wb) {
  float cx = (x0 + x1) * .5;
  float outT = smoothstep(.98, 0., q);
  float rad = r * mix(1.06, .98, outT);
  float tipL = mix(cx + rad * .2, x0 - 2., outT);
  float tipR = mix(cx - rad * .2, x1 + 2., outT);
  float wl = wobble(p.x, x0, x1, wa, wb) * .65;

  float dL = capsule(p, x0 - rad * 2.5, tipL, cy, rad) - wl;
  float dR = capsule(p, tipR, x1 + rad * 2.5, cy, rad) - wl;

  float kNeck = mix(r * .04, r * 1.15, smoothstep(.38, .82, q));
  float d = smin(dL, dR, kNeck);

  float full = capsule(p, x0 - 2., x1 + 2., cy, r + 2.);
  return mix(d, full, smoothstep(.82, .99, q));
}

void main() {
  vec2 p = point();
  vec4 c = vec4(0.);
  float x0 = uBox.x, x1 = uBox.y, cy = uBox.z, r = uBox.w + uFill.y;
  float wp = wobble(p.x, x0, x1, uWave.x, uWave.y);
  float pill = capsule(p, x0, x1, cy, r) - wp;
  float pillAlpha = cover(pill);
  if (pillAlpha <= 0.) {
    frag = c;
    return;
  }

  vec3 body = uInk;
  float q = clamp(uFill.x, 0., 1.);
  if (q > .003) {
    float liquid;
    if (uFill.z > .5) {
      float a = x0 + r;
      float b = max(x1 - r, a + 1.);
      float wl = wobble(p.x, x0, x1, uWave.z, uWave.w);
      liquid = bridge(p, a, b, cy, r + 1.5, q, wl);
    } else {
      liquid = exitDrops(p, x0, x1, cy, r, q, uWave.z, uWave.w);
    }
    float t = clamp((p.x - x0) / max(x1 - x0, 1.), 0., 1.);
    vec3 limeColor = mix(uLimeA, uLimeB, t);
    float fillAlpha = mix(cover(liquid), 1., smoothstep(.94, 1., q));
    body = mix(body, limeColor, fillAlpha);
  }
  over(c, body, pillAlpha);

  float pillAbove = capsule(p - vec2(0., 1.4), x0, x1, cy, r) - wp;
  float rim = pillAlpha * (1. - cover(pillAbove));
  over(c, uRim, rim * .85 * (1. - smoothstep(.65, 1., q)));
  frag = c;
}`;

const PAD = 14;
const ENTER_SECONDS = 0.48;
const EXIT_SECONDS = 0.38;

interface LiquidToggleHandle {
  setPressed(pressed: boolean): void;
  dispose(): void;
}

/**
 * Zero-g liquid fill for a standalone `fp-toggle-button`, sharing one WebGL2
 * surface across the page.
 */
function mountLiquidToggle(
  host: HTMLElement,
  control: HTMLElement,
  initial: boolean,
): LiquidToggleHandle {
  const scope = createScope();
  let pressed = initial;
  let renderer: { wake(): void; dispose(): void } | null = null;

  const mountSurface = (surface: SharedSurface) => {
    const own = createScope();
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.setAttribute("data-fp-part", "liquid");
    own.add(() => surface.release());
    own.style(canvas, {
      position: "absolute",
      "pointer-events": "none",
      display: "block",
      "z-index": "0",
    });
    own.append(host, canvas, host.firstChild);
    host.setAttribute("data-liquid", "true");
    own.add(() => host.removeAttribute("data-liquid"));

    const ctx = canvas.getContext("2d");
    let progress = pressed ? 1 : 0;
    let fillValue = progress;
    const pill = createLiquidBody();
    const wave = createLiquidBody();
    let ink: Rgb = [0, 0, 0];
    let rim: Rgb = [1, 1, 1];
    let limeA: Rgb = [0.45, 0.92, 0.28];
    let limeB: Rgb = [0.35, 0.84, 0.22];
    let w = 0;
    let h = 0;

    const readColours = (): void => {
      ink = readTokenRgb("--fp-ink", host);
      rim = readTokenRgb("--fp-ink-rim", host);
      limeA = readTokenRgb("--fp-button-accent-from", host);
      limeB = readTokenRgb("--fp-button-accent-to", host);
    };

    const layout = (): void => {
      const rect = control.getBoundingClientRect();
      w = Math.max(rect.width, 1);
      h = Math.max(rect.height, 1);
      const cw = Math.ceil(w + PAD * 2);
      const ch = Math.ceil(h + PAD * 2);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      own.style(canvas, {
        left: `${-PAD}px`,
        top: `${-PAD}px`,
        width: `${cw}px`,
        height: `${ch}px`,
      });
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    };

    const uSize = surface.loc("uSize");
    const uDpr = surface.loc("uDpr");
    const uLeft = surface.loc("uLeft");
    const uTop = surface.loc("uTop");
    const uInk = surface.loc("uInk");
    const uRim = surface.loc("uRim");
    const uLimeA = surface.loc("uLimeA");
    const uLimeB = surface.loc("uLimeB");
    const uBox = surface.loc("uBox");
    const uWave = surface.loc("uWave");
    const uFill = surface.loc("uFill");

    const draw = (): void => {
      if (!ctx || !canvas.width || !canvas.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const swell = Math.sin(clampRange(fillValue, 0, 1) * Math.PI) * (h * 0.035);
      const waveA = pill.a.value();
      const waveB = pill.b.value();
      const waveC = wave.a.value();
      const waveD = wave.b.value();
      const fillSnap = fillValue;
      const dirFlag = pressed ? 1 : 0;
      surface.render(ctx, canvas.width, canvas.height, (top, left) => {
        const gl = surface.gl;
        gl.uniform2f(uSize, canvas.width, canvas.height);
        gl.uniform1f(uDpr, dpr);
        gl.uniform1f(uLeft, left);
        gl.uniform1f(uTop, top);
        gl.uniform3fv(uInk, ink);
        gl.uniform3fv(uRim, rim);
        gl.uniform3fv(uLimeA, limeA);
        gl.uniform3fv(uLimeB, limeB);
        gl.uniform4f(uBox, PAD, PAD + w, PAD + h / 2, h / 2);
        gl.uniform4f(uWave, waveA, waveB, waveC, waveD);
        gl.uniform4f(uFill, fillSnap, swell, dirFlag, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      });
    };

    readColours();
    layout();
    const loop = createVisibilityLoop(
      host,
      (dt) => {
        const step = Math.min(dt, 0.05);
        const goal = pressed ? 1 : 0;
        const dir = goal > progress ? 1 : goal < progress ? -1 : 0;
        if (dir !== 0) {
          const duration = dir > 0 ? ENTER_SECONDS : EXIT_SECONDS;
          progress = clampRange(progress + (dir * step) / duration, 0, 1);
        }
        fillValue = EASE_FLOAT(progress);
        pill.step(step * 0.55);
        wave.step(step * 0.55);
        const resting = progress === goal && pill.settled(0.02) && wave.settled(0.02);
        if (resting) fillValue = goal;
        draw();
        return !resting;
      },
      false,
    );
    own.add(() => loop.dispose());
    watchWidth(own, control, () => {
      layout();
      draw();
      loop.wake();
    });
    own.add(
      watchTheme(() => {
        readColours();
        draw();
      }),
    );
    own.listen(control, "pointerenter", (e) => {
      if ((e as PointerEvent).pointerType === "touch") return;
      pill.kick(0.55, 0.25);
      loop.wake();
    });
    draw();

    return {
      wake() {
        pill.kick(0.9, 0.45);
        wave.kick(1.4, 0.75);
        loop.wake();
      },
      dispose: own.dispose,
    };
  };

  const build = () => {
    if (prefersReducedMotion()) return null;
    const surface = acquireSharedSurface(TOGGLE_FRAGMENT);
    return surface ? mountSurface(surface) : null;
  };

  renderer = build();
  scope.add(
    watchReducedMotion(() => {
      renderer?.dispose();
      renderer = build();
    }),
  );

  return {
    setPressed(next: boolean) {
      if (next === pressed) return;
      pressed = next;
      renderer?.wake();
    },
    dispose() {
      renderer?.dispose();
      renderer = null;
      scope.dispose();
    },
  };
}

const FILL_SECONDS = 0.75;
const FILL_EASE = bezier(0.45, 0, 0.55, 1);
const POP_DELAY = 0.6;
const DONE_SECONDS = 1.2;
const RIM_OFFSET = 1.4;
const TURN = Math.PI * 2;

type Point = [x: number, y: number];

/**
 * Splash fill for a round, icon-only `fp-toggle-button`: a wave rises to fill the
 * circle, then the content pops and a thin ring leaves. Off drains it.
 *
 * The fill follows D3 Liquid Fill Gauge by Curtis Bratton (BSD 2-Clause). The
 * finish follows mo.js icon animations by Oleg Solomka, Codrops (MIT).
 */
function mountSplashToggle(
  host: HTMLElement,
  control: HTMLElement,
  initial: boolean,
): LiquidToggleHandle {
  const scope = createScope();
  let pressed = initial;
  let renderer: { wake(): void; dispose(): void } | null = null;

  const mountCanvas = () => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const own = createScope();
    canvas.setAttribute("aria-hidden", "true");
    canvas.setAttribute("data-fp-part", "liquid");
    own.style(canvas, {
      position: "absolute",
      "pointer-events": "none",
      display: "block",
      "z-index": "0",
    });
    own.append(host, canvas, host.firstChild);
    own.attribute(host, "data-liquid", "true");
    own.attribute(host, "data-splash", "rest");

    const hover = createLiquidBody();
    let level = pressed ? 1 : 0;
    let from = level;
    let since = DONE_SECONDS;
    let time = 0;
    let wet: HTMLElement | null = null;
    let copies: [original: HTMLElement, copy: HTMLElement][] = [];

    const rgb = (token: string): string => {
      const [r, g, b] = readTokenRgb(token, host);
      return `rgb(${r * 255} ${g * 255} ${b * 255})`;
    };
    let colours = { ink: "", rim: "", from: "", to: "" };
    const readColours = (): void => {
      colours = {
        ink: rgb("--fp-ink"),
        rim: rgb("--fp-ink-rim"),
        from: rgb("--fp-button-accent-from"),
        to: rgb("--fp-button-accent-to"),
      };
    };

    const settle = (): void => {
      wet?.remove();
      wet = null;
      for (const [original] of copies) {
        original.style.clipPath = "";
        original.style.scale = "";
      }
      copies = [];
      host.setAttribute("data-splash", "rest");
    };

    const split = (): void => {
      settle();
      host.setAttribute("data-splash", "moving");
      wet = document.createElement("span");
      wet.setAttribute("data-fp-part", "wet");
      wet.setAttribute("aria-hidden", "true");
      wet.inert = true;
      for (const original of control.querySelectorAll<HTMLElement>(":scope > [data-fp-part]")) {
        if (!original.offsetWidth) continue;
        const copy = original.cloneNode(true) as HTMLElement;
        for (const node of copy.querySelectorAll("[id]")) node.removeAttribute("id");
        copy.removeAttribute("id");
        Object.assign(copy.style, {
          position: "absolute",
          left: `${original.offsetLeft}px`,
          top: `${original.offsetTop}px`,
          width: `${original.offsetWidth}px`,
          height: `${original.offsetHeight}px`,
          margin: "0",
        });
        copies.push([original, copy]);
        wet.append(copy);
      }
      control.append(wet);
    };

    const waterline = (w: number, h: number): Point[] => {
      const swell = h * 0.11 * (1 - Math.abs(level * 2 - 1));
      return Array.from({ length: 65 }, (_, step) => {
        const x = (step / 32 - 0.5) * w;
        const y = (h + 4) * (1 - level) - 2;
        return [x, y + swell * Math.sin(TURN * (x / w + time * 1.3))];
      });
    };

    const clipContent = (w: number, h: number, scale: number): void => {
      if (!wet) return;
      const line = level <= 0 ? [] : waterline(w, h);
      const polygon = (points: Point[]): string =>
        `polygon(${points.map(([x, y]) => `${x}px ${y}px`).join(",")})`;
      wet.style.clipPath = line.length
        ? polygon([...line, [w * 1.5, h * 2], [-w / 2, h * 2]])
        : "inset(100%)";
      for (const [original, copy] of copies) {
        const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = original;
        const cx = offsetLeft + offsetWidth / 2;
        const cy = offsetTop + offsetHeight / 2;
        const local = ([x, y]: Point): Point => [
          (x - cx) / scale + offsetWidth / 2,
          (y - cy) / scale + offsetHeight / 2,
        ];
        original.style.clipPath = line.length
          ? polygon([...line, [w * 1.5, -h] as Point, [-w / 2, -h] as Point].map(local))
          : "";
        original.style.scale = String(scale);
        copy.style.scale = String(scale);
      }
    };

    const trace = (w: number, h: number, dy: number): void => {
      const calm = hover.settled(0.02);
      const a = calm ? 0 : hover.a.value();
      const b = calm ? 0 : hover.b.value();
      const radius = h / 2;
      if (!a && !b) {
        ctx.roundRect(0, dy, w, h, radius);
        return;
      }
      for (let step = 0; step <= 128; step++) {
        const angle = (step / 128) * TURN;
        const centre = Math.cos(angle) > 0 ? w - radius : radius;
        const u = clampRange((centre + Math.cos(angle) * radius - w / 2) / (w / 2), -1, 1);
        const r = radius + a * Math.cos(Math.PI * u) + b * Math.sin(Math.PI * u);
        const x = centre + Math.cos(angle) * r;
        const y = dy + radius + Math.sin(angle) * r;
        if (step === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    const draw = (): void => {
      const w = control.offsetWidth;
      const h = control.offsetHeight;
      if (!w || !h) return;
      const pad = Math.ceil(h / 4);
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const width = Math.round((w + pad * 2) * dpr);
      const height = Math.round((h + pad * 2) * dpr);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      own.style(canvas, {
        left: `${control.offsetLeft - pad}px`,
        top: `${control.offsetTop - pad}px`,
        width: `${width / dpr}px`,
        height: `${height / dpr}px`,
      });

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.setTransform(dpr, 0, 0, dpr, pad * dpr, pad * dpr);
      ctx.fillStyle = colours.ink;
      ctx.fillRect(-2, -2, w + 4, h + 4);

      ctx.save();
      ctx.beginPath();
      trace(w, h, 0);
      trace(w, h, RIM_OFFSET);
      ctx.clip("evenodd");
      ctx.globalAlpha = 0.85 * (1 - level);
      ctx.fillStyle = colours.rim;
      ctx.fillRect(-2, -2, w + 4, h + 4);
      ctx.restore();

      if (level > 0) {
        const lime = ctx.createLinearGradient(0, 0, w, 0);
        lime.addColorStop(0, colours.from);
        lime.addColorStop(1, colours.to);
        ctx.fillStyle = lime;
        ctx.beginPath();
        for (const [x, y] of waterline(w, h)) ctx.lineTo(x, y);
        ctx.lineTo(w * 1.5, h + 2);
        ctx.lineTo(-w / 2, h + 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = "destination-in";
      ctx.beginPath();
      trace(w, h, 0);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";

      const ring = (since - POP_DELAY - 0.08) / 0.45;
      if (pressed && ring > 0 && ring < 1) {
        const out = 1 - (1 - ring) ** 3;
        ctx.globalAlpha = 0.6 * (1 - ring);
        ctx.strokeStyle = colours.from;
        ctx.lineWidth = h * 0.14 * (1 - out);
        const grow = (h / 2) * (mix(1, 1.4, out) - 1);
        ctx.beginPath();
        ctx.roundRect(-grow, -grow, w + grow * 2, h + grow * 2, h / 2 + grow);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      const pop = clampRange((since - POP_DELAY) / 0.5, 0, 1);
      clipContent(w, h, pressed ? 1 - 0.3 * Math.sin(TURN * pop) * (1 - pop) : 1);
    };

    readColours();
    const loop = createVisibilityLoop(
      host,
      (dt) => {
        since += dt;
        time += dt;
        const goal = pressed ? 1 : 0;
        level = mix(from, goal, FILL_EASE(clampRange(since / FILL_SECONDS, 0, 1)));
        hover.step(Math.min(dt, 0.05) * 0.55);
        const moving = since < DONE_SECONDS;
        const wobbling = !hover.settled(0.02);
        if (!moving) {
          level = goal;
          if (wet) settle();
        }
        draw();
        return moving || wobbling;
      },
      false,
    );
    own.add(() => loop.dispose());
    own.add(settle);
    watchWidth(own, control, () => {
      draw();
      loop.wake();
    });
    own.add(
      watchTheme(() => {
        readColours();
        draw();
      }),
    );
    own.listen(control, "pointerenter", (event) => {
      if ((event as PointerEvent).pointerType === "touch") return;
      hover.kick(0.55, 0.25);
      loop.wake();
    });
    draw();

    return {
      wake() {
        from = level;
        since = 0;
        split();
        draw();
        loop.wake();
      },
      dispose: own.dispose,
    };
  };

  const build = () => (prefersReducedMotion() ? null : mountCanvas());

  renderer = build();
  scope.add(
    watchReducedMotion(() => {
      renderer?.dispose();
      renderer = build();
    }),
  );

  return {
    setPressed(next: boolean) {
      if (next === pressed) return;
      pressed = next;
      renderer?.wake();
    },
    dispose() {
      renderer?.dispose();
      renderer = null;
      scope.dispose();
    },
  };
}

/**
 * Registers `<fp-toggle-button>` and `<fp-toggle-group>` and exports the corresponding element classes.
 *
 * @module
 */

FpIcon.provide([iconCheck]);

const ARROWS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
const MAX_CHIPS = 3;
const MAX_TOTAL = 99;

/**
 * A button that stays pressed. Inside `fp-toggle-group` the group owns its
 * pressed state.
 *
 * Anatomy from `01.06 Toggle button` in `design/fluid-plasma.figcraft`.
 *
 * A lone toggle without text is a circle and fills with a splash. The fill
 * follows D3 Liquid Fill Gauge by Curtis Bratton (BSD 2-Clause,
 * https://gist.github.com/brattonc/5e5ce9beee483220e2f6). The pop and ring
 * follow mo.js icon animations by Oleg Solomka, Codrops (MIT,
 * https://tympanus.net/codrops/2016/02/23/icon-animations-powered-by-mo-js/).
 * No code was copied.
 *
 * @event change - Fired when a lone toggle flips. `detail.pressed` and `detail.value`.
 * @slot - The text of the button.
 */
class FpToggleButton extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-toggle-button";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "pressed",
    "disabled",
    "size",
    "icon",
    "label",
    "value",
    "count",
  ];

  /** Whether the toggle is on. @property */
  pressed: boolean = false;
  /** Prevents toggling. @property */
  disabled: boolean = false;
  /** Height: 40px or 32px. In a group the items are 36px or a compact 24px. @property */
  size: "s" | "m" = "m";
  /** Name of an fp-icon shown before the text. @property */
  icon: string = "";
  /** Accessible name for an icon-only toggle. @property */
  label: string = "";
  /** Value reported by the group. Defaults to the text. @property */
  value: string = "";
  /** For filter chips: how much selecting removes from the group total. @property */
  count: string = "";

  #observer: MutationObserver | null = null;
  #liquid: LiquidToggleHandle | null = null;
  #liquidControl: HTMLElement | null = null;
  #liquidMount: typeof mountLiquidToggle | null = null;

  /** The value the group reports. */
  get key(): string {
    return this.value || this.getAttribute("value") || this.caption || this.label;
  }

  /** The visible text. */
  get caption(): string {
    const inner = this.querySelector('[data-fp-part="text"]');
    return (inner ?? this).textContent?.trim() ?? "";
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#observer = new MutationObserver((records) => {
      if (records.some((record) => this.#changesContent(record))) this.#sync();
    });
    this.#observer.observe(this, { childList: true, characterData: true, subtree: true });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#dropLiquid();
  }

  #changesContent(record: MutationRecord): boolean {
    if (record.target === this) {
      return (
        !this.querySelector(':scope > [data-fp-part="control"]') ||
        [...record.addedNodes, ...record.removedNodes].some(
          (node) =>
            !(node instanceof Element) ||
            (!node.hasAttribute("data-fp-part") && node.localName !== "canvas"),
        )
      );
    }
    const target = record.target instanceof Element ? record.target : record.target.parentElement;
    const text = target?.closest('[data-fp-part="text"]');
    return text?.parentElement?.parentElement === this;
  }

  #dropLiquid(): void {
    this.#liquid?.dispose();
    this.#liquid = null;
    this.#liquidControl = null;
    this.#liquidMount = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.caption && !this.label) this.warnMissingAccessibleName();
  }

  #sync(): void {
    if (!this.isConnected) return;
    const control = ensurePart(this, "button", "control");
    control.type = "button";
    const text = ensurePart(control, "span", "text");
    adoptChildren(this, () => text);
    if (this.icon) {
      const glyph = ensureGlyph(control, "lead", this.icon);
      if (control.firstElementChild !== glyph) control.prepend(glyph);
    } else {
      removePart(control, "lead");
    }
    if (this.pressed && this.caption) {
      const check = ensureGlyph(control, "check", "check");
      if (control.lastElementChild !== check) control.append(check);
    } else {
      removePart(control, "check");
    }
    const off =
      this.disabled || (this.closest("fp-toggle-group")?.hasAttribute("disabled") ?? false);
    if (control.disabled !== off) control.disabled = off;
    setAttr(control, "aria-pressed", String(this.pressed));
    setAttr(control, "aria-label", this.label || null);
    const lone = !this.closest("fp-toggle-group");
    const round = lone && !this.caption;
    setAttr(this, "data-round", round ? "true" : null);
    if (!lone || off) {
      this.#dropLiquid();
      return;
    }
    const mount = round ? mountSplashToggle : mountLiquidToggle;
    if (this.#liquid && this.#liquidControl === control && this.#liquidMount === mount) {
      this.#liquid.setPressed(this.pressed);
      return;
    }
    this.#dropLiquid();
    this.#liquidControl = control;
    this.#liquidMount = mount;
    this.#liquid = mount(this, control, this.pressed);
  }

  #onClick = (event: Event): void => {
    if (this.disabled || this.closest("fp-toggle-group")) return;
    if (!(event.target as Element).closest('[data-fp-part="control"]')) return;
    this.pressed = !this.pressed;
    this.#sync();
    emit(this, "change", { detail: { pressed: this.pressed, value: this.key } });
  };
}

FpToggleButton.define();

/**
 * A set of `fp-toggle-button`s that picks one value or several. `chips` turns
 * up to three of them into filter chips that neck into a running total.
 *
 * Anatomy from `01.07 Toggle group` in `design/fluid-plasma.figcraft`; chip
 * motion from `spikes/fluid-button`.
 *
 * @event change - Fired when the selection changes. `detail.value` and `detail.values`.
 * @slot - The `fp-toggle-button` elements.
 */
class FpToggleGroup extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-toggle-group";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "value",
    "selection",
    "variant",
    "label",
    "disabled",
    "total",
    "unit",
  ];

  /** Selected values, comma separated. @property */
  value: string = "";
  /** One choice or any number. @property */
  selection: "single" | "multiple" = "single";
  /** An ink segment, or liquid filter chips. @property */
  variant: "segment" | "chips" = "segment";
  /** Accessible name of the group. @property */
  label: string = "Options";
  /** Disables every toggle. @property */
  disabled: boolean = false;
  /** For chips: the count before any filter, at most 99. @property */
  total: string = "0";
  /** For chips: what the total counts. @property */
  unit: string = "items";

  #chips: LiquidChipsHandle | null = null;
  #resize: ResizeObserver | null = null;
  #signature = "";
  #seeded = false;
  #applied: string | null = null;
  #silent = false;
  #syncing = false;
  #waitingUpgrade = false;
  #thumbBox = "";
  #observer: MutationObserver | null = null;

  /** Selected values in document order. */
  get values(): string[] {
    return this.#buttons()
      .filter((button) => button.pressed)
      .map((button) => button.key);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.#observer = new MutationObserver((records) => {
      if (!this.#syncing && records.some((record) => this.#concerns(record))) this.#sync();
    });
    this.#observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["pressed", "disabled", "count", "value", "size"],
    });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#resize?.disconnect();
    this.#resize = null;
    this.#dropChips();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
    if (!this.#thumbBox && this.variant !== "chips" && this.selection === "single") {
      queueMicrotask(() => this.#sync());
    }
  }

  #concerns(record: MutationRecord): boolean {
    const target = record.target as Element;
    if (target === this) {
      if (record.type !== "childList") return false;
      return [...record.addedNodes, ...record.removedNodes].some(
        (node) => !(node instanceof Element) || !node.hasAttribute("data-fp-part"),
      );
    }
    return record.type === "attributes" && target.parentElement === this;
  }

  #buttons(): FpToggleButton[] {
    return [...this.querySelectorAll<FpToggleButton>(":scope > fp-toggle-button")];
  }

  #sync(): void {
    if (!this.isConnected) return;
    const buttons = this.#buttons();
    setAttr(this, "role", "group");
    setAttr(this, "aria-label", this.label);
    if (!buttons.length) return;
    if (buttons.some((button) => !(button instanceof FpToggleButton))) {
      if (!this.#waitingUpgrade) {
        this.#waitingUpgrade = true;
        void customElements.whenDefined(FpToggleButton.tagName).then(() => {
          this.#waitingUpgrade = false;
          if (this.isConnected) this.#sync();
        });
      }
      return;
    }

    const prevSyncing = this.#syncing;
    this.#syncing = true;
    try {
      if (this.value !== this.#applied) {
        if (this.value || this.#seeded) {
          const wanted = new Set(
            this.selection === "multiple"
              ? this.value.split(",").filter(Boolean)
              : this.value
                ? [this.value]
                : [],
          );
          for (const button of buttons) this.#press(button, wanted.has(button.key));
        }
        this.#seeded = true;
      }
      if (this.selection === "single") {
        const [, ...extra] = buttons.filter((button) => button.pressed);
        for (const button of extra) this.#press(button, false);
      }
      const nextValue = buttons
        .filter((button) => button.pressed)
        .map((button) => button.key)
        .join(",");
      this.#applied = nextValue;
      if (this.value !== nextValue) this.value = nextValue;

      if (this.variant === "chips") {
        this.#clearThumb();
        this.#syncChips(buttons);
        return;
      }
      this.#dropChips();
      this.#rove(buttons);
      this.#syncThumb(buttons);
    } finally {
      this.#syncing = prevSyncing;
    }
  }

  #clearThumb(): void {
    this.#resize?.disconnect();
    this.#resize = null;
    this.#thumbBox = "";
    this.removeAttribute("data-fluid-thumb");
    this.querySelector(':scope > [data-fp-part="thumb"]')?.remove();
  }

  #syncThumb(buttons: FpToggleButton[]): void {
    if (!this.isConnected || this.variant === "chips" || this.selection !== "single") {
      this.#clearThumb();
      return;
    }
    const active = buttons.find((button) => button.pressed);
    if (!active) {
      this.#clearThumb();
      return;
    }
    if (!this.#resize) {
      this.#resize = new ResizeObserver(() => this.#syncThumb(this.#buttons()));
      this.#resize.observe(this);
    }
    let thumb = this.querySelector<HTMLElement>(':scope > [data-fp-part="thumb"]');
    const fresh = !thumb;
    if (!thumb) {
      thumb = document.createElement("span");
      thumb.setAttribute("data-fp-part", "thumb");
      thumb.setAttribute("aria-hidden", "true");
      this.prepend(thumb);
    }
    const left = active.offsetLeft;
    const top = active.offsetTop;
    const width = active.offsetWidth;
    const height = active.offsetHeight;
    if (!width || !height) return;
    const box = `${left},${top},${width},${height}`;
    if (!fresh && box === this.#thumbBox) return;
    this.#thumbBox = box;
    if (fresh) thumb.style.transition = "none";
    thumb.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    thumb.style.inlineSize = `${width}px`;
    thumb.style.blockSize = `${height}px`;
    if (fresh) {
      void thumb.offsetWidth;
      thumb.style.transition = "";
    }
    setAttr(this, "data-fluid-thumb", "true");
  }

  #press(button: FpToggleButton, pressed: boolean): void {
    if (button.pressed === pressed) return;
    button.pressed = pressed;
    button.toggleAttribute("pressed", pressed);
  }

  #rove(buttons: FpToggleButton[], current?: FpToggleButton): void {
    const enabled = buttons.filter((button) => !button.disabled && !this.disabled);
    const held = enabled.find(
      (button) => button.querySelector("button")?.getAttribute("tabindex") === "0",
    );
    const stop = current ?? held ?? enabled.find((button) => button.pressed) ?? enabled[0];
    for (const button of buttons) {
      const control = button.querySelector<HTMLButtonElement>('[data-fp-part="control"]');
      if (!control) continue;
      const off = button.disabled || this.disabled;
      if (control.disabled !== off) control.disabled = off;
      control.tabIndex = button === stop ? 0 : -1;
    }
  }

  #choose(button: FpToggleButton): void {
    const before = this.value;
    const buttons = this.#buttons();
    const prevSyncing = this.#syncing;
    this.#syncing = true;
    try {
      if (this.selection === "single") {
        for (const other of buttons) this.#press(other, other === button);
      } else {
        this.#press(button, !button.pressed);
      }
      const nextValue = buttons
        .filter((item) => item.pressed)
        .map((item) => item.key)
        .join(",");
      this.#applied = nextValue;
      if (this.value !== nextValue) this.value = nextValue;
      this.#rove(buttons, button);
      this.#syncThumb(buttons);
    } finally {
      this.#syncing = prevSyncing;
    }
    if (this.value !== before) this.#announce();
  }

  #announce(): void {
    emit(this, "change", { detail: { value: this.value, values: this.values } });
  }

  #syncChips(buttons: FpToggleButton[]): void {
    if (buttons.length > MAX_CHIPS) {
      devWarn(FpToggleGroup, "filter chips take at most three toggles");
    }
    const shown = buttons.slice(0, MAX_CHIPS);
    const items = shown.map((button) => ({
      name: button.caption || button.label,
      count: Number(button.getAttribute("count") ?? button.count) || 0,
    }));
    const total = Math.min(MAX_TOTAL, Math.max(0, Math.round(Number(this.total) || 0)));
    const signature = JSON.stringify([items, total, this.unit]);
    const stage = ensurePart(this, "div", "stage");
    stage.toggleAttribute("inert", this.disabled);

    if (signature !== this.#signature || !this.#chips) {
      this.#chips?.dispose();
      this.#signature = signature;
      this.#chips = mountLiquidChips(stage, {
        items,
        total,
        unit: this.unit,
        onChange: (selected) => {
          if (this.#silent) return;
          const chosen = new Set(selected);
          shown.forEach((button, index) => {
            const on = chosen.has(items[index]!.name);
            if (this.selection === "single" && on && !button.pressed) {
              this.#pickOne(shown, index);
            } else {
              this.#press(button, on);
            }
          });
          this.value = this.#applied = this.values.join(",");
          this.#announce();
        },
      });
    }
    this.#mirror(shown, items);
  }

  #pickOne(shown: FpToggleButton[], index: number): void {
    shown.forEach((button, other) => this.#press(button, other === index));
    queueMicrotask(() => this.#sync());
  }

  #mirror(shown: FpToggleButton[], items: { name: string }[]): void {
    const handle = this.#chips;
    if (!handle) return;
    this.#silent = true;
    shown.forEach((button, index) => {
      if (handle.selected.includes(items[index]!.name) !== button.pressed) handle.toggle(index);
    });
    this.#silent = false;
  }

  #dropChips(): void {
    this.#chips?.dispose();
    this.#chips = null;
    this.#signature = "";
    removePart(this, "stage");
  }

  #own(target: EventTarget | null): FpToggleButton | null {
    const button = (target as Element | null)?.closest<FpToggleButton>("fp-toggle-button") ?? null;
    return button && button.parentElement === this ? button : null;
  }

  #onClick = (event: Event): void => {
    const button = this.#own(event.target);
    if (!button || button.disabled || this.disabled) return;
    this.#choose(button);
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const button = this.#own(event.target);
    if (!button || !ARROWS.includes(event.key)) return;
    const enabled = this.#buttons().filter((item) => !item.disabled);
    if (!enabled.length) return;
    event.preventDefault();
    const rtl = getComputedStyle(this).direction === "rtl";
    const forward = event.key === "ArrowDown" || event.key === (rtl ? "ArrowLeft" : "ArrowRight");
    let next = (enabled.indexOf(button) + (forward ? 1 : -1) + enabled.length) % enabled.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = enabled.length - 1;
    const target = enabled[next]!;
    this.#rove(this.#buttons(), target);
    target.querySelector<HTMLButtonElement>('[data-fp-part="control"]')?.focus();
  };
}

FpToggleGroup.define();

/**
 * Registers `<fp-composed-chart>` and exports the corresponding element class.
 *
 * @module
 */

/**
 * Dual-axis bars and line chart, drawing bar slot sizing, dual y scales and
 * shared pointer reading from Bklit UI (commit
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

FpIcon.provide([iconArrowsOut, iconFunnel, iconMagnifyingGlassMinus, iconMagnifyingGlassPlus]);
FpAmount.define();
FpButtonGroup.define();
FpIconButton.define();
FpOption.define();
FpPopover.define();
FpSelect.define();
FpToggleButton.define();
FpToggleGroup.define();

/** Daily token volume and transaction count for the combined chart. */
export interface FpDailyRow {
  /** Calendar date in UTC. */
  utcDay: string;
  /** Zenon token standard identifying the asset. */
  tokenStandard: string;
  /** Transactions recorded on this day. */
  transactionCount: string;
  /** Volume for this sample in base units. */
  volume: string;
  /** Number of fractional digits in one whole token. */
  decimals?: number;
}

/** Time window shared by the bars and line. */
export type FpComposedRange = "7d" | "30d" | "90d" | "all";
/** How bars for the same date are arranged. */
export type FpComposedBarMode = "stacked" | "grouped" | "single";

interface ComposedDataPayload {
  rows: FpDailyRow[];
  symbols: Record<string, string>;
}

interface ComposedEngineOptions extends FpChartCommonOptions {
  range: FpComposedRange;
  barMode: FpComposedBarMode;
  barGap: number;
  stackGap: number;
  maxBarSize: number;
  curve: ChartCurve;
  glow: boolean;
  volumeToken: string;
  hidden: string[];
  height: number;
  countDomain?: [number, number];
  volumeDomain?: [number, number];
  formatCount(value: number): string;
  formatVolume(raw: string, decimals: number): string;
  formatCountAxis(value: number): string;
  formatVolumeAxis(value: number): string;
}

const COMPOSED_RANGES: Record<FpComposedRange, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  all: Number.POSITIVE_INFINITY,
};
const COMPOSED_SPANS = Object.entries(COMPOSED_RANGES) as [FpComposedRange, number][];
const COMPOSED_STEPS = 3;
const COMPOSED_MIN_SLOT = 3;
const COMPOSED_AXIS_GAP = 8;
const COMPOSED_BARE_EDGE = 8;

function composedDayBounds(data: ComposedDataPayload): { min: number; max: number; total: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const row of data.rows) {
    const t = dayTime(row.utcDay);
    if (t < min) min = t;
    if (t > max) max = t;
  }
  return { min, max, total: Math.round((max - min) / CHART_DAY_MS) + 1 };
}

function composedTotalDays(data: ComposedDataPayload): number {
  return composedDayBounds(data).total;
}

function composedShownRange(
  options: ComposedEngineOptions,
  data: ComposedDataPayload,
  total = composedTotalDays(data),
): FpComposedRange | "" {
  const days = windowDays(options.zoom, COMPOSED_RANGES[options.range], total);
  return presetFor(COMPOSED_SPANS, options.range, days, total);
}

const COMPOSED_DEFINITION: FpChartDefinition<ComposedDataPayload, ComposedEngineOptions> = {
  name: "Daily transactions and volume",
  title: "Daily transactions and volume",
  defaults: {
    ...CHART_COMMON_DEFAULTS,
    range: "30d",
    barMode: "stacked",
    barGap: 1,
    stackGap: 1,
    maxBarSize: 18,
    curve: "monotone",
    glow: true,
    volumeToken: "",
    hidden: [],
    height: 260,
    formatCount: groupedNumber,
    formatVolume: formatChartAmount,
    formatCountAxis: compactNumber,
    formatVolumeAxis: compactNumber,
  },
  isEmpty: (data) => data.rows.length === 0,
  readout: true,
  card: false,
  legendPopover: true,
  filters: [
    {
      key: "range",
      label: "Range",
      side: "start",
      choices: () => [
        ["7d", "7D"],
        ["30d", "30D"],
        ["90d", "90D"],
        ["all", "All"],
      ],
      value: composedShownRange,
      patch: (range) => ({ range: range as FpComposedRange }),
    },
    {
      key: "token",
      label: "Volume of",
      side: "end",
      choices: (data) => Object.entries(data.symbols).slice(0, 2),
      value: (options, data) => options.volumeToken || Object.keys(data.symbols)[0] || "",
      patch: (volumeToken) => ({ volumeToken }),
    },
    {
      key: "bars",
      label: "Bars",
      side: "end",
      choices: () => [
        ["stacked", "Stacked"],
        ["grouped", "Grouped"],
        ["single", "Single"],
      ],
      value: (options) => options.barMode,
      patch: (barMode) => ({ barMode: barMode as FpComposedBarMode }),
    },
  ],
  zoom: { total: composedTotalDays, picked: (options) => COMPOSED_RANGES[options.range] },
  toggle(key, options) {
    const hidden = options.hidden.includes(key)
      ? options.hidden.filter((item) => item !== key)
      : [...options.hidden, key];
    return { hidden };
  },
  draw({ canvas, width, id, data, options }) {
    const { height } = options;
    const tokens = Object.keys(data.symbols);
    const volumeToken = options.volumeToken || tokens[0] || "";
    const { max: end, total: totalSpan } = composedDayBounds(data);
    const days = windowDays(options.zoom, COMPOSED_RANGES[options.range], totalSpan);
    const start = end - (days - 1) * CHART_DAY_MS;
    const preset = composedShownRange(options, data, totalSpan);
    const period =
      preset === "all" ? "All time" : `Past ${preset ? COMPOSED_RANGES[preset] : days} days`;
    const rows = new Map(data.rows.map((row) => [`${row.utcDay} ${row.tokenStandard}`, row]));
    const showVolume = !options.hidden.includes("volume");
    const margin = { top: 12, right: COMPOSED_BARE_EDGE, bottom: 24, left: 0 };
    const bottom = height - margin.bottom;
    const rough = width - (showVolume ? 80 : 44);
    const bucket = Math.max(1, Math.ceil(COMPOSED_MIN_SLOT / (rough / days)));
    const decimals = data.rows.find((row) => row.tokenStandard === volumeToken)?.decimals ?? 0;
    const buckets = Array.from({ length: Math.ceil(days / bucket) }, (_, b) => {
      const to = end - (Math.ceil(days / bucket) - 1 - b) * bucket * CHART_DAY_MS;
      const from = Math.max(start, to - (bucket - 1) * CHART_DAY_MS);
      const times = Array.from(
        { length: Math.round((to - from) / CHART_DAY_MS) + 1 },
        (_, i) => from + i * CHART_DAY_MS,
      );
      const pick = (token: string): FpDailyRow[] =>
        times.flatMap((time) => rows.get(`${isoDay(time)} ${token}`) ?? []);
      const volumes = pick(volumeToken);
      return {
        from,
        to,
        counts: tokens.map((token) =>
          pick(token).reduce((sum, row) => sum + Number(row.transactionCount), 0),
        ),
        volume: volumes.length ? sumRaw(volumes.map((row) => row.volume)) : null,
      };
    });
    const shown = tokens
      .map((token, t) => ({ token, t }))
      .filter(({ token }) => !options.hidden.includes(`count:${token}`));
    const total = (b: (typeof buckets)[number]): number =>
      shown.reduce((sum, { t }) => sum + b.counts[t]!, 0);
    const peak = Math.max(
      1,
      ...buckets.map((b) =>
        options.barMode === "grouped"
          ? Math.max(0, ...shown.map(({ t }) => b.counts[t]!))
          : total(b),
      ),
    );
    const countDomain = options.countDomain ?? [0, niceStep(peak, COMPOSED_STEPS) * COMPOSED_STEPS];
    const volumeValues = buckets.map((b) =>
      b.volume === null ? null : toChartNumber(b.volume, decimals),
    );
    const volumePeak = Math.max(1, ...volumeValues.map((value) => value ?? 0));
    const volumeDomain = options.volumeDomain ?? [
      0,
      niceStep(volumePeak, COMPOSED_STEPS) * COMPOSED_STEPS,
    ];
    const countY = linearScale(countDomain[0], countDomain[1], bottom, margin.top);
    const volumeY = linearScale(volumeDomain[0], volumeDomain[1], bottom, margin.top);
    const steps = Array.from({ length: COMPOSED_STEPS + 1 }, (_, i) => i);
    const at = (domain: [number, number], i: number): number =>
      domain[0] + ((domain[1] - domain[0]) * i) / COMPOSED_STEPS;
    const counts = steps.map((i) => {
      const count = at(countDomain, i);
      return chartLabel(canvas, options.formatCountAxis(count), 0, countY(count) + 4, "ct-number");
    });
    const volumes = (showVolume ? steps : []).map((i) => {
      const y = countY(at(countDomain, i)) + 4;
      const text = options.formatVolumeAxis(at(volumeDomain, i));
      const node = chartLabel(canvas, text, width, y, "ct-number", "end");
      node.dataset.tone = tokenTone(volumeToken);
      return node;
    });
    margin.left = widestText(counts) + COMPOSED_AXIS_GAP;
    if (showVolume) margin.right = widestText(volumes) + COMPOSED_AXIS_GAP;
    const right = width - margin.right;
    const inner = right - margin.left;
    for (const i of steps) gridLine(canvas, margin.left, countY(at(countDomain, i)), inner);
    const slot = inner / buckets.length;
    const centre = (i: number): number => margin.left + slot * (i + 0.5);
    const columns = options.barMode === "grouped" ? Math.max(1, shown.length) : 1;
    const size = Math.max(
      1,
      Math.min(options.maxBarSize, (slot * 0.8 - options.barGap * (columns - 1)) / columns),
    );
    const groups = buckets.map((b, i) => {
      const group = chartSvg("g", { class: "ct-item ct-soft" }, canvas);
      const bar = (x: number, value: number, base: number, tone: string, cap: boolean): void => {
        if (value <= 0) return;
        const tall = countY(countDomain[0]) - countY(value);
        const radius = cap ? 3 : 0;
        const d = roundedBarPath(x, base - tall, size, base, radius);
        chartSvg("path", { class: "ct-bar", d }, group).dataset.tone = tone;
      };
      const wide = columns * size + options.barGap * (columns - 1);
      const left = centre(i) - wide / 2;
      if (options.barMode === "single") {
        bar(left, total(b), bottom, "neutral", true);
      } else if (options.barMode === "grouped") {
        shown.forEach(({ token, t }, column) => {
          const x = left + column * (size + options.barGap);
          bar(x, b.counts[t]!, bottom, tokenTone(token), true);
        });
      } else {
        let base = bottom;
        const stack = shown.filter(({ t }) => b.counts[t]! > 0);
        stack.forEach(({ token, t }, idx) => {
          bar(left, b.counts[t]!, base, tokenTone(token), idx === stack.length - 1);
          base -= countY(countDomain[0]) - countY(b.counts[t]!) + options.stackGap;
        });
      }
      return group;
    });
    const line = volumeValues.map((value, i): ChartXY | null =>
      value === null ? null : [centre(i), volumeY(value)],
    );
    if (showVolume) {
      drawLineSeries(canvas, id, line, tokenTone(volumeToken), {
        curve: options.curve,
        connect: false,
        glow: options.glow,
        area: false,
        width,
        height,
        baseline: bottom,
      });
    }
    const every = Math.max(1, Math.ceil(56 / slot));
    const axisLabels: { node: SVGTextElement; cx: number }[] = [];
    for (let i = buckets.length - 1; i >= 0; i -= every) {
      const cx = centre(i);
      const node = chartLabel(
        canvas,
        shortDay(buckets[i]!.to),
        cx,
        height - 6,
        "ct-axis",
        "middle",
      );
      axisLabels.push({ node, cx });
    }
    const axisWidths = axisLabels.map(({ node }) => node.getComputedTextLength());
    for (let i = 0; i < axisLabels.length; i++) {
      const half = axisWidths[i]! / 2;
      if (axisLabels[i]!.cx + half > width)
        axisLabels[i]!.node.setAttribute("x", String(width - half));
    }
    const symbol = data.symbols[volumeToken] ?? "";
    const sum = buckets.reduce((all, b) => all + total(b), 0);
    const moved = sumRaw(buckets.flatMap((b) => b.volume ?? []));
    const figures = (count: number, volume: string | null): FpChartHead["figures"] => [
      { text: options.formatCount(count), unit: "transactions" },
      ...(showVolume
        ? [
            volume === null
              ? { text: "No row", unit: `${symbol} volume`, tone: tokenTone(volumeToken) }
              : {
                  text: options.formatVolume(volume, decimals),
                  amount: { raw: volume, decimals, symbol, token: volumeToken },
                  unit: "volume",
                  tone: tokenTone(volumeToken),
                },
          ]
        : []),
    ];
    const when = (b: (typeof buckets)[number]): string =>
      bucket > 1 ? `${shortDay(b.from)} to ${shortDay(b.to)}` : longDay(b.to);
    const busiest = buckets.reduce((a, b) => (total(b) > total(a) ? b : a));
    let prevActive = -1;
    const detailFor = (rowCounts: number[]): FpChartHead["detail"] =>
      shown.map(({ token, t }) => ({
        text: `${options.formatCount(rowCounts[t]!)} ${data.symbols[token]}`,
        tone: tokenTone(token),
      }));
    const periodCounts = tokens.map((_, t) => buckets.reduce((all, b) => all + b.counts[t]!, 0));
    return {
      height,
      inset: { start: margin.left, end: margin.right },
      head: {
        rest: {
          figures: figures(sum, moved),
          moment: period,
          detail: detailFor(periodCounts),
        },
        at: (i) => ({
          figures: figures(total(buckets[i]!), buckets[i]!.volume),
          moment: when(buckets[i]!),
          detail: detailFor(buckets[i]!.counts),
        }),
      },
      guide: { kind: "column", top: margin.top, bottom, width: Math.max(slot, 6) },
      stats: [
        [bucket > 1 ? "Busiest period" : "Busiest day", shortDay(busiest.to)],
        ["Busiest count", options.formatCount(total(busiest))],
        ["Daily average", options.formatCount(Math.round(sum / days))],
      ],
      note: bucket > 1 ? `${bucket} day totals` : undefined,
      summary: `${days} days to ${shortDay(end)}. ${groupedNumber(sum)} transactions shown and ${options.formatVolume(moved, decimals)} ${symbol} moved.`,
      legend: [
        ...tokens.map((token) => ({
          key: `count:${token}`,
          label: `${data.symbols[token]} transactions`,
          tone: tokenTone(token),
          hidden: options.hidden.includes(`count:${token}`),
        })),
        {
          key: "volume",
          label: `${symbol} volume, right axis`,
          tone: tokenTone(volumeToken),
          hidden: !showVolume,
        },
      ],
      scene: {
        rest: buckets.length - 1,
        points: buckets.map((b, i) => ({
          key: isoDay(b.to),
          x: centre(i),
          y: showVolume && line[i] ? line[i]![1] : countY(total(b)),
          title: when(b),
          drops:
            showVolume && line[i]
              ? [{ x: line[i]![0], y: line[i]![1], tone: tokenTone(volumeToken) }]
              : [],
          rows: [
            ...shown.map(({ token, t }) => ({
              text: `${options.formatCount(b.counts[t]!)} ${data.symbols[token]} transactions`,
              tone: tokenTone(token),
            })),
            { text: `${options.formatCount(total(b))} in total` },
            ...(showVolume
              ? [
                  {
                    text:
                      b.volume === null
                        ? `No ${symbol} row`
                        : `${options.formatVolume(b.volume, decimals)} ${symbol} volume`,
                    tone: tokenTone(volumeToken),
                  },
                ]
              : []),
          ],
        })),
        find: (x) =>
          Math.max(0, Math.min(buckets.length - 1, Math.floor((x - margin.left) / slot))),
        mark: (index) => {
          if (prevActive === index) return;
          if (prevActive >= 0) groups[prevActive]?.removeAttribute("data-active");
          if (index >= 0) groups[index]?.setAttribute("data-active", "");
          prevActive = index;
        },
      },
    };
  },
};

/**
 * Dual-axis chart pairing daily transaction count bars (stacked, grouped or
 * single) with one token's daily transfer volume line, range and zoom
 * controls, rolling readout figures and a legend popover.
 *
 * @event chart-hover - Fired when the hovered or focused day bucket changes. `detail.key` is the UTC day or null.
 * @event chart-select - Fired when a bucket is clicked or activated. `detail.key` is the UTC day.
 * @event chart-filter - Fired when range, volume token or bar mode changes. `detail.key` and `detail.value`.
 */
export class FpComposedChart extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-composed-chart";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "range",
    "bars",
    "token",
    "bargap",
    "stackgap",
    "maxsize",
    "curve",
    "glow",
    "height",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "symbols", reflect: false },
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the chart. @property */
  label: string = "Daily transactions and volume";
  /** Time window ending on the latest day. @property */
  range: FpComposedRange = "30d";
  /** Bar arrangement: stacked by token, grouped side by side or combined into one bar. @property */
  bars: FpComposedBarMode = "stacked";
  /** Token standard whose volume is plotted on the right axis. @property */
  token: string = "";
  /** Space in pixels between grouped bars. @property */
  bargap: number = 1;
  /** Space in pixels between stacked bar segments. @property */
  stackgap: number = 1;
  /** Maximum bar width in pixels. @property */
  maxsize: number = 18;
  /** Curve interpolation for the volume line. @property */
  curve: ChartCurve = "monotone";
  /** Adds a glow to the volume line. @property */
  glow: boolean = true;
  /** Plot height in pixels. @property */
  height: number = 260;
  /** Enables pointer and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no daily rows. @property */
  empty: string = "No data yet";
  /** Map of tokenStandard to display symbol, as an object or JSON attribute. @property */
  symbols: Record<string, string> = {};
  /** Daily transaction and volume rows, as an array or JSON attribute. @property */
  data: FpDailyRow[] = [];

  /** Optional fixed y domain for transaction counts. */
  countDomain?: [number, number];
  /** Optional fixed y domain for volume. */
  volumeDomain?: [number, number];
  /** Custom count formatter. */
  formatCount: (value: number) => string = groupedNumber;
  /** Custom volume formatter. */
  formatVolume: (raw: string, decimals: number) => string = formatChartAmount;
  /** Custom left-axis tick formatter. */
  formatCountAxis: (value: number) => string = compactNumber;
  /** Custom right-axis tick formatter. */
  formatVolumeAxis: (value: number) => string = compactNumber;
  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<ComposedDataPayload, ComposedEngineOptions> | null = null;
  #syncing = false;

  /** Key of the bucket being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** Moves the active reading to the given UTC day, or clears it with null. */
  hover(key: string | null): void {
    this.#handle?.hover(key);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    this.addEventListener("chart-filter", this.#onFilter);
    super.connectedCallback();
    this.#mount();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("chart-filter", this.#onFilter);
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

  #payload(): ComposedDataPayload {
    const rows = Array.isArray(this.data) ? this.data : [];
    const symbols =
      this.symbols && typeof this.symbols === "object" && !Array.isArray(this.symbols)
        ? this.symbols
        : {};
    return { rows, symbols };
  }

  #options(): Partial<ComposedEngineOptions> {
    return {
      label: this.label,
      range: this.range,
      barMode: this.bars,
      volumeToken: this.token,
      barGap: Number.isFinite(Number(this.bargap)) ? Number(this.bargap) : 1,
      stackGap: Number.isFinite(Number(this.stackgap)) ? Number(this.stackgap) : 1,
      maxBarSize: Number(this.maxsize) || 18,
      curve: this.curve,
      glow: this.glow,
      height: Number(this.height) || 260,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      countDomain: this.countDomain,
      volumeDomain: this.volumeDomain,
      formatCount: this.formatCount,
      formatVolume: this.formatVolume,
      formatCountAxis: this.formatCountAxis,
      formatVolumeAxis: this.formatVolumeAxis,
      tooltip: this.tooltip,
    };
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#handle = mountChartEngine(this, COMPOSED_DEFINITION, this.#payload(), this.#options());
  }

  #onFilter = (event: Event): void => {
    const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail;
    if (!detail?.key || !detail.value) return;
    this.#syncing = true;
    if (detail.key === "range") this.range = detail.value as FpComposedRange;
    else if (detail.key === "bars") this.bars = detail.value as FpComposedBarMode;
    else if (detail.key === "token") this.token = detail.value;
    this.#syncing = false;
  };
}

FpComposedChart.define();
