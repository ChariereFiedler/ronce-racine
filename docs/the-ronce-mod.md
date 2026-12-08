# The ronce mod

`mods/ronce/` is a Claude Code mod: one in-process plugin of function hooks,
meant to take over from a stack of command hooks. It checks every tool call
against a per-project policy, shapes long outputs, runs quality checks after
edits, and writes one JSONL telemetry file per turn under
`~/.claude/ronce/events/`. The current version is 0.8.

Installed at the user scope, it runs in every project. A project without a
policy gets the engine's default rules; `"telemetry": null` in its policy turns
the event files off. A project's own rules live in its `.claude/ronce.json`, in
a reviewed diff like any other code.

The [README](../README.md) says what the mod is for. This page is the
reference.

## Install

From GitHub, which is what most people want:

```bash
claude plugin marketplace add ChariereFiedler/ronce-racine
claude plugin install ronce@ronce-racine
```

From a local clone, to run a version that is not released yet:

```bash
claude plugin marketplace add /path/to/ronce-racine
claude plugin install ronce@ronce-racine
```

A marketplace added from a local path is read from that folder
(`claude plugin list` shows it as `Read from`), so `claude plugin update` has
nothing to do there: after pulling a new version, restart `claude`. A mod is
loaded when the process starts, and `/clear` does not reload it. A marketplace
added from GitHub works the other way: the plugin is a copy pinned to a commit
under `~/.claude/plugins/cache/`, and `claude plugin update ronce@ronce-racine`
is what moves it.

### The rules are not in the mod

The mod acts on tool calls; it ships no rule files. The 15 always-on rules are
Markdown context and still come from the CLI (`install <repo> --rules-only`),
or from a symlink of `rules/` to `~/.claude/rules/shared` for personal use. See
[`distribution-model.md`](distribution-model.md).

### If the repository already installed the hooks

The mod does the job of the `truncate-output`, `bash-npm-silent` and
`shell-read-guard` hooks, and of the session hooks (`session-writer`,
`worktree-env-setup`, `skill-reminder`). Running both means every call is
handled twice. To move an adopted repository over, give the rules to the CLI
and the hooks to the mod:

```bash
npx ronce-racine uninstall <repo>
npx ronce-racine install <repo> --rules-only
```

`uninstall` removes only what the lockfile recorded and unwires its own hooks
from `settings.json`; `--rules-only` puts back the rules and the lockfile.

## A policy

A minimal `.claude/ronce.json` that holds the project to a ticket form and
tunes two of the session signals:

```json
{
  "version": 1,
  "ticket": {
    "skill": "write-issue",
    "headings": ["## Problem", "## Evidence", ["## Reproduction", "## Current behaviour"], "## Acceptance criteria"],
    "labels": ["bug", "enhancement"]
  },
  "contextSignal": { "thresholds": [50, 75] },
  "fixRepeat": { "mode": "enforce" }
}
```

Check that it loads the way the mod loads it:

```bash
npx tsx tools/ronce-policy.ts <repo>/.claude/ronce.json   # rules, patterns, examples
```

## What it enforces by default

The unambiguous guards: shell reads of project files, files created through a
heredoc, a destructive git command chained after `;`, Claude, AI or LLM in a
commit message, and a `cd` to the current directory (stripped). It also shapes
long successful outputs, keeping the whole of them under
`~/.claude/ronce/outputs/`. Every other rule starts in `shadow` mode, where it
records what it would have done and changes nothing; a project's policy
switches each rule with `"modes": { "<id>": "enforce" }`.

