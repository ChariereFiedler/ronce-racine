# Decision log - Ronce Racine

Non-obvious decisions of the project. Never modify an entry: add one that supersedes it. Entries are in chronological order, oldest first, so a new one is appended at the end.

## 2026-06-25 - Repo name: "Ronce Racine"

**Context**: the repo (canonical source of the generic Claude config) needs a name in the same evocative vein as the rest of the ecosystem, replacing the working name `claude-rules`.

**Options**: explored several registers (garden/plant, forge/workshop, runic). Convergence on the **root** theme (the buried source from which everything else grows), then adjective+noun short-lists. Final proposal chosen, coming from the user.

**Decision**: **Ronce Racine** (slug `ronce-racine`).
Rationale: memorable alliteration; the meaning fits the repo - a bramble (*ronce*) roots (*racine*) and spreads everywhere, unkillable, like a layer of always-on disciplines distributed into every project, with a thorny side that says "discipline". A two-nouns-joined form, both words singular.

**Consequences**: the **actual rename** (local folder, git remote, occurrences of `claude-rules` in README/AGENTS/docs/`package.json`) is a separate operation. The internal name `claude-rules` stays valid until the rename is done.

**Status**: Accepted (name locked) · rename to implement.


## 2026-07-10 - Product decisions from the outside-in review

**Context**: two adversarial "external adopter" review passes surfaced product/adoption objections beyond the bugs (which were fixed and covered by `tests.ts`). These four shape how the repo presents and behaves; decided with the owner.

**Decisions**:
1. **Audit suite stays in this repo** but the README leads with the ~10 daily-driver skills and relegates the 9-skill industrialization-audit suite to an "advanced / opt-in" section. Rationale: splitting into a second repo/plugin is a large chore; de-emphasizing is cheap and fixes the blurred "discipline vs audit product" identity. Reassess a split if the audit suite grows its own release cadence.
2. **One CLI**: fold rules-only distribution into `install.ts --rules-only`; `rules.ts` becomes a deprecated shim (kept working, prints a notice) then removed later. Rationale: two CLIs + two drift mechanisms + two lockfiles for rules is the #1 day-one confusion. Single lockfile-based drift for everything.
3. **The installer auto-merges hook wirings into `.claude/settings.json`** (deep-merge by event+matcher, idempotent, writes a `.bak` backup and prints the diff) instead of only printing a snippet for the user to hand-merge. Rationale: the manual `settings.json` surgery was the highest-friction, highest-blast-radius step (clobbers an existing `hooks` block on a naive paste).
4. **README leads with the "why"**: the differentiator is *one canonical source installed into many repos with drift control*, which copy-paste and native plugins do not provide. Also document the Node ≥ 18 requirement in the target repo (hooks run via `npx tsx`) and keep the audit scoring table in a single shared `reference/` file (was duplicated across audit-report / audit-industrialisation).

**Consequences**: changes to `install.ts` (`--rules-only`, settings.json merge) are covered by new deterministic tests in `tests.ts`. `rules.ts` deprecated. Docs (README, adopting-a-repo, architecture, AGENTS) updated to the single-CLI story.

**Status**: Accepted · implementation in progress.


## 2026-07-10 - OSS strategy: the whole repo, public GitHub, MIT

**Context**: the repo (canonical source of generic Claude Code config) has always been designed to be project-agnostic - genericity is a hard admission criterion. The question "do we make it public OSS, and in what form?" had never been settled or recorded. Today it is framed to unblock preparation (license, hosting, cleanup).

**Options**: *Scope* - the whole repo vs. just `rules/`+`skills/` vs. a curated subset. *Hosting* - public GitHub vs. public GitLab vs. staying private. *License* - MIT vs. Apache-2.0.

**Decision**:
- **Scope**: **the whole repo** (rules + skills + hooks + agents + scripts + installer) becomes the OSS product.
- **Hosting**: **public GitHub** (better visibility for the Claude Code / plugins / skills ecosystem). The prior private repository stays or becomes a mirror/private source depending on infra needs.
- **License**: **MIT** (permissive, de facto standard, maximum adoption).

