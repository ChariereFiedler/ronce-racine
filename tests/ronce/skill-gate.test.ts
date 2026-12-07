import { describe, expect, it } from 'vitest'
import type { CatalogSkill, SkillGateConfig } from '../../mods/ronce/types'
import { parseSkill } from '../../mods/ronce/src/features/skill-catalog.ts'
import {
  catalogRequirements,
  childRequirements,
  effectiveGate,
  gateDenial,
  gateScore,
  isGateExempt,
  isProducingCall,
  latestRequired,
  MAIN_LOOP,
  mergeRequirements,
  normalizePath,
  pendingSkills,
  requiredSkillsText,
  skillExcerpt,
  skillOfCommand,
  skillPath,
  skillReadWhole,
  subagentBrief,
  touchesGateSwitch,
  unloadableSkill,
  withChild,
  withInvoked,
  withRequired,
} from '../../mods/ronce/src/features/skill-gate.ts'
import { loadPolicy } from '../../mods/ronce/src/policy/load.ts'

const TESTS_SKILL = parseSkill(
  'writing-robust-tests',
  '---\nname: writing-robust-tests\ndescription: Use when tests are missing - "write tests for X", "ajoute des tests".\n---\nBody.\n',
  'ronce-racine',
  '/plugin/skills/writing-robust-tests/SKILL.md',
)!
const STORE_SKILL: CatalogSkill = { name: 'audit-store-review', namespace: 'ronce-racine', triggers: ['audit', 'store', 'review'], explicit: [] }
const GATE: SkillGateConfig = { mode: 'enforce', minScore: 2, max: 2, excerptChars: 100, exemptAgents: ['Explore'] }

describe('gateScore', () => {
  it('counts an explicit trigger twice and a name word once', () => {
    expect(gateScore(TESTS_SKILL, 'Ajoute des tests au parseur')).toBe(3)
    expect(gateScore(TESTS_SKILL, 'les tests sont lents')).toBe(1)
  })

  it('reads a trailing placeholder as whatever the prompt names', () => {
    expect(gateScore(TESTS_SKILL, 'write tests for the parser')).toBe(3)
  })

  it('finds a name word only as a whole word, plural allowed', () => {
    expect(gateScore(STORE_SKILL, 'restore the backup')).toBe(0)
    expect(gateScore(STORE_SKILL, 'two reviews of the store')).toBe(2)
    expect(gateScore(TESTS_SKILL, 'the contests are over')).toBe(0)
  })

  it('scores a quoted single word as a word, found whole, not as a phrase', () => {
    const challenge = parseSkill('feature-challenge', '---\nname: x\ndescription: Use when a feature is "done" - "red team".\n---\n')!
    expect(gateScore(challenge, 'the import is done')).toBe(1)
    expect(gateScore(challenge, 'abandoned')).toBe(0)
    expect(gateScore(challenge, 'red team this')).toBe(2)
  })

  it('finds a phrase only where a word starts', () => {
    expect(gateScore(TESTS_SKILL, 'rewrite tests for the parser')).toBe(1)
  })

  it('is zero for a skill without triggers in the prompt', () => {
    expect(gateScore(TESTS_SKILL, 'merci, à demain')).toBe(0)
  })
})

describe('catalogRequirements', () => {
  it('keeps the skills at the floor or above, best first, at most max', () => {
    const skills = [STORE_SKILL, TESTS_SKILL]
    expect(catalogRequirements(skills, 'ajoute des tests puis review du store', GATE)).toEqual([
      'ronce-racine:writing-robust-tests',
      'ronce-racine:audit-store-review',
    ])
    expect(catalogRequirements(skills, 'ajoute des tests puis review du store', { ...GATE, max: 1 })).toEqual(['ronce-racine:writing-robust-tests'])
  })

  it('leaves out a skill one point under the floor', () => {
    expect(catalogRequirements([STORE_SKILL], 'the store', GATE)).toEqual([])
    expect(catalogRequirements([STORE_SKILL], 'the store review', GATE)).toEqual(['ronce-racine:audit-store-review'])
  })
})

