# Component specimen

A component page shows rendered specimens of one web component, the source of
each, do's and don'ts, and API tables. Every `/components/*` route shares this
shape. UNVERIFIED: written from source; not driven against a live server.

## Sub-features

- `specimen-open` opens a component page with rendered specimens.
- `specimen-code` shows and hides the source of a specimen.
- `specimen-interact` operates the live component in a specimen.
- `specimen-api` reaches the API tables.

## How to get to it (user POV)

- Choose a component in the sidebar.
- Open a component directly, e.g. `/components/button`.
- From the home page `/`, follow a component link.

## Driving it with agent-browser

Preconditions:

- Docs are healthy at `http://localhost:4321`.

- **Open specimen.** Go to `/components/button`. Each `figure.demo` holds a
  rendered specimen in `.demo-stage`.
- **Show the source.** Choose `details.demo-code summary`. The label changes
  from `Show code` to `Hide code` and the markup appears in `fp-code`.
- **Interact.** Operate a control inside `.demo-stage` and observe its state.
- **Read the API.** Follow `#api`. `fp-table.docs-table` tables list the
  attributes, events and other members.
- **Proof.** Capture screenshot plus accessible snapshot of the specimen and
  the open source into `artifacts/component-specimen/`.

## Gotchas

- There are no `data-testid` attributes in `docs/src`.
- Do's and don'ts visuals are `inert`; do not drive them.
