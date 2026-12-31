import { readFile, writeFile } from "node:fs/promises";
import { format as oxfmtFormat } from "oxfmt";
import {
  boxOf,
  mapPoints,
  paintOf,
  parseArt,
  parsePath,
  serialize,
  type Art,
  type Box,
  type Shape,
} from "./svg.ts";

const artDir = new URL("../../design/primitives/", import.meta.url);
const outDir = new URL("../../packages/components/src/components/", import.meta.url);

const PARTS = {
  momentum: {
    prefix: "momentum",
    states: ["empty", "light", "medium", "full", "live", "next"],
  },
  anchor: { prefix: "anchor", states: ["attested", "pending"] },
  contract: { prefix: "contract", states: ["solid", "usage", "draft"] },
  account: {
    prefix: "block",
    states: [
      "send",
      "receive",
      "in-transit",
      "unconfirmed",
      "contract-call",
      "contract-receive",
      "failed",
      "legacy",
    ],
  },
  link: { prefix: "link", states: ["received", "in-transit", "sequence", "confirm"] },
} as const;

const USAGE = ["all-plasma", "mostly-plasma", "mostly-pow", "all-pow"] as const;
const SHADOWS = [
  "plain",
  "attested",
  "pending",
  "next",
  "selected",
  "block-count",
  "fill-meter",
  "in-transit",
] as const;

const LAYOUT = {
  width: 84,
  height: 268,
  shadow: 218,
  anchor: 132,
  momentum: { anchored: 62, free: 104 },
  contract: -62,
} as const;

interface Preset {
  readonly anchor?: string;
  readonly momentum: string;
  readonly usage?: string;
  readonly contract?: string;
  readonly shadow: string;
}

const full = { momentum: "full", usage: "mostly-plasma" } as const;

const PRESETS: Readonly<Record<string, Preset>> = {
  momentum: { ...full, shadow: "plain" },
  anchored: { anchor: "attested", ...full, shadow: "attested" },
  contract: { anchor: "attested", ...full, contract: "usage", shadow: "attested" },
  pending: { anchor: "pending", ...full, contract: "solid", shadow: "pending" },
  draft: { anchor: "attested", ...full, contract: "draft", shadow: "attested" },
  live: { momentum: "live", usage: "mostly-plasma", contract: "draft", shadow: "plain" },
  next: { momentum: "next", shadow: "next" },
};

const CHIPS = {
  address: "address",
  contract: "contract",
  pillar: "pillar",
  token: "token",
  hash: "hash",
  momentum: "momentum",
  transaction: "transaction",
  checking: "checking",
  invalid: "invalid",
  znn: "znn",
  qsr: "qsr",
  plasma: "plasma",
  bridge: "bridge",
  "accelerator-z": "accelerator-z",
  sentinel: "sentinel",
  stake: "stake",
  swap: "swap",
  htlc: "htlc",
  liquidity: "liquidity",
  spork: "spork",
  "token-contract": "tokens",
  sentry: "sentry",
} as const;

const BOLT_PAINTS: Readonly<Record<string, string>> = {
  "#262B28": "var(--_bolt-shade)",
  "#383E3B": "var(--_bolt-empty)",
  "#7C2464": "var(--_bolt-side)",
  "#F24CC4": "var(--_bolt-lit)",
};

const TRANSACTION_CHIP_PAINTS: Readonly<Record<string, string>> = {
  "#C3B1FF": "#A9D0FF",
  "#6A4FD6": "var(--fp-accent-secondary-brand)",
  "#45329A": "#1D55A8",
  "#F3EFFF": "#EEF5FF",
};

const PILLAR_BOX = { left: 227, top: 111, right: 333, bottom: 261 };
const CARD_ORIGIN = [170, 90] as const;
const FLOOR_STROKE = "#1C3315";

const read = (name: string): Promise<string> => readFile(new URL(`${name}.svg`, artDir), "utf8");

