---
name: modern-js
description: Write and review current ECMAScript modules and browser Web APIs for Bun-managed web code when implementing behavior, choosing a platform API, or checking runtime support; verify TC39 and WHATWG status before asserting availability.
---

# Modern JS

Use this skill for standard JavaScript and browser-platform APIs. It teaches platform capability, not product tokens or component APIs. The project is Bun-managed and browser-facing, so keep source as standard ESM and separate browser bindings from reusable logic.

## Workflow

1. **Check the standard.** Use the [TC39 finished-proposals list](https://github.com/tc39/proposals/blob/main/finished-proposals.md), the [TC39 process](https://tc39.es/process-document/), and the [current ECMA-262 draft](https://tc39.es/ecma262/) — `last_verified: 2026-08-15`. Do not treat a Stage 2/3 proposal, a blog, or a runtime experiment as ES latest.
2. **Choose the module boundary.** Use static ESM imports/exports for dependencies and dynamic `import()` for a deliberate lazy boundary. [MDN JavaScript modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules) documents module loading and composition — `last_verified: 2026-08-15`.
3. **Classify the API.** Separate ECMAScript language features from DOM/HTML APIs. Read the relevant [MDN Web API reference](https://developer.mozilla.org/en-US/docs/Web/API) and linked WHATWG specification — `last_verified: 2026-08-15`.
4. **Detect before enhancing.** Probe the exact method/property and test failure paths. A syntax transform or parsed declaration is not proof that the browser implements the behavior.
5. **Test lifecycle and no-JS paths.** Exercise construction, connection, disconnection, attributes, events, SSR/DSD markup, and the capability-absent branch.

Maintenance cadence (decided 2026-08-16): re-verify dated claims when a major browser stable release ships; no scheduled refresh.

## API map for this stack

- **ElementInternals:** use `attachInternals()` for form-associated custom elements and default accessibility semantics; see [MDN `ElementInternals`](https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals) — `last_verified: 2026-08-15`.
- **Custom states:** store internal state in `internals.states` and style it with `:state(name)`; see [MDN `CustomStateSet`](https://developer.mozilla.org/en-US/docs/Web/API/CustomStateSet) and [MDN `ElementInternals.states`](https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals/states) — `last_verified: 2026-08-15`.
- **Popover:** prefer the declarative `popover`/`popovertarget` relationship when its non-modal behavior fits; use the JavaScript methods only after checking the API. See [MDN Popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API) — `last_verified: 2026-08-15`.
- **Structured cloning:** use `structuredClone()` for cloneable data or explicit transferables; it is not a generic clone for DOM nodes, functions, or every class instance. See [MDN `structuredClone()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/structuredClone) — `last_verified: 2026-08-15`.
- **Declarative Shadow DOM:** parse `<template shadowrootmode="open">` for server-rendered shadow content, then hydrate without replacing an existing compatible root. See [MDN `<template>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/template), [MDN `attachShadow()`](https://developer.mozilla.org/en-US/docs/Web/API/Element/attachShadow), and the [WHATWG HTML scripting section](https://html.spec.whatwg.org/multipage/scripting.html) — `last_verified: 2026-08-15`.

## Detection sketch

```js
const supports = {
  clone: typeof globalThis.structuredClone === "function",
  internals: "attachInternals" in HTMLElement.prototype,
  states: "ElementInternals" in globalThis &&
    "states" in ElementInternals.prototype,
  popover: "popover" in HTMLElement.prototype,
  dsd: "shadowRootMode" in HTMLTemplateElement.prototype,
};
```

Use the individual API pages above as the source of truth for the probe. Keep the non-supported branch functional; a detection object alone is not a fallback.

## Evaluation cases

- **Limited feature requires `@supports`/feature detection.** Given popover, custom states, or DSD, the agent probes the exact API/attribute and supplies a usable non-enhanced path.
- **Verify a support claim before asserting it.** Given an “ES latest” or Web API support question, the agent checks TC39/WHATWG/MDN, records canonical URLs with `last_verified`, and states what remains unknown.

## Read on demand

- [ECMAScript and modules](references/ecmascript-and-modules.md)
- [Browser APIs](references/browser-apis.md)
- [DSD and detection](references/dsd-and-detection.md)