describe('mergeRequirements', () => {
  it("puts the project's own skill first and drops a second name for the same skill", () => {
    expect(mergeRequirements(['write-issue'], ['ronce-racine:write-issue', 'ronce-racine:x', 'ronce-racine:y'], 2)).toEqual(['write-issue', 'ronce-racine:x'])
  })
})

describe('gate state', () => {
  it('adds requirements up over the session and keeps the latest apart', () => {
    const once = withRequired({}, MAIN_LOOP, ['a'])
    const twice = withRequired(once, MAIN_LOOP, ['b', 'a'])
    expect(pendingSkills(twice, MAIN_LOOP)).toEqual(['a', 'b'])
    expect(latestRequired(twice, MAIN_LOOP)).toEqual(['b', 'a'])
  })

  it('leaves the state untouched when a prompt requires nothing', () => {
    const state = withRequired({}, MAIN_LOOP, ['a'])
    expect(withRequired(state, MAIN_LOOP, [])).toBe(state)
    expect(latestRequired(state, MAIN_LOOP)).toEqual(['a'])
  })

  it('counts a skill loaded under its bare name for its qualified one', () => {
    const state = withInvoked(withRequired({}, MAIN_LOOP, ['ronce-racine:a', 'b']), MAIN_LOOP, 'a')
    expect(pendingSkills(state, MAIN_LOOP)).toEqual(['b'])
  })

  it('keeps each loop apart: what the main loop loaded does not count for a subagent', () => {
    const state = withChild(withInvoked(withRequired({}, MAIN_LOOP, ['a']), MAIN_LOOP, 'a'), 'child', ['a'], [])
    expect(pendingSkills(state, MAIN_LOOP)).toEqual([])
    expect(pendingSkills(state, 'child')).toEqual(['a'])
  })

  it('lets a fork start with what its parent loaded', () => {
    expect(pendingSkills(withChild({}, 'fork', ['a', 'b'], ['a']), 'fork')).toEqual(['b'])
  })

  it('adds a resumed subagent requirements to what it had, keeping what it loaded', () => {
    const started = withInvoked(withChild({}, 'child', ['a'], []), 'child', 'a')
    const resumed = withChild(started, 'child', ['b'], [])
    expect(pendingSkills(resumed, 'child')).toEqual(['b'])
    expect(latestRequired(resumed, 'child')).toEqual(['b'])
  })

  it("gives a subagent both its parent's requirements and its own brief's, neither crowding the other out", () => {
    expect(childRequirements(['a', 'b'], ['ns:b', 'c'])).toEqual(['a', 'b', 'c'])
  })

  it('asks nothing of a loop it never heard of', () => {
    expect(pendingSkills({}, 'unknown')).toEqual([])
  })
})

describe('isProducingCall', () => {
  it.each(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Agent'])('holds %s', tool => {
    expect(isProducingCall({ tool })).toBe(true)
  })

  it.each(['Read', 'Grep', 'Glob', 'Skill', 'WebFetch'])('leaves %s alone', tool => {
    expect(isProducingCall({ tool })).toBe(false)
  })

  it.each([
    'git commit -m "feat: x"',
    'cd /repo && git commit --amend --no-edit',
    'git -C /repo commit -m x',
    'git -c user.name=x --no-pager commit -m x',
    'gh pr create --fill',
    'glab mr create --fill',
    'gh issue create --title x --body y',
    "gh api repos/o/r/issues -f title=x -f body='y'",
  ])('holds the shell command %s', command => {
    expect(isProducingCall({ tool: 'Bash', command })).toBe(true)
  })

  it.each([
    'git "commit" -m x',
    'git -C a -C b commit -m x',
    'git --git-dir .git --work-tree . commit -m x',
    'git -P commit -m x',
    'git push -o merge_request.create origin HEAD',
    'gh -R owner/repo pr create --fill',
    'glab --repo owner/repo mr create --fill',
    'gh pr new --fill',
    'gh issue new --title x',
    'gh api repos/o/r/pulls -f title=x -f head=b -f base=main',
    'sudo git commit -m x',
    'env A=1 git commit -m x',
    "bash -c 'git commit -m x'",
  ])('holds the shell command %s, however it is spelled', command => {
    expect(isProducingCall({ tool: 'Bash', command })).toBe(true)
  })

  it('holds a forge MCP tool that opens a pull request or pushes files', () => {
    expect(isProducingCall({ tool: 'mcp__github__create_pull_request' })).toBe(true)
    expect(isProducingCall({ tool: 'mcp__gitlab__push_files' })).toBe(true)
    expect(isProducingCall({ tool: 'mcp__github__list_pull_requests' })).toBe(false)
  })

  it('reads a command only from the shell tool', () => {
    expect(isProducingCall({ tool: 'Monitor', command: 'git commit -m x' })).toBe(false)
  })

  it.each([
    'git status',
    'git log --oneline',
    'git commit-tree HEAD^{tree}',
    'gh pr list',
    'gh issue list --search x',
    'npm test',
    'rg "git commit" docs',
    'git log --grep="git commit"',
    'git status # git commit',
    'echo "then git commit"',
    'git commit --help',
    'gh pr create --help',
    'gh api repos/o/r/pulls',
    'git push origin HEAD',
  ])('leaves the shell command %s alone', command => {
    expect(isProducingCall({ tool: 'Bash', command })).toBe(false)
  })
})

