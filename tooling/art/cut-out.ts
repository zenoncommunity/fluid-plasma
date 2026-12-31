import type { Box, Command, Point } from "./svg.ts";

type Segment = readonly Point[];

const STEPS = 256;
const BISECTIONS = 32;
const INSIDE_MARGIN = 0.02;
const MIN_PIECE = 0.05;

function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function split(segment: Segment, t: number): [Segment, Segment] {
  const left: Point[] = [segment[0]!];
  const right: Point[] = [segment.at(-1)!];
  let points = segment;
  while (points.length > 1) {
    points = points.slice(1).map((point, i) => lerp(points[i]!, point, t));
    left.push(points[0]!);
    right.unshift(points.at(-1)!);
  }
  return [left, right];
}

function pointAt(segment: Segment, t: number): Point {
  return split(segment, t)[0].at(-1)!;
}

function slice(segment: Segment, from: number, to: number): Segment {
  const head = to >= 1 ? segment : split(segment, to)[0];
  return from <= 0 ? head : split(head, from / to)[1];
}

function segmentsOf(commands: readonly Command[]): Segment[] {
  const segments: Segment[] = [];
  let start: Point = [0, 0];
  let at: Point = [0, 0];
  for (const { op, points } of commands) {
    if (op === "M") {
      start = at = points[0]!;
      continue;
    }
    const segment = op === "Z" ? [at, start] : [at, ...points];
    if (op !== "Z" || at[0] !== start[0] || at[1] !== start[1]) segments.push(segment);
    at = segment.at(-1)!;
  }
  return segments;
}

function polygonOf(commands: readonly Command[]): Point[] {
  return segmentsOf(commands).flatMap((segment) =>
    Array.from({ length: 64 }, (_, i) => pointAt(segment, i / 64)),
  );
}

function distanceToEdge(point: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.min(1, Math.max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length))
    : 0;
  return Math.hypot(point[0] - a[0] - dx * t, point[1] - a[1] - dy * t);
}

function covers(polygon: readonly Point[], point: Point): boolean {
  let inside = false;
  let nearest = Infinity;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    nearest = Math.min(nearest, distanceToEdge(point, a, b));
    if (
      a[1] > point[1] !== b[1] > point[1] &&
      point[0] < a[0] + ((point[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
    ) {
      inside = !inside;
    }
  });
  return inside && nearest > INSIDE_MARGIN;
}

function visiblePieces(segment: Segment, polygon: readonly Point[]): [number, number][] {
  const hidden = (t: number) => covers(polygon, pointAt(segment, t));
  const edge = (a: number, b: number): number => {
    const start = hidden(a);
    let low = a;
    let high = b;
    for (let i = 0; i < BISECTIONS; i++) {
      const middle = (low + high) / 2;
      if (hidden(middle) === start) low = middle;
      else high = middle;
    }
    return low;
  };
  const pieces: [number, number][] = [];
  let open: number | null = hidden(0) ? null : 0;
  for (let i = 1; i <= STEPS; i++) {
    const t = i / STEPS;
    const covered = hidden(t);
    if (covered && open !== null) {
      pieces.push([open, edge((i - 1) / STEPS, t)]);
      open = null;
    } else if (!covered && open === null) {
      open = edge((i - 1) / STEPS, t);
    }
  }
  if (open !== null) pieces.push([open, 1]);
  return pieces;
}

export function cutOut(
  commands: readonly Command[],
  occluder: readonly Command[],
): readonly Command[] {
  const polygon = polygonOf(occluder);
  const segments = segmentsOf(commands);
  const pieces = segments.map((segment) => visiblePieces(segment, polygon));
  if (pieces.every((list) => list.length === 1 && list[0]![0] === 0 && list[0]![1] === 1)) {
    return commands;
  }
  const ops = { 2: "L", 3: "Q", 4: "C" } as const;
  const out: Command[] = [];
  let at: Point | null = null;
  segments.forEach((segment, i) => {
    for (const [from, to] of pieces[i]!) {
      const piece = slice(segment, from, to);
      const length = piece
        .slice(1)
        .reduce((sum, p, n) => sum + Math.hypot(p[0] - piece[n]![0], p[1] - piece[n]![1]), 0);
      if (length < MIN_PIECE) continue;
      const start = piece[0]!;
      if (!at || Math.hypot(start[0] - at[0], start[1] - at[1]) > 1e-6) {
        out.push({ op: "M", points: [start] });
      }
      out.push({ op: ops[piece.length as 2 | 3 | 4], points: piece.slice(1) });
      at = piece.at(-1)!;
    }
  });
  return out;
}

function subpathsOf(commands: readonly Command[]): Command[][] {
  const subpaths: Command[][] = [];
  for (const command of commands) {
    if (command.op === "M" || subpaths.length === 0) subpaths.push([]);
    subpaths.at(-1)!.push(command);
  }
  return subpaths;
}

function crossingsOf(segment: Segment, distance: (point: Point) => number): number[] {
  const inside = (t: number) => distance(pointAt(segment, t)) >= 0;
  const found: number[] = [];
  for (let i = 1; i <= STEPS; i++) {
    let low = (i - 1) / STEPS;
    let high = i / STEPS;
    const start = inside(low);
    if (start === inside(high)) continue;
    for (let n = 0; n < BISECTIONS; n++) {
      const middle = (low + high) / 2;
      if (inside(middle) === start) low = middle;
      else high = middle;
    }
    found.push(low);
  }
  return found;
}

function clipToHalfPlane(
  commands: readonly Command[],
  distance: (point: Point) => number,
): Command[] {
  const ops = { 2: "L", 3: "Q", 4: "C" } as const;
  return subpathsOf(commands).flatMap((subpath) => {
    const segments = segmentsOf(subpath);
    if (segments.length === 0) return [];
    const first = segments[0]![0]!;
    const last = segments.at(-1)!.at(-1)!;
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) > 1e-6) segments.push([last, first]);
    const out: Command[] = [];
    let at: Point | null = null;
    for (const segment of segments) {
      const stops = [0, ...crossingsOf(segment, distance), 1];
      for (let i = 1; i < stops.length; i++) {
        const from = stops[i - 1]!;
        const to = stops[i]!;
        if (to <= from || distance(pointAt(segment, (from + to) / 2)) < 0) continue;
        const piece = slice(segment, from, to);
        const start = piece[0]!;
        if (!at) out.push({ op: "M", points: [start] });
        else if (Math.hypot(start[0] - at[0], start[1] - at[1]) > 1e-6) {
          out.push({ op: "L", points: [start] });
        }
        out.push({ op: ops[piece.length as 2 | 3 | 4], points: piece.slice(1) });
        at = piece.at(-1)!;
      }
    }
    if (out.length > 0) out.push({ op: "Z", points: [] });
    return out;
  });
}

export function clipToBox(commands: readonly Command[], box: Box): readonly Command[] {
  return [
    (point: Point) => point[0] - box.left,
    (point: Point) => box.right - point[0],
    (point: Point) => point[1] - box.top,
    (point: Point) => box.bottom - point[1],
  ].reduce((clipped, distance) => clipToHalfPlane(clipped, distance), [...commands]);
}
