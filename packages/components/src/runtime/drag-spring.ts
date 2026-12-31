import { getMotionSpeed, prefersReducedMotion } from "./motion/motion-env.ts";

/** Stiffness of the spring behind everything that is dragged. */
export const DRAG_STIFFNESS = 170;
/** Damping of the spring behind everything that is dragged. */
export const DRAG_DAMPING = 24;

export interface DragSpring {
  readonly x: number;
  readonly running: boolean;
  /** Moves at once and stops. */
  jump(value: number): void;
  /** Springs to `value`, starting at `velocity` px per second. */
  to(value: number, velocity?: number, then?: () => void): void;
  stop(): void;
}

export interface VelocityTracker {
  add(position: number): void;
  /** Pointer velocity over the last few moves, in px per second. */
  speed(): number;
}

/**
 * The drag spring of `spikes/fluid-button/parts.js`: fixed 240Hz substeps, and
 * an instant jump under reduced motion.
 */
export function createDragSpring(
  set: (value: number, velocity: number) => void,
  stiffness = DRAG_STIFFNESS,
  damping = DRAG_DAMPING,
): DragSpring {
  let x = 0;
  let v = 0;
  let goal = 0;
  let frame = 0;
  let last = 0;
  let done: (() => void) | null = null;
  const stop = (): void => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  const step = (now: number): void => {
    let left = Math.max(0, Math.min((now - last) / 1000, 0.05)) * getMotionSpeed();
    last = now;
    for (; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      v += (stiffness * (goal - x) - damping * v) * h;
      x += v * h;
    }
    if (Math.abs(goal - x) < 0.2 && Math.abs(v) < 4) {
      x = goal;
      v = 0;
      frame = 0;
      set(x, v);
      const then = done;
      done = null;
      then?.();
      return;
    }
    set(x, v);
    frame = requestAnimationFrame(step);
  };
  return {
    get x() {
      return x;
    },
    get running() {
      return frame !== 0;
    },
    jump(value) {
      stop();
      done = null;
      x = goal = value;
      v = 0;
      set(x, v);
    },
    to(value, velocity, then) {
      goal = value;
      done = then ?? null;
      if (velocity !== undefined) v = velocity;
      if (prefersReducedMotion()) {
        this.jump(value);
        then?.();
        return;
      }
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    },
    stop,
  };
}

export function createVelocityTracker(): VelocityTracker {
  const seen: [time: number, position: number][] = [];
  return {
    add(position) {
      seen.push([performance.now(), position]);
      if (seen.length > 5) seen.shift();
    },
    speed() {
      if (seen.length < 2) return 0;
      const first = seen[0]!;
      const latest = seen[seen.length - 1]!;
      if (performance.now() - latest[0] > 80) return 0;
      return ((latest[1] - first[1]) / Math.max(16, latest[0] - first[0])) * 1000;
    },
  };
}
