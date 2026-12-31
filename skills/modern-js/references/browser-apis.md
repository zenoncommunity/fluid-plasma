---
last_verified: 2026-08-15
---

# Browser APIs

## ElementInternals and custom states

`ElementInternals` exposes form participation, validity, submission values, and accessibility-related internals for custom elements. [MDN `ElementInternals`](https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals) and [MDN `setFormValue()`](https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals/setFormValue) document those contracts — `last_verified: 2026-08-15`.

```js
class ToggleControl extends HTMLElement {
  static formAssociated = true;

  constructor() {
    super();
    this.internals = this.attachInternals();
  }

  set checked(value) {
    const checked = Boolean(value);
    if (checked) this.internals.states.add("checked");
    else this.internals.states.delete("checked");
    this.internals.setFormValue(checked ? "on" : null);
  }
}
```

`CustomStateSet` states are exposed to selectors through `:state(name)`; [MDN `CustomStateSet`](https://developer.mozilla.org/en-US/docs/Web/API/CustomStateSet) and [MDN `states`](https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals/states) document the set operations and selector — `last_verified: 2026-08-15`. Use a public property/attribute for public state and a custom state for an intentionally styleable internal state; keep the two synchronized explicitly.

## Popover

The [MDN Popover API guide](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API) documents declarative controls, `showPopover()`, `hidePopover()`, `togglePopover()`, the top layer, and the non-modal nature of popovers — `last_verified: 2026-08-15`. Use a dialog when modal semantics are required; do not turn a popover into a modal by convention.

For a capability probe, MDN documents `HTMLElement.popover` as the JavaScript equivalent of the `popover` attribute and a feature-detection surface in [Using the Popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API/Using) — `last_verified: 2026-08-15`.

## `structuredClone()`

[MDN `structuredClone()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/structuredClone) documents deep cloning through the structured clone algorithm and optional transfer of transferable objects — `last_verified: 2026-08-15`.

```js
const snapshot = structuredClone(model);
const moved = structuredClone(message, { transfer: [message.port] });
```

Check cloneability at the API boundary; functions, DOM nodes, and unsupported class state are not interchangeable with a clone of the original object. [MDN `structuredClone()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/structuredClone) documents the structured-clone limits — `last_verified: 2026-08-15`. Use an explicit serializer when the contract needs a stable wire format.
