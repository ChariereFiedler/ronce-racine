# `frontend-fullstack-implementation` - changelog

Kept beside the skill and never distributed: it is history, and the
SKILL.md is the procedure an agent has to follow. No pointer is left in
the skill, because in a repository where it is installed this file is
not there and the pointer would dangle.

- 1.2.0 (2026-12-22) - third cross-cutting discipline, lists bounded by the
  server: a new protocol step (list endpoints paged, filtered and sorted
  server-side with a capped page size; no client-side filtering of a
  collection fetched whole; a switcher, badge or dropdown asks the server for
  exactly what it shows), three trap rows, and two exit-condition lines. The
  validation step now ends with the payload and open-time measurement of
  `validating-features-end-to-end`, which holds the budgets and the method; this
  skill points to it rather than restating them. Cause: a screen whose entity
  switcher reused a list endpoint returning every row shipped green on tests,
  typecheck, lint and screenshots, and was slow on every page in production.

- 1.1.0 (2026-12-07) - step 0 "Root cause and what already exists" before the first layer, and its exit-condition line; the step lives in `recurring-bug-root-cause/reference/root-cause-first.md`

- 1.0.1 (2026-08-08) - dropped the fictional example projects from the precedence note

- 1.0.0 (2026-06-19) - initial version, generalized from a project-specific Vue/Nuxt/Pinia workflow (stack coupling removed)
