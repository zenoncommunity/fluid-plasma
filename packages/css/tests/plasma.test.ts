import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cssUrl = new URL("../plasma.css", import.meta.url);
const css = await readFile(cssUrl, "utf8");
const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const reference = await readFile(
  new URL("../../components/src/styles/plasma.css", import.meta.url),
  "utf8",
);

function importsOf(source: string): { specifier: string; layer: string }[] {
  return [...source.matchAll(/@import\s+"([^"]+)"(\s+layer\([^)]*\))?\s*;/g)].map((m) => ({
    specifier: m[1],
    layer: (m[2] ?? "").replace(/\s+/g, " ").trim(),
  }));
}

function normalizeOwn(specifier: string): string {
  return specifier.replace(/^@znn\/fp-css\//, "./");
}

function resolveImport(specifier: string): URL {
  if (specifier.startsWith(".")) return new URL(specifier, cssUrl);
  const [scope, name, ...rest] = specifier.split("/");
  const packageName = `${scope}/${name}`;
  const subpath = `./${rest.join("/")}`;
  const packageDir =
    packageName === "@znn/fp-tokens"
      ? "../tokens/"
      : packageName === "@znn/fp-fonts"
        ? "../fonts/"
        : null;
  assert.ok(packageDir, `unexpected package import: ${specifier}`);
  return new URL(`${packageDir}${subpath.slice(2)}`, cssUrl);
}

test("plasma: layer declaration matches the components aggregate", () => {
  const declaration = "@layer fp.reset, fp.tokens, fp.base, fp.components, fp.utilities;";
  assert.ok(css.includes(declaration), "layer declaration missing");
  assert.ok(reference.includes(declaration), "reference layer declaration missing");
});

test("plasma: import set is equivalent to the components aggregate (own files local)", () => {
  const actual = importsOf(css).map((entry) => ({
    specifier: normalizeOwn(entry.specifier),
    layer: entry.layer,
  }));
  const expected = importsOf(reference)
    .filter((entry) => entry.specifier !== "./components.css")
    .map((entry) => ({
      specifier: normalizeOwn(entry.specifier),
      layer: entry.layer,
    }));
  assert.deepEqual(actual, expected);
  assert.deepEqual(
    importsOf(reference).find((entry) => entry.specifier === "./components.css"),
    { specifier: "./components.css", layer: "layer(fp.components)" },
  );
});

test("plasma: exports map exposes the aggregate", () => {
  assert.equal(packageJson.exports["./plasma.css"], "./plasma.css");
});

test("plasma: every @import resolves to an existing file", async () => {
  const entries = importsOf(css);
  assert.ok(entries.length > 0, "no @import entries found");
  for (const { specifier } of entries) {
    const target = resolveImport(specifier);
    await readFile(target, "utf8");
  }
});

test("plasma: package imports resolve through declared deps and their exports maps", async () => {
  for (const { specifier } of importsOf(css)) {
    if (specifier.startsWith(".")) continue;
    const [scope, name, ...rest] = specifier.split("/");
    const packageName = `${scope}/${name}`;
    const subpath = `./${rest.join("/")}`;
    assert.ok(packageJson.dependencies?.[packageName], `${packageName} missing from dependencies`);
    const packageDir = packageName === "@znn/fp-tokens" ? "../tokens/" : "../fonts/";
    const depPackageJson = JSON.parse(
      await readFile(new URL(`${packageDir}package.json`, cssUrl), "utf8"),
    );
    assert.equal(
      depPackageJson.exports[subpath],
      subpath,
      `${packageName} exports map lacks ${subpath}`,
    );
  }
});
