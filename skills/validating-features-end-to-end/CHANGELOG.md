# `validating-features-end-to-end` - changelog

Kept beside the skill and never distributed: it is history, and the
SKILL.md is the procedure an agent has to follow. No pointer is left in
the skill, because in a repository where it is installed this file is
not there and the pointer would dangle.

- 1.1.0 (2026-12-22) - performance budget measured before "done". New
  workflow step, report block and two exit-condition lines: for every touched
  screen and route, the decoded size of each API response with its row count,
  every list endpoint checked for a server-side bound (an unbounded list is a
  gap even on small test data), cold open in a fresh context and in-app
  navigation timed with the method, the requests of secondary widgets, and
  before/after for a fix. Budgets, the headless probe and the honest-reading
  rules live in `reference/performance-budget.md`, the single source the
  implementation, rendering and review skills point to. The probe waits for the
  requests a client-side navigation fires, and names what it could not read
  instead of passing it. Cause: a delivery
  whose tests, typecheck, lint and screenshots were all green shipped a list
  endpoint returning every row of a large table, loaded by a detail page only
  to compute previous/next; nobody measured size or open time, and the owner
  found the slowness by using the screen. New scenario
  `evals/hard-unbounded-list-green-suite.eval.yaml`.

- 1.0.1 (2026-08-08) - dropped the fictional example projects from the precedence note

- 1.0.0 (2026-06-19) - initial versioned release + state-of-the-art enrichment (routing, context, protocol, traps, exit condition)
