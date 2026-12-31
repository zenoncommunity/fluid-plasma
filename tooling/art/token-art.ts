import { readFile, writeFile } from "node:fs/promises";
import { format as oxfmtFormat } from "oxfmt";
import { paintOf, parseArt, serialize, type Art, type Shape } from "./svg.ts";

const artDir = new URL("../../design/primitives/", import.meta.url);
const outUrl = new URL("../../packages/components/src/components/zts-art.ts", import.meta.url);

const DESIGNS = {
  column: "staked-faceted-column",
  ring: "staked-share-ring",
  plates: "staked-floating-plates",
  vault: "staked-empty-vault",
} as const;

const SEGMENTS = 12;

const VAULT_LIGHT: Readonly<Record<string, string>> = {
  "#14330C": "--fp-zen-3",
  "#2C6E19": "--fp-zen-4",
  "#0D2340": "--fp-quasar-3",
  "#1D4C8C": "--fp-quasar-4",
  "#101312": "--fp-silica-3",
};

function inLight(paint: string): string {
  const token = VAULT_LIGHT[paint.toUpperCase()];
  return token ? `light-dark(var(${token}), ${paint})` : paint;
}

async function load(name: string): Promise<Art> {
  return parseArt(await readFile(new URL(`${name}.svg`, artDir), "utf8"), `${name}.svg`);
}

function toShape(shape: Shape) {
  return {
    d: serialize(shape.commands),
    ...(shape.fill && { fill: paintOf(shape.fill, false) }),
    ...(shape.stroke && {
      stroke: paintOf(shape.stroke, false),
      strokeWidth: Math.round(shape.strokeWidth * 100) / 100,
    }),
    ...(shape.evenOdd && { evenOdd: true }),
    ...(shape.opacity < 1 && { opacity: shape.opacity }),
  };
}

const viewBoxOf = (art: Art) => `0 0 ${art.width} ${art.height}`;

async function coin(token: string) {
  const art = await load(`coin--${token}`);
  const shapes = art.shapes.map(toShape);
  return { viewBox: viewBoxOf(art), shapes: shapes.slice(0, -1), glyph: shapes.at(-1)! };
}

async function staked(design: keyof typeof DESIGNS, token: string) {
  const art = await load(`${DESIGNS[design]}--${token}`);
  const shapes = art.shapes.map(toShape);
  if (design === "vault") {
    return {
      viewBox: viewBoxOf(art),
      shapes: shapes.map((shape) => ({
        ...shape,
        ...(shape.fill && { fill: inLight(shape.fill) }),
        ...(shape.stroke && { stroke: inLight(shape.stroke) }),
      })),
    };
  }
  if (design !== "ring") return { viewBox: viewBoxOf(art), shapes };
  const pairs = Array.from({ length: SEGMENTS }, (_, i) => shapes.slice(i * 2, i * 2 + 2));
  const paints = (index: number) => pairs[index]!.map((shape) => shape.fill!);
  const [lit, unlit] = [paints(0), paints(1)];
  if (pairs.slice(1).some((_, i) => paints(i + 1).join() !== unlit.join()) || lit[1] === unlit[1]) {
    throw new Error(`the ${token} share ring is not one lit segment followed by unlit ones`);
  }
  return {
    viewBox: viewBoxOf(art),
    shapes: shapes.slice(SEGMENTS * 2),
    ring: { segments: pairs.map((pair) => pair.map((shape) => shape.d)), lit, unlit },
  };
}

export async function writeTokenArt(): Promise<void> {
  const art: Record<string, Record<string, unknown>> = {
    coin: { znn: await coin("znn"), qsr: await coin("qsr"), zts: await coin("zts") },
  };
  for (const design of Object.keys(DESIGNS) as (keyof typeof DESIGNS)[]) {
    art[design] = { znn: await staked(design, "znn"), qsr: await staked(design, "qsr") };
  }
  const source = `/** Zenon token identity rendered by \`fp-zts\`. */
export type ZtsToken = "znn" | "qsr" | "zts";
/** Visual illustration variant rendered by \`fp-zts\`. */
export type ZtsDesign = "coin" | ${Object.keys(DESIGNS)
    .map((name) => `"${name}"`)
    .join(" | ")};

export interface ZtsShape {
  readonly d: string;
  readonly fill?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly evenOdd?: boolean;
  readonly opacity?: number;
}

export interface ZtsArt {
  readonly viewBox: string;
  readonly shapes: readonly ZtsShape[];
  readonly glyph?: ZtsShape;
  readonly ring?: {
    readonly segments: readonly (readonly string[])[];
    readonly lit: readonly string[];
    readonly unlit: readonly string[];
  };
}

export const ZTS_ART: Readonly<Record<ZtsDesign, Readonly<Partial<Record<ZtsToken, ZtsArt>>>>> = ${JSON.stringify(art)};
`;
  const formatted = await oxfmtFormat("zts-art.ts", source, { printWidth: 100 });
  if (formatted.errors.length > 0) {
    throw new Error(
      `oxfmt failed on zts-art.ts: ${formatted.errors.map((error) => error.message).join("; ")}`,
    );
  }
  await writeFile(outUrl, formatted.code);
  console.log("Generated packages/components/src/components/zts-art.ts from design/primitives.");
}
