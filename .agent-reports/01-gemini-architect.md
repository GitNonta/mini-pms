# Agent Handoff Report

- **Agent / Role:** Lead Architect & Product Owner (acting as Backend for the assigned database scope)
- **Model / Runtime:** Buffy (Freebuff) / single-agent session, Windows + Git Bash
- **Task ID:** Step 0–2 — reconnaissance, schema freeze, migration, seed
- **Status:** `DONE` (integrated on `main`; Step 2 API verified after merge — see `.agent-reports/02-deepseek-backend.md`)
- **Contract version:** `API_CONTRACT v1` revision `r2` (unchanged)
- **Schema version / migration:** `backend/prisma/migrations/20261203102829_init`

## Scope completed

- Reconnaissance: repository contained documents only (no `backend/`, `frontend/`, `README.md`, and no `.git`).
- Installed PostgreSQL 16.16 locally (`winget install PostgreSQL.PostgreSQL.16`) because Docker, `psql` and PostgreSQL were absent; recorded the runtime in `WORKLOG.md`.
- Created role `pms` (LOGIN, CREATEDB for the Prisma shadow database) and databases `pms` (dev) and `pms_test` (dedicated test target).
- Wrote `backend/prisma/schema.prisma` mirroring `ROADMAP_AND_DB_DESIGN.md` §4.3 with Prisma 7 wiring (`prisma-client` generator, `prisma.config.ts`, `@prisma/adapter-pg`).
- Hand-maintained the init migration: `btree_gist`, all CHECK constraints and the `reservations_no_overlap` EXCLUDE constraint that Prisma cannot express.
- Idempotent seed producing exactly the 30 approved rooms.
- Verified 14 constraint cases and a two-session concurrent booking race against PostgreSQL.

## Files created or changed

- Created: `.gitignore`, `backend/package.json`, `backend/package-lock.json`, `backend/tsconfig.json`, `backend/prisma.config.ts`, `backend/.env.example`, `backend/prisma/schema.prisma`, `backend/prisma/seed.ts`, `backend/prisma/migrations/20261203102829_init/migration.sql`, `backend/scripts/verify-constraints.sql`, `backend/scripts/concurrency-session-a.sql`, `backend/scripts/concurrency-session-b.sql`
- Created (gitignored, local only): `backend/.env`
- Changed: `DECISIONS.md` (ADR-012), `ROADMAP_AND_DB_DESIGN.md` (§4.3 DDL id types), `WORKLOG.md`

## Decisions or contract changes requested

- ADR-012 recorded and applied: `SERIAL`/`INTEGER` primary keys instead of `BIGSERIAL`/`BIGINT`, because `API_CONTRACT.md` exposes `id: number` and JSON cannot carry a `BigInt`. No route, field or payload changed.
- `docker-compose.yml` was not created: Docker is unavailable on this machine and an untested compose file would be a documented fiction. The verified path is the local PostgreSQL 16.16 service. If the delivery environment must use Docker, that file still needs to be added and tested there.

## Tests executed

| Command | Result | Evidence / Notes |
|---|---|---|
| `npx prisma migrate dev` (database `pms`) | PASS | `20261203102829_init` applied, "Your database is now in sync with your schema." |
| `npx prisma db seed` | PASS | `Seeded 30 rooms: { STANDARD: 18, DELUXE: 10, SUITE: 2 }` |
| SQL check of seeded rooms | PASS | DELUXE 10 (201–210, 1800.00), STANDARD 18 (101–118, 1200.00), SUITE 2 (301–302, 3500.00) |
| `DATABASE_URL=<test> npx prisma migrate deploy` + seed | PASS | Test database `pms_test` migrated and seeded identically |
| `psql -d pms_test -f backend/scripts/verify-constraints.sql` | PASS 14/14 | Same-day turnover accepted; head/tail/inner/outer/identical overlaps rejected; other room accepted; zero-night and reversed ranges rejected; self-edit accepted; edit into another reservation rejected; inconsistent `total_amount` rejected; blank guest name rejected; cancelled reservation releases inventory |
| Two concurrent sessions (`concurrency-session-a.sql` ∥ `concurrency-session-b.sql`) | PASS | Session B: `ERROR: 23P01: conflicting key value violates exclusion constraint "reservations_no_overlap"`; persisted rows for the pair = 1 |
| Constraint inventory query | PASS | `reservations_no_overlap` is `EXCLUDE USING gist (room_id WITH =, daterange(check_in, check_out, '[)') WITH &&) WHERE (status <> 'CANCELLED')`, plus 9 CHECK constraints on `reservations` |

## Tests not executed

- Prisma/Express path for SQLSTATE `23P01` → `409 RESERVATION_CONFLICT`: the API does not exist yet (out of this assigned scope).
- CSV import on `samples/reservations-template.csv` (expect 4 VALID / 5 INVALID): importer not implemented.
- Frontend build/lint: no frontend yet.
- Docker-based startup: Docker is not installed on this machine.

## Known limitations / risks

- `API_CONTRACT.md` ids are `number`; Prisma model uses `Int`, so the future API layer must not switch to `BigInt` without a new ADR.
- Prisma 7 `migrate reset` applies migrations but does not run the seed, so a fresh setup needs `npm run db:reset` (reset + seed) or `npm run db:seed` afterwards.
- The migration file is hand-maintained. Any `prisma migrate dev` that regenerates it would silently drop the CHECK/EXCLUDE constraints; QA must re-run `verify-constraints.sql` and the concurrency check in every environment.
- Local credentials in `backend/.env` are development-only and gitignored; `.env.example` is the committed template.
- The API remains unauthenticated by design (MVP), so it must stay on localhost/trusted LAN.

## Blockers / help needed

- None for the database layer. Backend API, frontend, QA and README remain open (pipeline Steps 2–4).

## Git information

- Branch: `main` (remote `https://github.com/GitNonta/mini-pms`, private)
- Commit(s): `468e608` docs baseline, `6ae1ae0` docs runtime/ADR-012, `f77e312` chore scaffold, `fd202a7` schema/constraint/seed, `0f6f38c` reset+seed fix
- Diff / patch location: merged on `main`; Step 2 API arrived later via PR #2 (`14f44e3`)

## Suggested next owner and action

- Backend: implement `API_CONTRACT.md` §4.1–4.12 on this schema, mapping `23P01` to `409 RESERVATION_CONFLICT`, with server-side price calculation inside a transaction.
