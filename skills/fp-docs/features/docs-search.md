# Docs search

Search lets a user find docs pages from any page: open the dialog by
button or keyboard, type a query, inspect matches, and distinguish no
matches from a broken index.

## Sub-features

- `search-open` opens the dialog from the entry button.
- `search-keyboard` opens the dialog with the keyboard.
- `search-match` returns matching pages for a query.
- `search-empty` shows the complete empty state for a query with no
  matches.
- `search-navigate` follows a result to its page.

## How to get to it (user POV)

- Choose the search entry button in the page header.
- Press the search keyboard shortcut from any page.

## Driving it with agent-browser

Preconditions:

- Docs are healthy at `http://localhost:4321`.
- Start from `/` with focus outside any editable field.

- **Button entry.** Choose `button.docs-search[data-search-open]`. The
  `fp-command-palette#docs-search` dialog opens with its search box focused.
- **Keyboard entry.** Close the dialog, focus the page body, and press Ctrl+K.
  The same dialog opens.
- **Match.** Type a component name (e.g. `button`). The list shows the matching
  page and omits unrelated pages.
- **Empty state.** Replace the query with a nonsense value. The dialog shows
  `No results for <query>`.
- **Navigate.** Choose the match. The browser lands on the result page (e.g.
  `/components/button`).
- **Proof.** Capture screenshot plus accessible snapshot of the populated
  result state into `artifacts/docs-search/`, recording the query used.

## Gotchas

- Results come from the entries in `docs/src/data/nav.js`; a missing entry is
  map-relevant drift.
- Navigating away changes page state; reopen search before proving another
  query.
