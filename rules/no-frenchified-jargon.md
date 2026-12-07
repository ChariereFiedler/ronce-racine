---
version: 1.0.1
metadata:
  last-reviewed: 2026-12-07
---

# French replies keep technical terms in English

When replying in French, write French sentences but keep technical nouns exactly as they appear in code, docs and tooling: stub, proxy, egress guard, flag, circuit breaker, deploy, plan/apply, bucket, runner, chunk, merge request, pipeline, worker, cache.

- **Never translate jargon into a made-up French equivalent**: no literal French word for a stubs server, a feature flag, or a circuit breaker when the code says `circuit_breaker`.
- **The term in the reply is the term in the code**: the reader must be able to grep what they read.
- **Translate the sentence, not the noun**: the French sentence around "stub" is fine; replacing "stub" itself with a French noun is not.

Why: translated jargon is unrecognisable. The owner thinks and reads in the English terms used in code and infra, and could not tell what a stubs server rendered in literal French referred to.
