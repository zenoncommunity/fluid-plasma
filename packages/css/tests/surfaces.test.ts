import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path: string): Promise<string> => readFile(new URL(path, import.meta.url), "utf8");

const css = await read("../surfaces.css");
const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
const flat = bare.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")");
const packageJson = JSON.parse(await read("../package.json"));

function declaration(name: string): string {
  const match = flat.match(new RegExp(`${name}: ([^;]+);`));
  assert.ok(match, `${name} is not declared`);
  return match[1];
}

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = flat.match(new RegExp(`(?:^|[{}] )${escaped} \\{([^}]*)\\}`));
  assert.ok(match, `rule missing: ${selector}`);
  return match[1].trim();
}

test("surfaces: exported from the package manifest", () => {
  assert.equal(packageJson.exports["./surfaces.css"], "./surfaces.css");
});

test("surfaces: imported after layout and before fonts in both aggregates", async () => {
  for (const [path, prefix] of [
    ["../plasma.css", "./"],
    ["../../components/src/styles/plasma.css", "@znn/fp-css/"],
  ]) {
    const imports = [...(await read(path)).matchAll(/@import "([^"]+)"/g)].map((m) => m[1]);
    const at = imports.indexOf(`${prefix}surfaces.css`);
    assert.equal(at, imports.indexOf(`${prefix}layout.css`) + 1, path);
    assert.ok(at < imports.indexOf("@znn/fp-fonts/fonts.css"), path);
  }
});

test("surfaces: shipped by the registry styles item", async () => {
  assert.equal(await read("../../../registry/files/styles/surfaces.css"), css);
  assert.match(
    await read("../../../registry/files/styles/plasma.css"),
    /@import "\.\/surfaces\.css"/,
  );
});

test("surfaces: no raw colour literals", () => {
  assert.deepEqual(
    bare.match(/#[0-9a-fA-F]{3,8}(?![a-z0-9])|\b(?:rgba?|hsla?|oklch|oklab|lch|lab|hwb|color)\(/g),
    null,
  );
  assert.doesNotMatch(bare, /\b(?:white|black)\b/);
});

test("surfaces: the top light is a curved 1.5px inset of the ink rim at 85%", () => {
  assert.equal(
    declaration("--fp-top-light"),
    "inset 0 1.5px 0 0 color-mix(in srgb, var(--fp-ink-rim) 85%, transparent)",
  );
  assert.match(rule(".fp-ink-surface"), /box-shadow: var\(--fp-top-light\);/);
  assert.match(rule(".fp-ink-surface"), /background: var\(--fp-ink\);/);
  assert.match(rule(".fp-ink-surface"), /color: var\(--fp-ink-text-strong\);/);
  assert.match(rule(".fp-ink-surface--raised"), /var\(--fp-ink-raised\)/);
  assert.match(rule(".fp-ink-surface--interactive:hover"), /var\(--fp-ink-hover\)/);
});

test("surfaces: nested menu geometry is 22, 6 and 16", () => {
  assert.equal(declaration("--fp-menu-radius"), "22px");
  assert.equal(declaration("--fp-menu-inset"), "6px");
  assert.equal(declaration("--fp-menu-row-radius"), "16px");
  assert.match(rule(".fp-menu-surface"), /padding: var\(--fp-menu-inset\);/);
  for (const selector of [".fp-menu-surface", ".fp-menu-row"]) {
    assert.match(rule(selector), /corner-shape: var\(--fp-corner-shape\);/);
  }
});

test("surfaces: squircle classes pair each radius with the corner shape", () => {
  for (const size of ["s", "m", "l", "xl"]) {
    assert.equal(
      rule(`.fp-squircle-${size}`),
      `border-radius: var(--fp-radius-${size}); corner-shape: var(--fp-corner-shape);`,
    );
  }
});

test("surfaces: focus and error halos stack a 1.5px edge on a 4px band", () => {
  const edge = "0 0 0 var(--fp-focus-ring-width, 1.5px)";
  const band = "0 0 0 calc(var(--fp-focus-ring-width, 1.5px) + var(--fp-focus-halo-width, 4px))";
  const expected: [token: string, edgeColour: string, bandColour: string][] = [
    ["--fp-halo-ink-focus", "var(--fp-focus-edge)", "var(--fp-accent-brand)"],
    ["--fp-halo-ink-focus-inset", "var(--fp-focus-edge)", "var(--fp-accent-brand)"],
    ["--fp-halo-page-focus", "var(--fp-focus-ring)", "var(--fp-focus-ring)"],
    ["--fp-halo-ink-error", "var(--fp-error-edge)", "var(--fp-ink-error)"],
    ["--fp-halo-page-error", "var(--fp-status-error)", "var(--fp-status-error)"],
  ];
  for (const [token, edgeColour, bandColour] of expected) {
    const value = declaration(token);
    const inset = token.endsWith("-inset") ? "inset " : "";
    assert.ok(value.startsWith(`${inset}${edge}`), `${token}: edge`);
    assert.ok(value.includes(`${inset}${band}`), `${token}: band`);
    assert.ok(value.includes(edgeColour), `${token}: edge colour`);
    assert.ok(
      value.includes(`${bandColour} calc(var(--fp-focus-halo-opacity, 0.35) * 100%)`),
      `${token}: band colour`,
    );
  }
});

test("surfaces: rings keep a transparent outline, keep the top light and respect reduced motion", () => {
  assert.equal(flat.match(/outline: 2px solid transparent;/g)?.length, 2);
  for (const [selector, halo] of [
    [".fp-ink-surface.fp-focus-ring--ink:focus-visible", "--fp-halo-ink-focus"],
    [".fp-ink-surface.fp-focus-ring:focus-visible", "--fp-halo-page-focus"],
  ]) {
    assert.equal(rule(selector), `box-shadow: var(--fp-top-light), var(${halo});`);
  }
  assert.match(
    flat,
    /\.fp-ink-surface\.fp-error-ring--ink:focus-visible \{ box-shadow: var\(--fp-top-light\), var\(--fp-halo-ink-error\);/,
  );
  assert.match(flat, /transition: box-shadow var\(--fp-motion-base\)/);
  assert.match(flat, /@media \(prefers-reduced-motion: reduce\) \{[^}]*\{ transition: none; \}/);
});
