# Exemplar: docs page pattern

Source: `docs/src/pages/components/badge.astro` (shipped; all component pages
follow it). Read a real page before writing one.

Pattern, in order:

1. `ComponentPage.astro` fronts everything: it takes `tag`, `title`, `lede`
   and optional child `parts`, and renders the API tables from the CEM. A tag
   missing from the manifest fails the build. Never hand-write API tables.
2. Each specimen is a `Demo` with a heading and, where needed, one short
   paragraph. `Demo` renders the markup and shows the same source.
3. `Guidance` holds the do's and don'ts as real component renders.
4. An accessibility section closes the page.
5. Provenance follows the reference-first rule in `AGENTS.md`.

Why it is good: the CEM manifest is the only API source, so the tables cannot
drift from the component.
