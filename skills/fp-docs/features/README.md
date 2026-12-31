# Docs verification map

This directory is the maintained source for verifying the user-facing
behavior of the fluid-plasma docs site. Read this index before driving
the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Docs serve at `http://localhost:4321` (`bun run dev:docs`).
- `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4321` answers `200`.
- Start every recipe from a fresh page load unless its preconditions
  say otherwise.

## Driving conventions

- Prefer ARIA roles and accessible names over CSS selectors or position.
- Treat every command as literal. Keep quoted names and flags unchanged.
- Restore mutated state after a proof (color mode back to its starting
  value). Do not remove proof artifacts during cleanup.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final
  screen.
- UI proof includes a screenshot and an accessible snapshot with the
  app identity visible.
- Mutation proof includes a read-only second view of the stored value.
- Record the feature ID and entry point used with every artifact.
- Report an unreachable path with the attempted command and the unmet
  precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing
the user-visible behavior. It then uses exactly four H2 sections in this
order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with agent-browser` starts with `Preconditions:` and uses
   labeled bullets that pair each user action with the stable handle
   and the observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths,
stable handles, required state, commands, and observable proof.

## Features

- [Component specimen](./component-specimen.md) covers component pages:
  rendered specimens, their source, and the API tables.
- [Docs search](./docs-search.md) covers the search dialog: open, match,
  empty state, keyboard entry, and result navigation.
- [Color-mode toggle](./color-mode.md) covers light/dark switching and
  persistence across reload.
- [Token pages](./token-pages.md) covers `/tokens/*`: color copy, type and
  space specimens, and the radius, elevation and motion boards.

## Out of scope by design

- Unbuilt design proposals: the map verifies what is built and served,
  never plans.