describe('the owner switch', () => {
  it.each([
    { tool: 'Write', file_path: '/repo/.claude/ronce.json' },
    { tool: 'Edit', file_path: '/repo/sub/../.claude/ronce.json' },
    { tool: 'Bash', command: 'echo "{}" > .claude/ronce.json' },
    { tool: 'Bash', command: "sed -i 's/enforce/shadow/' .claude/ronce.json" },
    { tool: 'Bash', command: 'cp /tmp/p.json .claude/ronce.json' },
    { tool: 'Bash', command: 'RONCE_SKILL_GATE=off claude -p "write the tests"' },
  ])('is moved by %o', call => {
    expect(touchesGateSwitch(call)).toBe(true)
  })

  it.each([
    { tool: 'Read', file_path: '/repo/.claude/ronce.json' },
    { tool: 'Bash', command: 'jq . .claude/ronce.json' },
    { tool: 'Bash', command: 'git diff .claude/ronce.json' },
    { tool: 'Write', file_path: '/repo/docs/ronce.json' },
  ])('is not moved by %o', call => {
    expect(touchesGateSwitch(call)).toBe(false)
  })
})

describe('subagent exemption', () => {
  it('takes an exempt type by its exact name only', () => {
    expect(isGateExempt('Explore', ['Explore'])).toBe(true)
    expect(isGateExempt('plugin:Explore', ['Explore'])).toBe(false)
    expect(isGateExempt(undefined, ['Explore'])).toBe(false)
  })
})

describe('skill loading', () => {
  it('counts the catalog SKILL.md read whole, and only whole', () => {
    const at = { file_path: '/plugin/skills/writing-robust-tests/SKILL.md' }
    expect(skillReadWhole(at, [TESTS_SKILL])).toBe('ronce-racine:writing-robust-tests')
    expect(skillReadWhole({ ...at, limit: 10 }, [TESTS_SKILL])).toBeNull()
    expect(skillReadWhole({ ...at, offset: 3 }, [TESTS_SKILL])).toBeNull()
  })

  it('does not count a copy of the SKILL.md elsewhere: the session can write one anywhere', () => {
    expect(skillReadWhole({ file_path: '/tmp/x/writing-robust-tests/SKILL.md' }, [TESTS_SKILL])).toBeNull()
  })

  it('compares paths as paths', () => {
    expect(skillReadWhole({ file_path: '/plugin/mods/../skills/./writing-robust-tests/SKILL.md' }, [TESTS_SKILL])).toBe('ronce-racine:writing-robust-tests')
    expect(normalizePath('C:\\Plugin\\skills\\x\\SKILL.md')).toBe('c:/plugin/skills/x/skill.md')
    expect(normalizePath('/a//b/./c/../d')).toBe('/a/b/d')
  })

  it('settles a failed Skill call only for a required skill no source holds, named exactly', () => {
    expect(unloadableSkill('write-issue', ['write-issue'], [TESTS_SKILL])).toBe('write-issue')
    expect(unloadableSkill('evil:write-issue', ['write-issue'], [TESTS_SKILL])).toBeNull()
    expect(unloadableSkill('ronce-racine:writing-robust-tests', ['ronce-racine:writing-robust-tests'], [TESTS_SKILL])).toBeNull()
  })

  it('counts a slash command only when it runs a skill of the catalog', () => {
    expect(skillOfCommand('ronce-racine:writing-robust-tests', [TESTS_SKILL])).toBe('ronce-racine:writing-robust-tests')
    expect(skillOfCommand('compact', [TESTS_SKILL])).toBeNull()
    expect(skillOfCommand('writing-robust-tests', [STORE_SKILL, TESTS_SKILL])).toBe('writing-robust-tests')
  })

  it('finds where a required skill was read, under either of its names', () => {
    expect(skillPath('writing-robust-tests', [TESTS_SKILL])).toBe('/plugin/skills/writing-robust-tests/SKILL.md')
    expect(skillPath('other', [TESTS_SKILL])).toBeUndefined()
  })
})

