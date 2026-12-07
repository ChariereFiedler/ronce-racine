import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const RULE = join(import.meta.dirname, "..", "rules", "no-frenchified-jargon.md");
const TABLE_ROW = /^\| (?!Keep \||---)(.+?) \| (.+) \|$/;
const REQUIRED_DOMAINS = ["CI/CD", "Infra and network", "Security and access", "Data", "Code and tests", "Operations"];
const REQUIRED_TERMS = ["gate", "basic auth", "token", "vault", "queue", "chunk", "stub", "flag", "circuit breaker", "runbook"];

function glossaryRows(): { term: string; forbidden: string }[] {
  return readFileSync(RULE, "utf8")
    .split("\n")
    .map((line) => TABLE_ROW.exec(line))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => ({ term: match[1], forbidden: match[2] }));
}

describe("no-frenchified-jargon glossary", () => {
  const text = readFileSync(RULE, "utf8");

  it("has one section per domain", () => {
    for (const domain of REQUIRED_DOMAINS) expect(text).toContain(`### ${domain}`);
  });

  it("lists the core terms", () => {
    const terms = glossaryRows().map((row) => row.term);
    for (const term of REQUIRED_TERMS) expect(terms).toContain(term);
  });

  it("lists each term once", () => {
    const terms = glossaryRows().map((row) => row.term);
    expect(new Set(terms).size).toBe(terms.length);
  });

  it("gives every term a right-hand cell", () => {
    for (const row of glossaryRows()) expect(row.forbidden.trim()).not.toBe("");
  });

  it("never lists a kept term as forbidden for another", () => {
    const rows = glossaryRows();
    const kept = new Set(rows.map((row) => row.term));
    for (const row of rows) expect(kept.has(row.forbidden.trim())).toBe(false);
  });
});
