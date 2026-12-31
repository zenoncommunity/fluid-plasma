import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  assertThemePlasmaInvariants,
  composite,
  contrastRatio,
  parseColor,
  renderThemePlasmaCss,
} from "../../../tooling/tokens/theme-plasma.ts";

const css = await readFile(new URL("../theme-plasma.css", import.meta.url), "utf8");

test("theme-plasma: committed file matches the generator (no drift)", () => {
  assert.equal(css, renderThemePlasmaCss(), "run `npm run tokens` and commit the result");
});

test("theme-plasma: invariants hold (locked pairs, AA contrast, rendered structure)", () => {
  assertThemePlasmaInvariants();
});

test("theme-plasma: the page bed is exact", () => {
  assert.match(css, /--fp-orbit-0: light-dark\(#fbfbfb, #030303\);/);
});

test("theme-plasma: mode contract — data-mode flips color-scheme, colors ride light-dark()", () => {
  assert.match(css, /^:root \{\n {2}color-scheme: light dark;\n\}$/m);
  assert.match(css, /^\[data-mode="light"\] \{\n {2}color-scheme: light;\n\}$/m);
  assert.match(css, /^\[data-mode="dark"\] \{\n {2}color-scheme: dark;\n/m);
  const themed = [...css.matchAll(/: light-dark\(/g)].length;
  assert.equal(themed, 53, "48 main-block themed tokens + 5 Band B overrides");
});

test("theme-plasma: semantic groups present (orbit/silica/status/border/accent + text)", () => {
  for (const name of [
    "--fp-orbit--1",
    "--fp-orbit-0",
    "--fp-orbit-3",
    "--fp-silica-1",
    "--fp-silica-12",
    "--fp-text-default",
    "--fp-text-inverse",
    "--fp-border-subtle",
    "--fp-border-strong",
    "--fp-accent",
    "--fp-accent-brand",
    "--fp-focus-ring",
    "--fp-status-info",
    "--fp-status-success",
    "--fp-status-warning",
    "--fp-status-error",
    "--fp-status-error-on-tint",
    "--fp-zen-1",
    "--fp-zen-12",
    "--fp-quasar-12",
    "--fp-plasma-12",
    "--fp-accent-secondary-tint",
    "--fp-accent-tertiary-tint",
    "--fp-ink",
    "--fp-ink-info",
    "--fp-white",
    "--fp-focus-edge",
    "--fp-error-edge",
    "--fp-button-disabled",
    "--fp-radius-xl",
  ]) {
    assert.ok(css.includes(`${name}:`), `${name} missing`);
  }
});

test("theme-plasma: every radius/shadow/motion declaration carries a DRAFT label", () => {
  const draftable = css.match(/^[ \t]*--fp-(?:radius|shadow|motion)-[a-z0-9-]+:[^;]*;.*$/gm) ?? [];
  assert.ok(draftable.length >= 22, `only ${draftable.length} draftable declarations found`);
  for (const line of draftable) {
    assert.match(line, /\/\* DRAFT \*\/$/, `${line.trim()} lacks a DRAFT label`);
  }
});

test("theme-plasma: Band B swap hook exposes the alternate beds + documented remaps", () => {
  const start = css.indexOf('[data-bed="b"] {');
  const block = css.slice(start, css.indexOf("\n}", start));
  assert.match(block, /--fp-orbit-0: light-dark\(#d4d4d4, #262626\);/);
  assert.match(block, /--fp-text-muted: light-dark\(#262626, #a1a1a1\);/);
  assert.match(block, /--fp-text-inactive: light-dark\(#525252, #8a8a8a\);/);
  assert.match(block, /--fp-text-placeholder: light-dark\(#525252, #8a8a8a\);/);
  assert.match(block, /--fp-accent: light-dark\(#134600, #73eb48\);/);
});

test("theme-plasma: [data-theme] escape hatch — defaults at zero specificity", () => {
  assert.match(css, /:where\(:root\) \{/);
  assert.doesNotMatch(css, /(?<!where\():root \{\n {2}--fp-/);
});

test("theme-plasma: shadows switch per data-mode cascade lanes, not light-dark()", () => {
  for (const decl of [
    "--fp-shadow-1: 0 1px 2px #00000066;",
    "--fp-shadow-2: 0 4px 12px -2px #00000080;",
    "--fp-shadow-3: 0 16px 40px -8px #000000b3;",
  ]) {
    const forced = css.slice(css.indexOf('[data-mode="dark"] {'));
    const osDark = css.slice(css.indexOf("@media (prefers-color-scheme: dark) {"));
    assert.ok(forced.includes(decl), `${decl} missing from [data-mode="dark"]`);
    assert.ok(osDark.includes(decl), `${decl} missing from the OS-dark lane`);
  }
  assert.doesNotMatch(css, /--fp-shadow-[123]: light-dark\(/);
});

test("theme-plasma: reduced motion collapses durations to 1ms", () => {
  const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {"));
  for (const name of ["--fp-motion-fast", "--fp-motion-base", "--fp-motion-slow"]) {
    assert.match(reduced, new RegExp(`${name}: 1ms;`));
  }
});

test("theme-plasma: contrast math composites alpha over the background", () => {
  const mixed = composite(parseColor("rgb(255 255 255 / 0.5)"), parseColor("#000000"));
  assert.deepEqual(mixed, { channels: [0.5, 0.5, 0.5], alpha: 1 });
  assert.equal(contrastRatio("#ffffff", "#000000").toFixed(2), "21.00");
  assert.equal(contrastRatio("#ffffff", "#000000", 0).toFixed(2), "1.00");
  assert.equal(
    contrastRatio("rgb(115 235 72 / 0.65)", "#0d0d0d"),
    contrastRatio("#73eb48", "#0d0d0d", 0.65),
  );
  assert.throws(() => composite(parseColor("#000000"), parseColor("rgb(0 0 0 / 0.5)")), /opaque/);
});
