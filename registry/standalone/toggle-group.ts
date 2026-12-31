import { Elena } from "@elenajs/core";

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
export class FpToggleButton extends FpBase {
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
export class FpToggleGroup extends FpBase {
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
