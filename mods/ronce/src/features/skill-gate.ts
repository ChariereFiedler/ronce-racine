import type { CatalogSkill, GateLoop, GateState, Mode, RawCall, SkillGateConfig } from '../../types'
import { commandWords, forgeSubcommand, issueCreations } from '../policy/issue-command.ts'
import { baseName } from '../policy/paths.ts'

/** The loop key of the main conversation; a subagent's loop is keyed by its agent id. */
export const MAIN_LOOP = 'main'
export const SKILL_GATE_RULE = 'skill-gate'

/** An explicit trigger is worth two name words: it is the phrase the skill's author chose to be called by. */
const EXPLICIT_WEIGHT = 2
/** A trailing placeholder in a quoted trigger ("write tests for X") stands for whatever the prompt names. */
const TRAILING_PLACEHOLDER = /\s+(?:x|y|<[^>]*>|\.\.\.|…)$/
const MIN_EXPLICIT_LENGTH = 4
/** The tools that produce something: a file, a delegation. Read, Grep, Glob and the rest are never gated. */
const PRODUCING_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Agent'])
/** A forge's MCP tool that opens or merges a pull request, a merge request or an issue, or pushes files. */
const PRODUCING_MCP_TOOL = /^mcp__.+__(?:(?:create|open|merge)_(?:pull_request|merge_request|issue)|create_or_update_file|push_files)$/i
/** Git options before the subcommand that take a value as the next word. */
const GIT_OPTIONS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env', '--super-prefix'])
const FORGE_NOUNS = new Set(['pr', 'mr', 'issue'])
const FORGE_CREATE_VERBS = new Set(['create', 'new'])
const MERGE_REQUEST_PUSH_OPTION = 'merge_request.create'
const REVIEW_ENDPOINT = /(?:^|\/)(?:pulls|merge_requests)\/?$/
const API_WRITE_FLAGS = new Set(['-f', '-F', '--field', '--raw-field', '--input'])
const POLICY_FILE = /(?:^|\/)\.claude\/ronce\.json$/
const GATE_VARIABLE = 'RONCE_SKILL_GATE'
/** Programs that write the files they are given; a redirection is read apart. */
const FILE_WRITERS = new Set(['tee', 'cp', 'mv', 'rm', 'ln', 'truncate', 'install', 'dd', 'touch'])
const REDIRECTION = /^(?:\d?>>?|&>)/
const REDIRECTION_ALONE = /^(?:\d?>>?|&>)$/
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/

const EMPTY_LOOP: GateLoop = { required: [], latest: [], invoked: [] }

export const loopOf = (agentId: string | undefined): string => agentId ?? MAIN_LOOP

/** A skill's name without its plugin namespace: `ronce-racine:x` and `x` are the same skill. */
export const bareName = (skill: string): string => skill.slice(skill.lastIndexOf(':') + 1)

const sameSkill = (a: string, b: string): boolean => bareName(a) === bareName(b)

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const patterns = new Map<string, RegExp>()

/** A Unicode pattern compiled once: a prompt is scored against every skill of the catalog. */
function cachedPattern(source: string): RegExp {
  let pattern = patterns.get(source)
  if (!pattern) {
    pattern = new RegExp(source, 'u')
    patterns.set(source, pattern)
  }
  return pattern
}

/** A name word found as a whole word, plural allowed: "tests" is not found in "contests", "store" not in "restore". */
const holdsWord = (text: string, word: string): boolean =>
  cachedPattern(`(?<![\\p{L}\\p{N}])${escapeRegExp(word)}s?(?![\\p{L}\\p{N}])`).test(text)

const explicitPhrase = (trigger: string): string => trigger.replace(TRAILING_PLACEHOLDER, '').trim()

/** A phrase starting at a word: "write tests for" is not found in "rewrite tests for". Its end may run on. */
const holdsPhrase = (text: string, phrase: string): boolean => cachedPattern(`(?<![\\p{L}\\p{N}])${escapeRegExp(phrase)}`).test(text)

const isPhrase = (trigger: string): boolean => /\s/.test(trigger)

/**
 * How strongly a prompt calls a skill: `2 × explicit triggers + words`. An explicit trigger is a quoted
 * phrase of its description, of two words or more. A word is one of its folder name, four letters or
 * more, or a quoted single word: a description quoting "done" is describing, not giving a phrase to be
 * called by, and scoring it as a phrase gated every prompt that said "done".
 */
