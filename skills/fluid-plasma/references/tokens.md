# Tokens reference (FP-TOKEN-*)

Sources of truth: `packages/tokens/fluid-tokens.css` (fluid scale emission),
`packages/css/theme-plasma.css` (semantic emission),
`packages/css/surfaces.css` (ink bodies, top light, nested radius, halos). Read the emitted CSS for current values; this file only
explains how to choose.

## Tier discipline (FP-TOKEN-1)

- **Tier 1 primitives** — `--fp-silica-{1..12}`, `--fp-fsize-*`, `--fp-space-*`,
  `--fp-weight-*`, `--fp-radius-*`, `--fp-motion-*`. Use only for scale
  arithmetic and inside token-file definitions. Never in component/product CSS.
- **Tier 2 semantic** — `--fp-orbit-*`, `--fp-text-*`, `--fp-status-*`,
  `--fp-accent*`, `--fp-border-*` (subtle/default/strong), `--fp-ink*`. This is the default layer
  for component styling: pick by **meaning** (what it is), not by value.
- **Tier 3 component** — `--fp-<component>-*` overrides a component exposes
  (e.g. `--fp-select-width`, `--fp-input-group-gap`). Prefer these over
  restyling a component's internals.

## Surfaces: orbit, not z-index hacks (FP-TOKEN-4)

- `--fp-orbit-0` page bed · `--fp-orbit--1` wells/insets · `--fp-orbit-1`
  content · `--fp-orbit-2` raised · `--fp-orbit-3` overlay.
- Elevation is fused: pair orbit with `--fp-shadow-{0..3}` of the same number.
- Dark component bodies use the ink family (`--fp-ink*`), which holds the
  same values in both modes. An ink body has no border; `--fp-top-light` marks
  its upper edge.

## Scale usage (FP-TOKEN-3)

- Type: `--fp-fsize--2 … --fp-fsize-5` from the locked Utopia scale. Control
  heights derive from `--fp-fsize-0` (40/48). Leading/tracking per role are
  element recipes, not tokens.
- Space: `--fp-space-{3xs,2xs,xs,s,m,l,xl,2xl}` (positive 1.5/2/3/4/6 base
  steps; negatives are the `xs`-and-below half-steps) plus one-up pairs. If a
  gap "doesn't look right", the answer is an adjacent scale step, not a custom
  value.
- Radius: `none|s|m|l|xl|pill` — `s` for controls, `m` for containers, `l`
  for large surfaces, `xl` for cards and screen panels. Radius/
  shadow/motion tokens currently carry `/* DRAFT */` labels in
  `theme-plasma.css`; usable, but expect the review to adjust values.

## Text and status (FP-TOKEN-5)

- Text roles: `default`, `strong`, `muted`, `inactive`, `placeholder`,
  `inverse`. `inactive`/`placeholder` are UI-grade (3:1) — never body copy.
- Status: `info|success|warning|error`, each with fg / tinted-bg / on-tint
  variants (`--fp-status-<name>*`). Use the triple, not bare hues.
- Fonts: Giphurs for all text roles; CodexMono for code/technical values
  (`fp-text code` / `fp-prose` handle mapping).

## Mode contract (FP-TOKEN-6)

Light/dark is `data-mode` + `light-dark()` — components must not branch on
mode with literal colors. Band A/B beds swap via `data-bed` (docs specimen
concern, not component concern). `[data-theme]` is the scoped escape hatch.

## Binding convention (FP-TOKEN-2)

Component CSS binds `var(--fp-<token>, <fallback>)`. The fallback exists for
consumers that load component CSS without the token files; it is a safety
net, not a second source of truth. New hex outside `tooling/tokens/**` +
emitted token CSS is a review-blocking violation (lint-enforced).
