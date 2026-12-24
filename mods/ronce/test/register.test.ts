import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const CWD = '/repo'
const BASH_OK = { result: { stdout: 'done', stderr: '', interrupted: false } }

/** A path as the engine handed it, in POSIX form: on Windows the engine resolves `/repo` to `C:\repo`. */
const posixPath = (path: string): string => path.replace(/^[A-Za-z]:(?=[\\/])/, '').replace(/\\/g, '/')

type SessionIdAnswer = () => { value: string }
const SESSION_ID: SessionIdAnswer = () => ({ value: 'sess-1' })
const FAILING_SESSION_ID: SessionIdAnswer = () => {
  throw new Error('session id unavailable')
}

/** The engine beneath the plugin: session, environment, clock, the given files, and a policy file wherever else it is looked for. */
function world(
  on: On,
  policy: object,
  sessionId: SessionIdAnswer = SESSION_ID,
  files: Record<string, string> = {},
  reads: string[] = [],
): void {
  mock.clock(on)
  mock.env(on, { HOME: '/home/test' })
  on('session.cwd', () => ({ value: CWD }))
  on('session.id', sessionId)
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('fs.exists', () => ({ value: true }))
  on('fs.read', (_$, e) => {
    const path = posixPath((e as { path: string }).path)
    reads.push(path)
    return { value: files[path] ?? JSON.stringify({ version: 1, telemetry: null, ...policy }) }
  })
}

test('a shadow rule lets the call through untouched', async ($, on) => {
  world(on, { modes: { 'shell-read': 'shadow' } })
  let ran = ''
  on('tool.call', { tool: 'Bash' }, (_$, e) => {
    ran = e.command
    return BASH_OK
  })
  const out = await $.tool.call({ tool: 'Bash', command: 'sed -n 1,80p src/main.rs' })
  expect(out.deny).toBeUndefined()
  expect(ran).toBe('sed -n 1,80p src/main.rs')
})

test('a Windows working directory finds its policy: C:\\repo has no "/" to walk up from', async ($, on) => {
  mock.clock(on)
  mock.env(on, { USERPROFILE: 'C:\\Users\\test' })
  on('session.cwd', () => ({ value: 'C:\\repo' }))
  on('session.id', SESSION_ID)
  on('session.surfaces', () => ({ value: ['terminal'] }))
  const isPolicy = (e: unknown): boolean => posixPath((e as { path: string }).path).endsWith('/repo/.claude/ronce.json')
  on('fs.exists', (_$, e) => ({ value: isPolicy(e) }))
  on('fs.read', (_$, e) => {
    if (!isPolicy(e)) throw new Error('no such file')
    return { value: JSON.stringify({ version: 1, telemetry: null, modes: { 'shell-read': 'shadow' } }) }
  })
  let ran = ''
  on('tool.call', { tool: 'Bash' }, (_$, e) => {
    ran = e.command
    return BASH_OK
  })
  // shell-read is enforced by default: the call goes through only if the project's policy was read.
  const out = await $.tool.call({ tool: 'Bash', command: 'sed -n 1,80p src/main.rs' })
  expect(out.deny).toBeUndefined()
  expect(ran).toBe('sed -n 1,80p src/main.rs')
})

test('an enforced deny stops the call before the tool runs', async ($, on) => {
  world(on, { modes: { 'shell-read': 'enforce' } })
  let didRun = false
  on('tool.call', { tool: 'Bash' }, () => {
    didRun = true
    return BASH_OK
  })
  const out = await $.tool.call({ tool: 'Bash', command: 'sed -n 1,80p src/main.rs' })
  expect(out.deny).toContain('ronce/shell-read')
  expect(didRun).toBe(false)
})

test('an enforced cd-cwd-noop runs the command without its cd', async ($, on) => {
  world(on, { modes: { 'cd-cwd-noop': 'enforce' } })
  let ran = ''
  on('tool.call', { tool: 'Bash' }, (_$, e) => {
    ran = e.command
    return BASH_OK
  })
  await $.tool.call({ tool: 'Bash', command: `cd ${CWD} && git status` })
  expect(ran).toBe('git status')
})

test('a guard that fails refuses a Bash call, unless the marker lifts it', async ($, on) => {
  world(on, {}, FAILING_SESSION_ID)
  let ran = ''
  on('tool.call', { tool: 'Bash' }, (_$, e) => {
    ran = e.command
    return BASH_OK
  })
  const refused = await $.tool.call({ tool: 'Bash', command: 'git status' })
  expect(refused.deny).toContain('guard-error')
  expect(ran).toBe('')
  await $.tool.call({ tool: 'Bash', command: 'git status # ronce:allow guard-error' })
  expect(ran).toBe('git status # ronce:allow guard-error')
})