**Consequences** - blockers to lift before public release:
1. Add an MIT `LICENSE` file.
2. **Replace the private project names** embedded in the `skills/*/SKILL.md` routing examples and `templates/` with fictional example names (`acme-app`, `beta-app`).
3. Reframe the README (from an internal-projects framing) into a public positioning.
4. Couple it to the **Ronce Racine** rename (see the 2026-06-25 decision): name the GitHub repo `ronce-racine` at public creation rather than migrating afterward.
5. Add CONTRIBUTING / CODE_OF_CONDUCT / public CI (finishing touches).
6. Translate the whole public repo to English and add a per-artifact documentation layer; make every skill invocable in both English and French.
To reassess if: the genericity scope changes, or an infra constraint requires keeping the primary source elsewhere.

**Status**: Accepted (strategy locked) · preparation in progress.


## 2026-07-20 - Rename completed; public release via an orphan branch

**Context**: supersedes the "rename to implement" status of the 2026-06-25 entry. The rename to **Ronce Racine** is done everywhere (README, AGENTS, docs, `package.json`, lockfile name `.ronce-racine.json`); `claude-rules` only survives in historical entries of this file. Separately, the first public release had to decide what git history to publish: 46 of the 62 work commits contained private project names (the cleanup had only covered the working tree).

**Decision**: publish on GitHub (`ChariereFiedler/ronce-racine`, branch `main`, tag `v0.1.0`) from an **orphan branch** carrying a single initial commit of the clean tree. The full work history stays on the private GitLab remote.

**Consequences**: any future publication must regenerate the orphan branch from the private work branch - never push the work history to the public remote. The public repo's history starts at v0.1.0 by design.

**Status**: Done.


## 2026-07-21 - Public releases are linear, not orphan-per-release

**Context**: the 2026-07-20 entry established publishing from an orphan branch to keep the private work history out of the public repository. Applying that literally to the second release would have meant a second unrelated-history orphan, forcing a force-push over the published v0.1.0 and breaking every existing clone.

**Decision**: keep ONE public history. Each release is a single commit whose TREE is the work branch's tree and whose PARENT is the previous public commit, built with `git commit-tree $(git rev-parse <work-branch>^{tree}) -p github/main`. The private history still never reaches the public remote, and the public repository grows a normal linear history (v0.1.0 -> v0.2.0 -> ...) that pulls cleanly.

**Consequences**: no force-push, existing clones pull normally, `git log` on the public repo reads as one commit per release. The squash is deliberate: public history granularity is the release, not the work commit.

**Amended 2026-08-24**: the published tree is not the work tree. `ardente-forge.yml` and `.claude/project.json` are tracked here and on the GitLab remote, and must not reach the public repository. `git commit-tree $(git rev-parse master^{tree})` publishes them; the v0.8.0 release nearly did. Build the tree with both paths removed instead:

```sh
export GIT_INDEX_FILE=$(mktemp)
git read-tree master
git rm --cached -q ardente-forge.yml .claude/project.json
PUBTREE=$(git write-tree); unset GIT_INDEX_FILE
git commit-tree "$PUBTREE" -p github/main -m "release: vX.Y.Z"
```

Then push `main` **before** the tag: pushing the tag first leaves it pointing at a commit the remote does not have. Check the result with `git diff --stat github/main <newcommit>` before pushing anything - it must show the release's changes and nothing else.

**Status**: Done (v0.2.0 published this way).

## 2026-08-08 - The 2026-07-10 decisions have shipped

**Context**: the two 2026-07-10 entries still read "implementation in progress" and "preparation in progress", which is no longer what the tree says. Their entries stay untouched; this one records where they landed, so a reader stops treating them as open work.

**State at v0.6.0**, each point checkable in the tree:
- **One CLI**: `rules.ts` is gone; `install.ts` carries `--rules-only`, and drift for every family goes through the single lockfile `.claude/.ronce-racine.json`.
- **settings.json merge**: implemented in `src/settings.ts` (deep merge by event and matcher, idempotent, `.bak` backup), covered by `tests/installer.test.ts`.
- **Audit scoring in one place**: `skills/audit-report/reference/scoring-model.md`, referenced rather than restated by `audit-industrialisation`.
- **OSS blockers**: MIT `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md` and public GitHub Actions CI are in place; the private project names are gone from the artifacts (`acme-app` / `beta-app` in the examples); the repository is English-only, with `tools/skills.ts templates` failing on French in a contributor template.

