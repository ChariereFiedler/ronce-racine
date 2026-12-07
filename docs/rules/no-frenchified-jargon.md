# Rule - `no-frenchified-jargon`

> A reply written in French keeps its technical nouns in the form the code uses: "le stub renvoie 404", never "le bouchon renvoie 404".

| | |
|---|---|
| **Type** | Rule (always-on) |
| **Scope (`paths`)** | always active |
| **Version** | 1.1.0 |
| **Artifact** | [`rules/no-frenchified-jargon.md`](../../rules/no-frenchified-jargon.md) |

## What it enforces

- Sentences in French, technical nouns as they appear in code, docs and tooling: stub, proxy, egress guard, flag, circuit breaker, deploy, plan/apply, bucket, runner, chunk, merge request, pipeline, worker, cache.
- No made-up French equivalents: "serveur de bouchons" for a stubs server, "drapeau" for a feature flag, "disjoncteur" when the code says `circuit_breaker`.
- Translate the sentence, never the noun.
- A glossary in the rule lists about 70 terms by domain (CI/CD, infra and network, security and access, data, code and tests, operations): the term kept, and the francisations never to write. A short list of French words that stay correct prevents the opposite excess.

## Why it matters

The reader thinks in the terms the code uses. A translated term cannot be grepped, does not match the identifier in the diff, and forces a guess about what it refers to. The rule comes from the owner, 2026-12-02: "c'est quoi cette histoire de 'serveur de bouchons', tu peux arrêter de franciser ?"

## How to apply it

Before sending a French reply, check every technical noun against the code or the docs it comes from. If the code says `stub`, the reply says "stub". Everyday words keep their French form ("le test échoue", "la branche"), and only identifiers and established jargon stay in English.
