---
name: fp-docs
description: Drive the fluid-plasma docs web UI the way a user does (Astro site at http://localhost:4321) — launch, doctor, drive a mapped feature, capture evidence, clean up. Use when proving docs-site behavior or when the feature map names the recipe.
---

# Fluid Plasma docs verification

This skill drives the docs app end to end. It is read cold, mid-task,
by an agent that has never seen the app. Treat every command as
literal. The feature map in `features/` is the maintained verification
source; a proof that drives one convenient entry point is incomplete
when the map lists others.

## Launch

Start (or reuse) the local docs dev server:

```sh
bun run dev:docs
```

Ready signal: Astro prints `http://localhost:4321` (or the configured `PORT`)
and `curl` against it returns `200`. If the route already answers, reuse it
instead of starting a second instance.

No env vars, seed data, or auth required. One driver at a time: the
server shares mode/search state in the browser profile, so never run two
drivers at once.

## Doctor

One read-only check, run first whenever anything looks off:

```sh
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4321
```

It must print `200`. If the served page lacks the handles the map
promises, restart the dev server you started rather than hoping.
Never stop a server you did not start.

## Drive

Drive the browser against `http://localhost:4321`.
Name the action, the stable handle from the feature file, and the
observable result. Prefer ARIA roles and accessible names over CSS position.
There are no `data-testid` attributes in `docs/src`; the `data-*` handles
and ARIA names in the feature files are the stable contract.

## Evidence

Capture the action and the resulting state, not just the final screen,
into `artifacts/<feature>/` under this skill dir (gitignored):

- UI proof: screenshot plus accessible snapshot with the app identity
  visible, and the feature ID plus entry point recorded alongside.
- Mutation proof: a read-only second view of the stored value (reopen
  the page, re-read `localStorage`, re-`curl` the route).
- Report an unreachable path with the attempted command and the unmet
  precondition. Never report a skipped entry point as verified through
  a different path.

## Cleanup

Stop only the dev server process you started when no other driver needs it.
Cleanup removes instances and scratch state, never the evidence:
after cleanup, confirm the artifacts still exist at their named
location — a cleanup that eats the proof fails the run.
