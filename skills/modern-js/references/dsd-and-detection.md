---
last_verified: 2026-08-15
---

# DSD and capability detection

## Declarative Shadow DOM

The HTML parser turns the first `<template shadowrootmode="open">` in a host into an open shadow root; MDN documents the parser behavior and the `open`/`closed` values in [`<template>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/template) — `last_verified: 2026-08-15`.

```html
<my-card>
  <template shadowrootmode="open">
    <style>
    p {
      margin: 0;
    }
    </style>
    <p>Server-rendered content</p>
  </template>
</my-card>
```

[MDN `attachShadow()`](https://developer.mozilla.org/en-US/docs/Web/API/Element/attachShadow) documents that calling `attachShadow({ mode: "open" })` on a host with a compatible declarative root clears and returns that root, allowing client code to hydrate it — `last_verified: 2026-08-15`. Match the mode and preserve the server-rendered structure; do not blindly replace it.

The normative parser and `HTMLTemplateElement.shadowRootMode` definitions are in the [WHATWG HTML scripting section](https://html.spec.whatwg.org/multipage/scripting.html) — `last_verified: 2026-08-15`.

## Detection checklist

Probe the feature you are about to use, not a nearby feature:

```js
const canUseDsd = "HTMLTemplateElement" in globalThis &&
  "shadowRootMode" in HTMLTemplateElement.prototype;

const canUseOpenHydration = "attachShadow" in Element.prototype &&
  canUseDsd;
```

The `shadowRootMode` and `attachShadow()` surfaces are documented by [MDN `<template>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/template) and [MDN `attachShadow()`](https://developer.mozilla.org/en-US/docs/Web/API/Element/attachShadow) — `last_verified: 2026-08-15`. If detection is false, keep the light-DOM/static output and choose an explicit client-rendered fallback.
