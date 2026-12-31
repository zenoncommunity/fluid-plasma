import { prefersReducedMotion } from "./motion-env.ts";

/**
 * One rounded shape that marks a place in a row. Moving it, the front edge
 * leads and the back edge follows, so it stretches and then pulls itself in.
 */
export interface LiquidMarkerOptions {
  /** Half the height of the shape, in CSS px. */
  radius: number;
  /** Stretch length at which the shape is at its thinnest. */
  span: number;
}

export interface LiquidMarkerHandle {
  /** Flows to a new place, or jumps there when `from` is given first. */
  move(left: number, right: number, y: number): void;
  jump(left: number, right: number, y: number): void;
  readonly left: number;
  dispose(): void;
}

interface MarkerEdge {
  x: number;
  v: number;
  to: number;
  k: number;
  d: number;
}

const MARKER_NS = "http://www.w3.org/2000/svg";

export function mountLiquidMarker(
  host: HTMLElement,
  { radius, span }: LiquidMarkerOptions,
): LiquidMarkerHandle {
  const svg = document.createElementNS(MARKER_NS, "svg");
  svg.setAttribute("data-fp-part", "marker");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none";
  const path = document.createElementNS(MARKER_NS, "path");
  svg.append(path);
  host.append(svg);

  const edges: [MarkerEdge, MarkerEdge] = [
    { x: 0, v: 0, to: 0, k: 200, d: 22 },
    { x: 0, v: 0, to: 0, k: 200, d: 22 },
  ];
  let middle = 0;
  let frame = 0;
  let last = 0;

  const paint = (): void => {
    const [a, b] = edges;
    const stretch = Math.min(Math.abs(b.x - a.x) / span, 1);
    const r = radius * (1 - 0.22 * stretch);
    const l = Math.min(a.x, b.x);
    const e = Math.max(a.x, b.x);
    const top = middle - r;
    const low = middle + r;
    path.setAttribute(
      "d",
      `M${l} ${top}L${e} ${top}A${r} ${r} 0 0 1 ${e} ${low}L${l} ${low}A${r} ${r} 0 0 1 ${l} ${top}Z`,
    );
  };
  const step = (now: number): void => {
    const dt = Math.min((now - last) / 1000, 0.032);
    last = now;
    let still = true;
    for (const edge of edges) {
      edge.v += (edge.k * (edge.to - edge.x) - edge.d * edge.v) * dt;
      edge.x += edge.v * dt;
      if (Math.abs(edge.to - edge.x) > 0.2 || Math.abs(edge.v) > 2) still = false;
    }
    if (still) for (const edge of edges) Object.assign(edge, { x: edge.to, v: 0 });
    paint();
    frame = still ? 0 : requestAnimationFrame(step);
  };
  const jump = (left: number, right: number, y: number): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    middle = y;
    Object.assign(edges[0], { x: left, to: left, v: 0 });
    Object.assign(edges[1], { x: right, to: right, v: 0 });
    paint();
  };

  return {
    jump,
    move(left, right, y) {
      if (prefersReducedMotion()) return jump(left, right, y);
      const [a, b] = edges;
      const forward = left + right >= a.to + b.to;
      Object.assign(forward ? b : a, { k: 240, d: 23 });
      Object.assign(forward ? a : b, { k: 75, d: 15 });
      middle = y;
      a.to = left;
      b.to = right;
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    },
    get left() {
      return edges[0].x;
    },
    dispose() {
      cancelAnimationFrame(frame);
      svg.remove();
    },
  };
}
