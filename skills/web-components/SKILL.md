---
name: web-components
description: Design, review, and test standards-based Web Components when defining a custom-element contract, choosing light or shadow DOM, integrating SSR/DSD, or documenting accessibility and events; verify platform behavior against MDN and WHATWG before asserting support.
---

# Web Components

Use this skill for the platform contract around custom elements. The project is Bun-managed, uses an Elena runtime with adopt-with-fallback behavior, favors light DOM, and permits open shadow roots for DSD components. Keep runtime-specific claims in the local implementation; this skill covers the web platform, not product tokens or component catalog entries.

## Authoring workflow

1. **Define the element contract.** Choose an autonomous custom element, its public properties, attributes, reflected values, events, slots, parts, states, and fallback markup.
2. **Choose the DOM boundary.** Prefer light DOM when consumers must style/serialize content; use an open shadow root when encapsulation is the actual requirement. Read [MDN shadow DOM](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_shadow_DOM) — `last_verified: 2026-08-15`.
3. **Implement lifecycle safely.** Construct only instance invariants; initialize connected resources in `connectedCallback()`, release them in `disconnectedCallback()`, and make reconnection idempotent. Observe only attributes that need change notifications. See [MDN custom elements](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_custom_elements) — `last_verified: 2026-08-15`.
4. **Make state and data flow explicit.** Attributes are serialized inputs; properties are typed/live API; reflect only a deliberate source of truth. Use `ElementInternals` for form and default accessibility semantics when appropriate — [WHATWG reflection](https://html.spec.whatwg.org/multipage/common-dom-interfaces.html) and [MDN `ElementInternals`](https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals) — `last_verified: 2026-08-15`.
5. **Compose deliberately.** Use named slots for consumer markup and `part`/`::part()` for the small shadow surface intentionally exposed to page CSS. See [MDN slots](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_templates_and_slots) and [MDN shadow parts](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Shadow_parts) — `last_verified: 2026-08-15`.
6. **Publish events across the boundary only when intended.** For a component event, choose `bubbles`, `cancelable`, `composed`, and a stable `detail` schema. [MDN `Event.composed`](https://developer.mozilla.org/en-US/docs/Web/API/Event/composed) documents the shadow-boundary rule — `last_verified: 2026-08-15`.
7. **Render SSR/DSD as a contract.** Serialize open-root DSD for shadow components, hydrate the compatible existing root, and retain useful light-DOM/static output when JavaScript is absent. See [MDN `<template>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/template) and [MDN `attachShadow()`](https://developer.mozilla.org/en-US/docs/Web/API/Element/attachShadow) — `last_verified: 2026-08-15`.
8. **Document and test the public surface.** Author a [Custom Elements Manifest](https://custom-elements-manifest.open-wc.org/analyzer/getting-started/) from source JSDoc, test keyboard/focus semantics against WAI-ARIA APG, and cover API, event, DOM, and rendering behavior — `last_verified: 2026-08-15`.

Maintenance cadence (decided 2026-08-16): re-verify dated claims when a major browser stable release ships; no scheduled refresh.

## Minimal contract sketch

```js
class NoticeBox extends HTMLElement {
  static observedAttributes = ["open"];

  connectedCallback() {
    this.render();
  }

  disconnectedCallback() {
    this.abortController?.abort();
  }

  attributeChangedCallback() {
    if (this.isConnected) this.render();
  }

  render() {
    // Keep the public/light-DOM contract explicit.
  }
}

customElements.define("notice-box", NoticeBox);
```

Use a native HTML control as the semantic base where possible. When ARIA creates a composite widget, follow the matching [WAI-ARIA Authoring Practices patterns](https://www.w3.org/WAI/ARIA/apg/patterns/) and [keyboard-interface guidance](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/) — `last_verified: 2026-08-15`.

## Evaluation cases

- **Limited feature requires `@supports`/feature detection.** Given a shadow widget using DSD, parts, or a newer browser API, the agent checks the exact capability and preserves light-DOM/SSR behavior when it is absent.
- **Verify a support claim before asserting it.** Given a lifecycle, event, reflection, or CEM question, the agent reads MDN/WHATWG/CEM sources, records canonical URLs with `last_verified`, and does not rely on framework folklore.

## Read on demand

- [Lifecycle and public contract](references/lifecycle-and-contract.md)
- [DOM composition and events](references/dom-composition-and-events.md)
- [SSR, CEM, a11y, and testing](references/ssr-cem-a11y-testing.md)
