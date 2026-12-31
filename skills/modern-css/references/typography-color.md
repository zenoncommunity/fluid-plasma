---
last_verified: 2026-08-15
---

# Typography and color

## Fluid scales

Utopia's documented method chooses type and space scales at a small and large viewport, then interpolates between them. The method and generated `clamp()` values are shown at [utopia.fyi](https://utopia.fyi/), the [type calculator](https://utopia.fyi/type/calculator/), and the [space calculator](https://utopia.fyi/space/calculator/) — `last_verified: 2026-08-15`.

Keep the generated formula explicit in source or in the build input:

```css
:root {
  --step-0: clamp(1rem, 0.95rem + 0.25vw, 1.25rem);
  --space-s-l: clamp(1rem, 0.5rem + 2.5vw, 2.5rem);
}
```

The range must be checked with long words, user zoom, and the smallest supported viewport. `clamp()` is a cap-and-interpolate function; see [Utopia's clamp explanation](https://utopia.fyi/blog/clamp/) — `last_verified: 2026-08-15`.

## Text rhythm

For short headings or captions, `text-wrap: balance` can improve line balance; for longer prose, choose wrapping with a measured performance budget. [MDN `text-wrap`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/text-wrap) documents the available modes and their intended text lengths — `last_verified: 2026-08-15`.

Use `text-box`/`text-box-trim` as an enhancement for font-edge alignment, not as the only source of spacing. [MDN `text-box`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/text-box) documents the shorthand and trim edges — `last_verified: 2026-08-15`.

```css
.heading {
  text-wrap: balance;
}

@supports (text-box: trim-both cap alphabetic) {
  .heading {
    text-box: trim-both cap alphabetic;
  }
}
```

## Color spaces and modes

`oklch()` expresses lightness, chroma, and hue in the cylindrical Oklab space; [MDN `oklch()`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/oklch) documents the syntax and [MDN color values](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Colors/Color_values) describes the color-space model — `last_verified: 2026-08-15`. Check gamut and contrast rather than assuming a numeric lightness is accessible.

`light-dark()` selects one of two colors or images from the active color scheme. Set `color-scheme` deliberately and provide a conventional fallback before the function. See [MDN `light-dark()`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/light-dark) and [MDN `color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/color-scheme) — `last_verified: 2026-08-15`.

```css
:root {
  color-scheme: light dark;
}

.surface {
  background: #f8fafc;
  color: #111827;
}

@supports (background: light-dark(white, black)) {
  .surface {
    background: light-dark(#f8fafc, #111827);
    color: light-dark(#111827, #f8fafc);
  }
}
```
