import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../layout.css", import.meta.url), "utf8");

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "");
}

function stripCustomProperties(source: string): string {
  let previous = source;
  let current = source.replace(/var\([^()]*\)/g, "");
  while (current !== previous) {
    previous = current;
    current = current.replace(/var\([^()]*\)/g, "");
  }
  return current;
}

test("layout primitives: all seven ship (plus split/frame variants)", () => {
  for (const primitive of [
    "fp-stack",
    "fp-inline",
    "fp-cluster",
    "fp-split",
    "fp-sidebar",
    "fp-center",
    "fp-grid",
    "fp-container",
    "fp-frame",
  ]) {
    assert.match(
      css,
      new RegExp(`\\[class\\*="${primitive}"|\\.${primitive}\\b`),
      `${primitive} missing`,
    );
  }
});

test("token discipline: raw values outside var() are only the documented guards", () => {
  const outsideVars = stripCustomProperties(stripComments(css));
  const offenders = outsideVars.match(
    /-?[0-9]*\.?[0-9]+(?:px|rem|em|ch|ex|lh|%|vw|vh|vmin|vmax)(?![a-z])|#[0-9a-fA-F]{3,8}(?![a-z0-9])/g,
  );
  assert.deepEqual(
    offenders === null ? [] : offenders.sort(),
    ["100%", "100%", "100%", "100%", "100%", "100%", "48ch"],
    "unexpected raw literals outside var()",
  );
});

test("token discipline: documented var() fallbacks are the only raw fallback values", () => {
  const fallbacks = [...css.matchAll(/var\(--fp-[a-z-]+,\s*((?:[^()]|\([^()]*\))+)\)/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(
    [...new Set(fallbacks)].sort(),
    ["20ch", "50%", "65ch", "90rem", "auto", "var(--fp-space-3xl)", "var(--fp-space-s-m)"].sort(),
  );
});

test("token discipline: every gap declaration consumes --fp-space-*", () => {
  const gaps = [...css.matchAll(/^\s*gap:\s*(.+);$/gm)].map((m) => m[1]);
  assert.ok(gaps.length > 0, "no gap declarations found");
  for (const value of gaps) {
    assert.match(value, /^var\(--fp-space-[a-z0-9-]+\)$/, `gap "${value}" not a space token`);
  }
});

test("grid: twelve minmax(0, 1fr) tracks with integer spans 1-12", () => {
  assert.match(css, /grid-template-columns:\s*repeat\(12,\s*minmax\(0,\s*1fr\)\)/);
  for (let span = 1; span <= 12; span += 1) {
    assert.match(css, new RegExp(`\\.fp-col-${span}\\s*\\{[\\s\\S]*?grid-column:\\s*span ${span}`));
  }
  assert.match(css, /\.fp-grid__full\s*\{[^}]*grid-column:\s*1 \/ -1/);
  assert.match(css, /\.fp-grid--auto\s*\{[\s\S]*?repeat\(auto-fit,/);
});

test("grid: narrow containers fold to a single column via container query", () => {
  const gridBlock = css.match(/\[class\*="fp-grid"\]\s*\{([^}]*)\}/);
  assert.ok(gridBlock, "fp-grid block missing");
  assert.match(
    gridBlock[1],
    /container-type:\s*inline-size/,
    "grid must be its own size container",
  );

  const fold = css.match(/@container\s*\(([^)]*)\)\s*\{([\s\S]*?)\n\s*\}/);
  assert.ok(fold, "no @container fold rule");
  assert.match(
    fold[1],
    /^width\s*<\s*\d+ch$/,
    "fold threshold must be content-relative (ch), not px",
  );
  for (let span = 1; span <= 11; span += 1) {
    assert.match(
      fold[2],
      new RegExp(`\\.fp-col-${span}\\b`),
      `fp-col-${span} missing from the fold`,
    );
  }
  assert.match(fold[2], /grid-column:\s*span 12/);
  assert.doesNotMatch(fold[2], /fp-grid__full/, "full-width span needs no fold");
});

test("grid: no viewport breakpoints anywhere (container-relative only)", () => {
  assert.doesNotMatch(css, /@media/, "layout primitives must not use viewport media queries");
  assert.doesNotMatch(stripCustomProperties(stripComments(css)), /\dpx(?![a-z])/, "no px literals");
});

test("container: Utopia fluid clamp gutter plus cap", () => {
  assert.match(
    css,
    /--fp-container-gutter,\s*var\(--fp-space-s-m\)/,
    "container gutter must fall back to the s→m one-up clamp",
  );
  assert.match(css, /inline-size:\s*min\([\s\S]*?--fp-container-max/);
  assert.match(css, /\.fp-container\s*\{[\s\S]*?margin-inline:\s*auto/);
});

test("sidebar: intrinsic switch via flex-grow 999 and min-inline-size", () => {
  assert.match(css, /flex-grow:\s*999/);
  assert.match(
    css,
    /min-inline-size:\s*min\(var\(--fp-sidebar-content-min,\s*50%\),\s*100%\)/,
    "sidebar content minimum must cap at the line width (overflow guard)",
  );
  assert.match(css, /--fp-sidebar-size:\s*initial/);
});

test("frame: cropped media with ratio variants", () => {
  assert.match(css, /\.fp-frame--landscape\s*\{[\s\S]*?aspect-ratio:\s*16 \/ 9/);
  assert.match(css, /\.fp-frame--portrait\s*\{[\s\S]*?aspect-ratio:\s*9 \/ 16/);
  assert.match(css, /\[class\*="fp-frame"\]\s*>\s*img[\s\S]*?object-fit:\s*cover/);
});

test("cascade convention: margin reset via :is(), default gap via :where()", () => {
  assert.match(css, /:is\(\s*\[class\*="fp-stack"\]/);
  assert.match(css, /:where\(\s*\[class\*="fp-stack"\]/);
  assert.match(css, /@layer fp\.utilities/);
});
