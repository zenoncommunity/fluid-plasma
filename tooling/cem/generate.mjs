import { create, ts } from "@custom-elements-manifest/analyzer";
import { cemInheritancePlugin } from "@wc-toolkit/cem-inheritance";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { cemConfigs } from "./config.mjs";
import { fpDefinePlugin } from "./plugins/fp-define.mjs";
import { fpHeritagePlugin } from "./plugins/fp-heritage.mjs";
import { fpStaticsPlugin, readStaticList, STATIC_SOURCES } from "./plugins/fp-statics.mjs";

const pluginRegistry = {
  "fp-heritage": () => fpHeritagePlugin(),
  "fp-define": () => fpDefinePlugin(),
  "fp-statics": () => fpStaticsPlugin(),
  "cem-inheritance": () => cemInheritancePlugin(),
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const target = process.argv[2];
const config = target ? cemConfigs[target] : undefined;
if (!config) {
  console.error(`usage: node tooling/cem/generate.mjs <${Object.keys(cemConfigs).join("|")}>`);
  process.exit(1);
}

const packageDir = resolve(root, target);
const srcDir = join(packageDir, config.srcDir);

const modulePaths = collectSourceModules(srcDir, config.excludeDirs ?? [])
  .map((abs) => join(config.srcDir, relative(srcDir, abs)))
  .sort();

const modules = modulePaths.map((path) =>
  ts.createSourceFile(
    path,
    readFileSync(join(packageDir, path), "utf8"),
    ts.ScriptTarget.ES2015,
    true,
  ),
);

const manifest = create({
  modules,
  plugins: config.plugins.map((name) => {
    const factory = pluginRegistry[name];
    if (!factory) throw new Error(`unknown CEM plugin: ${name}`);
    return factory();
  }),
  context: { dev: false },
});

const { problems, elementCount, fullApiCount } = validate(manifest, config);

const outfile = join(packageDir, config.outfile);
mkdirSync(dirname(outfile), { recursive: true });
writeFileSync(outfile, JSON.stringify(manifest, null, 2) + "\n");

console.log(`wrote ${relative(root, outfile)} — schemaVersion ${manifest.schemaVersion}`);
for (const mod of manifest.modules ?? []) {
  for (const decl of mod.declarations ?? []) {
    if (decl.kind !== "class" || !decl.tagName) continue;
    const attrs = (decl.attributes ?? []).map((a) => a.name).join(", ") || "—";
    const events = (decl.events ?? []).map((e) => e.name).join(", ") || "—";
    const slots = (decl.slots ?? []).map((s) => s.name || "(default)").join(", ") || "—";
    console.log(`  ${decl.tagName}  attrs: ${attrs}  events: ${events}  slots: ${slots}`);
  }
}
console.log(`elements: ${elementCount}, with full ${fullApiLabel(config)} API: ${fullApiCount}`);

if (problems.length > 0) {
  console.error(`CEM validation failed (${problems.length}):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log("OK — manifest valid");

function collectSourceModules(dir, excludeDirs) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((abs) => {
      const segments = relative(dir, abs).split(sep);
      return !excludeDirs.some((dirName) => segments.includes(dirName));
    });
}

function fullApiLabel(pkgConfig) {
  return (pkgConfig.fullApi ?? ["attributes", "events", "slots"]).join("+");
}

function validate(manifest, pkgConfig) {
  const problems = [];
  const fullApi = pkgConfig.fullApi ?? ["attributes", "events", "slots"];
  if (manifest.schemaVersion !== "1.0.0") {
    problems.push(`schemaVersion ${manifest.schemaVersion} !== 1.0.0`);
  }
  let elementCount = 0;
  let fullApiCount = 0;
  for (const mod of manifest.modules ?? []) {
    for (const decl of mod.declarations ?? []) {
      if (decl.kind !== "class" || !decl.customElement) continue;
      const declaresTag = decl.members?.some((m) => m.static && m.name === "tagName");
      if (!decl.tagName) {
        if (declaresTag) {
          problems.push(
            `${mod.path}#${decl.name}: declares static tagName but manifest tag missing`,
          );
        }
        continue;
      }
      elementCount++;
      for (const { field, target, mapName } of STATIC_SOURCES) {
        const expected = readStaticList(decl, field).map(mapName);
        const present = (decl[target] ?? []).map((entry) => entry.name);
        for (const name of expected) {
          if (!present.includes(name)) {
            problems.push(
              `${decl.tagName}: static ${field} entry ${JSON.stringify(name)} missing from ${target}`,
            );
          }
        }
      }
      if (fullApi.every((surface) => (decl[surface] ?? []).length > 0)) fullApiCount++;
    }
  }
  if (elementCount === 0) problems.push("no custom elements found in manifest");
  if (fullApiCount === 0) {
    problems.push(
      `no element exposes ${fullApi.join(" + ")} — docs API tables need ${fullApiLabel(pkgConfig)}`,
    );
  }
  return { problems, elementCount, fullApiCount };
}
