<p align="center">
  <img alt="Fluid Plasma" src="./assets/logomark.svg" width="84" />
</p>
<p align="center">Web components for Zenon zApps, built with <a href="https://elenajs.com/">Elena</a>.</p>
<p align="center">
  <a href="https://fp.zenon.community">Documentation</a>
  &nbsp;&nbsp;
  <a href="https://github.com/zenoncommunity/fluid-plasma">GitHub</a>
</p>

## Why it exists

zApps power new web apps and experiences on the Network of Momentum. `@znn/fp` gives them native
browser web components that work in plain HTML or any framework, styled with CSS tokens so pages
paint right before JavaScript loads.

## How to use it

Use a browser with custom elements and a build tool that handles TypeScript and CSS imports.
Load the elements in your browser entry point.

### Install from JSR

Install the package in your app.

```sh
bunx jsr add @znn/fp
```

Import a tag to register it. The root import registers the full collection.

```ts
import "@znn/fp/fp-button";
```

```html
<fp-button type="button" variant="primary">Connect wallet</fp-button>
```

JSR supplies the element modules. For styling, copy the global styles and button CSS
with the CLI below. In the Fluid Plasma workspace, `import "@znn/fp/styles"` loads
the full stylesheet.

### Copy the source with fp

Build and link the CLI from the [repository](https://github.com/zenoncommunity/fluid-plasma) root.

```sh
bun install
bun run fp:build
bun link
```

In your app, initialize the styles and copy the button with its dependencies.

```sh
fp init
fp add button
```

With the default paths, load these files from `src/main.ts`.
If you already imported the JSR button, use only the two CSS imports.

```ts
import "./styles/plasma/plasma.css";
import "./components/button.css";
import "./components/button.ts";
```

## How to work on it

Use the Node.js version in `.node-version`. From the repository root, run the browser tests in Chromium.

```sh
bun install
bunx playwright install chromium
bun run test:components
```

The JSR build includes the icon element and the Phosphor paths used by the components.
After changing icon imports or regenerating icons, run `node packages/components/scripts/jsr-icons.mjs`
from the repository root to refresh that copy.

## Further docs

- [Component documentation](https://fp.zenon.community) shows examples and usage guidance.
- [Custom Elements Manifest](https://github.com/zenoncommunity/fluid-plasma/blob/main/packages/components/custom-elements.json) lists properties, attributes and events for editor integrations.

## Contributing

Include a browser test for behavior changes. Run `bun run check` from the repository root
before opening a [pull request](https://github.com/zenoncommunity/fluid-plasma/pulls).

## License

[MIT](https://github.com/zenoncommunity/fluid-plasma/blob/main/LICENSE)
