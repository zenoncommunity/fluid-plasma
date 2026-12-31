---
name: modern-css
description: Apply and review current CSS platform features for responsive, accessible web UI when authoring styles, choosing a fallback, or checking browser support; use the live verification workflow before relying on a limited feature.
---

# Modern CSS

Use this skill for platform CSS, not product tokens or component APIs. The project targets Baseline 2026 and uses light-DOM-first styling, Lightning CSS, and DSD where a shadow root is needed. Treat support as a live fact, not a memory:

- Check the [Baseline 2026 feature view](https://webstatus.dev/?q=hotlist:baseline-2026) and the feature's [Web Platform Status page](https://webstatus.dev/) — `last_verified: 2026-08-15`.
- Read the relevant [MDN CSS reference](https://developer.mozilla.org/en-US/docs/Web/CSS) and, when support is disputed, the linked CSSWG specification — `last_verified: 2026-08-15`.
- Record the source URL and `last_verified: YYYY-MM-DD`; re-verify before asserting support.
- Maintenance cadence (decided 2026-08-16): re-verify dated claims when a major browser stable release ships; no scheduled refresh.

## Workflow

1. **Classify the feature.** Baseline 2026, progressive enhancement, or capability-only. Never turn a live support lookup into a permanent compatibility claim.
2. **Write the useful fallback first.** Keep the baseline layout readable and operable; layer enhancements inside `@supports` or a feature query.
3. **Control reach.** Establish `@layer` order, then use `@scope` for light-DOM boundaries. A scope limits selector matching, not inheritance; see [MDN `@scope`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@scope) — `last_verified: 2026-08-15`.
4. **Prefer fluid rules.** Use container queries for component context, range syntax for readable thresholds, and `clamp()` scales instead of breakpoint piles.
5. **Verify both branches.** Run `CSS.supports()`/`@supports`, inspect the compiled Lightning CSS output, and test the fallback and enhanced rendering.

## House patterns

### Cascade and containment

```css
@layer reset, base, components, utilities;

@scope (.surface) to (.surface-boundary) {
  .title {
    text-wrap: balance;
  }
}

.card-grid {
  container: card / inline-size;
}

@container card (30rem <= width < 48rem) {
  .title {
    font-size: 1.25rem;
  }
}
```

The syntax and cascade behavior are documented by [MDN `@layer`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@layer), [MDN `@scope`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@scope), [MDN container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries), and [MDN media-query ranges](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Media_queries/Using) — `last_verified: 2026-08-15`.

### Fluid type and space

Define minimum and maximum values, scales, and viewport bounds, then emit explicit `clamp(min, preferred, max)` values. [Utopia's method](https://utopia.fyi/) and [type calculator](https://utopia.fyi/type/calculator/) document this interpolation — `last_verified: 2026-08-15`. Keep type values zoom-friendly and check long labels at every end of the range.

For short headings, try `text-wrap: balance`; for deliberate font-edge trimming, investigate `text-box` only after checking its current support. See [MDN `text-wrap`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/text-wrap) and [MDN `text-box`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/text-box) — `last_verified: 2026-08-15`.

### Color and glass

Use explicit fallbacks before modern color or glass declarations:

```css
.surface {
  background: rgb(24 28 36 / 0.92);
  color: #f5f7fa;
}

@supports (background: oklch(60% 0.15 250)) {
  .surface {
    background: oklch(30% 0.04 250 / 0.92);
  }
}

@supports (backdrop-filter: blur(1rem)) or
  (-webkit-backdrop-filter: blur(1rem)) {
  .surface {
    background: light-dark(rgb(255 255 255 / 0.58), rgb(20 24 32 / 0.58));
    backdrop-filter: blur(1rem) saturate(1.2);
  }
}
```

`light-dark()` selects between two values using the active color scheme and needs a compatible `color-scheme`; `oklch()` is the cylindrical Oklab form. A backdrop filter needs a transparent or partially transparent surface to reveal the effect. See [MDN `light-dark()`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/light-dark), [MDN `oklch()`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/oklch), and [MDN `backdrop-filter`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/backdrop-filter) — `last_verified: 2026-08-15`.

### Know-it-exists tiers

- **Use after live check:** `@starting-style`, `@property`, view transitions, and scroll-driven animation APIs. Their semantics and examples are in [MDN `@starting-style`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@starting-style), [MDN `@property`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@property), [MDN view transitions](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/View_transitions), and [MDN scroll-driven animations](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll-driven_animations) — `last_verified: 2026-08-15`.
- **Capability-only until the lookup says otherwise:** anchor positioning and WebGPU. Keep a non-anchor positioning path and a CSS/non-GPU result; use [MDN anchor positioning](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Anchor_positioning), [Web Platform Status anchor positioning](https://webstatus.dev/features/anchor-positioning), and [Web Platform Status WebGPU](https://webstatus.dev/features/webgpu) — `last_verified: 2026-08-15`.

## Evaluation cases

- **Limited feature requires `@supports`/feature detection.** Given an anchor-positioned tooltip or glass surface, the agent keeps a working fallback and gates the enhancement with `@supports`; the test also exercises the fallback branch.
- **Verify a support claim before asserting it.** Given a browser-support question, the agent checks Web Platform Status, Can I Use, and MDN, records dated URLs, and does not repeat an undated “supported” claim.

## Read on demand

- [Verification workflow](references/verification.md)
- [Layout and cascade](references/layout-and-cascade.md)
- [Typography and color](references/typography-color.md)
- [Effects and motion](references/effects-motion.md)
