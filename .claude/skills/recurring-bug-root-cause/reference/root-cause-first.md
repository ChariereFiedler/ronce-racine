# Root cause and what already exists

A short, mandatory step shared by the implementation, fix and review skills. It runs **before the first line of code** of a feature or a fix, and as a **blocking question** in review. It takes minutes; skipping it is how a few hundred lines get written to live with a defect that a few lines would have removed.

## Before writing code

1. **Name the constraint** that makes this code necessary, in one sentence: "the helper creates a new event loop per call, so a pooled client dies"; "the check cannot see runtime values, so I scan the source"; "the gate fails on existing violations, so I script a ratchet".
2. **Ask whether that constraint is itself the defect.** If it lives in this repository or its configuration, removing it is the default; living with it needs a stated reason.
3. **Search what already exists, in this order**: the standard library, a dependency already in the manifest, code already in the repository, a rule of a linter already wired in CI. Name what you looked at (doc page, `grep`, manifest), not "nothing found".
4. **Write the three lines** before the code, in the PR description, the ticket or the reply:

```
Root cause: <mechanism, not symptom>
Already exists: <stdlib / dependency / repo code that does it, or "none - searched <where>">
Fix targets: cause | symptom - <why>; if symptom, ticket for the cause: <link>
```

5. **A symptom fix is allowed only on purpose**: the cause is out of reach (third-party code, another team, a freeze). Say so on the `Fix targets` line and open the ticket for the cause in the same session.

## Signals that the code works around its own cause

- A registry, cache or map keyed by a context you control (loop, thread, request) so that an object survives a lifetime you could have changed.
- Code that re-implements what the stdlib or a dependency already offers (loop lifecycle, timeouts, retries, pooling, parsing).
- A static scan (regex over source) standing in for a check that could simply run and measure.
- A bespoke script plus an extra CI step where one rule of an existing linter or AST tool would gate the same thing.
- Size out of proportion with the request: hundreds of lines for "reuse X" or "forbid Y".

Example: a per-event-loop client registry (about 200 lines) was written to survive a helper that created a fresh event loop on every call; the standard library already shipped what keeps one durable loop per thread, and using it in the helper removed the constraint at its source.

## In review - a blocking question

**Does this change work around a defect instead of fixing it? Does it rewrite what the standard library or an existing dependency already does?** If yes, and the change does not carry the three lines above with a ticket for the cause, request changes. A green pipeline and a well-tested workaround do not answer the question.

## Rationalizations

| Excuse | Reality |
|--------|---------|
| "The helper is used everywhere, I can't touch it" | Every call site inherits the defect; fixing it once is cheaper than a workaround at each site. |
| "Out of scope for this ticket" | Then the fix targets the symptom on purpose: say so and open the ticket for the cause. |
| "The ticket asks for X, not for questioning the design" | Naming the constraint takes one sentence; a workaround costs every later reader. |
| "I know the stdlib, nothing does this" | Name the page or module you checked. Memory is not a search. |
| "The author already chose the approach" (review) | The reviewer checks the constraint, not only the code written to live with it. |
