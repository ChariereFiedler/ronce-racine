# Rule - `no-frenchified-jargon`

> A reply written in French keeps its technical nouns in the form the code uses: if the code says `stub`, the French sentence says "stub", never a French noun standing in for it.

| | |
|---|---|
| **Type** | Rule (always-on) |
| **Scope (`paths`)** | always active |
| **Version** | 1.0.1 |
| **Artifact** | [`rules/no-frenchified-jargon.md`](../../rules/no-frenchified-jargon.md) |

## What it enforces

- Sentences in French, technical nouns as they appear in code, docs and tooling: stub, proxy, egress guard, flag, circuit breaker, deploy, plan/apply, bucket, runner, chunk, merge request, pipeline, worker, cache.
- No made-up French equivalents: no literal French word for a stubs server, a feature flag, or a circuit breaker when the code says `circuit_breaker`.
- Translate the sentence, never the noun.

## Why it matters

The reader thinks in the terms the code uses. A translated term cannot be grepped, does not match the identifier in the diff, and forces a guess about what it refers to. The rule comes from the owner (2026-12-02), who could not tell what a stubs server rendered in literal French referred to.

## How to apply it

Before sending a French reply, check every technical noun against the code or the docs it comes from. If the code says `stub`, the reply says "stub". Everyday words stay in French (a test failing, a branch), and only identifiers and established jargon stay in English.
