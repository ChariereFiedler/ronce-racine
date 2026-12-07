#!/usr/bin/env tsx
/**
 * Release consistency check: CHANGELOG.md against what was actually published.
 *
 * Three slips went unnoticed for months (decision of 2026-12-07 in
 * docs/decisions.md): a 0.6.0 section that was never released, a 0.9.0 tag
 * whose release workflow failed and was never retried, and pull requests merged
 * into the public `main` that the private `master` never received - so the
 * next release, built from master's tree, would have erased them.
 *
 *   npx tsx tools/release-check.ts                    after a release is published
 *   npx tsx tools/release-check.ts --before-release   before building the release commit
 *
 * Default mode: every CHANGELOG section has its tag, its GitHub Release and its
 * npm version (unless marked [UNPUBLISHED]), and nothing was published that the
 * CHANGELOG does not describe.
 *
 * --before-release: the package.json version may not be published yet, and every
 * commit merged into the public `main` since its last release must already be in
 * this working tree. `--synced <sha>` skips a commit checked by hand, for when
 * master has since reworded the lines that commit added.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_BRANCH = "main";
const CHANGELOG = "CHANGELOG.md";
const RELEASE_SUBJECT = /^release: v\d/;
const GITHUB_PAGE_SIZE = 100;

export interface ChangelogEntry {
  version: string;
  unpublished: boolean;
}

/** Published versions, without the leading `v` of their tag. */
export interface PublishedState {
  tags: ReadonlySet<string>;
  releases: ReadonlySet<string>;
  npm: ReadonlySet<string>;
}

export interface PublicCommit {
  sha: string;
  subject: string;
}

export function changelogEntries(markdown: string): ChangelogEntry[] {
  const heading = /^## \[(\d+\.\d+\.\d+)\][^\n]*$/gm;
  return [...markdown.matchAll(heading)].map((match) => ({
    version: match[1] as string,
    unpublished: match[0].includes("[UNPUBLISHED]"),
  }));
}

/** Versions named by the `v*` tags of a `git ls-remote --tags` output. */
export function tagVersions(lsRemoteOutput: string): Set<string> {
  const tag = /refs\/tags\/v(\d+\.\d+\.\d+)(?:\^\{\})?$/;
  const versions = new Set<string>();
  for (const line of lsRemoteOutput.split("\n")) {
    const match = line.trim().match(tag);
    if (match) versions.add(match[1] as string);
  }
  return versions;
}

function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < left.length; i++) {
    const delta = (left[i] ?? 0) - (right[i] ?? 0);
    if (delta !== 0) return delta;
  }
  return 0;
}

/** The package reached npm after its first releases: older versions are not expected there. */
function firstNpmVersion(npm: ReadonlySet<string>): string | undefined {
  return [...npm].sort(compareVersions)[0];
}

function missingPublications(version: string, state: PublishedState, npmSince: string | undefined): string[] {
  const missing: string[] = [];
  if (!state.tags.has(version)) missing.push(`no tag v${version} on the public remote`);
  if (!state.releases.has(version)) missing.push(`no GitHub Release v${version}`);
  const npmExpected = npmSince !== undefined && compareVersions(version, npmSince) >= 0;
  if (npmExpected && !state.npm.has(version)) missing.push("not on npm");
  return missing.map((what) => `${version}: in CHANGELOG.md but ${what}`);
}

function contradictedUnpublished(version: string, state: PublishedState): string[] {
  const findings: string[] = [];
  if (state.releases.has(version)) findings.push(`${version}: marked [UNPUBLISHED] but has a GitHub Release`);
  if (state.npm.has(version)) findings.push(`${version}: marked [UNPUBLISHED] but on npm`);
  return findings;
}

function undescribedVersions(described: ReadonlySet<string>, state: PublishedState): string[] {
  const sources: [string, ReadonlySet<string>][] = [
    ["a tag", state.tags],
    ["a GitHub Release", state.releases],
    ["npm", state.npm],
  ];
  const findings: string[] = [];
  for (const [label, versions] of sources) {
    for (const version of [...versions].sort(compareVersions)) {
      if (described.has(version)) continue;
      const where = label === "npm" ? "on npm" : `has ${label}`;
      findings.push(`${version}: ${where} but has no section in CHANGELOG.md`);
    }
  }
  return findings;
}

export function versionFindings(input: {
  changelog: string;
  packageVersion: string;
  state: PublishedState;
  /** True before the release: the package.json version is not expected to be published yet. */
  packageVersionPending: boolean;
}): string[] {
  const { changelog, packageVersion, state, packageVersionPending } = input;
  const entries = changelogEntries(changelog);
  const described = new Set(entries.map((entry) => entry.version));
  const npmSince = firstNpmVersion(state.npm);
  const findings: string[] = [];

  if (!/^## \[Unreleased\]/m.test(changelog)) findings.push("CHANGELOG.md has no [Unreleased] section");
  if (!described.has(packageVersion)) {
    findings.push(`package.json is at ${packageVersion} but CHANGELOG.md has no [${packageVersion}] section`);
  }
  for (const entry of entries) {
    if (entry.unpublished) findings.push(...contradictedUnpublished(entry.version, state));
    else if (!(packageVersionPending && entry.version === packageVersion)) {
      findings.push(...missingPublications(entry.version, state, npmSince));
    }
  }
  findings.push(...undescribedVersions(described, state));
  return findings;
}

/**
 * Lines a patch adds that `current` does not contain, wherever they sit. Used for
 * CHANGELOG.md, which master rearranges at every release: an exact reverse-apply
 * would fail as soon as an entry is inserted between two lines the patch added.
 */
export function missingAddedLines(patch: string, current: string): string[] {
  const present = new Set(current.split("\n").map((line) => line.trim()));
  return patch
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .map((line) => line.slice(1).trim())
    .filter((line) => line !== "" && !present.has(line));
}

/** Commits of the public branch newer than its last release commit, newest first. */
export function commitsSinceLastRelease(firstParentLog: readonly PublicCommit[]): PublicCommit[] {
  const lastRelease = firstParentLog.findIndex((commit) => RELEASE_SUBJECT.test(commit.subject));
  return lastRelease === -1 ? [...firstParentLog] : firstParentLog.slice(0, lastRelease);
}

// --- I/O boundary -------------------------------------------------------------

function run(command: string, args: string[], input?: string): { ok: boolean; stdout: string; stderr: string } {
  const result = spawnSync(command, args, { cwd: ROOT, encoding: "utf8", input });
  if (result.error) throw new Error(`could not run ${command} ${args[0]}: ${result.error.message}`);
  return { ok: result.status === 0, stdout: result.stdout, stderr: result.stderr };
}

function runOrThrow(command: string, args: string[]): string {
  const result = run(command, args);
  if (!result.ok) throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout;
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`GET ${url} answered ${response.status}`);
  return response.json();
}

