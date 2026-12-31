---
name: fluid-plasma
description: Use when shaping, implementing, or reviewing user-facing UI built with the Fluid Plasma design system (Zenon Community) — components in packages/components, styling with --fp-* tokens, or docs-site specimens. Routes to canonical token/component/copy sources instead of re-stating APIs. Skip for non-UI work, backend logic, or repos that do not consume @znn/fp packages.
---

# Fluid Plasma usage

Fluid Plasma is the Zenon Community design system: light-DOM web components
by default (`fp-select` and `fp-tooltip` use open shadow roots) on the Elena
runtime, `--fp-*` tokens, ink surfaces, and a CEM-documented API surface. Visual design lives in `design/fluid-plasma.figcraft`. Everything is
**draft** until the look-and-feel review passes.

## Authority order

1. Canonical sources (they own the truth; this skill only routes):
   - Tokens: emitted CSS in `packages/tokens/fluid-tokens.css` + `packages/css/theme-plasma.css` + `packages/css/surfaces.css`
   - Component APIs: `packages/*/custom-elements.json` (CEM) and docs pages `docs/src/pages/**`
2. This skill's rules (stable IDs, each pointing at a source).
3. Your judgment — only where no rule or source speaks.

Never restate token values or component APIs from memory; read the source.

## Request modes

Resolve the mode before acting:

- **shape** (plan/sketch UI): read `references/tokens.md`, pick components via
  `references/components.md`, then propose structure + token mapping. No code yet.
- **implement** (write UI code): same reading, plus follow the implementation
  contract in `references/components.md` (FpBase conventions, form
  participation, state model) and copy rules in `references/copy.md`.
- **review** (critique UI): verify against the checklist below and cite rule
  IDs in findings. A finding without a rule ID or source is an opinion, not a
  violation.

## Workflow

1. Classify the request mode; if ambiguous, ask one question.
2. Read the reference for the surfaces you will touch — tokens for any
   styling, components for any element usage, copy for any user-facing text.
3. Shape/implement/review using only tokens and APIs that exist in the
   sources. Invented token names or component props are hard failures.
4. Verify (checklist below) before claiming done.

## Verification checklist

- [ ] No raw hex/rgb/oklch outside token files; all color via `var(--fp-*)` (FP-TOKEN-2)
- [ ] Spacing/type/radius values come from `--fp-space-*`/`--fp-fsize-*`/`--fp-radius-*`, never ad-hoc rem/px (FP-TOKEN-3)
- [ ] Surface choices use orbit semantics (`--fp-orbit-*` + `--fp-shadow-*`) or the ink family (`--fp-ink*`), never ad-hoc blur/alpha (FP-TOKEN-4)
- [ ] Text uses text roles; `text-inactive`/`text-placeholder` never for body copy (FP-TOKEN-5)
- [ ] Every interactive element: keyboard path, accessible name, state coverage (hover/focus/disabled/error as applicable) (FP-COMP-2)
- [ ] Form controls participate via ElementInternals, not hidden natives alone (FP-COMP-3)
- [ ] Light/dark both work: no mode-conditional literals in components; `light-dark()`/`[data-mode]` handles it (FP-TOKEN-6)
- [ ] UI copy follows `references/copy.md` (FP-COPY-*)
- [ ] Tests: browser-mode Vitest for behavior, DSD/SSR serialization for render output (FP-COMP-4)

## Rule provenance

Rules carry stable IDs (`FP-<AREA>-<n>`) and point at canonical sources.
New rules require: current-source verification + evidence + human acceptance
(see `coverage-gaps.md` for the promotion loop). Do not invent rule IDs;
propose candidates instead.
