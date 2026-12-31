# Token pages

The token pages show the live `--fp-*` contract: color swatches that copy
their token, fluid type and space specimens that respond to the viewport, and
radius, elevation and motion boards. UNVERIFIED: written from source; not
driven against a live server.

## Sub-features

- `tokens-colors-copy` copies a token from its swatch.
- `tokens-type` shows the fluid type scale and both typefaces.
- `tokens-space` shows fluid space steps and pairs.
- `tokens-boards` shows the radius, elevation and motion pages.

## How to get to it (user POV)

- Choose a page under Tokens in the sidebar: `/tokens/colors`,
  `/tokens/typography`, `/tokens/spacing`, `/tokens/radius`, `/tokens/shadow`,
  `/tokens/motion`.
- From any page, open search and match a token page by name.

## Driving it with agent-browser

Preconditions:

- Docs are healthy at `http://localhost:4321`.

- **Copy a token.** On `/tokens/colors`, choose a `button[data-token]`. The
  `Copied` tooltip appears and the clipboard holds the token.
- **Walk type and space.** On `/tokens/typography` read `#scale`; on
  `/tokens/spacing` read `#steps` and `#pairs`. Resize and watch the values in
  `[data-now]` change.
- **Read the boards.** Open `/tokens/radius`, `/tokens/shadow` and
  `/tokens/motion`.
- **Proof.** Capture screenshot plus accessible snapshot of the driven state
  into `artifacts/token-pages/`, recording the page path and control used.

## Gotchas

- There are no `data-testid` attributes in `docs/src`.
- Token routes are declared in `docs/src/data/nav.js`; never assert a
  `/tokens/*` path outside that list.
