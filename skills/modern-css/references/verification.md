---
last_verified: 2026-08-15
---

# CSS verification workflow

A browser-support statement is a dated research result, not a property of the code. Re-check the exact feature before documenting or relying on it.

## Source order

1. Start with the [Baseline 2026 hotlist](https://webstatus.dev/?q=hotlist:baseline-2026) and the exact [Web Platform Status feature page](https://webstatus.dev/) — `last_verified: 2026-08-15`. Record the current Baseline tier and date; do not infer one feature's tier from another.
2. Compare the browser/version table on [Can I Use](https://caniuse.com/ciu/about) — `last_verified: 2026-08-15`. It is a compatibility cross-check, not a replacement for Baseline or the specification.
3. Read the feature's [MDN CSS documentation](https://developer.mozilla.org/en-US/docs/Web/CSS) and its linked CSSWG specification — `last_verified: 2026-08-15`. Check semantics, not only the green compatibility cells.
4. Verify the running browser with [`@supports`](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Conditional_rules/Using_feature_queries) or [`CSS.supports()`](https://developer.mozilla.org/en-US/docs/Web/API/CSS/supports_static) — `last_verified: 2026-08-15`.

## Record this evidence

```text
feature: <exact property, value, selector, or at-rule>
source: <canonical Web Platform Status / MDN / CSSWG URL>
status: <tier observed on the lookup date>
last_verified: 2026-08-15
runtime probe: <@supports or CSS.supports expression>
fallback: <behavior that remains useful when false>
```

`@supports` tests whether declarations parse as supported; it cannot prove that an implementation is bug-free or complete. That limitation is documented by [MDN feature queries](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Conditional_rules/Using_feature_queries) — `last_verified: 2026-08-15`.

## Detection examples

```css
@supports (text-box: trim-both cap alphabetic) {
  .heading {
    text-box: trim-both cap alphabetic;
  }
}

@supports not (backdrop-filter: blur(1rem)) {
  .surface {
    background: rgb(24 28 36 / 0.92);
  }
}
```

```js
const supportsAnchorPositioning = CSS.supports("anchor-name: --anchor");
const supportsTypedProperty = "CSS" in globalThis && "registerProperty" in CSS;
```

The feature-query grammar and `CSS.supports()` signatures are defined in [MDN `@supports`](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Conditional_rules/Using_feature_queries) and [MDN `CSS.supports()`](https://developer.mozilla.org/en-US/docs/Web/API/CSS/supports_static) — `last_verified: 2026-08-15`.

## Re-verify rule

Before writing “supported”, “Baseline”, “safe”, or a browser/version floor, repeat the source lookup and update the date. If sources disagree, state the disagreement and retain the fallback; do not average or guess.
