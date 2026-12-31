import { clipToBox } from "./cut-out.ts";

export type Point = readonly [number, number];

export interface Command {
  readonly op: "M" | "L" | "C" | "Q" | "Z";
  readonly points: readonly Point[];
}

export interface Shape {
  readonly commands: readonly Command[];
  readonly fill: string | null;
  readonly stroke: string | null;
  readonly strokeWidth: number;
  readonly evenOdd: boolean;
  readonly opacity: number;
  readonly dash: readonly number[] | null;
  readonly dashOffset: number;
  readonly cap: string | null;
  readonly join: string | null;
}

export interface Art {
  readonly width: number;
  readonly height: number;
  readonly shapes: readonly Shape[];
}

type Matrix = readonly [number, number, number, number, number, number];

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const POINTS: Record<Command["op"], number> = { M: 1, L: 1, C: 3, Q: 2, Z: 0 };
const PATH_ATTRS = new Set([
  "transform",
  "d",
  "points",
  "x",
  "y",
  "width",
  "height",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x1",
  "y1",
  "x2",
  "y2",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "fill-rule",
]);
const SHAPE_TAGS = new Set(["path", "polygon", "polyline", "line", "rect", "circle", "ellipse"]);
const KAPPA = 0.5522847498307936;
const CLIP_TOLERANCE = 0.05;

function attributesOf(source: string): Record<string, string> {
  return Object.fromEntries(
    [...source.matchAll(/([a-z][a-z0-9-]*)="([^"]*)"/gi)].map((match) => [match[1], match[2]]),
  );
}

export function parsePath(d: string, source: string): Command[] {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const commands: Command[] = [];
  let index = 0;
  while (index < tokens.length) {
    const op = tokens[index++] as Command["op"];
    if (!(op in POINTS)) throw new Error(`unsupported path command "${op}" in ${source}`);
    const points: Point[] = [];
    for (let i = 0; i < POINTS[op]; i++) {
      const x = Number(tokens[index++]);
      const y = Number(tokens[index++]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(`bad path in ${source}`);
      points.push([x, y]);
    }
    commands.push({ op, points });
  }
  return commands;
}

export function mapPoints(
  commands: readonly Command[],
  map: (point: Point) => Point,
): readonly Command[] {
  return commands.map(({ op, points }) => ({ op, points: points.map(map) }));
}

export function serialize(commands: readonly Command[]): string {
  const n = (value: number): string => String(Math.round(value * 100) / 100 || 0);
  return commands
    .map(({ op, points }) => `${op}${points.map(([x, y]) => `${n(x)} ${n(y)}`).join(" ")}`)
    .join("");
}

function matrixOf(transform: string | undefined, source: string): Matrix {
  if (transform === undefined) return [1, 0, 0, 1, 0, 0];
  const values = transform
    .match(/^matrix\(([^)]*)\)$/)?.[1]
    .trim()
    .split(/[\s,]+/);
  if (values?.length !== 6) throw new Error(`unsupported transform "${transform}" in ${source}`);
  return values.map(Number) as unknown as Matrix;
}

const SAMPLES = 32;

function bezier(points: readonly Point[], t: number): Point {
  if (points.length === 1) return points[0]!;
  return bezier(
    points
      .slice(1)
      .map(([x, y], i): Point => [
        points[i]![0] + (x - points[i]![0]) * t,
        points[i]![1] + (y - points[i]![1]) * t,
      ]),
    t,
  );
}

function along(commands: readonly Command[]): Point[] {
  const found: Point[] = [];
  let from: Point = [0, 0];
  for (const { points } of commands) {
    const end = points.at(-1);
    if (end === undefined) continue;
    const curve = [from, ...points];
    for (let i = 1; i <= (points.length > 1 ? SAMPLES : 0); i++) {
      found.push(bezier(curve, i / SAMPLES));
    }
    found.push(end);
    from = end;
  }
  return found;
}

