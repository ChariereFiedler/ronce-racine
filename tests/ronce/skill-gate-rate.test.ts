import { describe, expect, it } from 'vitest'
import { parseSkill } from '../../mods/ronce/src/features/skill-catalog.ts'
import { gateRates, LONG_PROMPT_CHARS, typedPrompts } from '../../tools/skill-gate-rate.ts'

const line = (turn: object): string => JSON.stringify(turn)

describe('typedPrompts', () => {
  it('keeps only the turns typed within the window, with their id', () => {
    const jsonl = [
      line({ type: 'user', uuid: 'old', timestamp: '2026-01-01T00:00:00Z', message: { content: 'ancien' } }),
      line({ type: 'user', uuid: 'new', timestamp: '2026-12-01T00:00:00Z', message: { content: 'récent' } }),
    ].join('\n')
    expect(typedPrompts(jsonl, Date.parse('2026-11-01T00:00:00Z'))).toEqual([{ id: 'new', text: 'récent' }])
  })

  it("keeps the main loop's typed text and nothing else", () => {
    const jsonl = [
      line({ type: 'user', uuid: 'u1', message: { content: 'écris des tests' } }),
      line({ type: 'user', isSidechain: true, message: { content: 'brief of a subagent' } }),
      line({ type: 'user', isMeta: true, message: { content: 'meta' } }),
      line({ type: 'user', message: { content: [{ type: 'tool_result' }] } }),
      line({ type: 'user', message: { content: '<command-name>/clear</command-name>' } }),
      line({ type: 'assistant', message: { content: 'answer' } }),
      '{"type":"user", cut by a crash',
    ].join('\n')
    expect(typedPrompts(jsonl)).toEqual([{ id: 'u1', text: 'écris des tests' }])
  })
})

describe('gateRates', () => {
  it('counts, for each floor, the prompts whose best skill reaches it, and the short ones apart', () => {
    const skill = parseSkill('writing-robust-tests', '---\nname: x\ndescription: Use - "ajoute des tests".\n---\n')!
    const prompts = ['ajoute des tests', 'les tests', `ajoute des tests ${'x'.repeat(LONG_PROMPT_CHARS)}`, 'merci']
    expect(gateRates(prompts, [skill], [1, 3, 4])).toEqual([
      { minScore: 1, gated: 3, gatedShort: 2 },
      { minScore: 3, gated: 2, gatedShort: 1 },
      { minScore: 4, gated: 0, gatedShort: 0 },
    ])
  })
})
