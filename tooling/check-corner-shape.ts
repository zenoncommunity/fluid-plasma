import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const roots = ["packages/components/src", "packages/css", "docs/src"];
const extensions = new Set([".css", ".astro", ".ts", ".html"]);
const skipped = new Set(["node_modules", "dist", ".astro", "tests"]);
const skippedFiles = new Set(["theme-plasma.css"]);
const surfaceRadius = /border-radius:\s*var\(--fp-radius-(?:s|m|l|xl)\)/;

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skipped.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* walk(path);
    } else if (
      extensions.has(entry.name.slice(entry.name.lastIndexOf("."))) &&
      !skippedFiles.has(entry.name)
    ) {
      yield path;
    }
  }
}

const failures: string[] = [];
for (const base of roots) {
  for (const file of walk(join(root, base))) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, index) => {
      if (!surfaceRadius.test(line)) return;
      const window = `${line}\n${lines[index + 1] ?? ""}`;
      if (!window.includes("corner-shape")) {
        failures.push(`${relative(root, file)}:${index + 1}`);
      }
    });
  }
}

if (failures.length > 0) {
  console.error(
    "border-radius with --fp-radius-s|m|l|xl needs corner-shape: var(--fp-corner-shape):",
  );
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}
console.log("corner-shape: every s, m, l and xl radius declares a corner shape");
