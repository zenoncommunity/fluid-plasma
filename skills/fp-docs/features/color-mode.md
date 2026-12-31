# Color-mode toggle

The mode toggle switches the docs UI between light and dark, persists
the choice across reload, and exposes the current mode on the document
element.

## Sub-features

- `mode-toggle` switches light to dark and back.
- `mode-persist` keeps the choice across a full page reload.
- `mode-expose` reflects an explicit choice on `html[data-mode]`.

## How to get to it (user POV)

- Choose the mode button in the top bar on any docs page.

## Driving it with agent-browser

Preconditions:

- Docs are healthy at `http://localhost:4321`.
- Start from `/`.

- **Toggle.** Choose `[data-mode-toggle]`. `html[data-mode]` flips between
  `light` and `dark`.
- **Persist.** Reload the page. `html[data-mode]` survives and `localStorage`
  key `fp-docs-mode` holds the choice.
- **Restore.** Toggle back, or remove `fp-docs-mode` if it was unset before the
  run.
- **Proof.** Capture screenshot plus accessible snapshot of each mode into
  `artifacts/color-mode/`, plus the `fp-docs-mode` value read back as the
  second view.

## Gotchas

- The choice persists in `localStorage`, so every proof must restore the
  starting state.
- With no saved choice the page follows the system color scheme and
  `html[data-mode]` is absent.
