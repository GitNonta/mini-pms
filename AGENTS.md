# Instructions for all coding agents — Mini PMS

Before taking any action:

1. Read `.agents/skills/mini-pms-team/SKILL.md`.
2. Read `AGENT_ORCHESTRATOR.md`, `PRODUCT.md`, `API_CONTRACT.md`, `DECISIONS.md`, and `WORKLOG.md`.
3. Read the role file assigned to your session (`01-gemini-architect.md`, `02-deepseek-backend.md`, `03-claude-frontend.md`, or `04-glm-qa.md`).
4. Inspect the current repository and Git status. Do not overwrite uncommitted changes.

Follow strict file ownership. `WORKLOG.md` is writable by the Lead/Orchestrator only. Each worker writes only its own `.agent-reports/<agent>.md` handoff report. The Lead is the sole integration owner.

Do not invent routes, fields, statuses, scripts, files, or test results. `API_CONTRACT.md` is the only shared HTTP contract. Any proposed change must be submitted to the Lead and recorded in `DECISIONS.md` before implementation.

Do not mark a task complete until the Lead has integrated and verified it. Do not expose the unauthenticated MVP API publicly; no authentication is in MVP scope, so deployment must remain restricted to a trusted environment or be protected by an approved external access layer.
