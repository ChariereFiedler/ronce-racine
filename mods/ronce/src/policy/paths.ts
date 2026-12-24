// The module has no `node:path`, and on Windows the engine hands over paths such as `C:\Users\c\repo`
// while git prints `C:/Users/c/repo`: every helper here accepts both separators.

const TRAILING_SEPARATORS = /[\\/]+$/
const DRIVE = /^[A-Za-z]:$/
const ABSOLUTE = /^(?:[\\/]|[A-Za-z]:[\\/])/
/** A drive (`C:\`, `C:/`) or a UNC share (`\\host`): the only paths whose `\` is a separator for sure. */
const WINDOWS_SHAPED = /^(?:[A-Za-z]:[\\/]|\\\\)/
const HOME_PREFIX = /^~\//
const WINDOWS_HOME_PREFIX = /^~[\\/]/

const withoutTrailingSeparator = (path: string): string => path.replace(TRAILING_SEPARATORS, '')
const lastSeparator = (path: string): number => Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) // portability:allow both separators searched

/** True for a path that needs no base: `/x`, `\\host\share`, `C:\x` or `C:/x`. */
export function isAbsolutePath(path: string): boolean {
  return ABSOLUTE.test(path)
}

/** A Windows path with `/` only (`C:\a\b` becomes `C:/a/b`, the form git prints); a POSIX path, where `\` is a legal name character, is left as given. */
export function slashPath(path: string): string {
  return WINDOWS_SHAPED.test(path) ? path.replace(/\\/g, '/') : path
}

/** The form two paths are compared in: separators unified, and a drive letter in lower case since Windows ignores its case. */
const comparable = (path: string): string => {
  const slashed = withoutTrailingSeparator(slashPath(path))
  return /^[A-Za-z]:/.test(slashed) ? `${slashed[0]?.toLowerCase()}${slashed.slice(1)}` : slashed
}

/** `path` relative to `root`, with `/` separators, when it lies under it (`''` for the root itself); null when it does not. */
export function relativeUnder(path: string, root: string): string | null {
  const full = comparable(path)
  const base = comparable(root)
  if (full === base) return ''
  return full.startsWith(`${base}/`) ? full.slice(base.length + 1) : null // portability:allow both sides in comparable form
}

/** The directory a path stands in; a root (`/`, `C:\`) is its own parent, a bare name stands in `.`. */
export function parentDir(path: string): string {
  const trimmed = withoutTrailingSeparator(path)
  const cut = lastSeparator(trimmed)
  if (cut < 0) {
    // `C:/` and `C:\` are their own parents, each with the separator it was written with.
    if (DRIVE.test(trimmed)) return `${trimmed}${path[trimmed.length] ?? '\\'}`
    return trimmed === '' ? '/' : '.'
  }
  const parent = trimmed.slice(0, cut)
  if (DRIVE.test(parent)) return `${parent}${trimmed[cut]}`
  return parent || '/'
}

export function baseName(path: string): string {
  const trimmed = withoutTrailingSeparator(path)
  return trimmed.slice(lastSeparator(trimmed) + 1)
}

/**
 * The user's home: `HOME`, else `USERPROFILE`, which is the one Windows sets. Without it `~/` would stay
 * literal and the mod would write under a `~` folder of the working directory.
 */
export function homeDir(home: string | undefined, userProfile: string | undefined): string | undefined {
  return home || userProfile || undefined
}

/** `~/x` becomes `<home>/x`, and `~\x` too under a Windows home; any other path, or an unknown home, is left as given. */
export function expandHome(path: string, home: string | undefined): string {
  if (!home) return path
  const prefix = WINDOWS_SHAPED.test(home) ? WINDOWS_HOME_PREFIX : HOME_PREFIX
  return prefix.test(path) ? `${withoutTrailingSeparator(home)}${path.slice(1)}` : path
}

/** `path` as seen from the directory `base`: `~` expanded, an absolute path kept. */
export function resolvePath(path: string, base: string, home: string | undefined): string {
  const expanded = expandHome(path, home)
  return isAbsolutePath(expanded) ? expanded : `${withoutTrailingSeparator(base)}/${expanded.replace(/^\.[\\/]/, '')}`
}
