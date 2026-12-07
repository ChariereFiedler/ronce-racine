#!/usr/bin/env tsx
/**
 * How often the catalog's triggers would make the skill gate require a skill, measured on the prompts people
 * actually typed: the user turns of the Claude Code transcripts under ~/.claude/projects, dated within the window,
 * each counted once. Prints counts only, never a prompt.
 *
 * What it does not see: the project's own declarations (`skillHints`, `ticket.skill`), which add requirements, and
 * subagent briefs, which live in other files. It measures how often the gate speaks, not whether it was right to.
 *   npx tsx tools/skill-gate-rate.ts [--days 30] [--skills skills] [--projects ~/.claude/projects] [--top 2]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { CatalogSkill } from '../mods/ronce/types'
import { parseSkill } from '../mods/ronce/src/features/skill-catalog.ts'
import { catalogRequirements, gateScore } from '../mods/ronce/src/features/skill-gate.ts'

const DAY_MS = 86_400_000
/** Past this size a transcript is a runaway session; reading it whole would not fit in a string. */
const MAX_TRANSCRIPT_BYTES = 200_000_000
/** A prompt this long is a pasted brief or document rather than a request typed at the prompt. */
export const LONG_PROMPT_CHARS = 2000
const THRESHOLDS = [1, 2, 3, 4, 5]
const TOP_SKILLS = 10
/** Turns that carry no typed request: command echoes, interruptions, caveats the CLI injects. */
const NOT_TYPED = /^(<|\[Request interrupted|Caveat:)/

export type TypedPrompt = { id: string; text: string }

type Turn = { type?: string; uuid?: string; timestamp?: string; isSidechain?: boolean; isMeta?: boolean; message?: { content?: unknown } }

/**
 * The prompts a person typed in one transcript (JSONL) since `since` (ms): user turns of the main loop holding plain
 * text, with their id, so a turn a resumed session copied is counted once.
 */
export function typedPrompts(jsonl: string, since = 0): TypedPrompt[] {
  const prompts: TypedPrompt[] = []
  for (const line of jsonl.split('\n')) {
    if (!line.includes('"type":"user"')) continue
    try {
      const turn = JSON.parse(line) as Turn
      const content = turn.message?.content
      if (turn.type !== 'user' || turn.isSidechain || turn.isMeta || typeof content !== 'string' || NOT_TYPED.test(content)) continue
      if (Date.parse(turn.timestamp ?? '') < since) continue
      prompts.push({ id: turn.uuid ?? `${prompts.length}:${content}`, text: content })
    } catch {
      // A line cut by a crash is not a prompt.
    }
  }
  return prompts
}

export type Rate = { minScore: number; gated: number; gatedShort: number }

/** For each floor, how many prompts would require at least one skill, and how many of those are short. */
export function gateRates(prompts: readonly string[], skills: readonly CatalogSkill[], thresholds: readonly number[]): Rate[] {
  // Scored once: a prompt's best score decides every floor.
  const best = prompts.map(prompt => ({ score: Math.max(0, ...skills.map(skill => gateScore(skill, prompt))), isShort: prompt.length <= LONG_PROMPT_CHARS }))
  return thresholds.map(minScore => {
    const gated = best.filter(entry => entry.score >= minScore)
    return { minScore, gated: gated.length, gatedShort: gated.filter(entry => entry.isShort).length }
  })
}

function argument(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`)
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1]! : fallback
}

function readCatalog(dir: string): CatalogSkill[] {
  return readdirSync(dir).flatMap(name => {
    try {
      const skill = parseSkill(name, readFileSync(join(dir, name, 'SKILL.md'), 'utf8'), 'ronce-racine')
      return skill ? [skill] : []
    } catch {
      return []
    }
  })
}

/** Every prompt typed since `since`, once each, from the transcripts touched since then. */
function readPrompts(root: string, since: number): string[] {
  const byId = new Map<string, string>()
  for (const project of readdirSync(root)) {
    const dir = join(root, project)
    if (!statSync(dir).isDirectory()) continue
    for (const file of readdirSync(dir).filter(name => name.endsWith('.jsonl'))) {
      const path = join(dir, file)
      const stat = statSync(path)
      if (stat.mtimeMs < since || stat.size > MAX_TRANSCRIPT_BYTES) continue
      for (const prompt of typedPrompts(readFileSync(path, 'utf8'), since)) byId.set(prompt.id, prompt.text)
    }
  }
  return [...byId.values()]
}

const percent = (part: number, whole: number): string => `${whole === 0 ? 0 : ((100 * part) / whole).toFixed(1)} %`

function main(): void {
  const days = Number(argument('days', '30'))
  const skills = readCatalog(argument('skills', 'skills'))
  const prompts = readPrompts(argument('projects', join(homedir(), '.claude/projects')), Date.now() - days * DAY_MS)
  const short = prompts.filter(prompt => prompt.length <= LONG_PROMPT_CHARS).length
  process.stdout.write(`${prompts.length} prompts sur ${days} jours (${short} courts), ${skills.length} skills\n`)
  for (const rate of gateRates(prompts, skills, THRESHOLDS)) {
    process.stdout.write(
      `minScore ${rate.minScore} : ${rate.gated} prompts exigent un skill (${percent(rate.gated, prompts.length)}), ` +
        `dont ${rate.gatedShort} courts (${percent(rate.gatedShort, short)} des courts)\n`,
    )
  }
  const minScore = Number(argument('top', '2'))
  const counts = new Map<string, number>()
  for (const prompt of prompts) {
    for (const name of catalogRequirements(skills, prompt, { minScore, max: Number.POSITIVE_INFINITY })) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  process.stdout.write(`\nSkills les plus exigés à minScore ${minScore} :\n`)
  for (const [name, count] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, TOP_SKILLS)) process.stdout.write(`  ${count}  ${name}\n`)
}

// Compare URLs rather than parse paths: the separator differs on win32.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
