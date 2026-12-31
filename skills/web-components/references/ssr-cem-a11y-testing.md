---
last_verified: 2026-08-15
---

# SSR, CEM, accessibility, and testing

## Open-root DSD and hydration

A server can serialize:

```html
<status-card>
  <template shadowrootmode="open">
    <style>
    :host {
      display: block;
    }
    </style>
    <slot></slot>
  </template>
  <span>Ready</span>
</status-card>
```

[MDN `<template>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/template) documents that the parser creates a shadow root for `shadowrootmode="open"`; [MDN `attachShadow()`](https://developer.mozilla.org/en-US/docs/Web/API/Element/attachShadow) documents reusing a compatible declarative root during client setup — `last_verified: 2026-08-15`. Hydration must match the root mode, preserve server content, and attach listeners without duplicating nodes. The [WHATWG HTML scripting section](https://html.spec.whatwg.org/multipage/scripting.html) is the normative cross-check — `last_verified: 2026-08-15`.

If the browser cannot parse DSD, retain the light-DOM/static fallback and feature-detect before enhancing; the parser and root behavior are documented by [MDN `<template>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/template) — `last_verified: 2026-08-15`. DSD is not a reason to make a component's meaningful content JavaScript-only.

## Custom Elements Manifest

[Custom Elements Manifest](https://custom-elements-manifest.open-wc.org/) is a file format for describing custom elements so tooling can consume their public API — `last_verified: 2026-08-15`. The [analyzer getting-started guide](https://custom-elements-manifest.open-wc.org/analyzer/getting-started/) documents JSDoc for properties/attributes, events, slots, CSS parts, CSS properties, CSS states, and tags — `last_verified: 2026-08-15`.

Author CEM from the source contract:

```js
/** @tag status-card */
/** @slot title - Heading content. */
/** @event status-change - Emitted when status changes. */
class StatusCard extends HTMLElement {}
```

Validate generated metadata against the repository's CEM pipeline. Do not use CEM as runtime typing; the [Custom Elements Manifest documentation](https://custom-elements-manifest.open-wc.org/) describes it as a format for tooling metadata — `last_verified: 2026-08-15`.

## Accessibility

Start with native HTML semantics. For a custom composite, use the matching [WAI-ARIA APG pattern](https://www.w3.org/WAI/ARIA/apg/patterns/) and its [keyboard-interface guidance](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/) — `last_verified: 2026-08-15`. APG explains that ARIA does not supply keyboard behavior automatically; the component author must implement focus and key handling — `last_verified: 2026-08-15`.

Test at least:

- accessible name, role, value, and state;
- keyboard entry, internal navigation, escape/close, and focus restoration;
- pointer and keyboard parity;
- reduced-motion and forced-colors behavior where relevant;
- light-DOM/DSD output with JavaScript disabled.

## Testing approaches

Use focused DOM/API tests for lifecycle, attributes, properties, events, slots, parts, and hydration. Use rendering/reference tests for visual CSS behavior. The [Web Platform Tests writing guide](https://web-platform-tests.org/writing-tests/) distinguishes JavaScript API tests, rendering tests, reftests, and manual tests — `last_verified: 2026-08-15`.

A component test should assert the public contract, not private implementation selectors. For each progressive feature, run a supported/enhanced case and an unsupported/fallback case; record the browser and source date with the test evidence.
