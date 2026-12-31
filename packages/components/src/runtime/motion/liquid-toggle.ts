import { acquireSharedSurface, type SharedSurface } from "./liquid-gl.ts";
import { createScope, watchWidth } from "./motion-dom.ts";
import {
  createVisibilityLoop,
  prefersReducedMotion,
  readTokenRgb,
  watchReducedMotion,
  watchTheme,
  type Rgb,
} from "./motion-env.ts";
import { clampRange, createLiquidBody, EASE_FLOAT } from "./motion-math.ts";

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

export interface LiquidToggleHandle {
  setPressed(pressed: boolean): void;
  dispose(): void;
}

/**
 * Zero-g liquid fill for a standalone `fp-toggle-button`, sharing one WebGL2
 * surface across the page.
 */
export function mountLiquidToggle(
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