async function githubReleaseVersions(slug: string): Promise<Set<string>> {
  const versions = new Set<string>();
  for (let page = 1; ; page++) {
    const url = `https://api.github.com/repos/${slug}/releases?per_page=${GITHUB_PAGE_SIZE}&page=${page}`;
    const releases = ((await fetchJson(url)) ?? []) as { tag_name: string }[];
    for (const release of releases) versions.add(release.tag_name.replace(/^v/, ""));
    if (releases.length < GITHUB_PAGE_SIZE) return versions;
  }
}

async function npmVersions(packageName: string): Promise<Set<string>> {
  const document = (await fetchJson(`https://registry.npmjs.org/${packageName}`)) as
    | { versions?: Record<string, unknown> }
    | undefined;
  return new Set(Object.keys(document?.versions ?? {}));
}

function publicRepository(repositoryUrl: string): { url: string; slug: string } {
  const match = repositoryUrl.match(/github\.com[/:]([^/]+\/[^/.]+)/);
  if (!match) throw new Error(`package.json repository.url is not a GitHub URL: ${repositoryUrl}`);
  const slug = match[1] as string;
  return { url: `https://github.com/${slug}.git`, slug };
}

function publicCommitsToSync(publicUrl: string): PublicCommit[] {
  runOrThrow("git", ["fetch", "--quiet", publicUrl, PUBLIC_BRANCH]);
  const log = runOrThrow("git", ["log", "--first-parent", "--format=%H%x09%s", "FETCH_HEAD"]);
  const commits = log
    .trim()
    .split("\n")
    .map((line) => {
      const [sha = "", subject = ""] = line.split("\t");
      return { sha, subject };
    });
  return commitsSinceLastRelease(commits);
}

/**
 * Every file but the changelog: reverse-applied with no context required, so it
 * passes when the commit's changes are all present. The changelog: line presence.
 */
function missingFromTree(commit: PublicCommit): string | undefined {
  const range = [`${commit.sha}^1`, commit.sha];
  const label = `public ${PUBLIC_BRANCH} commit ${commit.sha.slice(0, 7)} (${commit.subject}) is not in this tree`;

  const codePatch = runOrThrow("git", ["diff", ...range, "--", ".", `:(exclude)${CHANGELOG}`]);
  if (codePatch.trim() !== "") {
    const check = run("git", ["apply", "--check", "--reverse", "-C0", "-"], codePatch);
    if (!check.ok) return `${label}: ${check.stderr.trim().split("\n")[0]}`;
  }

  const changelogPatch = runOrThrow("git", ["diff", ...range, "--", CHANGELOG]);
  const lost = missingAddedLines(changelogPatch, readFileSync(join(ROOT, CHANGELOG), "utf8"));
  if (lost.length > 0) return `${label}: ${CHANGELOG} lacks "${lost[0]}"`;
  return undefined;
}

function syncFindings(publicUrl: string, synced: ReadonlySet<string>): string[] {
  const findings: string[] = [];
  for (const commit of publicCommitsToSync(publicUrl)) {
    const handChecked = [...synced].some((sha) => commit.sha.startsWith(sha));
    if (handChecked) continue;
    const missing = missingFromTree(commit);
    if (missing) findings.push(missing);
  }
  return findings;
}

function optionValues(name: string): Set<string> {
  const values = new Set<string>();
  process.argv.forEach((arg, index) => {
    const value = process.argv[index + 1];
    if (arg === name && value) values.add(value);
  });
  return values;
}

async function main(): Promise<void> {
  const beforeRelease = process.argv.includes("--before-release");
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
    name: string;
    version: string;
    repository: { url: string };
  };
  const repository = publicRepository(pkg.repository.url);
  const state: PublishedState = {
    tags: tagVersions(runOrThrow("git", ["ls-remote", "--tags", repository.url])),
    releases: await githubReleaseVersions(repository.slug),
    npm: await npmVersions(pkg.name),
  };
  const findings = versionFindings({
    changelog: readFileSync(join(ROOT, CHANGELOG), "utf8"),
    packageVersion: pkg.version,
    state,
    packageVersionPending: beforeRelease,
  });
  if (beforeRelease) findings.push(...syncFindings(repository.url, optionValues("--synced")));

  if (findings.length > 0) {
    console.error(`release-check: ${findings.length} problem(s)\n${findings.map((f) => `  - ${f}`).join("\n")}`);
    process.exit(1);
  }
  const mode = beforeRelease ? `ready to release ${pkg.version}` : "CHANGELOG matches what was published";
  console.log(`release-check: ${mode}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error: unknown) => {
    console.error(`release-check: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(2);
  });
}
