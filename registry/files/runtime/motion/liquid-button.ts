import { channel, createCanvasLayer, createMask, type CanvasLayer } from "./liquid-gl.ts";
import { GLSL_COMMON } from "./liquid-glsl.ts";
import { paintIcon, readPalette } from "./liquid-note.ts";
import { addClass, createScope, createStatus, watchWidth, type Scope } from "./motion-dom.ts";
import {
  createVisibilityLoop,
  getMotionSpeed,
  prefersReducedMotion,
  watchReducedMotion,
  watchTheme,
} from "./motion-env.ts";
import {
  bezier,
  clampRange,
  createLiquidBody,
  EASE_FLOAT,
  EASE_IN_OUT,
  mix,
  track,
} from "./motion-math.ts";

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
export interface LiquidButtonOptions {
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
export type LiquidButtonState = "rest" | "pressed" | "done";

/** Controls and live state for the liquid button. */
export interface LiquidButtonHandle {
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
export function mountLiquidButton(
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
