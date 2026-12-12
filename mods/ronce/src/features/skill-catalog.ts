import type { CatalogSkill } from '../../types'
import { expandHome, isAbsolutePath } from '../policy/paths.ts'

/** Shorter triggers match too much incidental vocabulary to mean anything. */
const MIN_TRIGGER_LENGTH = 4
const PLUGIN_ROOT = '{pluginRoot}'

const asTriggers = (texts: readonly string[]): string[] =>
  texts.map(trigger => trigger.toLowerCase().trim()).filter(trigger => trigger.length >= MIN_TRIGGER_LENGTH)

/** The quoted strings of a description ("…" or « … »), in lower case. */
function quotedOf(description: string): string[] {
  return asTriggers([...description.matchAll(/"([^"]+)"|«\s*([^»]+?)\s*»/g)].map(m => m[1] ?? m[2] ?? ''))
}

/**
 * A skill from its SKILL.md text; null without a frontmatter description. CRLF files read like LF ones.
 * `path`, when given, is where the text was read, for the skill gate to point to.
 */
export function parseSkill(name: string, text: string, namespace?: string, path?: string): CatalogSkill | null {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1]
  const description = frontmatter && /description:\s*([^\r\n]*)/.exec(frontmatter)?.[1]
  if (!description) return null
  const explicit = quotedOf(description)
  return {
    name,
    ...(namespace ? { namespace } : {}),
    triggers: [...explicit, ...asTriggers(name.split('-'))],
    explicit,
    ...(path ? { path } : {}),
  }
}

/** One skill per name, the first source holding it winning: a project's own copy outranks the plugin's. */
export function mergeCatalogs(catalogs: readonly CatalogSkill[][]): CatalogSkill[] {
  const seen = new Set<string>()
  return catalogs.flat().filter(skill => {
    if (seen.has(skill.name)) return false
    seen.add(skill.name)
    return true
  })
}

const qualifiedName = (skill: CatalogSkill): string => (skill.namespace ? `${skill.namespace}:${skill.name}` : skill.name)

/** The names of the skills with most triggers in the prompt, at most `max`, none when nothing matches. */
export function catalogMatches(skills: readonly CatalogSkill[], prompt: string, max: number): string[] {
  const text = prompt.toLowerCase()
  return skills
    .map(skill => ({ name: qualifiedName(skill), hits: skill.triggers.filter(trigger => text.includes(trigger)).length }))
    .filter(scored => scored.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, max)
    .map(scored => scored.name)
}

/** Worded as a fact: the model reads it as information, not as an order from a tool. */
export function catalogText(names: readonly string[]): string {
  return `<skill-reminder>\nSkills dont les déclencheurs figurent dans cette demande : ${names.join(', ')}.\n</skill-reminder>`
}

/** A source directory made absolute: `{pluginRoot}` and `~` expanded, anything else from the repository root. */
export function catalogDir(dir: string, pluginRoot: string, repoRoot: string, home: string | undefined): string {
  if (dir.startsWith(PLUGIN_ROOT)) return `${pluginRoot}${dir.slice(PLUGIN_ROOT.length)}`
  const expanded = expandHome(dir, home)
  return isAbsolutePath(expanded) ? expanded : `${repoRoot}/${expanded}`
}