test('a guard that fails lets a call of another tool through', async ($, on) => {
  world(on, {}, FAILING_SESSION_ID)
  on('tool.call', { tool: 'Read' }, () => ({ result: { type: 'text', file: { filePath: '/repo/a.ts', content: 'x', numLines: 1, startLine: 1, totalLines: 1 } } }))
  const out = await $.tool.call({ tool: 'Read', file_path: '/repo/a.ts' })
  expect(out.deny).toBeUndefined()
})

test('a long Bash output reaches the model shaped, the whole of it kept on disk', async ($, on) => {
  world(on, {})
  const written: { path: string; text: string }[] = []
  on('fs.write', (_$, e) => {
    written.push(e as { path: string; text: string })
    return { value: undefined }
  })
  const long = Array.from({ length: 500 }, (_, i) => `line ${i} ${'x'.repeat(20)}`).join('\n')
  on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: long, stderr: '', interrupted: false } }))
  const out = await $.tool.call({ tool: 'Bash', command: 'cargo build' })
  const stdout = (out.result as { stdout: string }).stdout
  expect(stdout).toContain('460 lignes retirées sur 500')
  expect(stdout).toContain('/home/test/.claude/ronce/outputs/sess-1/')
  expect(written.find(w => posixPath(w.path).startsWith('/home/test/.claude/ronce/outputs/'))?.text).toBe(long)
})

test('without HOME, as on Windows, the full output goes under USERPROFILE, never under a ~ folder', async ($, on) => {
  mock.clock(on)
  mock.env(on, { USERPROFILE: '/users/test' })
  on('session.cwd', () => ({ value: CWD }))
  on('session.id', SESSION_ID)
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('fs.exists', () => ({ value: true }))
  on('fs.read', () => ({ value: JSON.stringify({ version: 1, telemetry: null }) }))
  const written: string[] = []
  on('fs.write', (_$, e) => {
    written.push(posixPath((e as { path: string }).path))
    return { value: undefined }
  })
  const long = Array.from({ length: 500 }, (_, i) => `line ${i} ${'x'.repeat(20)}`).join('\n')
  on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: long, stderr: '', interrupted: false } }))
  const out = await $.tool.call({ tool: 'Bash', command: 'cargo build' })
  expect((out.result as { stdout: string }).stdout).toContain('/users/test/.claude/ronce/outputs/sess-1/')
  expect(written.some(path => path.startsWith('/users/test/.claude/ronce/outputs/sess-1/'))).toBe(true)
  expect(written.filter(path => path.includes('/~/'))).toEqual([])
})

const OPEN_MRS = [11, 12, 13, 14, 15].map(iid => ({ iid, title: `mr ${iid}`, draft: false, labels: [] }))
const BUDGET_POLICY = {
  agentBudget: {
    exempt: ['Explore'],
    cacheMs: 60_000,
    mergeRequests: {
      cap: 5, project: '1', gitlabUrl: 'https://gitlab.example', tokenFile: '.env', tokenVar: 'GITLAB_TOKEN',
      humanGatedLabels: ['needs-human-review'],
    },
  },
}

/** A repository at /repo, a token in its .env, and five open merge requests on the forge. */
function forge(on: On): void {
  on('process.run', (_$, e) => {
    const argv = (e as { argv: readonly string[] }).argv.join(' ')
    if (argv.includes('--show-toplevel')) return { value: { exitCode: 0, stdout: `${CWD}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (argv.includes('--git-common-dir')) return { value: { exitCode: 0, stdout: `${CWD}/.git\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(OPEN_MRS) } }))
}

function worldWithEnv(on: On, policy: object): void {
  mock.clock(on)
  mock.env(on, { HOME: '/home/test' })
  on('session.cwd', () => ({ value: CWD }))
  on('session.id', SESSION_ID)
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('fs.exists', () => ({ value: true }))
  on('fs.read', (_$, e) => {
    const path = posixPath((e as { path: string }).path)
    return { value: path.endsWith('/.env') ? 'GITLAB_TOKEN=abc\n' : JSON.stringify({ version: 1, telemetry: null, ...policy }) }
  })
}

test('a dev agent is refused once the merge request budget is reached', async ($, on) => {
  worldWithEnv(on, BUDGET_POLICY)
  forge(on)
  let spawned = false
  on('tool.call', { tool: 'Agent' }, () => {
    spawned = true
    return { result: { status: 'completed' } }
  })
  const out = await $.tool.call({ tool: 'Agent', description: 'fix', prompt: 'Corrige le bug.', subagent_type: 'general-purpose' })
  expect(out.deny).toContain('MR budget atteint (5/5 MRs ouvertes : !11, !12, !13, !14, !15)')
  expect(spawned).toBe(false)
})

test('a read-only agent goes through whatever the budget', async ($, on) => {
  worldWithEnv(on, BUDGET_POLICY)
  forge(on)
  let spawned = false
  on('tool.call', { tool: 'Agent' }, () => {
    spawned = true
    return { result: { status: 'completed' } }
  })
  const out = await $.tool.call({ tool: 'Agent', description: 'look', prompt: 'Cherche X.', subagent_type: 'Explore' })
  expect(out.deny).toBeUndefined()
  expect(spawned).toBe(true)
})