**Consequences**: the open items from those entries are the ones not listed here, chiefly the reassessment of whether the audit suite deserves its own release cadence.

**Status**: Done.

## 2026-08-24 - Hook wiring moves to the exec form (issue #2)

**Context**: an external adopter running Windows with a space in the project path reported that the hooks failed in every session. The installer wrote each wiring as a single shell string (`"command": "node $CLAUDE_PROJECT_DIR/.claude/hooks/x.mjs"`), which the shell split at the space - and which a Windows box without Git Bash never expanded at all. Five sibling defects were hiding behind that first one. Full analysis in [`postmortems/2026-08-24-hook-portability.md`](postmortems/2026-08-24-hook-portability.md).

**Options**: *(a)* keep the shell form and double-quote the placeholder, as Claude Code's docs allow; *(b)* move to the exec form (`"command": "node"`, `"args": [...]`), which the same docs recommend for any hook referencing a path placeholder.

**Decision**: **the exec form**, plus a single shared identity predicate (`wiredHookFile`) used by both install and uninstall.

Rationale: quoting is a property you have to get right at every site and re-check on every edit; the exec form removes the shell entirely, so there is nothing to quote and nothing to tokenize on any platform. `node` plus a script path rather than the script as the executable, because Windows exec form needs `command` to resolve to a real binary. The shared predicate exists because install and uninstall each answered "is this entry mine?" differently, and the two answers had already drifted apart into two separate defects.

**Consequences**: install **rewrites** a pre-0.8 shell-form wiring in place rather than appending beside it, so re-running the installer is how an affected user recovers; the repair is reported on its own line rather than folded into "no change". A hook needing genuine shell syntax (a pipe, `|| true`) stays in shell form with quoted placeholders - the `precommit-scan` snippet in `hooks/README.md` is the one such case. `hooks/README.md` and the CI grew a `windows-latest` leg and a `tools/portability.ts` gate so the class cannot return silently.

**Status**: Done.

## 2026-08-24 - No `.gitattributes` forcing LF

**Context**: the CRLF defect (a frontmatter parser blind to `\r\n`) came from `core.autocrlf=true`, the Git default on Windows. The obvious reflex is to add a `.gitattributes` normalizing the repository to LF.

**Decision**: **do not add one.**

Rationale: it would fix our own checkout and nothing else. `skill-reminder` reads the `SKILL.md` files of the *adopting* repository, whose line endings we do not control, so the hook has to be CRLF-tolerant on its own merits. Worse, normalizing this repo would make the Windows CI job - which checks out with `autocrlf=true` precisely to reproduce the adopter's tree - vacuous, removing the only mechanical check that the tolerance still holds.

**Consequences**: contributors on Windows get a CRLF working tree, and that is intentional. Any parser reading repository files must handle both; `tools/portability.ts` fails the build on an LF-only frontmatter delimiter.

**Status**: Done.

## 2026-08-24 - Transient CI branches may reach the public remote

**Context**: the 2026-08-08 entry locks the public GitHub history to one squashed commit per release, and states that the private history never reaches the public remote. Validating the issue #2 fixes needs the new `windows-latest` job to actually run, and GitHub Actions is the only place a Windows runner exists for this project. The workflow triggers on a push to `master`/`main` or on a pull request - both of which mean publishing work commits.

**Options**: *(a)* a throwaway private GitHub repository used only as a CI runner; *(b)* a transient branch or PR on the public repository, deleted afterwards; *(c)* no CI validation, rely on a local Windows VM only.

**Decision**: **(b)** - the "one commit per release" rule governs the **main history**, not every ref that transits the remote. A branch pushed to run CI and deleted afterwards is explicitly out of that rule's scope.

