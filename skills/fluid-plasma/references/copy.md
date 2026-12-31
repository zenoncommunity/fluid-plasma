# Copy reference (FP-COPY-*)

UI copy in Fluid Plasma surfaces: labels, buttons, hints, errors, empty
states.

## Rules

- **FP-COPY-1 Sentence case everywhere.** Labels, buttons, headings. No Title
  Case, no ALL CAPS (CSS `text-transform` may restyle, copy stays sentence case).
- **FP-COPY-2 No terminal punctuation on labels/buttons/headers.** Periods
  only in full sentences (hints, errors, prose).
- **FP-COPY-3 Verbs on actions.** Buttons name the action ("Save changes"),
  not the object ("Changes"). Avoid "OK"/"Yes"/"No"; restate the choice.
- **FP-COPY-4 Errors: what happened + what to do.** One or two short
  sentences, no blame, no jargon, no error codes as the message body
  ("Enter a valid email address", not "Invalid input (E_102)").
- **FP-COPY-5 Hints are optional-quality.** A hint adds information the label
  cannot carry; if it only restates the label, delete it.
- **FP-COPY-6 Numbers/technical values render in CodexMono** (`fp-text code`),
  never in the prose face.
- **FP-COPY-7 Stable IDs in programmatic copy.** Copy that code references
  (test hooks, aria-labels built dynamically) keys off stable identifiers,
  not rendered English.
- **FP-COPY-8 Accessible names are human labels.** `aria-label` describes
  purpose ("Remove Apple" on a chip's ×), never element type ("button").

## Anti-patterns (hard rejects)

Emoji in product copy · "Oops"/"Whoops" · exclamation-mark piles ·
placeholder-as-documentation ("TODO", "Lorem") · ALL-CAPS emphasis ·
marketing superlatives in system UI ("blazing fast").