async function load(name: string): Promise<Art> {
  return parseArt(await read(name), `${name}.svg`);
}

const round = (value: number): number => Math.round(value * 100) / 100;

function toShape(shape: Shape, paint = (hex: string) => paintOf(hex, false)) {
  return {
    d: serialize(shape.commands),
    ...(shape.fill && { fill: paint(shape.fill) }),
    ...(shape.stroke && {
      stroke: paint(shape.stroke),
      strokeWidth: round(shape.strokeWidth),
    }),
    ...(shape.dash && { dash: shape.dash.map(round).join(" ") }),
    ...(shape.dashOffset && { dashOffset: round(shape.dashOffset) }),
    ...(shape.cap && { cap: shape.cap }),
    ...(shape.join && { join: shape.join }),
    ...(shape.evenOdd && { evenOdd: true }),
    ...(shape.opacity < 1 && { opacity: shape.opacity }),
  };
}

const toPart = (art: Art) => ({
  width: art.width,
  height: art.height,
  shapes: art.shapes.map((shape) => toShape(shape)),
});

async function parts<T>(names: readonly string[], build: (name: string) => Promise<T>) {
  return Object.fromEntries(
    await Promise.all(names.map(async (name) => [name, await build(name)] as const)),
  );
}

function pointsOf(shape: Shape, dy = 0): number[] {
  return shape.commands.flatMap((command) => command.points.flatMap(([x, y]) => [x, y + dy]));
}

function sameShape(a: Shape, b: Shape, dy: number): boolean {
  const left = pointsOf(a, dy);
  const right = pointsOf(b);
  return (
    a.fill === b.fill &&
    a.stroke === b.stroke &&
    left.length === right.length &&
    left.every((value, i) => Math.abs(value - right[i]!) < 0.05)
  );
}

async function assertStack(state: string, preset: Preset): Promise<void> {
  const momentum = preset.anchor ? LAYOUT.momentum.anchored : LAYOUT.momentum.free;
  const layers: [string | undefined, number][] = [
    [`shadow--${preset.shadow}`, LAYOUT.shadow],
    [preset.anchor && `anchor--${preset.anchor}`, LAYOUT.anchor],
    [`momentum--${preset.momentum}`, momentum],
    [preset.usage && `usage--${preset.usage}`, momentum],
    [preset.contract && `contract--${preset.contract}`, momentum + LAYOUT.contract],
  ];
  const composed: [Shape, number][] = [];
  for (const [name, dy] of layers) {
    if (name) for (const shape of (await load(name)).shapes) composed.push([shape, dy]);
  }
  const drawn = (await load(`stack--${state}`)).shapes;
  if (
    drawn.length !== composed.length ||
    !composed.every(([shape, dy], i) => sameShape(shape, drawn[i]!, dy))
  ) {
    throw new Error(`the parts of the ${state} stack do not compose its art`);
  }
}

