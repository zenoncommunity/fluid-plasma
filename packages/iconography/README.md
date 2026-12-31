# @znn/fp-icons

`<fp-icon>` — generated native icon element. Zero runtime dependencies:
a plain custom element wrapping an inline SVG that inherits `currentColor`
from its context.

## Usage

```ts
import "@znn/fp-icons/all";
```

```html
<fp-icon name="star"></fp-icon> <fp-icon name="x" size="1.5rem" mirror label="Delete"></fp-icon>
```

`@znn/fp-icons` alone defines the element and ships only the `question`
fallback. `@znn/fp-icons/all` adds the full set. To ship fewer icons, register
the ones you use:

```ts
import { FpIcon } from "@znn/fp-icons";
import { iconStar } from "@znn/fp-icons/icons/star.ts";

FpIcon.register([iconStar]);
```

`FpIcon.provide` works like `register` but keeps what is already registered.
The `@znn/fp` components use it for the glyphs they draw.

| Attribute | Default   | Behavior                                                                                                                           |
| --------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `name`    | —         | Icon id from `icon-subset.json`. Unknown/missing → fallback icon (`question`) + one console warning.                               |
| `weight`  | `regular` | `thin` `light` `regular` `bold` `fill` `duotone` `color`. Unknown value or weight missing for that icon → `regular`.               |
| `size`    | `1em`     | Any CSS length (`1.5em`, `24px`, `2rem`, `calc(…)`, `0`). Invalid → default + warning.                                             |
| `mirror`  | off       | Boolean attribute; flips horizontally (`scaleX(-1)`).                                                                              |
| `label`   | —         | Accessible name: sets `role="img"` + `aria-label` on the host; the SVG stays `aria-hidden`. Without it the icon is presentational. |

The rendered SVG exposes `viewBox="0 0 256 256"` and `fill="currentColor"`.

## Zenon icons

Names starting with `zenon-` are drawn from `design/icons/svg`, except
`zenon-account-identicon`, which comes from `design/primitives`. The line icons
come with `@znn/fp-icons/all`. The colour art is opt-in and adds the `color`
weight:

```ts
import "@znn/fp-icons/color";
```

A name that only has colour art draws it at any weight.

## Brand marks

The five Brand kit marks ship as data plus a serializer, not as an element.
They paint in `currentColor` and take their size from CSS.

```ts
import { brandSvg, zenonWordmark } from "@znn/fp-icons/brand";

host.innerHTML = brandSvg(zenonWordmark, { label: "Zenon" });
```

| Export                      | Source component in `design/fluid-plasma.figcraft` | Paint in FigCraft             |
| --------------------------- | -------------------------------------------------- | ----------------------------- |
| `zenonLogomark`             | `Zenon logomark`                                   | `--fp-accent-brand`           |
| `qsrLogomark`               | `QSR logomark`                                     | `--fp-accent-secondary-brand` |
| `zenonWordmark`             | `Zenon wordmark`                                   | `--fp-text-default`           |
| `networkOfMomentumWordmark` | `Network of Momentum wordmark`                     | `--fp-text-default`           |
| `nomWordmark`               | `NoM wordmark`                                     | `--fp-text-default`           |

## Regenerating / curating icons

1. Edit `icon-subset.json` (`icons` array; `fallback` must stay present).
2. Run `npm run icons` (from the repo root).

This regenerates `src/icons/*.ts` + `src/registry.ts` from the installed
`@phosphor-icons/core` assets (see `NOTICE` for attribution) and the art listed
under `custom` in `icon-subset.json`. Adding icons is that one command after
editing the subset file.

## Tests

`npm test --workspace @znn/fp-icons` (node:test +
happy-dom).