Rationale: the intent of the 2026-08-08 entry is that `git log main` reads as a release history, and a transient branch does not change that. Option (a) preserves the letter of the rule but needs a second repository whose CI configuration would drift from the real one - a validation of something slightly other than what ships. Option (c) trades a three-minute check for an hour of VM setup, and cannot cover the GitHub-hosted runner at all.

**Consequences**: work commits pushed on such a branch stay reachable through the pull request even after the branch is deleted - that is accepted, not overlooked. The rule stands unchanged for `main`: releases keep going through `git commit-tree`. A local Windows VM is being set up in parallel, because CI cannot cover the one thing that matters most here - Claude Code's own `${CLAUDE_PROJECT_DIR}` substitution in exec form, which only a real session on Windows exercises.

**Status**: Accepted.

## 2026-12-04 - Skills a prompt calls for are loaded by default and enforced by the mod

**Context**: the prompt reminder only named the skills whose triggers a prompt held. For a whole day an agent read that line, ignored it, and delegated to subagents that never loaded the skills either; the tests they wrote were rejected in review. A reminder is information the model may weigh and drop, and a subagent never sees it at all.

**Options**: *(a)* keep the reminder and word it more strongly; *(b)* extend the settings-file hooks (`skill-reminder` plus a new PreToolUse guard and a PostToolUse recorder sharing a state file per session); *(c)* do it in the `ronce` mod, which already replaces `skill-reminder` for whoever installs it.

**Decision**: **(c)**. A prompt that calls for a skill carries the skill's text, not its name, and the mod refuses the calls that produce (Write, Edit, NotebookEdit, Agent, a forge MCP tool that opens a pull request or pushes files, and a shell commit, pull or merge request, or issue creation) until each required skill is loaded in that model loop. Reading and searching are never held.

Rationale: what matters most is the subagent, and the mod reaches it whole. Its `agent.spawn` hook rewrites the brief and learns the child's id, the same id every `tool.call` of the child carries, so the gate keeps one state per loop with no file and no guessing; it also knows the parent loop and whether the child is a fork. Settings hooks see a subagent's tool calls with its `agent_id`, and `SubagentStart` gives that id, but the documented inputs carry neither the brief nor the parent nor the Agent call that started it (code.claude.com/docs/en/hooks, 2026-12-04): (b) could hold a child to its parent's requirements, never to what its own brief calls for, nor tell a fork, nor attribute nested or parallel spawns without guessing by timing. And (b) would be a second implementation beside the mod, which already replaces `skill-reminder` where it is installed. Option (a) is what failed.

Choices inside the decision: the requirement needs a score of 2 (a quoted phrase, or two whole words of the name), not 1 - measured on 2 817 typed prompts over 30 days (`tools/skill-gate-rate.ts`), 1 would gate 21.4 % of them, 2 gates 5.2 % and 0.6 % of the short ones. That measures how often the gate speaks, not its precision. A quoted single word counts as a word, not a phrase: scored as a phrase, one description quoting "done" required its skill on 61 prompts. A project's own declaration (`skillHints`, `ticket.skill`) is required outright and first. Requirements add up over the session and are lifted only by loading - the Skill tool, or a whole Read of the very `SKILL.md` the catalog read - with one exception: a failed Skill call settles a required skill no catalog source holds, named exactly, which could never load. A follow-up "go on" must not lift them, which is how the reminder used to be outrun. The owner's switch is the environment `claude` starts with (`RONCE_SKILL_GATE=off|shadow`) and the project policy; the gate refuses the session's own edits of `.claude/ronce.json` and any command naming the variable, and no `# ronce:allow` marker lifts it, since the model writes those. It enforces from the start, against the mod's shadow-first habit: the failure it answers is a session that read a reminder and went on.

**Consequences**: a false requirement costs one Skill call per session. A subagent is only held to skills the catalog holds, so that one without the Skill tool can still load them by Read; a project skill outside the catalog binds the main session only. The settings-file `skill-reminder` hook keeps suggesting and nothing more; a repository that wants the gate installs the mod. Out of reach, and said so in `the-ronce-mod.md`: a file written by a shell script (its commit is held), a git alias, a session resumed in a new process.

