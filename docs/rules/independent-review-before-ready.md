# Rule - `independent-review-before-ready`

> A PR is not "ready to review" until a reviewer who did not write it has read the whole diff, and the announcement carries that review's verdict and the project gate's output.

| | |
|---|---|
| **Type** | Rule (always-on) |
| **Scope (`paths`)** | always active |
| **Version** | 1.0.0 |
| **Artifact** | [`rules/independent-review-before-ready.md`](../../rules/independent-review-before-ready.md) |
| **Paired agent** | [`code-reviewer`](../../agents/code-reviewer.md) |

## What it enforces

- Before announcing a PR/MR as ready, or taking it out of draft: launch a fresh `code-reviewer` subagent on the complete diff, with the project's code rules and the owner's rules in its brief.
- Handle every finding (fix it, or answer it in the PR with a reason), run the project's code gate if it has one, then announce the PR with the review's verdict and the gate's output.
- The review covers design: duplication with neighbouring code (measured), database access outside the repository layer, business rules in a migration, tables with no model, a production operation with no runbook.
- In a brief to an agent that writes code: a second case added to an existing mechanism means extracting the shared engine first; a PR that launches a production operation (conversion, purge, backfill) requires a runbook (prerequisites, pace, stop condition, verification, cleanup, rollback).

## Why it matters

The author checks what it just worked on. A session announced a PR as ready after verifying only production safety; the owner then found raw SQL outside the repository, SQL views and a business rule in a migration, two tables with no model, 72% duplication between two modules and no runbook for an operation over millions of rows, within ten minutes. A reviewer with no memory of writing the code, reading the full diff against the project's rules, finds those first, so the owner's review starts from a PR that has already been challenged.

## How to apply it

1. Diff against the base branch, then brief the reviewer with the diff, the project's rules and the owner's rules.
2. Ask for design findings explicitly, and ask for the duplication to be measured with a tool or a diff against the sibling module.
3. Fix or answer each finding, run the gate, and put the verdict and the gate output in the PR description or its announcement.

## Related

- Companion rule: [`minimal-code`](minimal-code.md) - reuse and extract before duplicating.
- Companion rule: [`clean-architecture-deps`](clean-architecture-deps.md) - no layer short-circuit.
- Companion rule: [`sql-migrations-discipline`](sql-migrations-discipline.md) - what a migration holds, and the runbook for bulk production data changes.
- Skill: [`merge-request-review`](../../skills/merge-request-review/) - reviewing a PR before merge.
