---
version: 1.0.0
metadata:
  last-reviewed: 2026-12-04
---

# French replies keep technical terms in English

When replying in French, write French sentences but keep technical nouns exactly as they appear in code, docs and tooling: stub, proxy, egress guard, flag, circuit breaker, deploy, plan/apply, bucket, runner, chunk, merge request, pipeline, worker, cache.

- **Never translate jargon into made-up French**: "serveur de bouchons" for a stubs server, "drapeau" for a feature flag, "disjoncteur" for a circuit breaker when the code says `circuit_breaker`.
- **The term in the reply is the term in the code**: the reader must be able to grep what they read.
- **Translate the sentence, not the noun**: "le stub renvoie 404" is right ; "le bouchon renvoie 404" is not.

Why: translated jargon is unrecognisable. The owner thinks and reads in the English terms used in code and infra (owner, 2026-12-02: "c'est quoi cette histoire de 'serveur de bouchons', tu peux arrêter de franciser ?").
