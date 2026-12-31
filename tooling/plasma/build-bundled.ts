import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(scriptDir, "../..");
const registryDir = join(root, "registry");
const outPath = join(scriptDir, "bundled-files.ts");

function walk(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const absolute = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walk(absolute));
    else if (entry.isFile()) found.push(absolute);
  }
  return found;
}

const files = walk(registryDir)
  .map((absolute) => relative(registryDir, absolute).split(sep).join("/"))
  .sort();
const registryJson = JSON.parse(readFileSync(join(registryDir, "registry.json"), "utf8")) as {
  version: string;
};
const entries = files.map((path) => [path, readFileSync(join(registryDir, path), "utf8")] as const);
const hash = createHash("sha256").update(JSON.stringify(entries)).digest("hex");
const lines = [
  `export const BUNDLED_REGISTRY_VERSION = ${JSON.stringify(registryJson.version)};`,
  `export const BUNDLED_HASH = ${JSON.stringify(hash)};`,
  "export const BUNDLED_FILES: Record<string, string> = {",
];
for (const [path, content] of entries) {
  lines.push(`  ${JSON.stringify(path)}: ${JSON.stringify(content)},`);
}
lines.push("};", "");
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${lines.join("\n")}\n`);
process.stdout.write(
  `bundled: ${files.length} files from ${relative(root, registryDir)} -> ${relative(root, outPath)}\n`,
);
