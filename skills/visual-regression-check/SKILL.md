---
name: visual-regression-check
description: Use when a UI change is about to be committed and its real rendering needs checking on desktop and mobile - "does it render well?", "does it display correctly?", "ça rend bien ?", "est-ce que ça s'affiche bien ?", suspected visual regression, layout/restyle changed, green tests but the rendering never seen.
version: 1.1.0
metadata:
  last-reviewed: 2026-12-22
  category: frontend
---

# Visual regression check - see the real rendering before commit

> If the current repo has a dedicated visual skill, it wins - it knows the pages, the snapshot harness, and the project commands.

## This skill vs. others

- **This skill** when: a UI change is ready to commit - you must see the **real rendering** (not just the tests) on desktop AND mobile, and catch anything broken
- **`validating-features-end-to-end`** instead if: the question is "does the feature *work*" (golden path, API, DB) - functional evidence, not rendering
- **`commit-readiness-review`** instead if: the question is "is it committable" (secrets, lint, debug leftovers)

## Principle

- **"Green tests ≠ correct rendering"**: typecheck/lint/unit do not see a broken grid, a mobile overflow, a never-mounted component, an `undefined` on screen. Vision detects them reliably.
- You are **not** asked for an aesthetic judgment but for detecting what is *broken*: overlapping layout, truncated text, overflow, an empty state showing `undefined`.
- **This is NOT a substitute for human visual testing**: it is a detection net before commit, not a design validation.

## Context to gather (before acting)

- **Which surfaces are affected**: from the diff, which pages/screens render the changed components. A shared component = check at least 2 consuming surfaces.
- **How to run the app** locally (dev command + URL/port) - read `package.json` / `Makefile` / the project config.
- **States to cover**: nominal + reachable ones - empty (filter with no results), error (500 response), loading if stable.
- **Viewports**: desktop **1280×720** + mobile **375×812** by default; adapt to the project's real breakpoints.

## Protocol

1. **Start the app** for real (dev command) and wait until it responds.
2. **Navigate** to each affected surface (`browser_navigate`).
3. **Capture each surface in each viewport**: `browser_resize` 1280×720 → `browser_take_screenshot`; then `browser_resize` 375×812 → screenshot. Save under a readable path (`<surface>-<viewport>-<state>.png`). **In the same pass, record the network**: `browser_network_requests` after each surface has loaded, then the size of each API call it lists and the time the surface took to settle. The browser is already open, so measuring costs one call; the budgets and how to read the numbers (an unbounded list, a widget fetching a whole collection, a dev-server cold time) belong to the performance budget of `validating-features-end-to-end` - apply it there, do not restate it here.
4. **Cover the states**: nominal, empty, error, loading (those reachable; flag the ones not reached).
5. **Inspect each capture** (vision) with the objective checklist below.
6. **Compare** to the expected rendering described by the ticket/diff, and to the project's snapshot harness if it exists. A comparison to the **state before the change** counts only if a before-capture exists: the same surfaces, same viewports, same states, captured on the pre-change code (`git stash` or a worktree on the base commit, steps 1-3 run a second time). Capture it before applying the change when you can, or skip that comparison and say so - your memory of how it looked is not a before-capture.

Inspection checklist:

```
- [ ] Nothing truncated, overlapping, overflowing; no horizontal scroll on mobile
- [ ] The expected change is visible (the component actually renders - orphan-component trap)
- [ ] Empty/error/loading states rendered, no undefined/NaN/raw i18n key on screen
- [ ] Text legible against the background (contrast), density consistent with neighboring surfaces
- [ ] Layout consistent on desktop AND mobile (both viewports re-read)
```

## Templates

Verdict to trace (MR description / report):

```
Surfaces checked: <list>
Viewports: desktop 1280×720 ✅ · mobile 375×812 ✅
States: nominal ✅ · empty ✅ · error ✅ · loading <✅/not reached>
Captures: <paths>
Requests: <surface> - <count> API calls, largest <size> (<route>), settled in <time> (<dev | production build>)
Anomalies: <fixed before commit / none>
Not checked: <unreachable state/surface - explicit>
```

## Traps & rationalizations

| Excuse | Reality |
|--------|---------|
| "The tests pass so the rendering is fine" | typecheck/lint/unit see neither a broken grid nor a never-mounted component. |
| "I looked on desktop, that's enough" | Mobile (375px) is blind spot #1: overflow and wrap only appear when narrow. |
| "No need for the empty/error state" | That is where `undefined`/`NaN`/raw i18n keys surface. One state = partial evidence. |
| "A human review will validate it" | This skill does not replace the human, but does not assume they will look: be the detection gate before commit. |
| "Rendering is my job, the payload is someone else's" | The screenshot that looks right can sit on a 5 MB response. The browser is open: record the requests in the same pass. |
| "It looked different before, I remember" | Memory is not a capture. Either a before-capture from the pre-change code exists, or the comparison was not made - say which. |

## Exit condition

- [ ] Desktop **and** mobile captures of each affected surface, read with the checklist
- [ ] Empty/error states checked or explicitly flagged as not checked
- [ ] Compared to the project's snapshot harness if it exists (intentional diff re-read, otherwise fixed)
- [ ] Before/after comparison made against a before-capture, or explicitly declared not made
- [ ] Network requests of each surface recorded with the captures (size of each API call, settle time) and handed to the performance budget
- [ ] Verdict + capture paths traced - never "it should render"

## Tooling

- Browser driving via Playwright MCP: `mcp__<server>__browser_navigate`, `mcp__<server>__browser_resize`, `mcp__<server>__browser_take_screenshot` (and `browser_snapshot` for the accessibility tree, `browser_network_requests` for the calls each surface made).
- Failing that: the project's E2E runner / visual snapshot harness (read its config).
- No dedicated script here: dev command and viewports are project-specific.
