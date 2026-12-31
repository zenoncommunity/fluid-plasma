import { acquireSharedSurface, type SharedSurface } from "./liquid-gl.ts";
import { addClass, createScope, watchWidth } from "./motion-dom.ts";
import {
  createVisibilityLoop,
  prefersReducedMotion,
  readTokenRgb,
  watchReducedMotion,
  watchTheme,
  type Rgb,
} from "./motion-env.ts";
import { clampRange, easeUnit, spring, stepSpring } from "./motion-math.ts";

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
export type DropPopoverVariant = "bud" | "fall";

/** Configuration for drop popover. */
export interface DropPopoverOptions {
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
export interface DropPopoverHandle {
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
export function mountDropPopover(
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
