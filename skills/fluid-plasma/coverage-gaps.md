# Coverage gaps

Known areas where this skill has no rule yet, with the promotion path.
Promotion loop: collect review evidence → propose rule candidate (ID, source,
scope, bad/good example) → verify against current sources → human acceptance →
land in the narrowest relevant file. Gaps are filled from evidence, never
pre-emptively.

| Gap | Evidence status | Candidate action |
| --- | --- | --- |
| Input-family synthetic keyboard tests (native-control contract only) | Noted in Checkpoint C audit (`web-primitives/evidence/checkpoint-c-20260903.md`) | If a keyboard regression escapes, promote "synthetic key test per form control" (FP-COMP-6 candidate) |
| GPU motion effects have no approved performance budgets | Pending formal frame-budget thresholds | Once budgets are approved, add motion-effect usage guidance |
| Band B bed pick + status-hue alternates | A/B specimen live on `/tokens/colors` | If Band B wins: document its dark-inactive remap requirement (2.94:1 known failure) |
| Per-component changelog tabs | Deferred until real release metadata (docs 7.1 note) | Revisit at first release |
| Spinner/`fp-*` canvas cleanup patterns | Interim CSS dotted-orb in buttons until shared canvas spinner guidance exists | When `fp-spinner` adoption lands in buttons, add usage note |
| Lint enforcement of deterministic rules | 2.x of `agent-design-skill` deferred post-MVP | Wire raw-hex/off-scale/focus-ring lint rules; then slim FP-TOKEN-2/3 prose to pointers |