One exception, chosen rather than measured into place: the [skill gate](#the-skill-gate)
enforces from the start, because the failure it answers is a session that read
a reminder and went on without it. Its floor is measured for how often it speaks,
not for how often it was right to; the owner who wants that reading first starts
with `RONCE_SKILL_GATE=shadow` and reads `/ronce-hits`.

## What each key of the policy does

| Key | What it does | Default |
|---|---|---|
| `worktree` | Links the main checkout's `.env` (or the files listed) into a linked worktree | on |
| `memo` | After a compaction, appends the branch, the ticket, the last request and a stale decisions file | on |
| `band` | A line above the prompt: project, branch, context, cost, budgets | on |
| `freshness` | Fetches the base branch at session start and warns when the local copy lags | off |
| `agentBudget` | Refuses a dev subagent past the open merge request or worktree cap; agent types that only read are exempt | off |
| `skillHints` | Adds a skill suggestion to a prompt that matches a pattern | none |
| `skillCatalog` | Otherwise, names the skills whose quoted triggers or name words the prompt holds, from the project's `.claude/skills` and the `ronce-racine` plugin's catalog; this is the `skill-reminder` hook | on, 3 at most |
| `skillGate` | The skills a prompt calls for are injected with their text, and the session may not write, commit, open a PR or an issue, or start a dev subagent before loading them. See [The skill gate](#the-skill-gate) | on, enforce, score 2, 2 skills per prompt |
| `checks.onEdit` | After an edit, runs the checks whose `match` fits the file and hands any finding to the model | rustfmt, ESLint, Biome on `scripts/`, ast-grep |
| `checks.background` | After a turn, runs the checks of the changed files in the background, once per state of those files; a finding wakes the session (at most `maxWakes` times in a row) | `vitest related` |
| `ticket` | The project's ticket form (skill, headings, labels): an issue created without it is refused, and a prompt about a ticket names the skill. See [`ticket-form.md`](ticket-form.md) | none: a reminder only |
| `contextSignal` | Once per threshold, tells the model the context passed it (`thresholds`, percent of the window) and to write the state down before starting a fresh session. A threshold fires again when a compaction brought the context below it | on, `[40, 60, 75]` |
| `fixRepeat` | On a `fix(...)` commit, counts the fixes of the last `windowHours` hours that name the same ticket or scope; at `limit` (this one included) it points to the `recurring-bug-root-cause` skill. `mode` is `shadow` (counted in `/ronce-hits` only) or `enforce` | on, shadow, 3 in 48 h |
| rules `fix-needs-ticket`, `sleep-poll` | A `fix(...)` commit given with `-m` and no `#<n>` or `T-<id>`; a `sleep` of 5 seconds or more used as a wait (use Monitor) | warn |

`contextSignal`, `fixRepeat` and the last row only inform or warn. They never
block.

The defaults come from the telemetry: 25 % of the window would have fired on
64 % of the turns, 40 % on 42 %, 60 % on 23 %.

## The skill gate

A reminder that names a skill is information the model may drop, and a subagent
never sees it. The gate makes the relevant skills the default and holds the
session to them.

**What a prompt requires.** The project's own declaration first: the skill of a
`skillHints` entry whose pattern matches, else the `ticket.skill` on a prompt
about a ticket. Then the catalog's skills whose score reaches `minScore`, where
the score is `2 × phrases + words`. A phrase is a quoted trigger of two words or
more, found where a word starts, a trailing `X` standing for whatever the prompt
names. A word is one of the skill's folder name, four letters or more, or a
quoted single word, found whole. At most `max` skills per prompt. A background
notice, an observer's report or the mod's own prompt requires nothing.

**Loaded by default.** The prompt carries the text of each required skill not
loaded yet, frontmatter removed, cut at a line under `excerptChars`, with the
path of the rest. The suggestion line no longer names a skill it injected.

**Held until loaded.** These are refused while a required skill is not loaded in
that model loop, with the `Skill <name>` calls to make: Write, Edit, MultiEdit,
NotebookEdit, Agent; a forge MCP tool that opens or merges a pull request, a
merge request or an issue, or pushes files; and a shell command that runs
`git commit` (global options and quotes read), `git push -o
merge_request.create`, `gh`/`glab` `pr|mr|issue create|new`, a forge API write
to a pulls or merge requests endpoint, or any issue creation the ticket rule
reads. The command is read word by word: `rg "git commit"`, a comment or
`git commit --help` are not held. Read, searches and everything else go through.

A skill counts as loaded once the Skill tool loaded it, a whole Read (no offset,
no limit) took in the very `SKILL.md` the catalog read (a copy elsewhere does
not count: the session can write one anywhere), or the person typed its slash
command. It counts for the rest of the session. A Skill call that fails counts
only for a required skill no catalog source holds, named exactly (a
`ticket.skill` not installed, say): it cannot be loaded, and must not hold the
main session forever. Requirements add up: a follow-up prompt does not lift one.

Not held: a file the shell writes (`sed -i`, `tee`, a script), and a git alias
of the person's (`git ci`). The commit that would publish the file is held; an
alias is out of reach of any reading of the command.

**Subagents.** When the session starts a subagent, its brief gets, by name and
path, the parent's latest requirements and those of the brief itself (the
project's declaration included), each capped at `max` on its own. Only skills
the catalog holds are passed on: a subagent without the Skill tool loads one by
reading its `SKILL.md`, which needs a path. The child is then held by the same
gate under its own id: what the parent loaded is not in the child's context, so
it does not count there, except for a fork, which starts from its parent's
conversation. A resumed subagent cannot have its brief rewritten, but what its
new brief calls for is added to what it must load, and the refusal names it.
Agent types listed in `exemptAgents` (by their exact name) are neither briefed
nor held, and the parent may start them before loading anything. An agent type
that can write but has neither the Skill tool nor Read could never load a skill:
list it in `exemptAgents`.

**Who can lift it.** Not the session. No `# ronce:allow` marker lifts it; the
mod read the environment once, at start; and the gate refuses the session's own
attempts at the switch: an edit or a shell write of `.claude/ronce.json`, and
any command naming `RONCE_SKILL_GATE` (a nested session started with the gate
off). Reading the policy stays free. The owner starts `claude` with
`RONCE_SKILL_GATE=off` (no gate) or `RONCE_SKILL_GATE=shadow` (counted in
`/ronce-hits`, never refused), or edits `skillGate` in the project policy
himself:

```json
{ "version": 1, "skillGate": { "minScore": 3, "max": 1, "excerptChars": 2000, "exemptAgents": ["Explore", "Plan"] } }
```

`"skillGate": null` turns it off for the project. To require a skill the catalog
scores too low for that project, declare it: `"skillHints": [{ "pattern":
"\\btests?\\b", "skill": "ronce-racine:writing-robust-tests", "reason": "tests" }]`.

**What the floor costs.** `npx tsx tools/skill-gate-rate.ts` replays the prompts
typed over the last 30 days (Claude Code's transcripts, each turn dated and
counted once; counts only, never a prompt). It measures how often the catalog
would make the gate speak, not whether it was right to, and sees neither the
project's declarations nor subagent briefs. On 2 817 prompts (2026-12-04): a
floor of 1 would require a skill for 21.4 % of them (15.5 % of the prompts under
2 000 characters), 2 for 5.2 % (0.6 % of the short ones; the rest are pasted
briefs), 3 for 2.2 %. At 1, a prompt that
merely says "review" or "commit" is held; at 2, a short request is rarely held
at all, so a project that wants a skill on short prompts declares it in
`skillHints`.

**Known limits.** The gate's state lives in the session: a session resumed in a
new process starts with nothing required. A subagent's state is recorded once
its spawn returns, the moment the engine says it started; a tool call of the
child before that moment would find no requirement. A workflow agent whose
script the run keeps out of the hooks gets no brief. After setting
`RONCE_SKILL_GATE`, restart `claude`: the variable is read when the mod loads
the session.

## Checks

A check is a command with placeholders (`{file}`, `{rel}`, `{files}`, `{group}`),
a directory, a timeout and the rule that turns its output into a finding; it is
skipped where its tool or its configuration is missing. A check marked
`deferIfBusy` waits for the next turn while a heavy process (`busyPattern`)
runs, so two sessions on the same machine do not compile at once;
`onlyIfFilesContain` keeps a costly check for the changes it is about (a SQL
check for the files that hold a query).

## What it records

```bash
npx tsx tools/ronce-report.ts --since 2026-10-08   # calls, failures, shell reads, repetitions, $ per 1 000 calls
```

The report also prints the share of turns above 40 % and 60 % of the context,
the share of the cost held by the ten most expensive sessions, and the fix
commits without a ticket reference. In a session, `/ronce-hits` lists the rules
that fired, shadow ones included.
