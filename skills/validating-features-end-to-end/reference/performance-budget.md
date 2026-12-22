# Performance budget - measured before "done"

The one place the budget, the measurements and the method are written down.
Other skills (implementation, rendering check, review) point here instead of
restating it.

1. [Why it is a validation step](#why-it-is-a-validation-step)
2. [Budgets](#budgets)
3. [What to measure, per screen and route](#what-to-measure-per-screen-and-route)
4. [Method: a headless probe](#method-a-headless-probe)
5. [Reading the numbers honestly](#reading-the-numbers-honestly)
6. [What goes in the delivery evidence](#what-goes-in-the-delivery-evidence)

## Why it is a validation step

Unit tests, typecheck, lint and screenshots measure neither bytes nor
milliseconds. A list endpoint that returns every row of a table passes all of
them on a seed of a few dozen rows, then ships megabytes per screen once the
table holds production volume - and the owner finds out by using the screen.
The failure is cheap to detect at delivery time and expensive afterwards, so
the measurement is part of "done", not an optimisation for later.

## Budgets

The project's own budgets win. Failing those, these defaults:

| Measure | Default budget | It is a finding when |
|---|---|---|
| One API response or server-rendered document, decoded body | 500 KB | above the budget |
| A list endpoint | server-side limit with a capped page size, filter and sort executed by the query | the route can return every row, **whatever its size on the test data** |
| Cold open, fresh context, production build | 2 s to network idle | above the budget |
| In-app navigation to the screen, or switching entity | 500 ms to the screen's ready state | above the budget |
| A secondary component (switcher, dropdown, badge, counter, previous/next) | fetches only what it shows | it downloads a collection to show one neighbour or one count |

An unbounded list is a finding on its own: its size on the seed says nothing
about its size in production. The same goes for a client-side
`filter`/`sort`/`find`/`slice` over a collection fetched whole.

## What to measure, per screen and route

For every screen and every API route the change touches:

1. **Each API response the screen loads**: method, route, status, decoded body
   size in bytes, row count when it is a list, duration. Include the requests
   fired on mount by components that are not the screen's subject.
2. **Bounds of each list endpoint**: read the handler and its query. Is there a
   server-side limit with a cap the client cannot lift? Are filter and sort
   query parameters executed by the query, or applied after loading everything?
3. **Volume**: the row count on the test data, and the production count when it
   is known (or a realistic seed). State the extrapolation: rows × bytes per row.
4. **Cold open**: a fresh browser context (no cache, no service worker, no
   storage except the session), navigate to the screen, time to network idle,
   total bytes fetched.
5. **In-app navigation**: from an already-open screen, the action a user takes
   to reach the touched screen (a link, a tab, an entity switcher), timed to the
   screen's ready marker.
6. **Secondary components**: list the requests each widget fires. A switcher
   needs the neighbours of the current item under the current filter and sort,
   so it asks the server for those; a badge asks for a count. A widget that
   downloads the collection is a finding even when the screen feels fast.
7. **Before/after** when the change is a fix: the same measures on the base
   commit and on the change, side by side.

## Method: a headless probe

Write the probe **outside the working tree** (a temp directory): a validation
must not change what it validates. **Run it from the root of the project** that
has Playwright (`playwright` or `@playwright/test`), which is where it is
resolved from; otherwise use the project's E2E runner the same way.

```js
// probe.mjs - node <temp-dir>/probe.mjs <url> [<click-selector> <ready-selector>]
// STORAGE_STATE=<file>: a saved Playwright session, for a screen behind a login
import { createRequire } from 'node:module'

const BUDGET_BYTES = 500 * 1024
const QUIET_MS = 500
const SETTLE_LIMIT_MS = 15_000
const POLL_MS = 50
const [url, clickSelector, readySelector] = process.argv.slice(2)

const projectRequire = createRequire(process.cwd() + '/package.json')
const loadPlaywright = () => {
  try { return projectRequire('playwright') } catch { return projectRequire('@playwright/test') }
}

const browser = await loadPlaywright().chromium.launch()
// Fresh context: no cache, no service worker, no storage but the session.
const context = await browser.newContext({ storageState: process.env.STORAGE_STATE })
const page = await context.newPage()

const calls = []
const inFlight = new Set()
let lastActivity = Date.now()
// `document` too: a server-rendered list ships its rows in the page itself.
const isMeasured = (request) => ['document', 'fetch', 'xhr'].includes(request.resourceType())
const isRedirect = (response) => response.status() >= 300 && response.status() < 400
const label = (request) => request.method() + ' ' + request.url()

page.on('request', (request) => {
  if (request.resourceType() === 'eventsource') return // stays open by design
  inFlight.add(request)
  lastActivity = Date.now()
})
page.on('requestfailed', (request) => {
  if (isMeasured(request)) calls.push({ status: 'FAILED', route: label(request) })
  inFlight.delete(request)
  lastActivity = Date.now()
})
page.on('requestfinished', async (request) => {
  lastActivity = Date.now()
  const response = isMeasured(request) ? await request.response() : null
  if (response && !isRedirect(response)) {
    const body = await response.body().catch(() => null)
    calls.push({ status: response.status(), route: label(request), bytes: body?.length,
      ms: Math.round(request.timing().responseEnd) })
  }
  inFlight.delete(request) // only once the size is recorded
})

// Playwright's own `networkidle` returns at once after a client-side navigation.
async function settle() {
  const limit = Date.now() + SETTLE_LIMIT_MS
  while (inFlight.size > 0 || Date.now() - lastActivity < QUIET_MS) {
    if (Date.now() > limit) {
      console.log('NOT SETTLED, still pending:', [...inFlight].map(label).join(', ') || 'constant traffic')
      return
    }
    await page.waitForTimeout(POLL_MS)
  }
}

const coldStart = Date.now()
await page.goto(url)
await settle()
console.log('cold open to last response:', lastActivity - coldStart, 'ms, landed on', page.url())

if (clickSelector) {
  if (await page.locator(readySelector).count() > 0) {
    throw new Error('ready-selector already matches before the click: use one only the target screen has')
  }
  const navStart = Date.now()
  lastActivity = navStart // or settle() returns before a request fired just after the click
  await page.click(clickSelector)
  await page.locator(readySelector).waitFor()
  console.log('in-app navigation to ready:', Date.now() - navStart, 'ms')
  await settle()
  console.log('in-app navigation to last response:', lastActivity - navStart, 'ms')
}

for (const { status, route, bytes, ms } of calls) {
  const size = bytes === undefined ? 'size UNREAD' : `${bytes} bytes ${ms} ms`
  console.log(status, route, size + (bytes > BUDGET_BYTES ? '  OVER BUDGET' : ''))
}
await browser.close()
```

- **Check the landing URL.** Without a session, a protected screen redirects to
  the login page, whose small responses all pass. Save a session with
  Playwright's `context.storageState({ path })`, outside the working tree, and
  delete the file afterwards: it holds credentials.
- **The ready selector belongs to the target only**: when switching entity, the
  detail container already matches, so select on the target's id or title.
- **A request fired after 500 ms of silence is missed** (long debounce, lazy
  widget): use a ready selector that only its response makes appear.
- `UNREAD`, `FAILED`, `NOT SETTLED`, an error status (an expired session answers
  `401` in a few bytes) and a screen with none of the API calls you expect are
  gaps to report, never a pass.

A single route, no browser:
`curl -s -o /dev/null -H 'Accept-Encoding: identity' -w '%{size_download} bytes %{time_total}s\n' <url>`.
With Playwright MCP, `browser_network_requests` lists the calls a screen made;
size each `GET` by replaying it with the `curl` above and the session's
credentials. Never replay a call that writes: take its size from the probe.

## Reading the numbers honestly

- **A dev server inflates cold times** (unbundled modules, on-the-fly
  transforms, no compression). Report a dev number as a dev number; when the
  number decides anything, measure a production build (the project's build plus
  its preview or start command).
- **Cold and cached are two numbers.** A screen fast only once cached is slow
  for every first visit and after every deploy. Report both.
- **One run is noise**: take the median of three cold opens.
- **Decoded size is the budget.** Compression shrinks the transfer, not what
  the browser parses and holds in memory.
- **What could not be measured is said.** No browser, no production build, no
  realistic volume: name the gap, never invent the number.

## What goes in the delivery evidence

One line per request, per screen, then the timings with their method:

| Screen | Request | Rows | Decoded size | Duration | Budget | Result |
|---|---|---|---|---|---|---|
| `<screen>` | `GET <route>` | `<n>` (prod `<n>`) | `<bytes>` | `<ms>` | `<budget>` | ok / over / unbounded |

Cold open `<ms>` (median of three, `<dev | production build>`), in-app
navigation `<ms>`, method `<probe | runner | curl>`. Before/after columns when
the change is a fix. An over-budget response or an unbounded list makes the
verdict "gap identified" unless the owner accepts it explicitly, and the
acceptance is written in the evidence.
