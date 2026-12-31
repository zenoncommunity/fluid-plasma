import type { LiquidToggleHandle } from "./liquid-toggle.ts";
import { createScope, watchWidth } from "./motion-dom.ts";
import {
  createVisibilityLoop,
  prefersReducedMotion,
  readTokenRgb,
  watchReducedMotion,
  watchTheme,
} from "./motion-env.ts";
import { bezier, clampRange, createLiquidBody, mix } from "./motion-math.ts";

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
export function mountSplashToggle(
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
