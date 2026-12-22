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
| One API response, decoded body | 500 KB | above the budget |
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
4. **Cold open**: a fresh browser context (no cache, no storage, no service
   worker), navigate to the screen, time to network idle, total bytes fetched.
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
must not change what it validates. It needs Playwright where the project already
has it; otherwise use the project's E2E runner the same way.

```js
// probe.mjs - node probe.mjs <url> [<click-selector> <ready-selector>]
import { chromium } from 'playwright'

const BUDGET_BYTES = 500 * 1024
const [url, clickSelector, readySelector] = process.argv.slice(2)

const browser = await chromium.launch()
const context = await browser.newContext() // fresh: no cache, no storage
const page = await context.newPage()
const calls = []
page.on('requestfinished', async (request) => {
  if (!['fetch', 'xhr'].includes(request.resourceType())) return
  const response = await request.response()
  const body = await response.body().catch(() => Buffer.alloc(0))
  calls.push({ route: request.method() + ' ' + request.url(), status: response.status(),
    bytes: body.length, ms: Math.round(request.timing().responseEnd) })
})

const coldStart = Date.now()
await page.goto(url, { waitUntil: 'networkidle' })
console.log('cold open to network idle:', Date.now() - coldStart, 'ms')

if (clickSelector) {
  const navStart = Date.now()
  await page.click(clickSelector)
  await page.locator(readySelector).waitFor()
  await page.waitForLoadState('networkidle')
  console.log('in-app navigation to ready:', Date.now() - navStart, 'ms')
}

for (const call of calls) {
  const flag = call.bytes > BUDGET_BYTES ? '  OVER BUDGET' : ''
  console.log(call.status, call.route, call.bytes, 'bytes', call.ms, 'ms' + flag)
}
await browser.close()
```

A single route, no browser:
`curl -s -o /dev/null -H 'Accept-Encoding: identity' -w '%{size_download} bytes %{time_total}s\n' <url>`.
With Playwright MCP, `browser_network_requests` lists the calls a screen made;
size each API call by replaying it with the `curl` above.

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
