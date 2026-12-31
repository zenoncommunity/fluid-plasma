---
last_verified: 2026-08-15
---

# Layout and cascade

## `@layer` first, selectors second

Declare layer order once, then put reset, base, component, and utility rules into named layers. [MDN `@layer`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@layer) documents that normal declarations in an explicitly named layer are ordered by layer order and that unlayered normal declarations outrank layered normal declarations — `last_verified: 2026-08-15`.

```css
@layer reset, base, components, utilities;

@layer components {
  .control {
    border: 1px solid currentColor;
  }
}
```

Do not use specificity escalation to repair an unknown layer order. Decide the order at the entry point.

## `@scope` for light-DOM reach

Use a scope root for a local light-DOM stylesheet and an optional scope limit for a deliberate boundary:

```css
@scope (.article) to (.embedded-example) {
  p {
    max-inline-size: 65ch;
  }
}
```

[MDN `@scope`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@scope) defines the root/limit model and explains that scoped selectors do not stop inherited properties beyond the limit — `last_verified: 2026-08-15`. Treat `@scope` as selector containment, not shadow DOM.

## Container queries and ranges

Create a query container on the element that owns the layout context, then query its descendants:

```css
.panel {
  container: panel / inline-size;
}

@container panel (40rem <= width < 70rem) {
  .panel-content {
    grid-template-columns: 1fr 1fr;
  }
}
```

The `container` shorthand, query-container requirement, and container-relative units are described by [MDN container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries) and [`@container`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@container) — `last_verified: 2026-08-15`. The comparison operators are the range syntax documented by [MDN media queries](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Media_queries/Using) — `last_verified: 2026-08-15`.

Use a viewport query only for a viewport concern, such as user preferences or page-level composition. Use a container query for reusable component layout. Still provide a readable default when the query does not match.

## Support boundary

For a feature below the chosen Baseline tier, put the baseline rule outside the feature query and the enhancement inside it. See the [CSS verification workflow](verification.md) and [MDN feature queries](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Conditional_rules/Using_feature_queries) — `last_verified: 2026-08-15`.
