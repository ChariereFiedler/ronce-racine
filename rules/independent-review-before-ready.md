---
version: 1.0.0
metadata:
  last-reviewed: 2026-12-08
---

# An independent review comes before "ready to review"

Before telling the owner a PR/MR is ready to review (or taking it out of draft), have a reviewer who did not write the code review the whole diff. The author's own check is not that review.

1. **Launch a fresh reviewer subagent** (`code-reviewer`) on the complete diff against the base branch. Give it the project's code rules and the owner's rules, and ask for design findings, not only the one concern you just worked on.
2. **Handle every finding**: fix it, or answer it in the PR with a reason. Run the project's code gate (lint, types, tests, whatever it defines) after the fixes.
3. **Announce the PR with the review's verdict and the gate's output.** No review output, no "ready".

The review covers design, not only security or correctness:

- **Duplication with neighbouring code, measured** (a duplication tool or a diff against the sibling module), not eyeballed. See `minimal-code`.
- **Database access outside the repository layer** (raw SQL in a service, a handler or a job). See `clean-architecture-deps`, `no-raw-sql-interpolation`.
- **Business rules decided inside a migration**, instead of in the domain. See `sql-migrations-discipline`.
- **Tables with no model** in the code that owns them.
- **A production operation with no runbook.**

When you brief an agent that writes code:

- Adding a second case to an existing mechanism: **extract the shared engine first**, then add the case on top of it. Never copy the first case.
- The PR launches a production operation (conversion, purge, backfill): **require a runbook** with prerequisites, pace, stop condition, verification, cleanup and rollback.

Why: a session announced a PR as ready after checking only production safety. The owner then found, in ten minutes, raw SQL outside the repository, SQL views and a business rule in a migration, two tables with no model, 72% duplication between two modules (a second case copied from the first), and no runbook for a production operation over millions of rows. He did the review the session owed him.