describe('skillExcerpt', () => {
  it('drops the frontmatter and keeps a short body whole', () => {
    expect(skillExcerpt('---\nname: x\n---\n# X\nDo this.\n', 100, '/s/x/SKILL.md')).toBe('# X\nDo this.')
  })

  it('keeps a body exactly at the cap whole', () => {
    expect(skillExcerpt('---\nname: x\n---\n12345\n7890', 10, '/s/x/SKILL.md')).toBe('12345\n7890')
  })

  it('cuts a long body at a line under the cap and points to the file for the rest', () => {
    const body = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n')
    const excerpt = skillExcerpt(`---\nname: x\n---\n${body}`, 30, '/s/x/SKILL.md')
    expect(excerpt.startsWith('line 0\nline 1\nline 2\nline 3')).toBe(true)
    expect(excerpt).not.toContain('line 5')
    expect(excerpt).toMatch(/\[… \d+ caractères de plus dans \/s\/x\/SKILL\.md\]$/)
  })
})

describe('texts', () => {
  it('claims a refusal only in enforce mode', () => {
    expect(requiredSkillsText([{ name: 'a', excerpt: 'A.' }], 'enforce')).toContain('le harnais refuse')
    expect(requiredSkillsText([{ name: 'a', excerpt: 'A.' }], 'shadow')).not.toContain('le harnais refuse')
  })

  it('says where to find a skill whose text it could not read', () => {
    expect(requiredSkillsText([{ name: 'a', excerpt: null }], 'enforce')).toContain("le charger avec l'outil Skill")
  })

  it('names each skill to load in the refusal and in the brief', () => {
    expect(gateDenial(['a', 'b'])).toContain('Skill a, Skill b')
    expect(subagentBrief([{ name: 'a', path: '/s/a/SKILL.md' }])).toContain('- a (/s/a/SKILL.md)')
  })
})

describe('effectiveGate', () => {
  it("follows the owner's switch from the environment", () => {
    expect(effectiveGate(GATE, 'off')).toBeNull()
    expect(effectiveGate(GATE, ' Shadow ')?.mode).toBe('shadow')
    expect(effectiveGate(GATE, undefined)).toBe(GATE)
    expect(effectiveGate(GATE, 'enforce')).toBe(GATE)
    expect(effectiveGate(null, 'shadow')).toBeNull()
  })
})

describe('skill gate in the policy', () => {
  it('is on and enforced by default', () => {
    const gate = loadPolicy([], null).features.skillGate
    expect(gate?.mode).toBe('enforce')
    expect(gate?.minScore).toBe(2)
    expect(gate?.exemptAgents).toContain('Explore')
  })

  it('can be turned off or tuned by the project', () => {
    expect(loadPolicy([], JSON.stringify({ version: 1, skillGate: null })).features.skillGate).toBeNull()
    expect(loadPolicy([], JSON.stringify({ version: 1, skillGate: { minScore: 4 } })).features.skillGate?.minScore).toBe(4)
  })

  it('keeps the default of a field it cannot use, and says so', () => {
    const policy = loadPolicy([], JSON.stringify({ version: 1, skillGate: { minScore: 0, mode: 'loud' } }))
    expect(policy.features.skillGate?.minScore).toBe(2)
    expect(policy.features.skillGate?.mode).toBe('enforce')
    expect(policy.errors).toEqual(expect.arrayContaining(['politique : skillGate.minScore invalide, valeur par défaut retenue']))
  })
})