**Status**: Accepted.

## 2026-12-07 - Releases: pull requests on `main`, frozen tags, unpublished versions

**Context**: an audit of what was published against `CHANGELOG.md` found four slips, none caught by any check. The 0.6.0 section was never released (0.7.0 was cut the same day). The 0.9.0 tag was pushed, its release workflow failed on two tests needing a git identity, and no release was attempted again: npm went from 0.8.0 to 0.10.0 while the changelog described a 0.9.0. The v0.10.0 tag was moved from `906014a` to `27cffe2` after a failed release. And pull requests #3, #5 and #6 were merged into the public `main`, against the 2026-07-21 entry's "one commit per release"; #5 and #6 never reached `master`, so the next release - built from `master`'s tree with `git commit-tree` - would have erased them from `main`.

**Options** for the pull requests: *(a)* forbid merging on GitHub, bring each pull request into `master` and close it once released; *(b)* accept the merge into `main`, and bring every such commit back into `master` before the next release.

**Decision**:
1. **(b)**. A pull request may be merged into `main`; this supersedes the "one commit per release" reading of the 2026-07-21 entry, whose purpose - the private history never reaches the public remote - is unchanged. Every commit merged into `main` since its last `release:` commit is cherry-picked onto `master` before a release (`git cherry-pick <sha>` applies across the two unrelated histories).
2. **A pushed tag never moves and is never deleted**, and it is always annotated (`git tag -a`). A release whose workflow fails is fixed on `master` and released as the next patch version.
3. **A version is released once it has its tag, its GitHub Release and its npm version.** A changelog section that never got there is marked `[UNPUBLISHED]` in its heading and says which version shipped its changes.
4. **`tools/release-check.ts` checks all of the above** (`npm run release:check`): with `--before-release` before building the release commit, without it after `npm publish`. It stays out of `npm test` because it reads the network and the published state.

Option (a) matches the letter of the earlier entry but not the practice: three pull requests in a row were merged on GitHub, so the rule needs a check, not a reminder.

The release sequence, which completes the 2026-08-24 amendment of the 2026-07-21 entry:

```sh
git cherry-pick <each main commit since the last release:>   # on master
# bump package.json and package-lock.json; [Unreleased] becomes [X.Y.Z] - date
npm test && npm run release:check -- --before-release
# build the release commit as in the 2026-08-24 amendment, check its diff
git push github <commit>:refs/heads/main
git tag -a vX.Y.Z <commit> -m "vX.Y.Z" && git push github vX.Y.Z
# once the Release workflow is green: npm publish from a clean checkout of the tag
npm run release:check
```

**Consequences**: `git log main` now reads as releases plus merged pull requests. 0.6.0 and 0.9.0 stay unpublished, and the lightweight v0.9.0 tag stays as the trace of the failed attempt. The v0.10.0 move cannot be undone: a clone that fetched the tag before the move keeps `906014a` until `git fetch --tags --force`.

**Status**: Accepted.

## 2026-12-07 - The root-cause step lives in a skill's `reference/`, not in a rule

**Context**: six skills and one agent now ask the same question before writing or approving code - is this code working around a defect it could remove, and does the stdlib or a dependency already do it? The text needs one home. A rule is the natural place for an always-on discipline, but rules are deliberately absent from the plugin (see `distribution-model.md`), so a skill used through the plugin would point to a file that is not there.

**Decision**: the step is written once in `skills/recurring-bug-root-cause/reference/root-cause-first.md`, as the audit scoring model already is in `audit-report/reference/`. Each skill carries one line that states the question and points to it; `tests/skills-validate.test.ts` fails if a skill restates the step or stops pointing to it. The `code-reviewer` agent states the question in its own body: an agent has no base directory to resolve a skill's relative path from.

**Consequences**: a repository that installs an implementation skill through the CLI without `recurring-bug-root-cause` has a dangling pointer; the line in the skill still carries the question itself, so the step survives without the reference. The `rules/minimal-code.md` hierarchy (stdlib, dependency, repo) stays the always-on version of the "what already exists" half.

**Status**: Accepted.