export function boxOf(commands: readonly Command[], pad = 0): Box {
  const points = along(commands);
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  return {
    left: Math.min(...xs) - pad,
    top: Math.min(...ys) - pad,
    right: Math.max(...xs) + pad,
    bottom: Math.max(...ys) + pad,
  };
}

function clipped(shape: Shape, clip: Box, source: string): Shape {
  const box = boxOf(shape.commands, shape.stroke === null ? 0 : shape.strokeWidth / 2);
  if (
    box.left < clip.left - CLIP_TOLERANCE ||
    box.top < clip.top - CLIP_TOLERANCE ||
    box.right > clip.right + CLIP_TOLERANCE ||
    box.bottom > clip.bottom + CLIP_TOLERANCE
  ) {
    if (shape.stroke !== null) {
      throw new Error(`a stroke crosses its clip path in ${source}, which the converter drops`);
    }
    return { ...shape, commands: clipToBox(shape.commands, clip) };
  }
  return shape;
}

const sameBox = (a: Box, b: Box): boolean =>
  a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;

function parsePoints(raw: string, source: string): Point[] {
  const nums = raw.match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) ?? [];
  if (nums.length < 2 || nums.length % 2 !== 0) throw new Error(`bad points in ${source}`);
  const out: Point[] = [];
  for (let i = 0; i < nums.length; i += 2) out.push([nums[i]!, nums[i + 1]!]);
  return out;
}

function ellipseCommands(cx: number, cy: number, rx: number, ry: number): Command[] {
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  return [
    { op: "M", points: [[cx + rx, cy]] },
    {
      op: "C",
      points: [
        [cx + rx, cy + ky],
        [cx + kx, cy + ry],
        [cx, cy + ry],
      ],
    },
    {
      op: "C",
      points: [
        [cx - kx, cy + ry],
        [cx - rx, cy + ky],
        [cx - rx, cy],
      ],
    },
    {
      op: "C",
      points: [
        [cx - rx, cy - ky],
        [cx - kx, cy - ry],
        [cx, cy - ry],
      ],
    },
    {
      op: "C",
      points: [
        [cx + kx, cy - ry],
        [cx + rx, cy - ky],
        [cx + rx, cy],
      ],
    },
    { op: "Z", points: [] },
  ];
}

function shapeCommands(tag: string, attrs: Record<string, string>, source: string): Command[] {
  if (tag === "path") return parsePath(attrs.d ?? "", source);
  if (tag === "polygon" || tag === "polyline") {
    const pts = parsePoints(attrs.points ?? "", source);
    const cmds: Command[] = [
      { op: "M", points: [pts[0]!] },
      ...pts.slice(1).map((point): Command => ({ op: "L", points: [point] })),
    ];
    if (tag === "polygon") cmds.push({ op: "Z", points: [] });
    return cmds;
  }
  if (tag === "line") {
    return [
      { op: "M", points: [[Number(attrs.x1 ?? 0), Number(attrs.y1 ?? 0)]] },
      { op: "L", points: [[Number(attrs.x2 ?? 0), Number(attrs.y2 ?? 0)]] },
    ];
  }
  if (tag === "rect") {
    const x = Number(attrs.x ?? 0);
    const y = Number(attrs.y ?? 0);
    const w = Number(attrs.width ?? 0);
    const h = Number(attrs.height ?? 0);
    return [
      { op: "M", points: [[x, y]] },
      { op: "L", points: [[x + w, y]] },
      { op: "L", points: [[x + w, y + h]] },
      { op: "L", points: [[x, y + h]] },
      { op: "Z", points: [] },
    ];
  }
  if (tag === "circle") {
    const r = Number(attrs.r ?? 0);
    return ellipseCommands(Number(attrs.cx ?? 0), Number(attrs.cy ?? 0), r, r);
  }
  return ellipseCommands(
    Number(attrs.cx ?? 0),
    Number(attrs.cy ?? 0),
    Number(attrs.rx ?? 0),
    Number(attrs.ry ?? 0),
  );
}