export function gateScore(skill: CatalogSkill, prompt: string): number {
  const text = prompt.toLowerCase()
  const explicit = skill.explicit ?? []
  const phraseHits = explicit
    .filter(isPhrase)
    .map(explicitPhrase)
    .filter(phrase => phrase.length >= MIN_EXPLICIT_LENGTH && holdsPhrase(text, phrase)).length
  const words = [...new Set([...explicit.filter(trigger => !isPhrase(trigger)), ...skill.triggers.filter(trigger => !explicit.includes(trigger))])]
  const wordHits = words.filter(word => holdsWord(text, word)).length
  return EXPLICIT_WEIGHT * phraseHits + wordHits
}

const qualifiedName = (skill: CatalogSkill): string => (skill.namespace ? `${skill.namespace}:${skill.name}` : skill.name)

/** The catalog skills a prompt requires, best first: those at `minScore` or above, at most `max`. */
export function catalogRequirements(skills: readonly CatalogSkill[], prompt: string, config: Pick<SkillGateConfig, 'minScore' | 'max'>): string[] {
  return skills
    .map(skill => ({ name: qualifiedName(skill), score: gateScore(skill, prompt) }))
    .filter(scored => scored.score >= config.minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, config.max)
    .map(scored => scored.name)
}

/** The project's own skills first (its hint, its ticket skill), then the catalog's; one entry per skill, at most `max`. */
export function mergeRequirements(declared: readonly string[], fromCatalog: readonly string[], max: number): string[] {
  const merged: string[] = []
  for (const skill of [...declared, ...fromCatalog]) {
    if (!merged.some(known => sameSkill(known, skill))) merged.push(skill)
  }
  return merged.slice(0, max)
}

const loop = (state: GateState, key: string): GateLoop => state[key] ?? EMPTY_LOOP

const union = (known: readonly string[], added: readonly string[]): string[] =>
  [...known, ...added.filter(skill => !known.some(k => sameSkill(k, skill)))]

/** The state once a prompt (or a brief) of `key` required `skills`: they add up over the session. */
export function withRequired(state: GateState, key: string, skills: readonly string[]): GateState {
  if (skills.length === 0) return state
  const current = loop(state, key)
  return { ...state, [key]: { ...current, required: union(current.required, skills), latest: [...skills] } }
}

/** The state once `key` loaded `skill`: it counts for the rest of the session, under any of its names. */
export function withInvoked(state: GateState, key: string, skill: string): GateState {
  const current = loop(state, key)
  return { ...state, [key]: { ...current, invoked: union(current.invoked, [skill]) } }
}

/**
 * A subagent's loop once it starts or resumes: the skills it must load added to what it already had, and those a
 * fork holds from its parent's conversation counted as loaded. What the loop recorded before is kept.
 */
export function withChild(state: GateState, child: string, required: readonly string[], inherited: readonly string[]): GateState {
  const current = loop(state, child)
  return {
    ...state,
    [child]: { required: union(current.required, required), latest: [...required], invoked: union(current.invoked, inherited) },
  }
}

/** A subagent's requirements: what its parent's latest prompt required, then what its own brief does, each capped on its own. */
export const childRequirements = (inherited: readonly string[], own: readonly string[]): string[] => union(inherited, own)

/** What `key` was asked to load and has not loaded yet. */
export function pendingSkills(state: GateState, key: string): string[] {
  const { required, invoked } = loop(state, key)
  return required.filter(skill => !invoked.some(done => sameSkill(done, skill)))
}

export const latestRequired = (state: GateState, key: string): string[] => [...loop(state, key).latest]
export const invokedSkills = (state: GateState, key: string): string[] => [...loop(state, key).invoked]

/** The git subcommand, past the global options (`-C <dir>`, `-c <k=v>`, `--git-dir <dir>`, `-P`…), repeated or not. */
function gitSubcommand(args: readonly string[]): { name: string | undefined; rest: string[] } {
  let at = 0
  while (args[at]?.startsWith('-')) at += GIT_OPTIONS_WITH_VALUE.has(args[at]!) ? 2 : 1
  return { name: args[at], rest: args.slice(at + 1) }
}

const asksForHelp = (args: readonly string[]): boolean => args.includes('--help') || args.includes('-h')

/** `git push -o merge_request.create`: GitLab opens a merge request from the push. */
const pushOpensMergeRequest = (args: readonly string[]): boolean =>
  args.some((arg, i) => (arg === '-o' || arg === '--push-option') && args[i + 1]?.startsWith(MERGE_REQUEST_PUSH_OPTION)) ||
  args.some(arg => arg.startsWith(`--push-option=${MERGE_REQUEST_PUSH_OPTION}`) || arg.startsWith(`-o${MERGE_REQUEST_PUSH_OPTION}`))

