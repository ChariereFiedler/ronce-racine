#!/usr/bin/env tsx
/**
 * Unit tests of the skill-contract validator's link resolution.
 * The command itself (`tools/skills.ts validate`) runs in CI over the real
 * skills/ tree; what needs a test of its own is the path arithmetic, because
 * it decides what an author is allowed to WRITE in a SKILL.md.
 */
import { test, assert, absent, contains, initWork, finish, ROOT } from "./helpers.js";
import { crossSkillPaths } from "../tools/skills.js";
import { isDistributed } from "../src/lock.js";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SKILLS = join(ROOT, "skills");

initWork();

test("a cross-skill ref resolves from skills/, bare or prefixed with ../", () => {
  // An installed skill sees its siblings one level up (.claude/skills/<other>),
  // so `../audit-report/reference/x.md` is the path the agent actually needs.
  // Rejecting it forced the pointer to spell out two paths for one file.
  const bare = crossSkillPaths("Read `audit-report/reference/apparatus.md` first.");
  const relative = crossSkillPaths("Read `../audit-report/reference/apparatus.md` first.");
  assert(bare[0] === "audit-report/reference/apparatus.md", `bare form, got ${bare.join(",")}`);
  assert(relative[0] === "audit-report/reference/apparatus.md", `../ form, got ${relative.join(",")}`);
  assert(relative.length === 1, `the ../ form is one ref, not two: ${relative.join(",")}`);
});

test("the resolved cross-skill ref names a file that exists under skills/", () => {
  const [ref] = crossSkillPaths("see `../audit-report/reference/scoring-model.md`");
  assert(existsSync(join(ROOT, "skills", ref)), `${ref} must resolve under skills/`);
});

test("a skill's own material is not read as a cross-skill ref", () => {
  assert(crossSkillPaths("see [reference/grids.md](reference/grids.md)").length === 0,
    "a bare reference/ path belongs to the skill itself");
});

finish("skills-validate");

test("a skill's changelog lives beside it, not inside the text the agent reads", () => {
  // Every SKILL.md carried a `## Changelog` at the bottom: a few hundred bytes
  // of history, 4% of the file in the median and 9% at worst, that the agent
  // reads and can do nothing with. It says what changed on 8 August, not what
  // to do. On skills where the fight is to get the procedure followed to the
  // end - and 0 of 12 trials produced the guardrail their exit condition
  // demanded - history in the same file competes with the instruction.
  //
  // It moves to skills/<name>/CHANGELOG.md, beside the README, and is not
  // distributed. No pointer is left behind: in a repository where the skill is
  // installed the file is absent, so a pointer would dangle in every consumer -
  // the same defect as a skill pointing at a sibling that was never staged.
  for (const dir of readdirSync(SKILLS)) {
    const skill = join(SKILLS, dir, "SKILL.md");
    if (!existsSync(skill)) continue;
    absent(readFileSync(skill, "utf8"), "## Changelog", `${dir}: the changelog must not sit in the text the agent reads`);
    assert(existsSync(join(SKILLS, dir, "CHANGELOG.md")), `${dir}: CHANGELOG.md must exist beside the skill`);
  }
});

const ROOT_CAUSE_STEP = "recurring-bug-root-cause/reference/root-cause-first.md";
const SKILLS_RUNNING_ROOT_CAUSE_STEP = [
  "ddd-backend-implementation",
  "frontend-fullstack-implementation",
  "bug-triage-structured",
  "bug-ticket-root-cause",
  "merge-request-review",
];

test("every skill that writes, fixes or reviews code points to the one root-cause step", () => {
  // A session wrote a per-event-loop registry to live with a helper that
  // created a loop per call, and its review approved it: neither asked whether
  // the constraint was the defect. The step is written once and pointed to, so
  // the skills cannot drift into five versions of it.
  const step = readFileSync(join(SKILLS, ROOT_CAUSE_STEP), "utf8");
  for (const label of ["Root cause:", "Already exists:", "Fix targets:"])
    contains(step, label, `the shared step must define the "${label}" line`);
  for (const dir of SKILLS_RUNNING_ROOT_CAUSE_STEP) {
    const skill = readFileSync(join(SKILLS, dir, "SKILL.md"), "utf8");
    contains(skill, `../${ROOT_CAUSE_STEP}`, `${dir}: must point to the shared root-cause step`);
    absent(skill, "## Signals that the code works around its own cause", `${dir}: points to the step, does not restate it`);
  }
  const host = readFileSync(join(SKILLS, "recurring-bug-root-cause", "SKILL.md"), "utf8");
  contains(host, "reference/root-cause-first.md", "the host skill runs its own step before a guardrail");
});

test("the code-reviewer agent asks the root-cause question as a blocker", () => {
  // An agent has no base directory to resolve a skill's relative path from,
  // so the question is written in the agent itself.
  const agent = readFileSync(join(ROOT, "agents", "code-reviewer.md"), "utf8");
  contains(agent, "**Root cause (blocking)**", "the reviewer must rank the root-cause question as blocking");
});

test("a per-skill changelog is never distributed", () => {
  assert(!isDistributed("skills/x/CHANGELOG.md"), "the changelog stays in the canonical repo");
  assert(isDistributed("skills/x/SKILL.md"), "the skill itself still ships");
});
