---
name: frontend-fullstack-implementation
description: Use when implementing a frontend feature end-to-end - "implement the frontend for X", "add the X page", "implémente le frontend pour X", "ajoute la page X", structuring types/state/logic/UI layers, adding data-testid attributes, or avoiding subscription leaks. Use for any new screen or interactive component once the spec exists.
version: 1.2.0
metadata:
  last-reviewed: 2026-12-22
  category: frontend
---

# Frontend feature implementation - strict layer separation

> If the current repo has a specific implementation skill, it wins - it knows the stack, the paths, the fetch helpers and the project commands.

## This skill vs. others

- **This skill** when: coding a frontend feature end-to-end (page, screen, interactive component) from an existing spec
- **frontend-spec-call-site-audit** instead if: the spec/ticket is not written yet (call-site audit + acceptance criteria BEFORE implementing)
- **refactoring-shared-component-api** instead if: changing the public API of an already-shared component, with no new feature
- **writing-robust-tests** in addition: to cover the feature once implemented

## Principle

A frontend feature is built in **strictly separated layers**, in order, from model to presentation:

1. **types/models** - DTOs mirroring the API contract
2. **store/state** - shared state + actions (mutations), never scattered fetches
3. **composable/hook** - reusable logic derived from state
4. **page** - routing + selecting the state to display
5. **components** - pure presentation, driven by props

Three non-negotiable cross-cutting disciplines: **`data-testid` on every locator** (nothing is testable without a stable anchor), **cleanup of every subscription** (a `subscribe`/`watch`/listener without teardown leaks), and **lists bounded by the server** (a list endpoint is paged, filtered and sorted server-side; a widget asks the server for exactly what it shows). Logic **never** descends into the component.

## Context to gather (before acting)

- Framework + commands: read `package.json` / CI config for the `test`, `typecheck`, `lint` scripts
- **Read a neighbouring feature already shipped** and copy its conventions (layer naming, authenticated fetch helper, empty states, i18n) before inventing
- Project request helper: is there a wrapper (auth/JWT, 401 handling) to use instead of the raw HTTP call?
- Does the compiler check templates and props strictly? If not, manually check every prop passed

## Protocol

```
- [ ] 0. root cause + already exists + fix target written, before any code
- [ ] 1. types/models: DTOs mirroring the API contract, statuses as literal unions
- [ ] 2. store/state: minimal state (loading/error/data), actions = only mutation point, no raw fetch
- [ ] 3. composable/hook: derived values (computed), no state duplication
- [ ] 4. page: route + 4 explicit states (loading / error / empty / success), zero inline logic
- [ ] 5. components: pure presentation, typed props, no direct store access
- [ ] 6. data-testid on every locator (page, each state, each interactive element, list items)
- [ ] 7. cleanup: every subscription / watch / listener has its teardown
- [ ] 8. bounded lists: server-side paging/filter/sort, widgets fetch only what they show
- [ ] 9. validation: tests + typecheck + lint run, output pasted; payload and open time measured
```

### 0. Root cause and what already exists

Before the first layer: name the constraint that makes this code necessary, ask whether that constraint is the defect to fix, search the framework, the dependencies and the repo, then write the `Root cause` / `Already exists` / `Fix targets` lines. Step and signals: [`../recurring-bug-root-cause/reference/root-cause-first.md`](../recurring-bug-root-cause/reference/root-cause-first.md)

### 1. types/models

Types mirror the API contract (statuses as literal unions, ISO dates as `string`). If a generator exists (OpenAPI → types), use it; otherwise write them by hand.

### 2. store/state

Minimal state: data + `loading` + `error`. **Every mutation goes through an action**, never from the presentation layer. No derived data stored - derive it as `computed`. Go through the project fetch helper (auth, 401), not the raw HTTP call.

### 3. composable/hook

Encapsulates reusable logic (selecting the current item, `isEmpty`, filters) as derived values. No copy of the store state.

### 4. page

Wires the route, triggers loading, and renders **all four states** - each with a distinct `data-testid`:

```
loading  → data-testid="<domain>-loading"
error    → data-testid="<domain>-error"
empty    → data-testid="<domain>-empty"
success  → data-testid="<domain>-list"
```

