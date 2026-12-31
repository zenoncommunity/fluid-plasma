import { channel, createCanvasLayer, createMask, type CanvasLayer } from "./liquid-gl.ts";
import { GLSL_COMMON, GLSL_NOTE, GLSL_TOP_LIGHT } from "./liquid-glsl.ts";
import { noteFrames, paintIcon, paintNote, readPalette, setNoteUniforms } from "./liquid-note.ts";
import { addClass, createScope, createStatus, watchWidth, type Scope } from "./motion-dom.ts";
import {
  createVisibilityLoop,
  getMotionSpeed,
  prefersReducedMotion,
  watchReducedMotion,
  watchTheme,
} from "./motion-env.ts";
import {
  clampRange,
  createLiquidBody,
  createOscillator,
  EASE_FLOAT,
  EASE_IN_OUT,
  easeUnit,
  mix,
  smooth,
  track,
} from "./motion-math.ts";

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
export type LiquidActionShape = "squircle" | "circle" | "solid" | "large";

/** How the completion animation fills the field. */
export type LiquidFill = "pour" | "bloom" | "rise" | "none";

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
export interface LiquidInputGroupOptions {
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
export type LiquidInputPhase = "hidden" | "born" | "sending";

/** Controls and live state for the liquid input group. */
export interface LiquidInputGroupHandle {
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
export function mountLiquidInputGroup(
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
export interface LiquidChip {
  /** Name identifying this entry. */
  name: string;
  /** How much selecting this chip removes from the total. */
  count: number;
}

/** Configuration for liquid chips. */
export interface LiquidChipsOptions {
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
export interface LiquidChipsHandle {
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
export function mountLiquidChips(
  root: HTMLElement,
  options: LiquidChipsOptions,
): LiquidChipsHandle {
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