/** A forge API call that writes to a pull request or merge request endpoint (an issue one is `issueCreations`'). */
const apiOpensReview = (args: readonly string[]): boolean =>
  args.some(arg => REVIEW_ENDPOINT.test(arg.split(/[?#]/)[0]!)) && args.some((arg, i) => API_WRITE_FLAGS.has(arg) || (arg === '-X' && args[i + 1] === 'POST') || arg === '--method=POST' || (arg === '--method' && args[i + 1] === 'POST'))

/** One simple command that commits, or opens a pull request, a merge request or an issue. */
function publishes(words: readonly string[]): boolean {
  const program = baseName(words[0] ?? '')
  const args = words.slice(1)
  if (asksForHelp(args)) return false
  if (program === 'git') {
    const sub = gitSubcommand(args)
    return sub.name === 'commit' || (sub.name === 'push' && pushOpensMergeRequest(sub.rest))
  }
  if (program !== 'gh' && program !== 'glab') return false
  const [noun, verb, ...rest] = forgeSubcommand(args)
  if (noun === 'api') return apiOpensReview([verb ?? '', ...rest])
  return FORGE_NOUNS.has(noun ?? '') && FORGE_CREATE_VERBS.has(verb ?? '')
}

/** A call that writes a file, delegates, commits, or opens a pull request, a merge request or an issue. */
export function isProducingCall(call: RawCall): boolean {
  if (PRODUCING_TOOLS.has(call.tool) || PRODUCING_MCP_TOOL.test(call.tool)) return true
  if (call.tool !== 'Bash' || call.command === undefined) return false
  return commandWords(call.command).some(publishes) || issueCreations(call.command).length > 0
}

/** A path compared as a path: separators unified, `.` and `..` resolved, a Windows drive in lower case. */
export function normalizePath(path: string): string {
  const parts: string[] = []
  for (const part of path.replace(/\\/g, '/').split('/')) { // portability:allow separators unified first
    if (part === '..' && parts.length > 1) parts.pop()
    else if (part !== '.' && part !== '..' && !(part === '' && parts.length > 0)) parts.push(part)
  }
  const joined = parts.join('/') || '/'
  return /^[a-z]:\//i.test(joined) ? joined.toLowerCase() : joined
}

/**
 * The catalog skill a Read loads whole: the very SKILL.md the catalog read, with neither offset nor limit. A copy
 * elsewhere does not count, since the session can write one anywhere.
 */
export function skillReadWhole(call: { file_path?: string; offset?: unknown; limit?: unknown }, catalog: readonly CatalogSkill[]): string | null {
  if (call.file_path === undefined || call.offset !== undefined || call.limit !== undefined) return null
  const read = normalizePath(call.file_path)
  const skill = catalog.find(entry => entry.path !== undefined && normalizePath(entry.path) === read)
  return skill ? qualifiedName(skill) : null
}

/**
 * The skill a Skill call that failed still settles: only a required skill no source of the catalog holds, named
 * exactly. It cannot be loaded, and must not hold the session forever; a known skill must load for real.
 */
export function unloadableSkill(called: string, required: readonly string[], catalog: readonly CatalogSkill[]): string | null {
  return required.includes(called) && skillPath(called, catalog) === undefined ? called : null
}

/** A subagent type the gate leaves alone: named exactly, so a plugin's `x:Explore` is not taken for the built-in. */
export const isGateExempt = (subagentType: string | undefined, exempt: readonly string[]): boolean =>
  subagentType !== undefined && exempt.includes(subagentType)

const isPolicyFile = (path: string): boolean => POLICY_FILE.test(normalizePath(path))

/** A shell command that writes the policy file: a redirection to it, or a program that writes the files it names. */
function writesPolicyFile(words: readonly string[]): boolean {
  const program = baseName(words[0] ?? '')
  const redirected = words.some((word, i) => isPolicyFile(word.replace(REDIRECTION, '')) && (REDIRECTION.test(word) || REDIRECTION_ALONE.test(words[i - 1] ?? '')))
  const edits = (FILE_WRITERS.has(program) || (program === 'sed' && words.some(word => /^-[a-zA-Z]*i/.test(word) || word.startsWith('--in-place'))))
  return redirected || (edits && words.slice(1).some(isPolicyFile))
}

/**
 * A call that would move the owner's switch: an edit of `.claude/ronce.json`, a shell write to it, or a command
 * that names `RONCE_SKILL_GATE` (a nested session started with the gate off). Reading the policy stays free.
 */
export function touchesGateSwitch(call: RawCall): boolean {
  if (call.tool === 'Bash') return call.command !== undefined && (call.command.includes(GATE_VARIABLE) || commandWords(call.command).some(writesPolicyFile))
  return PRODUCING_TOOLS.has(call.tool) && call.file_path !== undefined && isPolicyFile(call.file_path)
}

/** The skill a slash command runs, when it names one of the catalog's. */
export function skillOfCommand(command: string, catalog: readonly CatalogSkill[]): string | null {
  return catalog.some(skill => sameSkill(qualifiedName(skill), command)) ? command : null
}

/** The SKILL.md path of a required skill, when the catalog read it. */
export function skillPath(skill: string, catalog: readonly CatalogSkill[]): string | undefined {
  return catalog.find(entry => sameSkill(qualifiedName(entry), skill))?.path
}

/** A skill's body without its frontmatter, cut at a line under `maxChars`, the rest left to its file. */
export function skillExcerpt(text: string, maxChars: number, path: string | undefined): string {
  const body = text.replace(FRONTMATTER, '').trim()
  if (body.length <= maxChars) return body
  const cut = body.slice(0, maxChars)
  const lastLine = cut.lastIndexOf('\n')
  const kept = lastLine > 0 ? cut.slice(0, lastLine) : cut
  return `${kept}\n[… ${body.length - kept.length} caractères de plus dans ${path ?? 'son SKILL.md'}]`
}

/**
 * The block a prompt carries for the skills it requires: what to do with them, then each one's text. In shadow
 * mode it does not claim a refusal the harness will not make.
 */
export function requiredSkillsText(entries: readonly { name: string; excerpt: string | null }[], mode: Mode): string {
  const names = entries.map(entry => entry.name).join(', ')
  const bodies = entries.map(entry =>
    entry.excerpt === null ? `## ${entry.name}\n(texte introuvable ici : le charger avec l'outil Skill)` : `## ${entry.name}\n${entry.excerpt}`,
  )
  const consequence = mode === 'enforce' ? ' : le harnais refuse ces appels tant qu\'ils ne sont pas chargés' : ''
  return [
    '<skill-required>',
    `Cette demande exige les skills : ${names}. Leur texte suit.`,
    `Les charger avec l'outil Skill avant d'écrire un fichier, de committer, d'ouvrir une PR ou une issue, ou de déléguer${consequence}. Lire et chercher restent libres.`,
    ...bodies,
    '</skill-required>',
  ].join('\n')
}

/** Appended to a subagent's brief: the skills it must load before it produces anything, and how without the Skill tool. */
export function subagentBrief(entries: readonly { name: string; path?: string }[]): string {
  const lines = entries.map(entry => `- ${entry.name}${entry.path ? ` (${entry.path})` : ''}`)
  return [
    '<skill-required>',
    'Cette tâche exige les skills suivants. Les charger avec l\'outil Skill avant tout Write, Edit, commit, PR, issue ou délégation ; sans outil Skill, lire leur SKILL.md en entier (Read sans offset ni limit). Le harnais refuse ces appels tant qu\'ils ne sont pas chargés.',
    ...lines,
    '</skill-required>',
  ].join('\n')
}

/** Why a producing call is refused: the skills to load, and that the gate is not the session's to lift. */
export function gateDenial(pending: readonly string[]): string {
  return [
    `cette demande exige ${pending.length > 1 ? 'les skills' : 'le skill'} ${pending.join(', ')}, pas encore chargé${pending.length > 1 ? 's' : ''} dans cette session.`,
    `Les charger avec l'outil Skill (${pending.map(skill => `Skill ${skill}`).join(', ')}), puis refaire cet appel. Lire et chercher restent libres.`,
    'Ce garde ne se lève pas depuis la session : seul le propriétaire le règle, au lancement de claude ou dans la politique du projet.',
  ].join(' ')
}

/** The owner's switch, read from the environment `claude` was started with: `off` or `shadow`, anything else leaves the policy's mode. */
export function effectiveGate(config: SkillGateConfig | null, override: string | undefined): SkillGateConfig | null {
  if (!config) return null
  const value = override?.trim().toLowerCase()
  if (value === 'off') return null
  if (value === 'shadow') return { ...config, mode: 'shadow' }
  return config
}
