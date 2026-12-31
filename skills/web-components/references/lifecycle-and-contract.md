---
last_verified: 2026-08-15
---

# Lifecycle and public contract

## Lifecycle

The custom-element reactions include construction, connection, disconnection, adoption, attribute changes, and state-preserving moves. [MDN Using custom elements](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_custom_elements) lists the callbacks, and the [WHATWG custom-elements section](https://html.spec.whatwg.org/dev/custom-elements.html) defines their reaction timing — `last_verified: 2026-08-15`.

Use the constructor for synchronous instance invariants after `super()`. Defer DOM-dependent setup to `connectedCallback()`, because that callback can run more than once; make setup/cleanup idempotent. Keep subscriptions, observers, timers, and abort controllers paired with `disconnectedCallback()` — this is implementation guidance derived from the lifecycle contract in [WHATWG custom elements](https://html.spec.whatwg.org/dev/custom-elements.html) — `last_verified: 2026-08-15`.

```js
class DataBadge extends HTMLElement {
  static observedAttributes = ["value"];

  constructor() {
    super();
    this.abortController = null;
  }

  connectedCallback() {
    this.abortController ??= new AbortController();
    this.render();
  }

  disconnectedCallback() {
    this.abortController?.abort();
    this.abortController = null;
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue !== newValue && this.isConnected) this.render();
  }
}
```

## Properties, attributes, and reflection

[WHATWG reflecting content attributes in IDL attributes](https://html.spec.whatwg.org/multipage/common-dom-interfaces.html#reflecting-content-attributes-in-idl-attributes) defines reflection as an IDL getter/setter relationship with a content attribute — `last_verified: 2026-08-15`. For a custom element, write a small contract table before coding:

| Surface        | Use for                                     | Rule                                              |
| -------------- | ------------------------------------------- | ------------------------------------------------- |
| Attribute      | HTML/SSR configuration and serialized input | Observe it only when changes matter.              |
| Property       | Typed live state, objects, methods          | Validate/coerce at the boundary.                  |
| Reflection     | A deliberately shared source of truth       | Define conversion, removal, and boolean behavior. |
| Internal state | Implementation details                      | Do not expose it accidentally as an attribute.    |

[MDN custom elements](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_custom_elements) documents `observedAttributes` and `attributeChangedCallback()` — `last_verified: 2026-08-15`. Guard against attribute/property feedback loops and do not serialize high-frequency live state without a reason.
