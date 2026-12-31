---
last_verified: 2026-08-15
---

# Effects and motion

## Glass with a real fallback

`backdrop-filter` samples pixels behind an element, so the surface must be transparent or partly transparent for the effect to be visible. [MDN `backdrop-filter`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/backdrop-filter) documents that behavior and the backdrop-root boundaries — `last_verified: 2026-08-15`.

```css
.glass {
  background: rgb(20 24 32 / 0.94);
}

@supports (backdrop-filter: blur(1rem)) or
  (-webkit-backdrop-filter: blur(1rem)) {
  .glass {
    background: rgb(20 24 32 / 0.58);
    backdrop-filter: blur(1rem) saturate(1.2);
  }
}
```

The opaque rule is the product behavior for unsupported browsers; the blur is an enhancement. Respect `prefers-reduced-motion` for transitions and scroll-driven effects; verify the exact media feature in [MDN media queries](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Media_queries/Using) — `last_verified: 2026-08-15`.

## Motion tiers

- `@starting-style` supplies first-render values for CSS transitions. See [MDN `@starting-style`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@starting-style) — `last_verified: 2026-08-15`.
- `@property` registers a custom property's syntax, inheritance, and initial value. See [MDN `@property`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@property) — `last_verified: 2026-08-15`.
- View transitions animate document state changes through the View Transition API and CSS pseudo-elements. See [MDN view transitions](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/View_transitions) — `last_verified: 2026-08-15`.
- Scroll-driven animations attach an animation to a scroll or view-progress timeline instead of wall-clock time. See [MDN scroll-driven animations](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll-driven_animations) — `last_verified: 2026-08-15`.

Treat these as “know it exists” until the current Baseline and target-browser lookup says the feature can be used without a fallback. Put an accessible, non-animated state in the base rule.

## Limited positioning and GPU work

Anchor positioning is not a Baseline-safe default; [MDN `position-anchor`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/position-anchor) labels it non-Baseline and [Web Platform Status anchor positioning](https://webstatus.dev/features/anchor-positioning) is the live status page — `last_verified: 2026-08-15`. Keep normal absolute/fixed positioning or another placement path, then gate the anchor version with `@supports`.

WebGPU is a capability-detected enhancement, not the visual baseline. [Web Platform Status WebGPU](https://webstatus.dev/features/webgpu) currently classifies the feature as limited — `last_verified: 2026-08-15`. Detect `navigator.gpu`, handle adapter/device failure, and keep CSS/canvas output useful without it.
