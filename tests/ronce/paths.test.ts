import { describe, expect, it } from 'vitest'
import { expandHome, parentDir, relativeUnder, slashPath } from '../../mods/ronce/src/policy/paths.ts'

/** A bound on how far up any path can go: deeper than every input below. */
const MAX_CLIMB = 16

/** Applies parentDir until it stops moving; fails the test if it never does. */
function climb(path: string): string[] {
  const seen = [path]
  for (let step = 0; step < MAX_CLIMB; step++) {
    const current = seen[seen.length - 1] as string
    const up = parentDir(current)
    if (up === current) return seen
    seen.push(up)
  }
  throw new Error(`parentDir never reached a fixed point from ${path}: ${seen.join(' -> ')}`)
}

describe('parentDir', () => {
  it('reaches a root that is its own parent, from every shape of path', () => {
    for (const path of ['/a/b/c', '/', '//', 'C:\\a\\b', 'C:/a/b/', 'C:', 'C:\\', '\\\\host\\share\\x', 'a/b', 'foo']) {
      expect(climb(path).length).toBeLessThan(MAX_CLIMB)
    }
  })

  it('stops at the drive root and keeps its separator', () => {
    expect(climb('C:\\a\\b')).toEqual(['C:\\a\\b', 'C:\\a', 'C:\\'])
    expect(climb('C:/a/b/')).toEqual(['C:/a/b/', 'C:/a', 'C:/'])
    expect(parentDir('C:')).toBe('C:\\')
  })

  it('puts a bare name in the current directory, never at the filesystem root', () => {
    expect(parentDir('foo')).toBe('.')
    expect(parentDir('/')).toBe('/')
    expect(parentDir('//')).toBe('/')
  })
})

describe('slashPath', () => {
  it('turns a Windows path to forward slashes, the form git prints', () => {
    expect(slashPath('C:\\Users\\c\\repo')).toBe('C:/Users/c/repo')
    expect(slashPath('\\\\host\\share\\x')).toBe('//host/share/x')
  })

  it('leaves a POSIX path alone, where a backslash is a name character', () => {
    expect(slashPath('/home/c/a\\b')).toBe('/home/c/a\\b')
    expect(slashPath('relative\\name')).toBe('relative\\name')
  })
})

describe('relativeUnder', () => {
  it('finds a Windows file under the root git printed, whatever the separators and the drive case', () => {
    expect(relativeUnder('C:\\repo\\src\\a.rs', 'C:/repo')).toBe('src/a.rs')
    expect(relativeUnder('c:\\repo\\src\\a.rs', 'C:/repo/')).toBe('src/a.rs')
    expect(relativeUnder('C:/repo', 'C:\\repo\\')).toBe('')
  })

  it('refuses a sibling that only shares a prefix, and a path outside the root', () => {
    expect(relativeUnder('C:\\repo-other\\a.rs', 'C:/repo')).toBeNull()
    expect(relativeUnder('/repo-other/a.rs', '/repo')).toBeNull()
    expect(relativeUnder('D:\\repo\\a.rs', 'C:/repo')).toBeNull()
  })

  it('works on POSIX paths as before', () => {
    expect(relativeUnder('/repo/src/a.rs', '/repo')).toBe('src/a.rs')
    expect(relativeUnder('/a', '/')).toBe('a')
  })
})

describe('expandHome with a backslash prefix', () => {
  it('expands ~\\ under a Windows home only', () => {
    expect(expandHome('~\\.claude', 'C:\\Users\\c')).toBe('C:\\Users\\c\\.claude')
    expect(expandHome('~\\x', '/home/c')).toBe('~\\x')
  })
})