export function parseArt(svg: string, source: string, viewport?: Box): Art {
  const [, width, height] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/) ?? [];
  if (width === undefined || height === undefined) throw new Error(`no viewBox in ${source}`);

  const clips = new Map<string, Box>();
  for (const [, id, body] of svg.matchAll(/<clipPath id="([^"]+)"[^>]*>([\s\S]*?)<\/clipPath>/g)) {
    const d = body!.match(/\bd="([^"]*)"/)?.[1];
    if (d === undefined) throw new Error(`clip path without d in ${source}`);
    clips.set(id!, boxOf(parsePath(d, source), 0));
  }

  const shapes: Shape[] = [];
  const stack: { opacity: number; clips: Box[] }[] = [{ opacity: 1, clips: [] }];
  const body = svg.replace(/<defs>[\s\S]*?<\/defs>/g, "").replace(/<title>[\s\S]*?<\/title>/g, "");
  for (const [, closing, tag, raw] of body.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)\/?>/g)) {
    if (tag === "svg") continue;
    const attrs = attributesOf(raw!);
    const parent = stack.at(-1)!;
    if (tag === "g") {
      if (closing) {
        stack.pop();
        continue;
      }
      const clipId = attrs["clip-path"]?.match(/^url\(#(.+)\)$/)?.[1];
      const clip = clipId === undefined ? undefined : clips.get(clipId);
      stack.push({
        opacity: parent.opacity * Number(attrs.opacity ?? 1),
        clips: clip ? [...parent.clips, clip] : parent.clips,
      });
      continue;
    }
    if (!SHAPE_TAGS.has(tag!)) throw new Error(`unsupported element <${tag}> in ${source}`);
    for (const name of Object.keys(attrs)) {
      if (!PATH_ATTRS.has(name)) throw new Error(`unsupported attribute "${name}" in ${source}`);
    }
    const [a, b, c, d, e, f] = matrixOf(attrs.transform, source);
    const commands = mapPoints(shapeCommands(tag!, attrs, source), ([x, y]) => [
      a * x + c * y + e,
      b * x + d * y + f,
    ]);
    const paint = (value: string | undefined) =>
      value === undefined || value === "none" ? null : value.toUpperCase();
    const scale = Math.sqrt(Math.abs(a * d - b * c));
    let shape: Shape = {
      commands,
      fill: paint(attrs.fill),
      stroke: paint(attrs.stroke),
      strokeWidth: Number(attrs["stroke-width"] ?? 1) * scale,
      evenOdd: attrs["fill-rule"] === "evenodd",
      opacity: parent.opacity,
      dash:
        attrs["stroke-dasharray"]
          ?.trim()
          .split(/[\s,]+/)
          .map((part) => Number(part) * scale) ?? null,
      dashOffset: Number(attrs["stroke-dashoffset"] ?? 0) * scale,
      cap: attrs["stroke-linecap"] ?? null,
      join: attrs["stroke-linejoin"] ?? null,
    };
    for (const clip of parent.clips) {
      if (!viewport || !sameBox(clip, viewport)) shape = clipped(shape, clip, source);
    }
    shapes.push(shape);
  }
  if (shapes.length === 0) throw new Error(`no paths in ${source}`);
  return { width: Number(width), height: Number(height), shapes };
}

const BRAND_TOKENS: Readonly<Record<string, string>> = {
  "#73EB48": "--fp-accent-brand",
  "#4C9CFF": "--fp-accent-secondary-brand",
  "#F24BC6": "--fp-accent-tertiary-brand",
  "#FFFFFF": "--fp-white",
};

export function paintOf(hex: string, fallback: boolean): string {
  const token = BRAND_TOKENS[hex];
  if (token === undefined) return hex;
  return fallback ? `var(${token}, ${hex})` : `var(${token})`;
}
