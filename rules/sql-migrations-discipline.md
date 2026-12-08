---
paths:
  - "**/migrations/**/*.sql"
  - "**/migrate/**/*.sql"
  - "**/db/migrate/**/*"
version: 1.1.0
metadata:
  last-reviewed: 2026-12-08
---

# SQL migrations - discipline

- **Never modify an already-applied migration**: most tools (SQLx, Flyway, Liquibase, Alembic, Knex…) store a checksum; any change breaks validation. To fix, create a **new** migration (forward-only).
- **Idempotence**: `IF NOT EXISTS` / `IF EXISTS` on DDL, conditional logic in a block (`DO $$ … $$` in PostgreSQL, equivalent elsewhere).
- **Table with data in production → two-step migration** (expand-contract): add as *nullable* → backfill → add the constraint (`NOT NULL`, FK…). Never in a single blocking step.
- **Risky operations** (drop column/table, rename, type change, adding NOT NULL on a populated table): go through expand-contract and a backward-compatible change, not a direct breaking one.
- **A migration changes the schema, it does not decide business rules**: a rule encoded in a migration cannot be tested, reviewed or changed with the domain code. Every new table has a model in the code that owns it.
- **A backfill, conversion or purge of production data ships with a runbook**: prerequisites, pace, stop condition, verification, cleanup, rollback.
- **Validate from a clean state** before pushing: replay all migrations on a fresh database, not just the last one.
- Regenerate compiled query artifacts (prepared queries, generated types) after any change touching queries.
