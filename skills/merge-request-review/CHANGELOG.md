# `merge-request-review` - changelog

Kept beside the skill and never distributed: it is history, and the
SKILL.md is the procedure an agent has to follow. No pointer is left in
the skill, because in a repository where it is installed this file is
not there and the pointer would dangle.

- 1.2.0 (2026-12-22) - two checklist items and a trap row on data volume: an
  unbounded list endpoint, client-side filtering of a collection fetched whole,
  or a widget downloading a collection to show a neighbour or a count is
  blocking even on small test data; a UI/API change without measured response
  sizes and open times gets them requested. The budgets live in
  `validating-features-end-to-end`. Cause: a reviewed delivery shipped a list
  endpoint returning every row, green on every check the review looked at.

- 1.1.0 (2026-12-07) - blocking root-cause question in the checklist, the report template and the exit condition: does the change work around a defect, or rewrite what the stdlib or a dependency does? New trap row with the event-loop registry example

- 1.0.1 (2026-08-08) - dropped the fictional example projects from the precedence note

- 1.0.0 (2026-06-19) - initial version, derived from an MR review workflow; forge/tracker/auto-merge coupling removed
