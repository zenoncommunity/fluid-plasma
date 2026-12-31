---
last_verified: 2026-08-15
---

# ECMAScript and modules

## What “latest” means

Use the [TC39 finished-proposals list](https://github.com/tc39/proposals/blob/main/finished-proposals.md) as the proposal index, the [TC39 process](https://tc39.es/process-document/) for stage meaning, and the [current ECMA-262 draft](https://tc39.es/ecma262/) for normative language — `last_verified: 2026-08-15`.

TC39 describes Stage 4 as complete and ready for inclusion; the current draft includes the latest yearly snapshot plus finished proposals. Re-check both links when a task depends on a newly finished feature — `last_verified: 2026-08-15`.

Do not call a proposal “standard” merely because a browser or Bun runtime ships an experiment. If the source list, draft, and runtime disagree, report the disagreement and choose the smallest supported syntax.

## ESM boundary

[MDN JavaScript modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules) documents static `import`/`export`, module scope, dynamic `import()`, and browser module loading — `last_verified: 2026-08-15`.

Prefer:

```js
// stable dependency edge
import { render } from "./render.js";

export function mount(root) {
  return render(root);
}
```

Use a dynamic import only for a deliberate optional or lazy branch:

```js
if (shouldEnhance()) {
  const { enhance } = await import("./enhance.js");
  enhance();
}
```

Keep pure logic independent from DOM, network, and filesystem bindings when practical; this is the isomorphic module split described by [MDN modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules) — `last_verified: 2026-08-15`.