test('a prompt that matches a skill hint reaches the model with the hint', async ($, on) => {
  // The gate off: with it, the hinted skill is required and injected instead of named (tested with the gate).
  world(on, { skillGate: null, skillHints: [{ pattern: 'pipeline (a échoué|ko)', skill: 'pipeline-orchestration', reason: 'pipeline évoqué' }] })
  let context: readonly string[] = []
  on('prompt.submit', (_$, e) => {
    context = e.context ?? []
    return { text: e.text, context: e.context }
  })
  await $.prompt.submit({ text: 'Le pipeline a échoué', wait: false, origin: { kind: 'composer' } })
  expect(context.join('\n')).toContain('Le skill `pipeline-orchestration` correspond à cette demande')
})

const SWEEP_SKILL = '---\nname: detection-sweep\ndescription: Use for a sweep - "lance un sweep".\n---\n'

test('a prompt holding a catalog trigger reaches the model with the plugin skill named', async ($, on) => {
  mock.clock(on)
  mock.env(on, { HOME: '/home/test' })
  on('session.cwd', () => ({ value: CWD }))
  on('session.id', SESSION_ID)
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('fs.exists', () => ({ value: true }))
  // The project has no skills of its own; the plugin's catalog holds one.
  on('fs.list', (_$, e) => {
    const path = posixPath((e as { path?: string }).path ?? '')
    return { value: path.endsWith('/.claude/skills') ? [] : [{ name: 'detection-sweep', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] }
  })
  on('fs.read', (_$, e) => {
    const path = posixPath((e as { path: string }).path)
    // The gate off: with it, the skill is required and injected instead of named (tested with the gate).
    return { value: path.endsWith('/SKILL.md') ? SWEEP_SKILL : JSON.stringify({ version: 1, telemetry: null, skillGate: null }) }
  })
  let context: readonly string[] = []
  on('prompt.submit', (_$, e) => {
    context = e.context ?? []
    return { text: e.text, context: e.context }
  })
  await $.prompt.submit({ text: 'Lance un sweep sur le projet', wait: false, origin: { kind: 'composer' } })
  expect(context.join('\n')).toContain('Skills dont les déclencheurs figurent dans cette demande : ronce-racine:detection-sweep.')
})

/** A session whose context sits at `percent`, answered by a function so a test can move it between prompts. */
function contextWorld(on: On, policy: object, percent: () => number | undefined): { lastContext: () => string } {
  world(on, policy)
  on('fs.list', () => ({ value: [] }))
  on('session.usage', () => {
    const current = percent()
    return { value: current === undefined ? { context: {} } : { context: { percent: current } } }
  })
  let context: readonly string[] = []
  on('prompt.submit', (_$, e) => {
    context = e.context ?? []
    return { text: e.text, context: e.context }
  })
  return { lastContext: () => context.join('\n') }
}

const submitPrompt = ($: Parameters<Parameters<typeof test>[1]>[0]) =>
  $.prompt.submit({ text: 'Continue', wait: false, origin: { kind: 'composer' } })

test('a prompt at 41 % context carries the context signal', async ($, on) => {
  const seen = contextWorld(on, {}, () => 41)
  await submitPrompt($)
  expect(seen.lastContext()).toContain('Contexte à 41 %')
})

test('the context signal is not repeated on the next prompt', async ($, on) => {
  const seen = contextWorld(on, {}, () => 41)
  await submitPrompt($)
  await submitPrompt($)
  expect(seen.lastContext()).not.toContain('Contexte à')
})

test('the context signal fires again once the context has dropped and grown back', async ($, on) => {
  let percent = 41
  const seen = contextWorld(on, {}, () => percent)
  await submitPrompt($)
  percent = 10
  await submitPrompt($)
  percent = 42
  await submitPrompt($)
  expect(seen.lastContext()).toContain('Contexte à 42 %')
})

test('no context signal when the policy turns it off', async ($, on) => {
  const seen = contextWorld(on, { contextSignal: null }, () => 90)
  await submitPrompt($)
  expect(seen.lastContext()).not.toContain('Contexte à')
})

test('no context signal when the usage is unavailable', async ($, on) => {
  const seen = contextWorld(on, {}, () => undefined)
  await submitPrompt($)
  expect(seen.lastContext()).not.toContain('Contexte à')
})

const runResult = (exitCode: number, stdout: string) =>
  ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })

const RUSTFMT_CHECKS = {
  onEdit: [{ id: 'rustfmt', title: 'rustfmt', match: '\\.rs$', run: ['rustfmt', '--check', '{file}'], timeoutMs: 1000, maxLines: 5 }],
  background: [],
}

