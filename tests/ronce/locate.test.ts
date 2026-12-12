import { describe, expect, it } from 'vitest'
import { policyCandidates } from '../../mods/ronce/src/policy/locate.ts'
import { expandHome, homeDir, resolvePath } from '../../mods/ronce/src/policy/paths.ts'

describe('policyCandidates', () => {
  it('walks up from a subdirectory, nearest first', () => {
    expect(policyCandidates('/home/c/lab/granit-golem/backend').slice(0, 2)).toEqual([
      '/home/c/lab/granit-golem/backend/.claude/ronce.json',
      '/home/c/lab/granit-golem/.claude/ronce.json',
    ])
  })

  it('never looks at the filesystem root', () => {
    expect(policyCandidates('/a')).toEqual(['/a/.claude/ronce.json'])
  })

  it('walks up a Windows working directory too, never to the bare drive', () => {
    expect(policyCandidates('C:\\Users\\c\\lab\\granit-golem\\backend').slice(0, 2)).toEqual([
      'C:/Users/c/lab/granit-golem/backend/.claude/ronce.json',
      'C:/Users/c/lab/granit-golem/.claude/ronce.json',
    ])
    expect(policyCandidates('C:\\a\\')).toEqual(['C:/a/.claude/ronce.json'])
  })
})

describe('expandHome', () => {
  it('expands a leading ~/ and leaves anything else', () => {
    expect(expandHome('~/.claude/ronce', '/home/c')).toBe('/home/c/.claude/ronce')
    expect(expandHome('/tmp/ronce', '/home/c')).toBe('/tmp/ronce')
    expect(expandHome('~/x', undefined)).toBe('~/x')
  })

  it('expands from a Windows home, and a ~\\ prefix as well', () => {
    expect(expandHome('~/.claude/ronce', 'C:\\Users\\c')).toBe('C:\\Users\\c/.claude/ronce')
    expect(expandHome('~\\.claude', 'C:\\Users\\c\\')).toBe('C:\\Users\\c\\.claude')
  })
})

describe('homeDir', () => {
  it('takes HOME, else USERPROFILE, the variable Windows sets', () => {
    expect(homeDir('/home/c', 'C:\\Users\\c')).toBe('/home/c')
    expect(homeDir(undefined, 'C:\\Users\\c')).toBe('C:\\Users\\c')
    expect(homeDir('', 'C:\\Users\\c')).toBe('C:\\Users\\c')
    expect(homeDir(undefined, undefined)).toBeUndefined()
  })
})

describe('resolvePath', () => {
  it('keeps a Windows absolute path instead of joining it to the base', () => {
    expect(resolvePath('C:\\tmp\\issue.md', 'C:\\repo', undefined)).toBe('C:\\tmp\\issue.md')
    expect(resolvePath('D:/tmp/issue.md', 'C:\\repo', undefined)).toBe('D:/tmp/issue.md')
    expect(resolvePath('\\\\host\\share\\x', 'C:\\repo', undefined)).toBe('\\\\host\\share\\x')
  })

  it('joins a relative path to a Windows base', () => {
    expect(resolvePath('.\\notes\\issue.md', 'C:\\repo\\', undefined)).toBe('C:\\repo/notes\\issue.md')
    expect(resolvePath('issue.md', '/repo', undefined)).toBe('/repo/issue.md')
  })
})
