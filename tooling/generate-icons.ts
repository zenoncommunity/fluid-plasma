import { icons as phosphorCatalog } from "@phosphor-icons/core";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { format as oxfmtFormat } from "oxfmt";
import { cutOut } from "./art/cut-out.ts";
import { mapPoints, paintOf, parseArt, serialize, type Art, type Shape } from "./art/svg.ts";
import { writeTokenArt } from "./art/token-art.ts";
import { writeZenonArt } from "./art/zenon-art.ts";

const packageRoot = new URL("../packages/iconography/", import.meta.url);
const subsetUrl = new URL("icon-subset.json", packageRoot);
const iconsDirUrl = new URL("src/icons/", packageRoot);
const registryUrl = new URL("src/registry.ts", packageRoot);
const colorDirUrl = new URL("src/color/", packageRoot);

const GRID = 256;
const LINE_STROKE = "#F5F5F5";
const LINE_CUT_OUT = "#0F0F0F";

const WEIGHTS = ["thin", "light", "regular", "bold", "fill", "duotone"] as const;

type Weight = (typeof WEIGHTS)[number];

interface IconPath {
  d: string;
  opacity?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  fillRule?: "evenodd";
}

function packageRootRoot(): string {
  return fileURLToPath(new URL("../../", packageRoot));
}

interface SubsetFile {
  readonly _note: string;
  readonly fallback: string;
  readonly icons: readonly string[];
  readonly weights?: readonly Weight[];
  readonly custom?: {
    readonly source: string;
    readonly regular: Readonly<Record<string, string>>;
    readonly color: Readonly<Record<string, string>>;
  };
}

function assetUrl(name: string, weight: Weight): URL {
  const suffix = weight === "regular" ? "" : `-${weight}`;
  return new URL(
    `../../node_modules/@phosphor-icons/core/assets/${weight}/${name}${suffix}.svg`,
    packageRoot,
  );
}

function toIdentifier(name: string): string {
  const pascal = name
    .split("-")
    .filter((part) => part.length > 0)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join("");
  return `icon${pascal}`;
}

function parseIconSvg(svg: string, source: string): readonly IconPath[] {
  if (!svg.includes('viewBox="0 0 256 256"')) {
    throw new Error(`unexpected viewBox in ${source}`);
  }
  const paths: IconPath[] = [];
  for (const match of svg.matchAll(/<path\s+([^>]*?)\s*\/?>/g)) {
    const attrs = match[1]!;
    const d = attrs.match(/\bd="([^"]*)"/)?.[1];
    if (d === undefined || d.length === 0) {
      throw new Error(`path without d attribute in ${source}`);
    }
    const opacityText = attrs.match(/\bopacity="([^"]*)"/)?.[1];
    if (opacityText === undefined) {
      paths.push({ d });
      continue;
    }
    const opacity = Number.parseFloat(opacityText);
    if (Number.isNaN(opacity)) {
      throw new Error(`unparseable opacity "${opacityText}" in ${source}`);
    }
    paths.push({ d, opacity });
  }
  if (paths.length === 0) {
    throw new Error(`no <path> elements in ${source}`);
  }
  return paths;
}

