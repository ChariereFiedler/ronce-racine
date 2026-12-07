import { describe, expect, it } from "vitest";
import {
  changelogEntries,
  commitsSinceLastRelease,
  missingAddedLines,
  tagVersions,
  versionFindings,
  type PublishedState,
} from "../tools/release-check.ts";

const CHANGELOG = `# Changelog

## [Unreleased]

## [0.3.0] - 2026-03-01

## [0.2.0] - 2026-02-01 [UNPUBLISHED]

Never published.

## [0.1.0] - 2026-01-01
`;

function published(versions: { tags?: string[]; releases?: string[]; npm?: string[] }): PublishedState {
  return {
    tags: new Set(versions.tags ?? []),
    releases: new Set(versions.releases ?? []),
    npm: new Set(versions.npm ?? []),
  };
}

const RELEASED = ["0.1.0", "0.3.0"];
const ALL_PUBLISHED = published({ tags: RELEASED, releases: RELEASED, npm: RELEASED });

describe("changelogEntries", () => {
  it("reads every version section and its unpublished marker, ignoring [Unreleased]", () => {
    expect(changelogEntries(CHANGELOG)).toEqual([
      { version: "0.3.0", unpublished: false },
      { version: "0.2.0", unpublished: true },
      { version: "0.1.0", unpublished: false },
    ]);
  });
});

describe("tagVersions", () => {
  it("keeps one version per v* tag, annotated or lightweight", () => {
    const lsRemote = [
      "aaa\trefs/tags/v0.1.0",
      "bbb\trefs/tags/v0.1.0^{}",
      "ccc\trefs/tags/v0.10.0",
      "ddd\trefs/tags/not-a-version",
    ].join("\n");
    expect([...tagVersions(lsRemote)].sort()).toEqual(["0.1.0", "0.10.0"]);
  });
});

describe("versionFindings", () => {
  const check = (state: PublishedState, options: { packageVersion?: string; pending?: boolean; changelog?: string } = {}) =>
    versionFindings({
      changelog: options.changelog ?? CHANGELOG,
      packageVersion: options.packageVersion ?? "0.3.0",
      state,
      packageVersionPending: options.pending ?? false,
    });

  it("reports nothing when every published section has its tag, release and npm version", () => {
    expect(check(ALL_PUBLISHED)).toEqual([]);
  });

  it("reports a section that never became a release, which is how 0.9.0 went unnoticed", () => {
    const state = published({ tags: ["0.1.0", "0.3.0"], releases: ["0.1.0"], npm: ["0.1.0"] });
    expect(check(state)).toEqual([
      "0.3.0: in CHANGELOG.md but no GitHub Release v0.3.0",
      "0.3.0: in CHANGELOG.md but not on npm",
    ]);
  });

  it("does not require npm for versions released before the package reached npm", () => {
    const state = published({ tags: ["0.1.0", "0.3.0"], releases: ["0.1.0", "0.3.0"], npm: ["0.3.0"] });
    expect(check(state)).toEqual([]);
  });

  it("accepts a tag left by a failed release on an unpublished section", () => {
    const state = published({ tags: ["0.1.0", "0.2.0", "0.3.0"], releases: RELEASED, npm: RELEASED });
    expect(check(state)).toEqual([]);
  });

  it("reports an unpublished section that was in fact published", () => {
    const state = published({ tags: ["0.1.0", "0.3.0"], releases: ["0.1.0", "0.3.0"], npm: ["0.1.0", "0.2.0", "0.3.0"] });
    expect(check(state)).toEqual(["0.2.0: marked [UNPUBLISHED] but on npm"]);
  });

  it("reports a published version the changelog does not describe", () => {
    const state = published({ tags: RELEASED, releases: RELEASED, npm: [...RELEASED, "0.4.0"] });
    expect(check(state)).toEqual(["0.4.0: on npm but has no section in CHANGELOG.md"]);
  });

  it("reports a package.json version with no changelog section", () => {
    expect(check(ALL_PUBLISHED, { packageVersion: "0.4.0" })).toEqual([
      "package.json is at 0.4.0 but CHANGELOG.md has no [0.4.0] section",
    ]);
  });

  it("tolerates the version being prepared before its tag exists", () => {
    const changelog = CHANGELOG.replace("## [Unreleased]\n", "## [Unreleased]\n\n## [0.4.0] - 2026-04-01\n");
    expect(check(ALL_PUBLISHED, { changelog, packageVersion: "0.4.0", pending: true })).toEqual([]);
    expect(check(ALL_PUBLISHED, { changelog, packageVersion: "0.4.0" })).toEqual([
      "0.4.0: in CHANGELOG.md but no tag v0.4.0 on the public remote",
      "0.4.0: in CHANGELOG.md but no GitHub Release v0.4.0",
      "0.4.0: in CHANGELOG.md but not on npm",
    ]);
  });

  it("requires an [Unreleased] section to collect the next changes", () => {
    const changelog = CHANGELOG.replace("## [Unreleased]\n", "");
    expect(check(ALL_PUBLISHED, { changelog })).toEqual(["CHANGELOG.md has no [Unreleased] section"]);
  });
});

describe("missingAddedLines", () => {
  const patch = [
    "diff --git a/CHANGELOG.md b/CHANGELOG.md",
    "--- a/CHANGELOG.md",
    "+++ b/CHANGELOG.md",
    "@@ -10,2 +10,5 @@",
    " ## [Unreleased]",
    "+",
    "+### Added",
    "+- **a feature** merged on the public branch.",
    "-an old line",
  ].join("\n");

  it("finds every added line even when master inserted text between them", () => {
    const current = "## [Unreleased]\n\n### Added\n- **another entry** added on master.\n- **a feature** merged on the public branch.\n";
    expect(missingAddedLines(patch, current)).toEqual([]);
  });

  it("reports an added line master does not carry", () => {
    expect(missingAddedLines(patch, "## [Unreleased]\n\n### Added\n")).toEqual([
      "- **a feature** merged on the public branch.",
    ]);
  });
});

describe("commitsSinceLastRelease", () => {
  it("returns the public commits merged after the last release, newest first", () => {
    const log = [
      { sha: "c3", subject: "feat(rules): a rule (#5)" },
      { sha: "c2", subject: "Merge pull request #3 from someone/branch" },
      { sha: "c1", subject: "release: v0.10.0, mutation gates back to green" },
      { sha: "c0", subject: "feat: older work" },
    ];
    expect(commitsSinceLastRelease(log).map((commit) => commit.sha)).toEqual(["c3", "c2"]);
  });

  it("returns nothing when the newest public commit is a release", () => {
    expect(commitsSinceLastRelease([{ sha: "c1", subject: "release: v0.10.0" }])).toEqual([]);
  });
});
