# `bug-triage-structured` - changelog

Kept beside the skill and never distributed: it is history, and the
SKILL.md is the procedure an agent has to follow. No pointer is left in
the skill, because in a repository where it is installed this file is
not there and the pointer would dangle.

- 1.2.0 (2026-12-07) - the fix-now branch writes the `Root cause` / `Already exists` / `Fix targets` lines before coding the fix; a deliberate symptom fix opens the ticket of its cause (step in `recurring-bug-root-cause/reference/root-cause-first.md`)

- 1.1.1 (2026-08-08) - dropped the fictional example projects from the precedence note

- 1.1.0 (2026-07-21) - recurrence check made mechanical (git log command, count stated even when zero); eval runs showed agents skipping it

- 1.0.0 (2026-06-19) - initial release: project-agnostic generalization of the add-bug workflow into full triage (repro → root-cause → decision → confirmation)