function toTypeScriptLiteral(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function onGrid(art: Art): { scale: number; place: (shape: Shape) => string } {
  const scale = GRID / Math.max(art.width, art.height);
  const x = (GRID - art.width * scale) / 2;
  const y = (GRID - art.height * scale) / 2;
  return {
    scale,
    place: (shape) =>
      serialize(mapPoints(shape.commands, ([px, py]) => [px * scale + x, py * scale + y])),
  };
}

function lineIcon(art: Art, source: string): readonly IconPath[] {
  let strokes: Shape[] = [];
  const fills: Shape[] = [];
  for (const shape of art.shapes) {
    if (shape.fill === LINE_CUT_OUT) {
      strokes = strokes.map((under) => ({
        ...under,
        commands: cutOut(under.commands, shape.commands),
      }));
      if (shape.stroke === LINE_STROKE) {
        strokes.push(shape);
      } else if (shape.stroke !== null) {
        throw new Error(`unexpected stroke ${shape.stroke} on cutout in line icon ${source}`);
      }
      continue;
    }
    if (shape.fill === LINE_STROKE && shape.stroke === null) {
      fills.push(shape);
      continue;
    }
    if (shape.fill !== null) {
      throw new Error(`unexpected fill ${shape.fill} in line icon ${source}`);
    }
    if (shape.stroke !== LINE_STROKE) {
      throw new Error(`unexpected stroke ${shape.stroke} in line icon ${source}`);
    }
    strokes.push(shape);
  }
  const { scale, place } = onGrid(art);
  const out: IconPath[] = [];
  if (strokes.length > 0) {
    const widths = new Set(strokes.map((shape) => shape.strokeWidth));
    if (widths.size !== 1) throw new Error(`mixed stroke widths in line icon ${source}`);
    out.push({
      d: strokes.map(place).join(""),
      fill: "none",
      stroke: "currentColor",
      strokeWidth: Math.round(strokes[0]!.strokeWidth * scale * 100) / 100,
    });
  }
  for (const shape of fills) {
    out.push({
      d: place(shape),
      ...(shape.evenOdd && { fillRule: "evenodd" as const }),
    });
  }
  if (out.length === 0) throw new Error(`no paths in line icon ${source}`);
  return out;
}

function colorIcon(art: Art): readonly IconPath[] {
  const { scale, place } = onGrid(art);
  return art.shapes.map((shape) => ({
    d: place(shape),
    fill: shape.fill === null ? "none" : paintOf(shape.fill, true),
    ...(shape.stroke !== null && {
      stroke: paintOf(shape.stroke, true),
      strokeWidth: Math.round(shape.strokeWidth * scale * 100) / 100,
    }),
    ...(shape.evenOdd && { fillRule: "evenodd" as const }),
    ...(shape.opacity < 1 && { opacity: shape.opacity }),
  }));
}

async function readArt(directory: URL, file: string): Promise<Art> {
  const art = parseArt(await readFile(new URL(file, directory), "utf8"), file);
  if (art.shapes.some((shape) => shape.dash)) throw new Error(`icons cannot be dashed: ${file}`);
  return art;
}

async function formatTypeScript(source: string): Promise<string> {
  const result = await oxfmtFormat("icon.ts", source, { printWidth: 100 });
  if (result.errors.length > 0) {
    throw new Error(
      `oxfmt failed on icon.ts: ${result.errors.map((error) => error.message).join("; ")}`,
    );
  }
  return result.code;
}

async function main(): Promise<void> {
  const subset = JSON.parse(await readFile(subsetUrl, "utf8")) as SubsetFile;
  const names = [...new Set(subset.icons)].sort();
  if (names.length === 0) {
    throw new Error("icon-subset.json lists no icons");
  }
  if (!names.includes(subset.fallback)) {
    throw new Error(`fallback icon "${subset.fallback}" must be listed in the subset`);
  }

  const catalogNames: ReadonlySet<string> = new Set(phosphorCatalog.map((entry) => entry.name));
  for (const name of names) {
    if (!catalogNames.has(name)) {
      throw new Error(`icon "${name}" does not exist in @phosphor-icons/core`);
    }
  }

  await mkdir(iconsDirUrl, { recursive: true });

  const weights: readonly Weight[] = subset.weights ?? WEIGHTS;
  for (const weight of weights) {
    if (!WEIGHTS.includes(weight)) {
      throw new Error(`unknown weight "${weight}" in icon-subset.json`);
    }
  }

  const custom = subset.custom ?? { source: ".", regular: {}, color: {} };
  const artDir = new URL(`${custom.source}/`, packageRoot);
  for (const name of [...Object.keys(custom.regular), ...Object.keys(custom.color)]) {
    if (catalogNames.has(name)) throw new Error(`custom icon "${name}" shadows a Phosphor icon`);
  }
  const allNames = [...names, ...Object.keys(custom.regular)].sort();

  const emitted = new Set<string>();
  const imports: string[] = [];
  const registryEntries: string[] = [];

  async function phosphorPaths(name: string) {
    const paths: Partial<Record<Weight, readonly IconPath[]>> = {};
    for (const weight of weights) {
      let svg: string;
      try {
        svg = await readFile(assetUrl(name, weight), "utf8");
      } catch {
        continue;
      }
      paths[weight] = parseIconSvg(svg, `${name} [${weight}]`);
    }
    if (paths.regular === undefined) {
      throw new Error(`icon "${name}" has no regular weight — cannot generate`);
    }
    return paths;
  }

  for (const name of allNames) {
    const file = custom.regular[name];
    const paths =
      file === undefined
        ? await phosphorPaths(name)
        : { regular: lineIcon(await readArt(artDir, file), file) };

    const identifier = toIdentifier(name);
    const moduleSource = await formatTypeScript(
      `import type { FpIconData } from "../fp-icon.ts";\n\nexport const ${identifier}: FpIconData = ${toTypeScriptLiteral({ name, paths })};\n`,
    );
    await writeFile(new URL(`${name}.ts`, iconsDirUrl), moduleSource);
    emitted.add(`${name}.ts`);
    imports.push(`import { ${identifier} } from "./icons/${name}.ts";`);
    registryEntries.push(`  ${JSON.stringify(name)}: ${identifier},`);
  }

  const registrySource = await formatTypeScript(
    `import type { FpIconData } from "./fp-icon.ts";\n${imports.sort().join("\n")}\n\nexport const iconRegistry: Readonly<Record<string, FpIconData>> = {\n${registryEntries.join("\n")}\n};\n`,
  );
  await writeFile(registryUrl, registrySource);

  const colorIcons = await Promise.all(
    Object.keys(custom.color)
      .sort()
      .map(async (name) => ({
        name,
        paths: { color: colorIcon(await readArt(artDir, custom.color[name]!)) },
      })),
  );
  await mkdir(colorDirUrl, { recursive: true });
  await writeFile(
    new URL("index.ts", colorDirUrl),
    await formatTypeScript(
      `import { FpIcon, type FpIconData } from "../fp-icon.ts";\n\nexport const colorIcons: readonly FpIconData[] = ${toTypeScriptLiteral(colorIcons)};\n\nFpIcon.register(colorIcons);\n`,
    ),
  );

  for (const entry of await readdir(iconsDirUrl)) {
    if (entry.endsWith(".ts") && !emitted.has(entry)) {
      await rm(new URL(entry, iconsDirUrl));
    }
  }

  execFileSync(
    "bunx",
    [
      "oxfmt",
      "packages/iconography/src/icons",
      "packages/iconography/src/registry.ts",
      "packages/iconography/src/color",
    ],
    { cwd: packageRootRoot(), stdio: "inherit" },
  );

  console.log(
    `Generated ${emitted.size} icon modules + registry in packages/iconography/src (subset size ${names.length}, ${allNames.length - names.length} custom line, ${colorIcons.length} colour, fallback "${subset.fallback}").`,
  );

  await writeTokenArt();
  await writeZenonArt();
}

await main();
