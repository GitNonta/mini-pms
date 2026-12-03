# Mini PMS Multi-Agent Kit v2 — Setup Guide

## 1. What this kit does

This kit provides shared operating rules, role prompts, an API contract, task tracking, decision history and handoff templates for Gemini, Claude, DeepSeek, GLM or other models.

**It does not spawn agents by itself.** You still need an agent runtime/orchestrator that can open separate model sessions/subagents and provide them access to the same repository or send patches between sessions.

## 2. Copy into the project root

Copy the kit contents into the Mini PMS repository root. Do not overwrite existing project files without comparing them first.

Expected key paths:

```text
mini-pms/
├── AGENTS.md
├── CLAUDE.md
├── GEMINI.md
├── AGENT_ORCHESTRATOR.md
├── API_CONTRACT.md
├── DECISIONS.md
├── WORKLOG.md
├── PRODUCT.md                 # existing product scope; keep the latest approved copy
├── BRIEF.md                   # original assignment brief (Thai), for traceability
├── ROADMAP_AND_DB_DESIGN.md   # priorities, work path, verified PostgreSQL DDL/queries
├── AUDIT_REPORT.md            # document audit findings and fixes (2026-12-03)
├── samples/reservations-template.csv   # synthetic CSV for import preview
├── SUBAGENT_TASKS.md
├── 01-gemini-architect.md
├── 02-deepseek-backend.md
├── 03-claude-frontend.md
├── 04-glm-qa.md
├── AGENT_REPORT_TEMPLATE.md
├── .agents/skills/mini-pms-team/SKILL.md
└── .agent-reports/
```

The archive includes a copy of the currently available `PRODUCT.md`. Compare it with the latest approved Product document in your repository before replacing anything; preserve newer user-approved changes. The project README remains yours to maintain.

## 3. Recommended start sequence

1. Start one Lead session (Gemini or another strong reasoning/coding model).
2. Ask it to perform repository reconnaissance and update `WORKLOG.md`.
3. Freeze `API_CONTRACT.md` and Prisma Schema before implementation agents start.
4. Start DeepSeek for Backend, Claude for Frontend and GLM for QA using the matching role files and prompts.
5. Give each worker a separate branch/worktree if supported. Otherwise run conflicting work sequentially and exchange patches.
6. Workers write their own `.agent-reports/*.md`; only Lead edits `WORKLOG.md`.
7. Lead reviews diffs, integrates, runs the full checks and updates README.

## 4. Suggested model allocation

| Role | Suggested model | Why |
|---|---|---|
| Lead / Architecture | Gemini | Architecture, cross-file review and planning |
| Backend | DeepSeek | Implementation of API and database workflows |
| Frontend | Claude | UI implementation and API integration |
| QA | GLM | Independent tests and edge-case review |

These are suggested assignments from the project owner, not hard requirements. Choose based on available tools, context limits and coding ability. A model name does not guarantee that the runtime supports subagents.

## 5. Critical operating rules

- `PRODUCT.md` defines what to build.
- `API_CONTRACT.md` defines how Frontend and Backend communicate.
- `backend/prisma/schema.prisma` defines the approved data model.
- `WORKLOG.md` is edited by Lead only.
- Worker reports are stored in separate `.agent-reports/` files.
- `DONE` means integrated and verified, not merely code written.
- The PostgreSQL Exclusion Constraint is the final guard against overlapping bookings.
- Never expose an unauthenticated administrative API publicly.

## 6. Before production use

The MVP intentionally excludes authentication. Keep it on localhost or a trusted private network, or put it behind an approved access-control layer before public deployment. Use a separate test database for integration tests and never run destructive test setup against production.