function iconFrame(svg: string, source: string): Box {
  for (const [, d] of svg.matchAll(/<clipPath id="[^"]+"[^>]*><path d="([^"]*)"\/><\/clipPath>/g)) {
    if (!d!.includes("C")) return boxOf(parsePath(d!, source));
  }
  throw new Error(`no icon frame in ${source}`);
}

function inside(shape: Shape, frame: Box): boolean {
  const box = boxOf(shape.commands);
  return (
    box.left >= frame.left - 0.05 &&
    box.top >= frame.top - 0.05 &&
    box.right <= frame.right + 0.05 &&
    box.bottom <= frame.bottom + 0.05
  );
}

async function chip(file: string) {
  const name = `chip--${file}`;
  const source = await read(name);
  const plain = source.replace(/<g opacity="1"><g mask="[^"]*"><rect [^>]*\/><\/g><\/g>/g, "");
  const frame = iconFrame(plain, name);
  const beside = { ...frame, left: frame.left - 2, right: frame.right + 2 };
  const shapes = parseArt(plain, name, frame).shapes.filter((shape) => {
    const box = boxOf(shape.commands);
    return box.left >= beside.left && box.right <= beside.right;
  });
  if (shapes.length === 0) throw new Error(`no mark in ${name}`);
  const paint =
    file === "transaction"
      ? (hex: string) => TRANSACTION_CHIP_PAINTS[hex] ?? paintOf(hex, false)
      : (hex: string) => paintOf(hex, false);
  const drawn = shapes.map((shape) =>
    toShape(
      {
        ...shape,
        commands: mapPoints(shape.commands, ([x, y]) => [x - frame.left, y - frame.top]),
      },
      paint,
    ),
  );
  const width = round(frame.right - frame.left);
  const height = round(frame.bottom - frame.top);
  const mark = { width, height, shapes: drawn };
  if (file !== "token") return mark;
  return { ...mark, shapes: drawn.slice(0, -1), glyph: drawn.at(-1)! };
}

async function bolt() {
  const art = await load("plasma-fill--100");
  const shapes = art.shapes.map((shape) =>
    toShape(shape, (hex) => {
      const paint = BOLT_PAINTS[hex];
      if (!paint) throw new Error(`unknown bolt colour ${hex}`);
      return paint;
    }),
  );
  const sides = shapes.length - 3;
  if (sides % 2 !== 0) throw new Error("the full bolt does not pair its sides");
  const face = shapes[sides]!;
  for (const level of [25, 50, 75]) {
    const lit = (await load(`plasma-fill--${level}`)).shapes.at(-2)!;
    const top = Math.min(...lit.commands.flatMap((command) => command.points.map(([, y]) => y)));
    if (Math.abs(top - (63 - level * 0.6)) > 0.05) {
      throw new Error(`the bolt no longer fills linearly at ${level}`);
    }
  }
  return {
    width: art.width,
    height: art.height,
    fill: { top: 3, bottom: 63 },
    sides: shapes.slice(0, sides / 2),
    litSides: shapes.slice(sides / 2, sides),
    face,
    litFace: shapes[sides + 1]!,
    outline: shapes[sides + 2]!,
  };
}

async function reel() {
  const source = (await read("producer-card-reel--landed")).replace(/<defs>.*?<\/defs>/g, "");
  const paths = [...source.matchAll(/<path [^>]*?\/>/g)].map(([tag]) => tag);
  const all = parseArt(
    `<svg viewBox="0 0 560 480">${paths.map((tag) => tag.replace(/ (opacity|fill-opacity|stroke-opacity)="[^"]*"/g, "")).join("")}</svg>`,
    "producer-card-reel--landed.svg",
  ).shapes;
  const pillar = all.filter((shape) => shape.fill && inside(shape, PILLAR_BOX));
  if (pillar.length !== 12) throw new Error(`expected 12 pillar shapes, got ${pillar.length}`);
  const points = pillar.flatMap((shape) => shape.commands.flatMap((command) => command.points));
  const left = Math.min(...points.map(([x]) => x));
  const top = Math.min(...points.map(([, y]) => y));
  const width = round(Math.max(...points.map(([x]) => x)) - left);
  const height = round(Math.max(...points.map(([, y]) => y)) - top);
  const move = (shape: Shape, dx: number, dy: number): Shape => ({
    ...shape,
    commands: mapPoints(shape.commands, ([x, y]) => [x - dx, y - dy]),
  });
  const floor = all.filter((shape) => shape.stroke === FLOOR_STROKE);
  if (floor.length !== 18) throw new Error(`expected 18 floor lines, got ${floor.length}`);
  return {
    pillar: { width, height, shapes: pillar.map((shape) => toShape(move(shape, left, top))) },
    floor: {
      width: 220,
      height: 300,
      shapes: floor.map((shape) => toShape(move(shape, ...CARD_ORIGIN))),
    },
  };
}

async function emit(file: string, body: string): Promise<void> {
  const source = body.includes("ArtShape")
    ? `import { type ArtShape } from "../runtime/art.ts";\n\n${body}`
    : body;
  const formatted = await oxfmtFormat(file, source, { printWidth: 100 });
  if (formatted.errors.length > 0) {
    throw new Error(
      `oxfmt failed on ${file}: ${formatted.errors.map((error) => error.message).join("; ")}`,
    );
  }
  await writeFile(new URL(file, outDir), formatted.code);
}

const union = (values: readonly string[]): string => values.map((v) => `"${v}"`).join(" | ");
const json = JSON.stringify;

export async function writeZenonArt(): Promise<void> {
  const momentum: Record<string, unknown> = {};
  for (const [type, { prefix, states }] of Object.entries(PARTS)) {
    momentum[type] = await parts(states, async (state) =>
      toPart(await load(`${prefix}--${state}`)),
    );
  }
  for (const [state, preset] of Object.entries(PRESETS)) await assertStack(state, preset);

  await emit(
    "momentum-art.ts",
    `export interface MomentumPart {
  readonly width: number;
  readonly height: number;
  readonly shapes: readonly ArtShape[];
}

/** Part family rendered by an \`fp-momentum\` isometric block. */
export type FpMomentumType = ${union(Object.keys(PARTS))};

export const MOMENTUM_ART: Readonly<Record<FpMomentumType, Readonly<Record<string, MomentumPart>>>> =
  ${json(momentum)};
`,
  );

  await emit(
    "momentum-stack-art.ts",
    `import { type MomentumPart } from "./momentum-art.ts";

/** Composite state rendered by an \`fp-momentum-stack\` isometric assembly. */
export type FpMomentumStackState = ${union(Object.keys(PRESETS))};
/** Plasma/PoW usage indicator layer shown on a momentum stack. */
export type FpMomentumStackUsage = ${union(USAGE)};
/** Shadow layer variant beneath a momentum stack. */
export type FpMomentumStackShadow = ${union(SHADOWS)};

export interface StackPreset {
  readonly anchor?: string;
  readonly momentum: string;
  readonly usage?: FpMomentumStackUsage;
  readonly contract?: string;
  readonly shadow: FpMomentumStackShadow;
}

export const STACK_LAYOUT = ${json(LAYOUT)};

export const STACK_PRESETS: Readonly<Record<FpMomentumStackState, StackPreset>> = ${json(PRESETS)};

export const USAGE_ART: Readonly<Record<FpMomentumStackUsage, MomentumPart>> = ${json(
      await parts(USAGE, async (name) => toPart(await load(`usage--${name}`))),
    )};

export const SHADOW_ART: Readonly<Record<FpMomentumStackShadow, MomentumPart>> = ${json(
      await parts(SHADOWS, async (name) => toPart(await load(`shadow--${name}`))),
    )};
`,
  );

  const chips: Record<string, unknown> = {};
  for (const [type, file] of Object.entries(CHIPS)) chips[type] = await chip(file);
  await emit(
    "chip-art.ts",
    `export interface ChipArt {
  readonly width: number;
  readonly height: number;
  readonly shapes: readonly ArtShape[];
  readonly glyph?: ArtShape;
}

export const CHIP_ART: Readonly<Record<${union(Object.keys(CHIPS))}, ChipArt>> = ${json(chips)};
`,
  );

  await emit("meter-bolt-art.ts", `export const BOLT_ART = ${json(await bolt())} as const;\n`);

  const { pillar, floor } = await reel();
  await emit(
    "pillar-reel-art.ts",
    `export const PILLAR_ART: { width: number; height: number; shapes: readonly ArtShape[] } = ${json(pillar)};

export const FLOOR_ART: { width: number; height: number; shapes: readonly ArtShape[] } = ${json(floor)};
`,
  );
  console.log("Generated momentum, stack, chip, bolt and reel art from design/primitives.");
}
