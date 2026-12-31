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

const iconCheckCircle: FpIconData = {
  name: "check-circle",
  paths: {
    regular: [
      {
        d: "M173.66,98.34a8,8,0,0,1,0,11.32l-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35A8,8,0,0,1,173.66,98.34ZM232,128A104,104,0,1,1,128,24,104.11,104.11,0,0,1,232,128Zm-16,0a88,88,0,1,0-88,88A88.1,88.1,0,0,0,216,128Z",
      },
    ],
  },
};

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

const iconWarningCircle: FpIconData = {
  name: "warning-circle",
  paths: {
    regular: [
      {
        d: "M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm-8-80V80a8,8,0,0,1,16,0v56a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,172Z",
      },
    ],
  },
};

const iconXCircle: FpIconData = {
  name: "x-circle",
  paths: {
    regular: [
      {
        d: "M165.66,101.66,139.31,128l26.35,26.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32ZM232,128A104,104,0,1,1,128,24,104.11,104.11,0,0,1,232,128Zm-16,0a88,88,0,1,0-88,88A88.1,88.1,0,0,0,216,128Z",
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
 * Registers `<fp-step>` and `<fp-progress-steps>` and exports the corresponding element classes.
 *
 * @module
 */

FpIcon.provide([
  iconCaretLeft,
  iconCaretRight,
  iconCheck,
  iconCheckCircle,
  iconWarningCircle,
  iconX,
  iconXCircle,
]);

FpSpinner.define();

const STEP_SPOKEN: Record<string, string> = {
  done: "done",
  failed: "failed",
};

let stepSequence = 0;

const STATUS_SPOKEN: Record<string, string> = {
  success: "completed",
  warning: "warning",
  error: "error",
};

const STATUS_GLYPHS: Record<string, string> = {
  success: "check-circle",
  warning: "warning-circle",
  error: "x-circle",
};

const SVG_NS = "http://www.w3.org/2000/svg";
const OT_ARRIVAL_H = 0.5;
const OT_ARRIVAL_V = 0.3;
const OT_RAIL_SHARE = 0.25;

function scaleTime(factor: number): string {
  if (factor <= 0) return "0ms";
  if (factor === 1) return "var(--fp-motion-slow, 320ms)";
  return `calc(var(--fp-motion-slow, 320ms) * ${Number(factor.toFixed(4))})`;
}

function createCurrentBlob(): HTMLElement {
  const blob = document.createElement("fp-spinner");
  blob.setAttribute("data-fp-part", "blob");
  blob.setAttribute("variant", "droplet");
  blob.setAttribute("size", "s");
  blob.setAttribute("tone", "current");
  blob.setAttribute("aria-hidden", "true");
  return blob;
}

interface LiquidEdge {
  pos: number;
  v: number;
  to: number;
  k: number;
  d: number;
}

interface StepLiquidHandle {
  move(
    axis: "horizontal" | "vertical",
    start: number,
    end: number,
    cross: number,
    radius: number,
  ): void;
  jump(
    axis: "horizontal" | "vertical",
    start: number,
    end: number,
    cross: number,
    radius: number,
  ): void;
  follow(
    axis: "horizontal" | "vertical",
    start: number,
    end: number,
    cross: number,
    radius: number,
  ): void;
  setTone(tone: "current" | "done" | "failed"): void;
  dispose(): void;
}

function mountStepLiquid(host: HTMLElement): StepLiquidHandle {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("data-fp-part", "liquid");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  svg.append(path);
  host.append(svg);

  const edges: [LiquidEdge, LiquidEdge] = [
    { pos: 0, v: 0, to: 0, k: 200, d: 22 },
    { pos: 0, v: 0, to: 0, k: 200, d: 22 },
  ];
  let axis: "horizontal" | "vertical" = "horizontal";
  let cross = 0;
  let radius = 3;
  let frame = 0;
  let last = 0;

  const paint = (): void => {
    const [a, b] = edges;
    const span = Math.max(48, Math.abs(b.to - a.to) * 1.4);
    const stretch = Math.min(Math.abs(b.pos - a.pos) / span, 1);
    const r = Math.max(1.5, radius * (1 - 0.22 * stretch));
    const lo = Math.min(a.pos, b.pos);
    const hi = Math.max(a.pos, b.pos);
    if (axis === "horizontal") {
      const top = cross - r;
      const low = cross + r;
      const x0 = lo + r;
      const x1 = Math.max(x0, hi - r);
      path.setAttribute(
        "d",
        `M${x0} ${top}L${x1} ${top}A${r} ${r} 0 0 1 ${x1} ${low}L${x0} ${low}A${r} ${r} 0 0 1 ${x0} ${top}Z`,
      );
      return;
    }
    const left = cross - r;
    const right = cross + r;
    const y0 = lo + r;
    const y1 = Math.max(y0, hi - r);
    path.setAttribute(
      "d",
      `M${left} ${y0}A${r} ${r} 0 0 1 ${right} ${y0}L${right} ${y1}A${r} ${r} 0 0 1 ${left} ${y1}Z`,
    );
  };

  const step = (now: number): void => {
    const dt = Math.min((now - last) / 1000, 0.032);
    last = now;
    let still = true;
    for (const edge of edges) {
      edge.v += (edge.k * (edge.to - edge.pos) - edge.d * edge.v) * dt;
      edge.pos += edge.v * dt;
      if (Math.abs(edge.to - edge.pos) > 0.25 || Math.abs(edge.v) > 2) still = false;
    }
    if (still) for (const edge of edges) Object.assign(edge, { pos: edge.to, v: 0 });
    paint();
    frame = still ? 0 : requestAnimationFrame(step);
  };

  const jump = (
    nextAxis: "horizontal" | "vertical",
    start: number,
    end: number,
    nextCross: number,
    nextRadius: number,
  ): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    axis = nextAxis;
    cross = nextCross;
    radius = nextRadius;
    Object.assign(edges[0], { pos: start, to: start, v: 0 });
    Object.assign(edges[1], { pos: end, to: end, v: 0 });
    paint();
  };

  return {
    jump,
    follow(nextAxis, start, end, nextCross, nextRadius) {
      if (!frame || nextAxis !== axis) return jump(nextAxis, start, end, nextCross, nextRadius);
      cross = nextCross;
      radius = nextRadius;
      edges[0].to = start;
      edges[1].to = end;
    },
    move(nextAxis, start, end, nextCross, nextRadius) {
      if (prefersReducedMotion() || nextAxis !== axis) {
        return jump(nextAxis, start, end, nextCross, nextRadius);
      }
      const [a, b] = edges;
      const forward = start + end >= a.to + b.to;
      Object.assign(forward ? b : a, { k: 240, d: 23 });
      Object.assign(forward ? a : b, { k: 75, d: 15 });
      cross = nextCross;
      radius = nextRadius;
      a.to = start;
      b.to = end;
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    },
    setTone(tone) {
      setAttr(svg, "data-tone", tone);
    },
    dispose() {
      cancelAnimationFrame(frame);
      frame = 0;
      svg.remove();
    },
  };
}

function setProp(el: HTMLElement, name: string, value: string): void {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}

/**
 * One stage of an `fp-progress-steps`: a progress track or connector, an
 * indicator, a name, an optional description, and optional content or trailing
 * slots.
 *
 * Design adapted from Astryx Stepper (`@astryxdesign/core`, Meta, MIT) in the
 * Fluid Plasma visual system.
 *
 * @slot - The step name, when `label` is not set.
 * @slot content - Rich step body rendered below the label and description.
 * @slot end - Trailing content rendered at the end of the label row.
 */
export class FpStep extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-step";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "state",
    "description",
    "status",
    "indicator",
    "icon",
    "optional",
    "disabled",
    "density",
  ];

  /** Name of the step. @property */
  label: string = "";
  /** Progress state of this step. @property */
  state: "done" | "current" | "pending" | "failed" = "pending";
  /** Supporting text shown below the label. @property */
  description: string = "";
  /** Semantic outcome status for the indicator glyph and tint. Never recolors the connector. @property */
  status: "" | "accent" | "success" | "warning" | "error" = "";
  /** Per-step override of the parent indicator preset. @property */
  indicator: "" | "auto" | "number" | "none" = "";
  /** Custom `fp-icon` name rendered as the step indicator. @property */
  icon: string = "";
  /** Marks the step as optional. @property */
  optional: boolean = false;
  /** Blocks activation of this step while keeping its button focusable. @property */
  disabled: boolean = false;
  /** Per-step density override. @property */
  density: "" | "compact" | "balanced" | "spacious" = "";

  #authoredText = "";
  #stepIndex = 0;
  #isFirstVisible = false;
  #isLast = false;
  #parentLayout: "separated" | "on-track" = "separated";
  #parentOrientation: "horizontal" | "vertical" = "horizontal";
  #parentIndicator: "auto" | "number" | "none" = "auto";
  #parentDensity: "compact" | "balanced" | "spacious" = "balanced";
  #parentInteractive = false;
  #parentCompact = false;
  #hasContent = false;
  #end: HTMLElement | null = null;
  #builtKey = "";
  #syncedKey = "";
  #descriptionId = `fp-step-description-${++stepSequence}`;

  /** Resolved display label for this step. */
  get resolvedLabel(): string {
    return this.label || this.text || this.#authoredText || "";
  }

  /** Resolved indicator mode for this step. */
  get resolvedIndicatorMode(): "auto" | "number" | "none" | "custom" {
    if (this.icon) return "custom";
    return this.indicator || this.#parentIndicator || "auto";
  }

  /** Whether this step currently owns slotted body content. */
  get hasStepContent(): boolean {
    return this.#hasContent;
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#captureAuthoredText();
    this.addEventListener("click", this.#onClick);
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#captureAuthoredText();
    const parent = this.parentElement;
    if (parent && parent.localName === "fp-progress-steps" && "notifyStepChange" in parent) {
      if (this.#ownKey() === this.#syncedKey && !this.#hasLooseNodes()) return;
      (parent as FpProgressSteps).notifyStepChange();
      return;
    }
    this.#build();
  }

  #ownKey(): string {
    return `${this.resolvedLabel}\0${this.state}\0${this.description}\0${this.status}\0${this.indicator}\0${this.icon}\0${this.optional ? 1 : 0}\0${this.disabled ? 1 : 0}\0${this.density}`;
  }

  #hasLooseNodes(): boolean {
    for (let node = this.firstChild; node; node = node.nextSibling) {
      if (node instanceof Element) {
        if (!node.hasAttribute("data-fp-part")) return true;
      } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
        return true;
      }
    }
    return false;
  }

  /** Called by parent `fp-progress-steps` to push shared layout and timing state. */
  syncFromParent(config: {
    /** Index of the current data point. */
    index: number;
    /** Marks the first step currently visible. */
    isFirstVisible: boolean;
    /** Marks the final step. */
    isLast: boolean;
    /** Arrangement of step content. */
    layout: "separated" | "on-track";
    /** Direction of step progression. */
    orientation: "horizontal" | "vertical";
    /** Marker displayed for the step. */
    indicator: "auto" | "number" | "none";
    /** Spacing between steps. */
    density: "compact" | "balanced" | "spacious";
    /** Allows activation of the step. */
    interactive: boolean;
    /** Uses the condensed step layout. */
    compact: boolean;
    /** Duration for the bar transition. */
    barDuration: string;
    /** Start delay for the bar transition. */
    barDelay: string;
    /** Duration for the before transition. */
    beforeDuration: string;
    /** Start delay for the before transition. */
    beforeDelay: string;
    /** Duration for the after transition. */
    afterDuration: string;
    /** Start delay for the after transition. */
    afterDelay: string;
    /** Duration for the content transition. */
    contentDuration: string;
    /** Start delay for the content transition. */
    contentDelay: string;
  }): void {
    this.#stepIndex = config.index;
    this.#isFirstVisible = config.isFirstVisible;
    this.#isLast = config.isLast;
    this.#parentLayout = config.layout;
    this.#parentOrientation = config.orientation;
    this.#parentIndicator = config.indicator;
    this.#parentDensity = config.density;
    this.#parentInteractive = config.interactive;
    this.#parentCompact = config.compact;
    setProp(this, "--fp-step-fill-duration", config.barDuration);
    setProp(this, "--fp-step-fill-delay", config.barDelay);
    setProp(this, "--fp-step-before-duration", config.beforeDuration);
    setProp(this, "--fp-step-before-delay", config.beforeDelay);
    setProp(this, "--fp-step-after-duration", config.afterDuration);
    setProp(this, "--fp-step-after-delay", config.afterDelay);
    setProp(this, "--fp-step-content-duration", config.contentDuration);
    setProp(this, "--fp-step-content-delay", config.contentDelay);
    this.#captureAuthoredText();
    this.#syncedKey = this.#ownKey();
    const key = `${this.#syncedKey}\0${config.index}\0${config.isFirstVisible ? 1 : 0}\0${config.isLast ? 1 : 0}\0${config.layout}\0${config.orientation}\0${config.indicator}\0${config.density}\0${config.interactive ? 1 : 0}\0${config.compact ? 1 : 0}`;
    if (key === this.#builtKey && !this.#hasLooseNodes()) return;
    this.#builtKey = key;
    this.#build();
  }

  /** Builds a visual indicator element matching this step's current state, for compact summary reuse. */
  createIndicatorSnapshot(): HTMLElement | null {
    const mode = this.resolvedIndicatorMode;
    if (mode === "none") return null;
    const holder = document.createElement("span");
    holder.setAttribute("data-fp-part", "indicator");
    holder.setAttribute("aria-hidden", "true");
    this.#populateIndicator(holder, mode);
    return holder;
  }

  #captureAuthoredText(): void {
    if (this.#authoredText) return;
    let text = "";
    for (const node of [...this.childNodes]) {
      if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? "";
    }
    const trimmed = text.trim();
    if (trimmed) this.#authoredText = trimmed;
  }

  #onClick = (event: MouseEvent): void => {
    const trigger = (event.target as Element | null)?.closest('[data-fp-part="trigger"]');
    if (!trigger || !this.contains(trigger)) return;
    if (this.disabled) {
      event.preventDefault();
      return;
    }
    const parent = this.parentElement;
    if (parent && parent.localName === "fp-progress-steps" && "requestSelect" in parent) {
      (parent as FpProgressSteps).requestSelect(this.#stepIndex, this);
    }
  };

  #populateIndicator(container: HTMLElement, mode: "auto" | "number" | "none" | "custom"): void {
    const isActive = this.state === "current";
    const isFailed = this.state === "failed";
    const isDone = this.state === "done";
    const statusGlyph =
      mode === "auto" && !isActive && !isFailed && this.status && STATUS_GLYPHS[this.status]
        ? STATUS_GLYPHS[this.status]
        : null;
    const showNumber =
      mode === "number" || (mode === "auto" && !isActive && !isFailed && !isDone && !statusGlyph);

    setAttr(container, "data-kind", showNumber ? "number" : "icon");

    if (showNumber) {
      removePart(container, "glyph");
      removePart(container, "blob");
      setText(ensurePart(container, "span", "number"), String(this.#stepIndex + 1));
      return;
    }

    removePart(container, "number");
    if (mode === "custom") {
      removePart(container, "blob");
      const icon = ensureGlyph(container, "glyph", this.icon);
      setAttr(icon, "aria-hidden", "true");
      return;
    }

    if (isFailed) {
      removePart(container, "blob");
      const icon = ensureGlyph(container, "glyph", "x");
      setAttr(icon, "aria-hidden", "true");
      return;
    }

    if (isActive) {
      removePart(container, "glyph");
      if (!container.querySelector(':scope > [data-fp-part="blob"]')) {
        container.append(createCurrentBlob());
      }
      return;
    }

    removePart(container, "blob");
    const glyphName = statusGlyph ?? "check";
    const icon = ensureGlyph(container, "glyph", glyphName);
    setAttr(icon, "aria-hidden", "true");
  }

  #build(): void {
    if (!this.isConnected) return;
    const name = this.resolvedLabel;
    const mode = this.resolvedIndicatorMode;
    const hasIndicator = mode !== "none";
    const layout = this.#parentLayout;
    const orientation = this.#parentOrientation;
    const density = this.density || this.#parentDensity || "balanced";
    const isCompact = this.#parentCompact;
    const isOnTrack = layout === "on-track";
    const isVertical = orientation === "vertical";
    const isActive = this.state === "current";
    const isDone = this.state === "done";
    const isFailed = this.state === "failed";
    const hasButton = this.#parentInteractive && !isCompact;

    const existingContent = this.querySelector('[data-fp-part="content"]');
    const looseContent = [...this.querySelectorAll(':scope > [slot="content"]')];
    const builtEnd = [...this.querySelectorAll<HTMLElement>('[data-fp-part="end"]')].find(
      (node) => node.closest("fp-step") === this,
    );
    if (builtEnd) this.#end = builtEnd;
    const looseEnd = [...this.querySelectorAll(':scope > [slot="end"]')];
    if (looseEnd.length) {
      if (!this.#end) {
        this.#end = document.createElement("span");
        this.#end.setAttribute("data-fp-part", "end");
      }
      this.#end.append(...looseEnd);
    }

    for (const node of [...this.childNodes]) {
      if (node instanceof Element) {
        if (node.hasAttribute("data-fp-part")) continue;
        if (node.getAttribute("slot") === "content" || node.getAttribute("slot") === "end")
          continue;
      }
      node.remove();
    }

    this.#hasContent = Boolean(
      looseContent.length || (existingContent && existingContent.childElementCount > 0),
    );

    setAttr(this, "role", "listitem");
    setAttr(this, "aria-current", isActive ? "step" : null);
    setAttr(this, "data-layout", layout);
    setAttr(this, "data-orientation", orientation);
    setAttr(this, "data-density", density);
    setAttr(this, "data-indicator", hasIndicator ? "present" : "none");
    setAttr(this, "data-selected", isActive ? "" : null);
    setAttr(this, "data-disabled", this.disabled ? "" : null);
    setAttr(this, "data-compact", isCompact ? "" : null);
    setAttr(this, "data-first-visible", this.#isFirstVisible ? "" : null);
    setAttr(this, "data-last-step", this.#isLast ? "" : null);
    setAttr(this, "data-before-filled", isDone || isActive || isFailed ? "" : null);
    setAttr(this, "data-after-filled", isDone ? "" : null);
    setAttr(this, "data-bar-filled", isDone || isActive || isFailed ? "" : null);
    setAttr(this, "data-has-content", this.#hasContent ? "" : null);

    if (isOnTrack) {
      removePart(this, "bar");
      removePart(this, "body");
      const headTag = hasButton ? "button" : "div";
      const headPart = hasButton ? "trigger" : "header";
      removePart(this, hasButton ? "header" : "trigger");
      const head = ensurePart(this, headTag, headPart);
      if (head instanceof HTMLButtonElement) {
        head.type = "button";
        setAttr(head, "aria-disabled", this.disabled ? "true" : null);
        const statusSpoken = this.status ? STATUS_SPOKEN[this.status] : null;
        const stepStatus = statusSpoken ?? (isFailed ? "failed" : isDone ? "completed" : "");
        const accessible = stepStatus
          ? `Step ${this.#stepIndex + 1}: ${name}, ${stepStatus}`
          : `Step ${this.#stepIndex + 1}: ${name}`;
        setAttr(head, "aria-label", accessible);
      }

      const track = ensurePart(head, "div", "track");
      const before = ensurePart(track, "span", "connector-before");
      setAttr(before, "aria-hidden", "true");
      if (hasIndicator) {
        const indicator = ensurePart(track, "span", "indicator");
        setAttr(indicator, "aria-hidden", "true");
        this.#populateIndicator(indicator, mode);
      } else {
        removePart(track, "indicator");
      }
      const after = ensurePart(track, "span", "connector-after");
      setAttr(after, "aria-hidden", "true");
      if (
        before.nextElementSibling !==
        (hasIndicator ? track.querySelector(':scope > [data-fp-part="indicator"]') : after)
      ) {
        track.prepend(before);
      }
      if (after !== track.lastElementChild) track.append(after);

      if (!isCompact) {
        const meta = ensurePart(head, "div", "meta");
        const line = ensurePart(meta, "span", "line");
        setText(ensurePart(line, "span", "name"), name);
        this.#syncOptionalAndEnd(line);
        this.#syncDescription(meta);
        this.#describe(head);
      } else {
        removePart(head, "meta");
      }

      this.#syncSpoken(this, name, isCompact);
      this.#syncContentSlot(this, existingContent, looseContent, isVertical, true, isCompact);
      return;
    }

    removePart(this, "trigger");
    removePart(this, "header");
    removePart(this, "content-wrap");

    const bar = ensurePart(this, "span", "bar");
    setAttr(bar, "aria-hidden", "true");

    const body = ensurePart(this, "div", "body");
    if (isCompact) {
      removePart(body, "trigger");
      removePart(body, "header");
      this.#syncSpoken(body, name, true);
      this.#syncContentSlot(body, existingContent, looseContent, isVertical, false, true);
      return;
    }

    const headTag = hasButton ? "button" : "div";
    const headPart = hasButton ? "trigger" : "header";
    removePart(body, hasButton ? "header" : "trigger");
    const head = ensurePart(body, headTag, headPart);
    if (head instanceof HTMLButtonElement) {
      head.type = "button";
      setAttr(head, "aria-disabled", this.disabled ? "true" : null);
      const statusSpoken = this.status ? STATUS_SPOKEN[this.status] : null;
      const stepStatus = statusSpoken ?? (isFailed ? "failed" : isDone ? "completed" : "");
      const accessible = stepStatus
        ? `Step ${this.#stepIndex + 1}: ${name}, ${stepStatus}`
        : `Step ${this.#stepIndex + 1}: ${name}`;
      setAttr(head, "aria-label", accessible);
    }

    const line = ensurePart(head, "span", "line");
    if (hasIndicator) {
      const indicator = ensurePart(line, "span", "indicator");
      setAttr(indicator, "aria-hidden", "true");
      this.#populateIndicator(indicator, mode);
      if (indicator !== line.firstElementChild) line.prepend(indicator);
    } else {
      removePart(line, "indicator");
    }
    setText(ensurePart(line, "span", "name"), name);
    this.#syncOptionalAndEnd(line);
    this.#syncSpoken(line, name, false);
    this.#syncDescription(head);
    this.#describe(head);
    this.#syncContentSlot(body, existingContent, looseContent, isVertical, false, false);
  }

  #syncOptionalAndEnd(line: HTMLElement): void {
    if (this.optional) {
      setText(ensurePart(line, "span", "optional"), "Optional");
    } else {
      removePart(line, "optional");
    }
    if (this.#end?.childElementCount) {
      if (this.#end.parentElement !== line) line.append(this.#end);
    } else {
      removePart(line, "end");
    }
  }

  #syncDescription(container: HTMLElement): void {
    if (this.description) {
      const description = ensurePart(container, "span", "description");
      setText(description, this.description);
      setAttr(description, "id", this.#descriptionId);
    } else {
      removePart(container, "description");
    }
  }

  #describe(head: HTMLElement): void {
    if (!(head instanceof HTMLButtonElement)) return;
    setAttr(head, "aria-describedby", this.description ? this.#descriptionId : null);
  }

  #syncSpoken(container: HTMLElement, name: string, isCompact: boolean): void {
    const statusText = this.status ? STATUS_SPOKEN[this.status] : null;
    const stateText = statusText ?? STEP_SPOKEN[this.state] ?? "";
    const unavailable = isCompact && this.disabled ? "unavailable" : "";
    const text = isCompact
      ? [name, stateText, unavailable].filter(Boolean).join(", ")
      : stateText && `, ${stateText}`;
    if (text) setText(ensurePart(container, "span", "spoken"), text);
    else removePart(container, "spoken");
  }

  #syncContentSlot(
    container: HTMLElement,
    existingContent: Element | null,
    looseContent: Element[],
    isVertical: boolean,
    isOnTrack: boolean,
    isCompact: boolean,
  ): void {
    if (!this.#hasContent) {
      removePart(container, "content-wrap");
      removePart(container, "content");
      return;
    }
    if (isOnTrack && isVertical) {
      const wrap = ensurePart(container, "div", "content-wrap");
      const rail = ensurePart(wrap, "span", "connector-content");
      setAttr(rail, "aria-hidden", "true");
      const slotBox = ensurePart(wrap, "div", "content");
      if (existingContent && existingContent !== slotBox) {
        slotBox.append(...existingContent.childNodes);
        existingContent.remove();
      }
      if (looseContent.length) slotBox.append(...looseContent);
      slotBox.hidden = isCompact;
      if (wrap !== container.lastElementChild) container.append(wrap);
      return;
    }
    removePart(container, "content-wrap");
    const slotBox = ensurePart(container, "div", "content");
    if (existingContent && existingContent !== slotBox) {
      slotBox.append(...existingContent.childNodes);
      existingContent.remove();
    }
    if (looseContent.length) slotBox.append(...looseContent);
    slotBox.hidden = isCompact;
    adoptSlot(this, container, "content");
    if (slotBox !== container.lastElementChild) container.append(slotBox);
  }
}

/**
 * The stages of a task, in order. Set `current` to derive each step's state, or
 * leave it out and set `state` on each `fp-step`. Supports separated and
 * on-track layouts, narrow-width compact summaries, liquid active-step flow,
 * and non-linear keyboard navigation.
 *
 * Design adapted from Astryx Stepper (`@astryxdesign/core`, Meta, MIT) in the
 * Fluid Plasma visual system.
 *
 * @slot - `fp-step` elements.
 * @event step-select - Cancelable. Fired when an interactive step or compact control is activated (`detail: { index, step }`).
 */
export class FpProgressSteps extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-progress-steps";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "orientation",
    "current",
    "failed",
    "layout",
    "indicator",
    "density",
    "interactive",
    "collapse",
    "threshold",
  ];

  /** Accessible name of the list. @property */
  label: string = "Progress";
  /** Direction of the steps. @property */
  orientation: "horizontal" | "vertical" = "horizontal";
  /** Index of the running step. A value past the end means all are done. @property */
  current: number = -1;
  /** Marks the current step as failed. @property */
  failed: boolean = false;
  /** Where each step indicator sits relative to the progress track. @property */
  layout: "separated" | "on-track" = "separated";
  /** Default indicator style for child steps. @property */
  indicator: "auto" | "number" | "none" = "auto";
  /** Padding density of all steps. @property */
  density: "compact" | "balanced" | "spacious" = "balanced";
  /** Enables clicking and keyboard navigation across steps. @property */
  interactive: boolean = false;
  /** Compact presentation used when a horizontal stepper falls below `threshold` per step. @property */
  collapse: "controls" | "label" | "bare" | "none" = "controls";
  /** Per-step width in pixels below which horizontal labels collapse. @property */
  threshold: number = 112;

  #observer: MutationObserver | null = null;
  #resizeObserver: ResizeObserver | null = null;
  #rootWidth = 0;
  #seenCurrent: number | null = null;
  #previousCurrent: number | null = null;
  #syncing = false;
  #liquid: StepLiquidHandle | null = null;
  #liquidFrame = 0;
  #liquidIndex = -1;
  #liquidGeom = "";
  #liquidTargetObserver: ResizeObserver | null = null;
  #liquidTarget: Element | null = null;
  #snapshotKey = "";

  #onPrevClick = (): void => {
    this.#selectAdjacent(-1);
  };

  #onNextClick = (): void => {
    this.#selectAdjacent(1);
  };

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver((records) => {
      const authored = records.some((record) =>
        [...record.addedNodes, ...record.removedNodes].some(
          (node) => node instanceof Element && !node.hasAttribute("data-fp-part"),
        ),
      );
      if (authored) this.#sync();
    });
    this.#observer.observe(this, { childList: true });
    this.#resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? this.clientWidth;
      if (Math.abs(width - this.#rootWidth) < 1) return;
      this.#rootWidth = width;
      this.#sync();
    });
    this.#resizeObserver.observe(this);
    this.#rootWidth = this.clientWidth;
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#observer?.disconnect();
    this.#observer = null;
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    cancelAnimationFrame(this.#liquidFrame);
    this.#liquidFrame = 0;
    this.#dropLiquid();
  }

  #dropLiquid(): void {
    this.#liquidTargetObserver?.disconnect();
    this.#liquidTargetObserver = null;
    this.#liquidTarget = null;
    this.#liquid?.dispose();
    this.#liquid = null;
    this.#liquidIndex = -1;
    this.#liquidGeom = "";
    this.removeAttribute("data-liquid");
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Called by a child `fp-step` when its own attributes change. */
  notifyStepChange(): void {
    if (this.#syncing) return;
    this.#sync();
  }

  /** Called when a user activates an interactive step or compact navigation button. */
  requestSelect(index: number, step: FpStep): void {
    const allowed = emit(this, "step-select", { detail: { index, step }, cancelable: true });
    if (allowed && this.current >= 0) {
      this.current = index;
    }
  }

  #steps(): FpStep[] {
    return [...this.querySelectorAll<FpStep>(":scope > fp-step")];
  }

  #position(steps: FpStep[]): { active: FpStep | null; back: number; ahead: number } {
    const index = steps.findIndex((s) => s.state === "current" || s.state === "failed");
    if (index >= 0) return { active: steps[index]!, back: index, ahead: index };
    if (this.current >= steps.length) {
      return { active: null, back: steps.length, ahead: steps.length };
    }
    const lastDone = steps.map((s) => s.state).lastIndexOf("done");
    return { active: null, back: lastDone + 1, ahead: lastDone };
  }

  #adjacentEnabledIndex(steps: FpStep[], active: number, delta: -1 | 1): number | null {
    for (let i = active + delta; i >= 0 && i < steps.length; i += delta) {
      if (!steps[i]!.disabled) return i;
    }
    return null;
  }

  #sync(): void {
    if (!this.isConnected || this.#syncing) return;
    this.#syncing = true;
    try {
      const measuredWidth = this.#rootWidth || this.clientWidth;
      setAttr(this, "aria-label", this.label);

      const steps = this.#steps();
      const effectiveCurrent = this.current;
      if (this.#seenCurrent === null) {
        this.#seenCurrent = effectiveCurrent;
        this.#previousCurrent = effectiveCurrent;
      } else if (this.#seenCurrent !== effectiveCurrent) {
        this.#previousCurrent = this.#seenCurrent;
        this.#seenCurrent = effectiveCurrent;
      }

      if (effectiveCurrent >= 0) {
        steps.forEach((step, index) => {
          const state =
            index < effectiveCurrent
              ? "done"
              : index > effectiveCurrent
                ? "pending"
                : this.failed
                  ? "failed"
                  : "current";
          setAttr(step, "state", state);
          if (step.state !== state) step.state = state;
        });
      }

      const isHorizontal = this.orientation === "horizontal";
      const threshold = Number(this.threshold) || 112;
      const isCompact =
        isHorizontal &&
        this.collapse !== "none" &&
        measuredWidth > 0 &&
        steps.length > 0 &&
        measuredWidth / steps.length < threshold;

      setAttr(this, "data-layout", this.layout);
      setAttr(this, "data-compact", isCompact ? "" : null);

      const isSingleAdvance =
        effectiveCurrent >= 0 &&
        this.#previousCurrent !== null &&
        effectiveCurrent === this.#previousCurrent + 1;
      const animatedSpan = this.#previousCurrent ?? -1;

      const isVertical = this.orientation === "vertical";
      const arrivalShare = isVertical ? OT_ARRIVAL_V : OT_ARRIVAL_H;
      const leavingShare = 1 - arrivalShare;

      const timingFor = (
        spanIndex: number,
        offset: number,
        share: number,
      ): { duration: string; delay: string } => {
        if (!isSingleAdvance || spanIndex !== animatedSpan) {
          return { duration: "0ms", delay: "0ms" };
        }
        return { duration: scaleTime(share), delay: scaleTime(offset) };
      };

      steps.forEach((step, index) => {
        const barTiming = timingFor(index - 1, 0, 1);
        const beforeTiming = timingFor(index - 1, leavingShare, arrivalShare);
        const hasContentSeg = isVertical && Boolean(step.hasStepContent);
        const railShare = leavingShare * (hasContentSeg ? OT_RAIL_SHARE : 1);
        const contentShare = leavingShare - railShare;
        const afterTiming = timingFor(index, 0, railShare);
        const contentTiming = timingFor(index, railShare, contentShare);

        if (typeof step.syncFromParent === "function") {
          step.syncFromParent({
            index,
            isFirstVisible: index === 0,
            isLast: index === steps.length - 1,
            layout: this.layout,
            orientation: this.orientation,
            indicator: this.indicator,
            density: this.density,
            interactive: this.interactive,
            compact: isCompact,
            barDuration: barTiming.duration,
            barDelay: barTiming.delay,
            beforeDuration: beforeTiming.duration,
            beforeDelay: beforeTiming.delay,
            afterDuration: afterTiming.duration,
            afterDelay: afterTiming.delay,
            contentDuration: contentTiming.duration,
            contentDelay: contentTiming.delay,
          });
        }
      });

      this.#syncSummary(steps, isCompact);
      this.#queueLiquid();
    } finally {
      this.#syncing = false;
    }
  }

  #queueLiquid(): void {
    cancelAnimationFrame(this.#liquidFrame);
    this.#liquidFrame = requestAnimationFrame(() => {
      this.#liquidFrame = 0;
      this.#syncLiquid();
    });
  }

  #syncLiquid(): void {
    if (!this.isConnected) return;
    const steps = this.#steps();
    const activeIdx = steps.findIndex((s) => s.state === "current" || s.state === "failed");
    const active = activeIdx >= 0 ? steps[activeIdx] : null;
    if (!active || this.layout === "on-track") {
      this.#dropLiquid();
      return;
    }

    const target = active.querySelector<HTMLElement>('[data-fp-part="bar"]');
    if (!target || !target.getClientRects().length) return;

    if (this.#liquidTarget !== target) {
      this.#liquidTargetObserver?.disconnect();
      this.#liquidTarget = target;
      this.#liquidTargetObserver = new ResizeObserver(() => this.#queueLiquid());
      this.#liquidTargetObserver.observe(target);
    }

    const own = this.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    if (!own.width || !box.width || !box.height) return;

    const axis = this.orientation;
    const start = axis === "horizontal" ? box.left - own.left : box.top - own.top;
    const end = axis === "horizontal" ? box.right - own.left : box.bottom - own.top;
    const cross =
      axis === "horizontal"
        ? box.top - own.top + box.height / 2
        : box.left - own.left + box.width / 2;
    const radius = Math.min(box.width, box.height) / 2;

    const fresh = !this.#liquid || !this.querySelector(':scope > [data-fp-part="liquid"]');
    const tone = active.state === "failed" ? "failed" : "current";
    const geom = `${axis}|${start}|${end}|${cross}|${radius}|${activeIdx}|${tone}`;
    if (!fresh && geom === this.#liquidGeom) return;
    this.#liquidGeom = geom;
    if (fresh) {
      this.#liquid?.dispose();
      this.#liquid = mountStepLiquid(this);
    }
    setAttr(this, "data-liquid", "");
    this.#liquid!.setTone(tone);

    const prev = this.#liquidIndex;
    this.#liquidIndex = activeIdx;
    if (fresh || prev < 0) {
      this.#liquid!.jump(axis, start, end, cross, radius);
    } else if (prev === activeIdx) {
      this.#liquid!.follow(axis, start, end, cross, radius);
    } else {
      this.#liquid!.move(axis, start, end, cross, radius);
    }
  }

  #syncSummary(steps: FpStep[], isCompact: boolean): void {
    const { active, back, ahead } = this.#position(steps);
    const showControls = this.collapse === "controls" && this.interactive;
    const showSummary =
      isCompact && this.collapse !== "bare" && steps.length > 0 && Boolean(active || showControls);
    this.#syncListRole(steps, showSummary && showControls);
    if (!showSummary) {
      removePart(this, "summary");
      return;
    }

    const summary = ensurePart(this, "div", "summary");
    setAttr(summary, "role", "presentation");
    if (summary !== this.lastElementChild) this.append(summary);

    if (showControls) {
      const prev = ensurePart(summary, "button", "prev");
      prev.type = "button";
      setAttr(prev, "aria-label", "Previous step");
      prev.disabled = this.#adjacentEnabledIndex(steps, back, -1) === null;
      prev.onclick = this.#onPrevClick;
      const prevIcon = ensureGlyph(prev, "glyph", "caret-left");
      setAttr(prevIcon, "aria-hidden", "true");
    } else {
      removePart(summary, "prev");
    }

    const body = ensurePart(summary, "div", "summary-body");
    setAttr(body, "aria-hidden", "true");
    setAttr(body, "data-state", active?.state ?? null);
    setAttr(body, "data-status", active?.status || null);
    this.#syncSummaryBody(body, active, active ? steps.indexOf(active) : -1);

    if (showControls) {
      const next = ensurePart(summary, "button", "next");
      next.type = "button";
      setAttr(next, "aria-label", "Next step");
      next.disabled = this.#adjacentEnabledIndex(steps, ahead, 1) === null;
      next.onclick = this.#onNextClick;
      const nextIcon = ensureGlyph(next, "glyph", "caret-right");
      setAttr(nextIcon, "aria-hidden", "true");
      if (next !== summary.lastElementChild) summary.append(next);
    } else {
      removePart(summary, "next");
    }
  }

  #syncSummaryBody(body: HTMLElement, step: FpStep | null, index: number): void {
    if (!step) {
      removePart(body, "summary-row");
      removePart(body, "summary-description");
      return;
    }
    const row = ensurePart(body, "div", "summary-row");
    const shown = row.querySelector(':scope > [data-fp-part="indicator"]');
    const mode = this.layout === "on-track" ? "none" : step.resolvedIndicatorMode;
    const key = `${index}\0${mode}\0${step.state}\0${step.status}\0${step.icon}`;
    if (mode === "none") {
      shown?.remove();
    } else if (!shown || key !== this.#snapshotKey) {
      shown?.remove();
      const snapshot = step.createIndicatorSnapshot?.();
      if (snapshot) row.prepend(snapshot);
    }
    this.#snapshotKey = key;
    setText(ensurePart(row, "span", "summary-label"), step.resolvedLabel);
    if (step.optional) {
      setText(ensurePart(row, "span", "optional"), "Optional");
    } else {
      removePart(row, "optional");
    }
    if (step.description) {
      setText(ensurePart(body, "span", "summary-description"), step.description);
    } else {
      removePart(body, "summary-description");
    }
  }

  #selectAdjacent(delta: -1 | 1): void {
    const steps = this.#steps();
    const { back, ahead } = this.#position(steps);
    const target = this.#adjacentEnabledIndex(steps, delta < 0 ? back : ahead, delta);
    if (target !== null) this.requestSelect(target, steps[target]!);
  }

  #syncListRole(steps: FpStep[], hasControls: boolean): void {
    setAttr(this, "role", hasControls ? "group" : "list");
    if (!hasControls) {
      removePart(this, "list");
      return;
    }
    for (const step of steps) step.id ||= `fp-step-${++stepSequence}`;
    const list = ensurePart(this, "span", "list");
    setAttr(list, "role", "list");
    setAttr(list, "aria-label", this.label);
    setAttr(list, "aria-owns", steps.map((step) => step.id).join(" "));
  }
}

FpStep.define();
FpProgressSteps.define();

/** Supported values of `FpStep.state`. */
export type FpStepState = FpStep["state"];
/** Supported values of `FpStep.status`. */
export type FpStepStatus = FpStep["status"];
/** Supported values of `FpStep.indicator`. */
export type FpStepIndicator = FpStep["indicator"];
/** Supported values of `FpProgressSteps.orientation`. */
export type FpProgressStepsOrientation = FpProgressSteps["orientation"];
/** Supported values of `FpProgressSteps.layout`. */
export type FpProgressStepsLayout = FpProgressSteps["layout"];
/** Supported values of `FpProgressSteps.density`. */
export type FpProgressStepsDensity = FpProgressSteps["density"];
/** Supported values of `FpProgressSteps.collapse`. */
export type FpProgressStepsCollapse = FpProgressSteps["collapse"];