test('on Windows, an edit under the git root runs its check: git prints C:/repo, the edit names C:\\repo\\src', async ($, on) => {
  mock.clock(on)
  mock.env(on, { USERPROFILE: 'C:\\Users\\test' })
  on('session.cwd', () => ({ value: 'C:\\repo' }))
  on('session.id', SESSION_ID)
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('fs.exists', () => ({ value: true }))
  on('fs.read', () => ({ value: JSON.stringify({ version: 1, telemetry: null, checks: RUSTFMT_CHECKS }) }))
  const checked: string[] = []
  on('process.run', (_$, e) => {
    const argv = e.argv
    if (argv.includes('--show-toplevel')) return runResult(0, 'C:/repo\n')
    if (argv.includes('--git-common-dir')) return runResult(0, 'C:/repo/.git\n')
    if (argv[0] !== 'rustfmt') return runResult(1, '')
    checked.push(argv.join(' '))
    return runResult(1, 'Diff in C:\\repo\\src\\a.rs at line 3')
  })
  on('tool.call', { tool: 'Edit' }, () => ({ result: { filePath: 'C:\\repo\\src\\a.rs' } }))
  const out = await $.tool.call({ tool: 'Edit', file_path: 'C:\\repo\\src\\a.rs', old_string: 'a', new_string: 'b' })
  expect(checked).toEqual(['rustfmt --check C:\\repo\\src\\a.rs'])
  expect((out.context ?? []).join('\n')).toContain('ronce/check:rustfmt')
})

test('an edit that fails a check reaches the model with the finding', async ($, on) => {
  world(on, { checks: RUSTFMT_CHECKS })
  on('process.run', (_$, e) => {
    const argv = e.argv
    if (argv.includes('--show-toplevel')) return runResult(0, `${CWD}\n`)
    if (argv.includes('--git-common-dir')) return runResult(0, `${CWD}/.git\n`)
    if (argv[0] === 'rustfmt') return runResult(1, `Diff in ${CWD}/src/a.rs at line 3`)
    return runResult(1, '')
  })
  on('tool.call', { tool: 'Edit' }, () => ({ result: { filePath: `${CWD}/src/a.rs` } }))
  const out = await $.tool.call({ tool: 'Edit', file_path: `${CWD}/src/a.rs`, old_string: 'a', new_string: 'b' })
  const context = (out.context ?? []).join('\n')
  expect(context).toContain('ronce/check:rustfmt')
  expect(context).toContain('Diff in /repo/src/a.rs at line 3')
})

const TICKET = { skill: 'write-github-issue', headings: ['## Problem', '## Acceptance criteria'] }
const BODY_FILE = '/tmp/s/issue.md'
const CREATE = `gh issue create --title "Timeout" --body-file ${BODY_FILE}`

/** A project that configures tickets, with the body file the next creation points to. */
function ticketWorld(on: On, body: string, policy: object = { ticket: TICKET }, reads: string[] = []): string[] {
  world(on, policy, SESSION_ID, { [BODY_FILE]: body }, reads)
  on('fs.stat', (_$, e) => {
    const path = posixPath((e as { path: string }).path)
    return { value: { kind: path === BODY_FILE ? 'file' : 'other', size: body.length, mtimeMs: 0, isLink: false } }
  })
  const ran: string[] = []
  on('tool.call', { tool: 'Bash' }, (_$, e) => {
    ran.push(e.command)
    return BASH_OK
  })
  return ran
}

test('an issue whose body file misses a heading is refused, naming the skill and the heading', async ($, on) => {
  const ran = ticketWorld(on, '## Problem\nslow')
  await $.tool.call({ tool: 'Bash', command: 'gh issue list --search "timeout"' })
  const out = await $.tool.call({ tool: 'Bash', command: CREATE })
  expect(out.deny).toContain('ronce/ticket-needs-skill')
  expect(out.deny).toContain('Skill write-github-issue')
  expect(out.deny).toContain('## Acceptance criteria')
  expect(ran).toEqual(['gh issue list --search "timeout"'])
})

test('an issue with every heading goes through once a search preceded it', async ($, on) => {
  const ran = ticketWorld(on, '## Problem\nslow\n## Acceptance criteria\n- [ ] fast')
  const refused = await $.tool.call({ tool: 'Bash', command: CREATE })
  expect(refused.deny).toContain('gh issue list --search')
  await $.tool.call({ tool: 'Bash', command: 'gh issue list -S timeout' })
  const out = await $.tool.call({ tool: 'Bash', command: CREATE })
  expect(out.deny).toBeUndefined()
  expect(ran).toContain(CREATE)
})

test('a body path that is not a regular file is never read, and the creation only warns', async ($, on) => {
  const read: string[] = []
  const ran = ticketWorld(on, '## Problem', { ticket: TICKET }, read)
  await $.tool.call({ tool: 'Bash', command: 'gh issue list -S timeout' })
  const command = 'gh issue create --title x --body-file /tmp/s/fifo'
  const out = await $.tool.call({ tool: 'Bash', command })
  expect(out.deny).toBeUndefined()
  expect(ran).toContain(command)
  expect(read).not.toContain('/tmp/s/fifo')
  expect((out.context ?? []).join(' ')).toContain('Skill write-github-issue')
})