No logic in the template: delegate to the composable.

### 5. components

Pure presentation: typed props in, events out. No direct store access. Reuse an existing component before creating a new one; check that no created component is orphaned (actually mounted somewhere).

### 6. data-testid

On **every locator**: page container, each state, each interactive element (button, input, link), each list item (`data-testid="<domain>-item-${id}"`). A locator by CSS class or by text is fragile - it breaks on the slightest restyle or label change.

### 7. subscription cleanup

Every subscription has an explicit teardown, on component unmount:
- manual subscription (`subscribe`, stream subscription) → keep the handle and release it
- watcher / effect → release its handle, or use an auto-disposed effect
- DOM listener / timer → `removeEventListener` / `clearInterval`
- framework-idiomatic mechanism (destroy signal, teardown hook) → use it systematically

### 8. bounded lists

The size of a screen is decided by the queries behind it, not by the test data:
- **list endpoint**: a page size with a cap the client cannot lift, filter and sort as query parameters executed by the query, a cursor or total in the response - never the whole table
- **no client-side filter/sort/find/slice over a collection fetched whole**: push the predicate into the query
- **secondary widgets ask for what they show**: an entity switcher asks for the neighbours of the current item under the current filter and sort; a badge or counter asks for a count; a dropdown searches with a limit. None of them reuses the full list endpoint
- if the backend lacks the bounded route, add it (or flag the gap) - do not compensate in the store

### 9. validation

```bash
npm run test       # or the project equivalent
npm run typecheck
npm run lint
```

Then measure what the screen costs - size of each API response, cold open and in-app navigation time - with the performance budget of `validating-features-end-to-end` (its single source: budgets, probe, method), and paste the numbers.

## Templates

- No file template: copy the structure of a neighbouring feature in the repo (naming conventions, fetch helper, empty states).

## Traps & rationalizations

| Excuse | Reality |
|--------|---------|
| "I'll put the logic straight in the component, it's faster" | Untestable, non-reusable logic that re-fetches on every mount. It lives in the store or the composable. |
| "I'll fetch directly, no need for the helper" | You lose auth, 401 handling and centralized error handling. Always the project helper. |
| "No need for data-testid, I'll target by text/class" | A locator by text breaks on the 1st translation, by class on the 1st restyle. data-testid on every locator. |
| "The subscription will clean itself up" | No: it leaks, accumulates callbacks and triggers updates on an unmounted component. Explicit teardown. |
| "Empty / error state, I'll do it later" | The 4 missing states are the most frequent regressions. All 4 from the page onward. |
| "The component accesses the store just to be faster" | Presentation↔state coupling: the component becomes untestable in isolation. Props in, events out. |
| "The list is small, I'll filter it client-side" | Small on the seed. In production the screen downloads the whole table on every open. The query filters, sorts and pages. |
| "The switcher can reuse the list endpoint to find previous/next" | Every detail page then downloads the collection to show two neighbours. Ask the server for the neighbours. |
| "Tests, typecheck and lint are green, so it's done" | None of them measures bytes or milliseconds. Measure the payload and the open time before announcing it. |

## Exit condition

- [ ] `Root cause` / `Already exists` / `Fix targets` lines written before the code; a symptom fix names the ticket of its cause
- [ ] Layers shipped in order: types → state → logic → page → components
- [ ] Every state mutation goes through an action; no raw fetch outside the project helper
- [ ] The 4 states (loading/error/empty/success) handled, each with a distinct `data-testid`
- [ ] `data-testid` on every locator (interactive + list items)
- [ ] Every subscription/watch/listener has a teardown; grep of subscriptions without cleanup = 0
- [ ] No orphaned component; zero logic in templates
- [ ] Every list endpoint the screen calls is paged, filtered and sorted server-side with a capped page size; no widget downloads a collection to show a neighbour or a count
- [ ] Tests + typecheck + lint run, output pasted - never "it should pass"
- [ ] Response sizes, cold open and in-app navigation time measured per the performance budget of `validating-features-end-to-end`, numbers pasted

## Tooling

- Reuse the current repo's scripts and commands (lint, typecheck, type generation). No generic tool provided here: detecting uncleaned subscriptions is framework-dependent - write it in the project skill.
