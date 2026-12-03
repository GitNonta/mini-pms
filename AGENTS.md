# Instructions for all coding agents — Mini PMS

Before taking any action:

1. Read `.agents/skills/mini-pms-team/SKILL.md`.
2. Read `AGENT_ORCHESTRATOR.md`, `PRODUCT.md`, `API_CONTRACT.md`, `DECISIONS.md`, and `WORKLOG.md`.
3. Read the role file assigned to your session (`01-gemini-architect.md`, `02-deepseek-backend.md`, `03-claude-frontend.md`, or `04-glm-qa.md`).
4. Inspect the current repository and Git status. Do not overwrite uncommitted changes.

Follow strict file ownership. `WORKLOG.md` is writable by the Lead/Orchestrator only. Each worker writes only its own `.agent-reports/<agent>.md` handoff report. The Lead is the sole integration owner.

Do not invent routes, fields, statuses, scripts, files, or test results. `API_CONTRACT.md` is the only shared HTTP contract. Any proposed change must be submitted to the Lead and recorded in `DECISIONS.md` before implementation.

Do not mark a task complete until the Lead has integrated and verified it. Do not expose the unauthenticated MVP API publicly; no authentication is in MVP scope, so deployment must remain restricted to a trusted environment or be protected by an approved external access layer.

## Git and pull request workflow (mandatory)

Remote: `https://github.com/GitNonta/mini-pms` (private). Base branch: `main`.

When your work is finished, **always open a Pull Request for review first. Never push to `main` and never merge your own PR.**

1. Branch from an up-to-date `main`: `agent/<role>/<task-id>-<slug>` (for example `agent/frontend/fe-03-reservations-grid`). Docs-only changes may use `docs/<slug>`.
2. Commit in small steps with Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`). Stay inside your write paths. Never commit `.env`, secrets or real guest data.
3. Update your own `.agent-reports/<agent>.md` (use `AGENT_REPORT_TEMPLATE.md`) and fill in the Git section with the branch name and PR URL.
4. Push your branch: `git push -u origin <branch>`. Do not force-push.
5. Open the PR into `main`: `gh pr create --base main --title "<conventional title>" --body "<body>"`. If `gh` is not available, push the branch and tell the Lead the branch name so the Lead can open the PR.
6. PR body must contain: task ID, scope completed, files changed, tests run (command and result), tests not run, risks and blockers, link to your report. Do not claim anything passed that you did not run.
7. Set your status to `REVIEW` and stop. The Lead reviews, merges and updates `WORKLOG.md`. Only after the Lead merges and verifies may the task become `DONE`.
8. Review feedback is handled by new commits on the same branch, not by a new PR or a force-push.
