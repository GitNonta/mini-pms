---
name: mini-pms-team
version: 2.0.0
description: Coordinate multiple AI coding agents and subagents to plan, implement, test, review, and deliver the Mini PMS MVP consistently across model providers and agent runtimes.
---

# Mini PMS — Multi-Agent Collaboration Skill

## 1. Purpose and limitation

Use this Skill whenever one or more AI agents work on the Mini PMS repository. It aligns product scope, database rules, API contracts, file ownership, task tracking, tests, handoffs and final delivery.

This Skill is instruction material, not an orchestration runtime. It does not spawn agents, share private conversations or resolve merge conflicts by itself. A runtime must provide separate agent sessions/subagents and a shared repository or patch exchange.

## 2. Read before acting

Read these files in order:

1. `AGENTS.md`
2. `PRODUCT.md`
3. `API_CONTRACT.md`
4. `DECISIONS.md`
5. `AGENT_ORCHESTRATOR.md`
6. `WORKLOG.md`
7. Your assigned role file
8. Relevant source code, migrations, package manifests and tests

Inspect Git status before modifying files. Preserve all existing user changes.

## 3. Source of truth

- Product requirements: `PRODUCT.md`
- HTTP contract: `API_CONTRACT.md`
- Approved architecture decisions: `DECISIONS.md`
- Prisma model: `backend/prisma/schema.prisma`
- Applied database history: `backend/prisma/migrations/**`
- Task status: `WORKLOG.md` (Lead only)
- Individual handoff: `.agent-reports/<agent>.md`

No agent may silently change shared behavior. Propose a change with impact and wait for Lead approval.

## 4. Domain invariants

- Hotel inventory: Standard 101–118 (18 rooms, THB 1,200), Deluxe 201–210 (10, THB 1,800), Suite 301–302 (2, THB 3,500).
- Stay range is `[checkIn, checkOut)`. `checkOut` must be after `checkIn`.
- Same-day turnover is allowed at the reservation-date level.
- `CANCELLED` does not occupy inventory.
- Overlap: `existing.checkIn < new.checkOut && existing.checkOut > new.checkIn`.
- Backend calculates nights and total; persist nightly rate snapshot; never trust client total.
- Money stored as NUMERIC/Decimal and exposed as string.
- Guest name required. Do not invent occupancy caps.
- Keep Reservation, Housekeeping and Operational status separate.
- Check-out updates reservation, room `DIRTY` and housekeeping log atomically.
- Check-in requires room `ACTIVE` and `CLEAN`.
- CSV import must account for every source row; use Preview and Commit and preserve row outcomes.

## 5. Team topology

Use one Lead/Integrator and only as many specialist Agents as the work requires:

- Lead / Architect: shared contracts, Schema, decisions, worklog, review and integration.
- Backend: API, database transactions, migrations, seed and CSV import.
- Frontend: room matrix, reservation flow, housekeeping UI and import UI.
- QA: independent unit/integration/concurrency tests and defect reports.

Model providers are interchangeable. A role is defined by deliverables and file ownership, not by vendor name.

## 6. File ownership and coordination

- No concurrent writers to the same file.
- Lead is the only writer of `WORKLOG.md`, `API_CONTRACT.md`, `DECISIONS.md` and `backend/prisma/schema.prisma`.
- Backend owns `backend/src/**`, approved Prisma migrations, seed and scripts.
- Frontend owns `frontend/src/**`.
- QA owns assigned test directories and its own report.
- Each worker writes its own `.agent-reports/<agent>.md` only.
- Prefer separate branches/worktrees. If unavailable, serialize conflicting work and exchange patches.
- Workers cannot mark tasks `DONE`; use `REVIEW` until Lead integrates and verifies.
- Every change is made by a sub-agent that stays inside the owner's write paths; sub-agents never open PRs or mark tasks `DONE`.

## 7. Workflow

1. **Recon:** inspect repository, baseline, package manager and Git status.
2. **Freeze:** Lead approves Schema and `API_CONTRACT.md` before parallel implementation.
3. **Delegate:** each task includes scope, write paths, dependencies, acceptance criteria, test command and handoff requirement.
4. **Implement:** small diffs, no speculative scope, no unapproved dependency or framework changes. Delegate each change to a sub-agent (see `AGENTS.md`, "Sub-agent delegation"); the orchestrator reviews the diff and runs the verification.
5. **Handoff:** update your unique report with files, decisions, tests, limitations, risks and branch/PR URL. Push your branch `agent/<role>/<task-id>-<slug>` to `origin` and open a PR into `main` for review (see `AGENTS.md`, "Git and pull request workflow"). Never push to `main` or merge your own PR.
6. **Integrate:** Lead reviews the PR and merges; resolve conflicts deliberately.
7. **Verify:** run actual tests/build/migrations and acceptance criteria.
8. **Deliver:** update README and final report with verified results and known limitations.

## 8. Booking concurrency

- API availability pre-check is for user-friendly feedback only.
- PostgreSQL Exclusion Constraint over `(room_id, daterange(check_in, check_out, '[)'))`, excluding `CANCELLED`, is the final safety guard.
- Install `btree_gist` in a migration when using the approved PostgreSQL design.
- Translate SQLSTATE `23P01` to HTTP `409 RESERVATION_CONFLICT`.
- Transaction/row lock may reduce race windows, but do not claim row lock alone guarantees no double booking.
- Test two concurrent conflicting requests against an actual PostgreSQL test database.

## 9. Required quality gates

- Fresh database migrations succeed.
- Seed creates exactly 30 correct rooms.
- Overlap denied, same-day turnover allowed, cancelled reservations ignored.
- Concurrent conflicting requests result in exactly one success and one 409.
- Editing a reservation does not conflict with itself.
- Price is calculated server-side and snapshot is stable.
- State transitions are enforced; Check-in requires clean active room.
- Check-out + housekeeping log/status change are atomic.
- Every CSV row has an auditable result; commit rechecks conflicts.
- Frontend handles loading, empty, validation, 404, 409 and 500 states.
- No secrets or real guest data are committed.
- Never send real guest names, phones, emails, reservation details, or uploaded source files to external model providers unless the user explicitly authorizes it and the data handling is appropriate.
- The MVP has no login; do not expose its administrative API to the public internet. Keep it on localhost/trusted LAN or behind an approved access-control layer.
- Run destructive tests only against a dedicated test database whose connection target has been verified.

Never report a test as passing unless it was run and the result observed. If blocked, state exact command and reason.

## 10. Handoff format

Use `AGENT_REPORT_TEMPLATE.md` and save to your assigned `.agent-reports/<agent>.md`. State `NOT RUN` for tests not executed. Include exact commands, pass/fail counts, files changed, contract version and risks.

## 11. Disagreement protocol

Ask each Agent to cite the exact requirement, contract, schema, migration or test. Lead resolves the decision against Product acceptance criteria and records the rationale in `DECISIONS.md`. Add a test for disagreements about observable behavior. Do not let models independently implement conflicting designs.
