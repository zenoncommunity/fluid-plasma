---
last_verified: 2026-08-15
---

# DOM composition and events

## Light DOM versus shadow DOM

[MDN shadow DOM](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_shadow_DOM) documents the shadow host, shadow tree, shadow boundary, encapsulation, and open versus closed roots — `last_verified: 2026-08-15`. Choose light DOM when document CSS, native semantics, direct serialization, or consumer queries are part of the contract; choose shadow DOM when internal style/markup isolation is the contract. In this project, shadow roots used for DSD are open.

## Slots

Slots are placeholders in a shadow tree that receive matching light-DOM children. [MDN templates and slots](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_templates_and_slots) documents named/default slots, fallback content, and manual assignment — `last_verified: 2026-08-15`.

```html
<template>
  <header><slot name="title">Untitled</slot></header>
  <slot></slot>
</template>
```

Keep slot names stable, provide useful fallback content, and test assigned-node changes. Do not treat slotted content as if it were a descendant of the shadow tree for selector purposes; [MDN templates and slots](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_templates_and_slots) documents the composed-tree model — `last_verified: 2026-08-15`.

## Parts

`part="label"` exposes an internal shadow element to a consumer selector such as `notice-box::part(label)`. [MDN shadow parts](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Shadow_parts) documents `::part()` and `exportparts` — `last_verified: 2026-08-15`. Expose only stable styling surfaces; a part name is public API.

## Events

`Event.composed` controls crossing a shadow boundary, and `bubbles` controls propagation through the tree. [MDN `Event.composed`](https://developer.mozilla.org/en-US/docs/Web/API/Event/composed) states that synthetic events need `composed: true` and that propagation also requires `bubbles: true` — `last_verified: 2026-08-15`.

```js
this.dispatchEvent(
  new CustomEvent("value-change", {
    bubbles: true,
    composed: true,
    detail: { value: this.value },
  }),
);
```

[MDN `CustomEvent`](https://developer.mozilla.org/en-US/docs/Web/API/CustomEvent) documents `detail` as application-provided event data — `last_verified: 2026-08-15`. Treat `detail` as a versioned public schema; do not leak mutable internal objects unless that mutability is intentional.
