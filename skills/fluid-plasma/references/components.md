# Components reference (FP-COMP-*)

Sources of truth: `packages/components/custom-elements.json` +
`packages/iconography/custom-elements.json` (CEM — attributes, properties,
events, slots), docs pages under `docs/src/pages/components/<element>`
(usage + live demos). Read CEM/docs before using any element; never guess
props.

## Inventory (route by job)

| Job | Element(s) |
| --- | --- |
| Trigger/action | `fp-button`, `fp-icon-button` |
| Text | `fp-text`, `fp-label`, `fp-prose` |
| Surfaces | `fp-surface`, `fp-card` |
| Status/identity | `fp-badge`, `fp-avatar`, `fp-spinner` |
| Text entry | `fp-input`, `fp-textarea`, `fp-search-box`, `fp-field`, `fp-input-group` |
| Selection | `fp-checkbox`, `fp-radio`/`fp-radio-group`, `fp-switch`, `fp-select` (+ `fp-option`) |
| Overlay hints | `fp-tooltip` |
| Icons | `fp-icon` (Phosphor subset; `name/weight/size/mirror/label`) |

## Implementation contract (new components)

- Extend `FpBase` (`packages/components/src/runtime/fp-base.ts`); declare
  `static tagName/props/events/slots`; components render in light DOM by
  default (`fp-select` and `fp-tooltip` use open shadow roots — for shadow
  hosts, check `event.composedPath()` and `shadowRoot.activeElement` instead
  of `document.activeElement`).
- Form controls: participate via ElementInternals
  (`runtime/internals.ts`, `runtime/form-control.ts`). A visible native
  control alone is not form participation. (FP-COMP-3)
- States: reflect `data-state` on the host AND register custom states via
  `:state(...)` (`toggleCustomState`) so CSS can target both. Cover
  default/hover/focus/disabled/readonly/error/filled as applicable.
- Tokens: bind `var(--fp-*, fallback)`; no raw color literals in component
  CSS (a lint rule + the token-binding test enforce this).
- Every color/spacing value that must flip with mode comes from tokens —
  never `[data-mode]` branches in component CSS.

## Runtime gotchas (learned the hard way — FP-COMP-5)

- Elena's render **morph strips any attribute not present in the rendered
  template**. Imperatively-added attributes (e.g. `popover`, inline
  positioning styles) vanish on re-render. Render them in the template;
  re-assert in `updated()` only as belt-and-braces. (Cause of the
  Space-closes-popover bug: morph removed `popover` → panel `display:none`
  → focused option blurred → popover light-dismissed.)
- Elena captures `this.textContent` for the `text` prop; injected
  `<style>`/`<script>` children would leak into it. `FpBase` seeds
  light-DOM text excluding style/script — keep that behavior when touching
  `fp-base.ts`.
- Elena attr interpolations patch in place, but conditional in-tag attribute
  fragments mangle — manage such attributes imperatively and re-assert.
- Render-contract tests pin these behaviors (`tests/render-contract.test.ts`);
  run the component browser suite before claiming done. (FP-COMP-4)

## Documentation contract

Every component ships with a docs page under `docs/src/pages/components/`
built on `ComponentPage.astro`, with `Demo.astro` specimens and
`Guidance.astro` do's and don'ts. API tables come from the CEM; a tag missing
from the manifest fails the docs build. Extend the JSDoc surfaces, not the
page, when adding API.
