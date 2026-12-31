<p align="center">
  <img alt="Fluid Plasma" src="./packages/components/assets/logomark.svg" width="84" />
</p>
<h1 align="center">Fluid Plasma</h1>
<p align="center">The design system and web component library for Zenon zApps.</p>
<p align="center">
  <a href="https://fp.zenon.community">Documentation</a>
  &nbsp;&nbsp;
  <a href="./packages/components/README.md">Components Package</a>
  &nbsp;&nbsp;
  <a href="./AGENTS.md">Agent Rules</a>
</p>

<p align="center">
  <img alt="Bun 1.5.0" src="https://img.shields.io/badge/bun-1.5.0-000000?logo=bun" />
  <img alt="Node 26" src="https://img.shields.io/badge/node-22%20%7C%2024%20%7C%2026-339933?logo=nodedotjs&logoColor=white" />
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-73EB48" />
</p>

## Why it exists

zApps power new web apps and experiences on the Network of Momentum. Fluid Plasma gives them
native browser web components built on [Elena](https://elenajs.com/), fluid type and spacing
tokens, and Zenon iconography that work in plain HTML or any framework.

## How to use it

Copy components into a project as owned source with the `fp` CLI, or install `@znn/fp` from
[JSR](https://jsr.io/@znn/fp).

```sh
bun install
bun run fp:build
bun link
```

Then initialize styles and copy components into your zApp:

```sh
fp init
fp add button input
```

To build a standalone native CLI binary at `dist/fp`:

```sh
bun run fp:compile
```

## How to work on it

Requires [Bun](https://bun.sh) `1.5.0` and Node.js `^22.23.4`, `^24.16.0`, or `>=26.3.0`
(`.node-version` pins Node 26 for unit and Chromium browser tests).

```sh
bun install
bun run dev:docs          # local docs site
bun run check             # types, corners, JSR icons, lint, format
bun run build             # build the static docs site
```

Component tests run in Chromium via Vitest Browser Mode:

```sh
bunx playwright install chromium
bun run test              # component browser tests + unit tests
bun run test:unit         # css, iconography, cem, and plasma CLI tests
bun run test:components   # Chromium browser tests in packages/components
```

Generated artifacts have dedicated scripts:

```sh
bun run tokens            # fluid CSS tokens from tooling/tokens
bun run icons             # icon modules and Zenon art from design/
bun run cem               # custom-elements.json manifests
bun run registry          # copy-paste CLI registry
bun run fp:bundle         # embed registry into tooling/plasma/bundled-files.ts
bun run fonts             # font subsets
```

### Architecture

| Path                   | Contents                                                              |
| ---------------------- | --------------------------------------------------------------------- |
| `packages/components`  | `fp-*` web components (`@znn/fp`), Elena runtime, and Chromium tests  |
| `packages/css`         | Layered reset, theme, layout, and surface stylesheets (`@znn/fp-css`) |
| `packages/tokens`      | Generated fluid type and space CSS tokens (`@znn/fp-tokens`)          |
| `packages/themes`      | Theme entry points (`@znn/fp-themes`)                                 |
| `packages/fonts`       | Self-hosted Giphurs and CodexMono fonts (`@znn/fp-fonts`)             |
| `packages/iconography` | `fp-icon`, Phosphor subset, Zenon icons, and brand marks              |
| `docs`                 | Documentation and interactive playground site (Astro)                 |
| `design`               | FigCraft library, VectorCraft icon masters, and primitives            |
| `registry`             | Generated integrity-checked copy-paste registry consumed by `fp`      |
| `tooling`              | Token, icon, manifest, and registry generators plus the `fp` CLI      |
| `lint`                 | Local Oxlint plugins enforcing repository policy                      |

## Resources

- [Fluid Plasma Docs](https://fp.zenon.community) — interactive component, token, and chart reference.
- [@znn/fp on JSR](https://jsr.io/@znn/fp) — published web components package and API docs.
- [AGENTS.md](./AGENTS.md) — repository rules for contributors and agents.
- [Fluid Plasma Agent Skill](./skills/fluid-plasma/SKILL.md) — canonical token, component, and copy workflow for agents.

## Contributing

Add a browser test for component behavior changes and a unit test for CLI or generator changes. Run
`bun run verify` (`check`, `test`, and `build`) from the repository root before opening a pull
request.

## License

[MIT](./LICENSE). See [NOTICE](./NOTICE) for third-party notices.