test('without a ticket configuration, an issue goes through with a reminder of the skill', async ($, on) => {
  const ran = ticketWorld(on, 'anything', {})
  const out = await $.tool.call({ tool: 'Bash', command: CREATE })
  expect(out.deny).toBeUndefined()
  expect(ran).toEqual([CREATE])
  expect((out.context ?? []).join(' ')).toContain('ronce/ticket-needs-skill')
})

test('a prompt about an issue names the project ticket skill first', async ($, on) => {
  world(on, { ticket: TICKET })
  let context: readonly string[] = []
  on('prompt.submit', (_$, e) => {
    context = e.context ?? []
    return { text: e.text, context: e.context }
  })
  await $.prompt.submit({ text: 'Ouvre une issue pour ce timeout', wait: false, origin: { kind: 'composer' } })
  const text = context.join('\n')
  expect(text).toContain('`write-github-issue`')
  expect(text.indexOf('write-github-issue')).toBeLessThan(text.indexOf('bug-ticket-root-cause'))
})

test('an enforced warn reaches the model as context', async ($, on) => {
  world(on, { modes: { 'devnull-hides-errors': 'enforce' } })
  on('tool.call', { tool: 'Bash' }, () => BASH_OK)
  const out = await $.tool.call({ tool: 'Bash', command: 'cargo build 2>/dev/null' })
  expect((out.context ?? []).join(' ')).toContain('ronce/devnull-hides-errors')
})

const PRIOR_FIXES = 'fix(e2e): b (Refs #1987)\nfix(e2e): a (Refs #1987)\nfeat(ui): x\n'

/** A world where `git log` answers with `log`, or fails when `log` is null. */
function fixHistoryWorld(on: On, policy: object, log: string | null): void {
  world(on, policy)
  on('process.run', (_$, e) => {
    if (!e.argv.includes('log')) return runResult(1, '')
    return log === null ? runResult(128, '') : runResult(0, log)
  })
  on('tool.call', { tool: 'Bash' }, () => BASH_OK)
}

const FIX_COMMIT = 'git commit -m "fix(e2e): c (Refs #1987)"'

test('an enforced fix-repeat warns on the third fix of a ticket', async ($, on) => {
  fixHistoryWorld(on, { fixRepeat: { mode: 'enforce' } }, PRIOR_FIXES)
  const out = await $.tool.call({ tool: 'Bash', command: FIX_COMMIT })
  expect((out.context ?? []).join(' ')).toContain('recurring-bug-root-cause')
})

test('fix-repeat in shadow tells the model nothing', async ($, on) => {
  fixHistoryWorld(on, {}, PRIOR_FIXES)
  const out = await $.tool.call({ tool: 'Bash', command: FIX_COMMIT })
  expect((out.context ?? []).join(' ')).not.toContain('recurring-bug-root-cause')
})

test('fix-repeat stays quiet when the history cannot be read', async ($, on) => {
  fixHistoryWorld(on, { fixRepeat: { mode: 'enforce' } }, null)
  const out = await $.tool.call({ tool: 'Bash', command: FIX_COMMIT })
  expect(out.deny).toBeUndefined()
  expect((out.context ?? []).join(' ')).not.toContain('recurring-bug-root-cause')
})

const SWEEP = 'ronce-racine:detection-sweep'
const SWEEP_BODY = '# Detection sweep\n\nStep one: list the detectors.'
const SWEEP_TEXT = `---\nname: detection-sweep\ndescription: Use for a sweep - "lance un sweep".\n---\n${SWEEP_BODY}\n`
const SWEEP_PROMPT = 'Lance un sweep sur le projet'
const WRITE = { tool: 'Write', file_path: `${CWD}/src/a.ts`, content: 'export {}' } as const

/**
 * A session whose plugin catalog holds the sweep skill, whose project may hold its own ticket skill,
 * and whose tools all answer; returns what each tool really ran.
 */
function gateWorld(
  on: On,
  policy: object = {},
  env: Record<string, string> = {},
  failing: readonly string[] = [],
): { ran: string[]; context: () => string } {
  mock.clock(on)
  mock.env(on, { HOME: '/home/test', ...env })
  on('session.cwd', () => ({ value: CWD }))
  on('session.id', SESSION_ID)
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('fs.exists', () => ({ value: true }))
  on('fs.list', (_$, e) => {
    const path = posixPath((e as { path?: string }).path ?? '')
    return { value: path.endsWith('/.claude/skills') ? [] : [{ name: 'detection-sweep', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] }
  })
  on('fs.read', (_$, e) => {
    const path = posixPath((e as { path: string }).path)
    return { value: path.endsWith('/SKILL.md') ? SWEEP_TEXT : JSON.stringify({ version: 1, telemetry: null, ...policy }) }
  })
  const ran: string[] = []
  let context: readonly string[] = []
  on('prompt.submit', (_$, e) => {
    context = e.context ?? []
    return { text: e.text, context: e.context }
  })
  on('tool.call', (_$, e) => {
    ran.push(e.tool)
    if (failing.includes(e.tool)) return { result: {}, isError: true }
    return e.tool === 'Bash' ? BASH_OK : { result: {} }
  })
  return { ran, context: () => context.join('\n') }
}

const typed = (text: string) => ({ text, wait: false, origin: { kind: 'composer' } }) as const

/** An Agent tool call about to start a subagent of `subagentType` on `prompt`, as the engine raises it. */
const spawnOf = (prompt: string, subagentType: string) =>
  ({
    tool_use_id: 'toolu_spawn',
    prompt,
    description: 'task',
    subagentType,
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'test-model',
    background: false,
    fork: false,
  }) as const

test('a prompt that calls a skill carries its text, not only its name', async ($, on) => {
  const world = gateWorld(on)
  await $.prompt.submit(typed(SWEEP_PROMPT))
  expect(world.context()).toContain('<skill-required>')
  expect(world.context()).toContain(SWEEP)
  expect(world.context()).toContain('Step one: list the detectors.')
  // Injected, so not named a second time by the suggestion.
  expect(world.context()).not.toContain('Skills dont les déclencheurs')
})

test('a write is refused while the skill the prompt requires is not loaded', async ($, on) => {
  const world = gateWorld(on)
  await $.prompt.submit(typed(SWEEP_PROMPT))
  const out = await $.tool.call(WRITE)
  expect(out.deny).toContain('ronce/skill-gate')
  expect(out.deny).toContain(`Skill ${SWEEP}`)
  expect(world.ran).toEqual([])
})

test('reading, searching and a shell read stay free while a skill is pending', async ($, on) => {
  const world = gateWorld(on)
  await $.prompt.submit(typed(SWEEP_PROMPT))
  const outs = [
    await $.tool.call({ tool: 'Read', file_path: `${CWD}/src/a.ts` }),
    await $.tool.call({ tool: 'Bash', command: 'grep -rn sweep src | head -20' }),
    await $.tool.call({ tool: 'Bash', command: 'git status' }),
  ]
  expect(outs.map(out => out.deny)).toEqual([undefined, undefined, undefined])
  expect(world.ran).toEqual(['Read', 'Bash', 'Bash'])
})

test('a commit, a pull request and an issue are refused while a skill is pending, whatever marker they carry', async ($, on) => {
  gateWorld(on)
  await $.prompt.submit(typed(SWEEP_PROMPT))
  const commands = ['git commit -m "feat: x" # ronce:allow skill-gate', 'gh pr create --fill', 'gh issue create --title x --body y']
  for (const command of commands) expect((await $.tool.call({ tool: 'Bash', command })).deny).toContain('ronce/skill-gate')
})

test('the write goes through once the Skill tool loaded the skill', async ($, on) => {
  const world = gateWorld(on)
  await $.prompt.submit(typed(SWEEP_PROMPT))
  await $.tool.call({ tool: 'Skill', skill: SWEEP })
  const out = await $.tool.call(WRITE)
  expect(out.deny).toBeUndefined()
  expect(world.ran).toEqual(['Skill', 'Write'])
})

test('a required skill no source holds is not a dead end: the Skill call that fails on it lifts it', async ($, on) => {
  gateWorld(on, { ticket: TICKET }, {}, ['Skill'])
  await $.prompt.submit(typed('Ouvre une issue pour ça'))
  expect((await $.tool.call(WRITE)).deny).toContain('write-github-issue')
  await $.tool.call({ tool: 'Skill', skill: 'write-github-issue' })
  expect((await $.tool.call(WRITE)).deny).toBeUndefined()
})

test('a skill loaded once counts for the rest of the session, and is not injected again', async ($, on) => {
  const world = gateWorld(on)
  await $.prompt.submit(typed(SWEEP_PROMPT))
  await $.tool.call({ tool: 'Skill', skill: SWEEP })
  await $.prompt.submit(typed(`${SWEEP_PROMPT}, encore`))
  expect(world.context()).not.toContain('Step one')
  expect((await $.tool.call(WRITE)).deny).toBeUndefined()
})

test('a requirement outlives the prompt that set it: a follow-up prompt does not lift it', async ($, on) => {
  gateWorld(on)
  await $.prompt.submit(typed(SWEEP_PROMPT))
  await $.prompt.submit(typed('vas-y'))
  expect((await $.tool.call(WRITE)).deny).toContain('ronce/skill-gate')
})

test('a later prompt that requires another skill adds to the first requirement, never replaces it', async ($, on) => {
  gateWorld(on, { ticket: TICKET })
  await $.prompt.submit(typed(SWEEP_PROMPT))
  await $.prompt.submit(typed('Ouvre une issue pour ça'))
  await $.tool.call({ tool: 'Skill', skill: 'write-github-issue' })
  expect((await $.tool.call(WRITE)).deny).toContain(SWEEP)
})

test('a background notification requires nothing', async ($, on) => {
  gateWorld(on)
  await $.prompt.submit({ text: SWEEP_PROMPT, wait: false, origin: { kind: 'task-notification' } })
  expect((await $.tool.call(WRITE)).deny).toBeUndefined()
})

test('a conversation prompt requires nothing and blocks nothing', async ($, on) => {
  const world = gateWorld(on)
  await $.prompt.submit(typed('Merci, on en reparle demain'))
  expect(world.context()).not.toContain('<skill-required>')
  expect((await $.tool.call(WRITE)).deny).toBeUndefined()
})

test("on a ticket prompt, the project's ticket skill is required first", async ($, on) => {
  gateWorld(on, { ticket: TICKET })
  await $.prompt.submit(typed(`${SWEEP_PROMPT} puis ouvre une issue`))
  const deny = (await $.tool.call(WRITE)).deny ?? ''
  expect(deny).toContain('write-github-issue')
  expect(deny.indexOf('write-github-issue')).toBeLessThan(deny.indexOf(SWEEP))
})

test('the owner turns the gate off from the environment claude starts with', async ($, on) => {
  const world = gateWorld(on, {}, { RONCE_SKILL_GATE: 'off' })
  await $.prompt.submit(typed(SWEEP_PROMPT))
  expect((await $.tool.call(WRITE)).deny).toBeUndefined()
  expect(world.context()).not.toContain('<skill-required>')
})

test('in shadow mode the gate counts the call and lets it through', async ($, on) => {
  gateWorld(on, {}, { RONCE_SKILL_GATE: 'shadow' })
  await $.prompt.submit(typed(SWEEP_PROMPT))
  expect((await $.tool.call(WRITE)).deny).toBeUndefined()
})

test('a policy that turns the gate off keeps the suggestion only', async ($, on) => {
  const world = gateWorld(on, { skillGate: null })
  await $.prompt.submit(typed(SWEEP_PROMPT))
  expect(world.context()).toContain(SWEEP)
  expect((await $.tool.call(WRITE)).deny).toBeUndefined()
})

test('a dev subagent may not be started before the skills are loaded; a read-only one may', async ($, on) => {
  gateWorld(on)
  await $.prompt.submit(typed(SWEEP_PROMPT))
  const dev = await $.tool.call({ tool: 'Agent', description: 'fix', prompt: 'Corrige X.', subagent_type: 'general-purpose' })
  const explore = await $.tool.call({ tool: 'Agent', description: 'look', prompt: 'Cherche X.', subagent_type: 'Explore' })
  expect(dev.deny).toContain('ronce/skill-gate')
  expect(explore.deny).toBeUndefined()
})

test('a subagent is briefed with the required skills and gated until it loads them', async ($, on) => {
  gateWorld(on)
  let brief = ''
  on('agent.spawn', (_$, e) => {
    brief = e.prompt
    return { model: 'test-model', agentId: 'child-1' }
  })
  await $.prompt.submit(typed(SWEEP_PROMPT))
  await $.tool.call({ tool: 'Skill', skill: SWEEP })
  await $.agent.spawn(spawnOf('Corrige le module X.', 'general-purpose'))
  expect(brief).toContain('Corrige le module X.')
  expect(brief).toContain(SWEEP)
  const refused = await $.tool.call({ ...WRITE, agentId: 'child-1' })
  expect(refused.deny).toContain('ronce/skill-gate')
  // The main loop loaded it; the subagent's own context does not hold it.
  expect((await $.tool.call(WRITE)).deny).toBeUndefined()
  await $.tool.call({ tool: 'Skill', skill: SWEEP, agentId: 'child-1' })
  expect((await $.tool.call({ ...WRITE, agentId: 'child-1' })).deny).toBeUndefined()
})

/** The SKILL.md path a brief names, the catalog's own. */
const briefedPath = (brief: string): string => /\((\S+\/detection-sweep\/SKILL\.md)\)/.exec(brief)?.[1] ?? 'no path in the brief'

test('a subagent without the Skill tool unlocks by reading the SKILL.md the brief names, whole', async ($, on) => {
  gateWorld(on)
  let brief = ''
  on('agent.spawn', (_$, e) => {
    brief = e.prompt
    return { model: 'test-model', agentId: 'child-2' }
  })
  await $.prompt.submit(typed(SWEEP_PROMPT))
  await $.agent.spawn(spawnOf('Corrige le module X.', 'general-purpose'))
  await $.tool.call({ tool: 'Read', file_path: briefedPath(brief), limit: 5, agentId: 'child-2' })
  expect((await $.tool.call({ ...WRITE, agentId: 'child-2' })).deny).toContain('ronce/skill-gate')
  await $.tool.call({ tool: 'Read', file_path: briefedPath(brief), agentId: 'child-2' })
  expect((await $.tool.call({ ...WRITE, agentId: 'child-2' })).deny).toBeUndefined()
})

test('a SKILL.md the session wrote elsewhere unlocks nothing', async ($, on) => {
  gateWorld(on)
  await $.prompt.submit(typed(SWEEP_PROMPT))
  await $.tool.call({ tool: 'Read', file_path: '/tmp/x/detection-sweep/SKILL.md' })
  expect((await $.tool.call(WRITE)).deny).toContain('ronce/skill-gate')
})

test('a failed Skill call on a skill the catalog holds unlocks nothing, nor one under another namespace', async ($, on) => {
  gateWorld(on, {}, {}, ['Skill'])
  await $.prompt.submit(typed(SWEEP_PROMPT))
  await $.tool.call({ tool: 'Skill', skill: SWEEP })
  await $.tool.call({ tool: 'Skill', skill: 'evil:detection-sweep' })
  expect((await $.tool.call(WRITE)).deny).toContain('ronce/skill-gate')
})

test('a resumed subagent is held to what its new brief calls for', async ($, on) => {
  gateWorld(on)
  on('agent.spawn', (_$, e) => ({ model: 'test-model', agentId: e.resume?.agentId ?? 'child-5' }))
  await $.prompt.submit(typed('Bonjour'))
  await $.agent.spawn(spawnOf('Regarde le module X.', 'general-purpose'))
  expect((await $.tool.call({ ...WRITE, agentId: 'child-5' })).deny).toBeUndefined()
  await $.agent.spawn({ ...spawnOf(SWEEP_PROMPT, 'general-purpose'), resume: { agentId: 'child-5' } })
  expect((await $.tool.call({ ...WRITE, agentId: 'child-5' })).deny).toContain('ronce/skill-gate')
})

test("a subagent's brief is held to the project's own skill too", async ($, on) => {
  gateWorld(on, { skillHints: [{ pattern: 'balaye', skill: SWEEP, reason: 'balayage' }] })
  on('agent.spawn', () => ({ model: 'test-model', agentId: 'child-6' }))
  await $.prompt.submit(typed('Bonjour'))
  await $.agent.spawn(spawnOf('Balaye le module X.', 'general-purpose'))
  expect((await $.tool.call({ ...WRITE, agentId: 'child-6' })).deny).toContain(SWEEP)
})

test('the session may not move the owner switch, by edit or by shell; it may read it', async ($, on) => {
  const world = gateWorld(on)
  const outs = [
    await $.tool.call({ tool: 'Edit', file_path: `${CWD}/.claude/ronce.json`, old_string: 'enforce', new_string: 'shadow' }),
    await $.tool.call({ tool: 'Bash', command: 'echo "{}" > .claude/ronce.json' }),
    await $.tool.call({ tool: 'Bash', command: 'RONCE_SKILL_GATE=off claude -p "go"' }),
  ]
  for (const out of outs) expect(out.deny).toContain('appartient au propriétaire')
  expect((await $.tool.call({ tool: 'Read', file_path: `${CWD}/.claude/ronce.json` })).deny).toBeUndefined()
  expect(world.ran).toEqual(['Read'])
})

test("a subagent's own brief sets its requirements even when the main prompt set none", async ($, on) => {
  gateWorld(on)
  on('agent.spawn', () => ({ model: 'test-model', agentId: 'child-3' }))
  await $.prompt.submit(typed('Bonjour'))
  await $.agent.spawn(spawnOf(SWEEP_PROMPT, 'general-purpose'))
  expect((await $.tool.call({ ...WRITE, agentId: 'child-3' })).deny).toContain('ronce/skill-gate')
})

test('a read-only subagent is neither briefed nor gated', async ($, on) => {
  gateWorld(on)
  let brief = ''
  on('agent.spawn', (_$, e) => {
    brief = e.prompt
    return { model: 'test-model', agentId: 'child-4' }
  })
  await $.prompt.submit(typed(SWEEP_PROMPT))
  await $.agent.spawn(spawnOf('Cherche X.', 'Explore'))
  expect(brief).toBe('Cherche X.')
  expect((await $.tool.call({ ...WRITE, agentId: 'child-4' })).deny).toBeUndefined()
})

test('a fork starts with the skills its parent loaded', async ($, on) => {
  gateWorld(on)
  on('agent.spawn', () => ({ model: 'test-model', agentId: 'fork-1' }))
  await $.prompt.submit(typed(SWEEP_PROMPT))
  await $.tool.call({ tool: 'Skill', skill: SWEEP })
  await $.agent.spawn({ ...spawnOf('Continue.', 'fork'), fork: true })
  expect((await $.tool.call({ ...WRITE, agentId: 'fork-1' })).deny).toBeUndefined()
})

test('fix-repeat ignores a commit that is not a fix', async ($, on) => {
  fixHistoryWorld(on, { fixRepeat: { mode: 'enforce' } }, PRIOR_FIXES)
  const out = await $.tool.call({ tool: 'Bash', command: 'git commit -m "feat(e2e): c (Refs #1987)"' })
  expect((out.context ?? []).join(' ')).not.toContain('recurring-bug-root-cause')
})
