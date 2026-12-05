# Instructions for all coding agents — Mini PMS

Before taking any action:

1. Read `.agents/skills/mini-pms-team/SKILL.md`.
2. Read `AGENT_ORCHESTRATOR.md`, `PRODUCT.md`, `API_CONTRACT.md`, `DECISIONS.md`, and `WORKLOG.md`.
3. Read the role file assigned to your session (`01-gemini-architect.md`, `02-deepseek-backend.md`, `03-claude-frontend.md`, or `04-glm-qa.md`).
4. Inspect the current repository and Git status. Do not overwrite uncommitted changes.

Follow strict file ownership. `WORKLOG.md` is writable by the Lead/Orchestrator only. Each worker writes only its own `.agent-reports/<agent>.md` handoff report. The Lead is the sole integration owner.

Do not invent routes, fields, statuses, scripts, files, or test results. `API_CONTRACT.md` is the only shared HTTP contract. Any proposed change must be submitted to the Lead and recorded in `DECISIONS.md` before implementation.

Do not mark a task complete until the Lead has integrated and verified it. Do not expose the unauthenticated MVP API publicly; no authentication is in MVP scope, so deployment must remain restricted to a trusted environment or be protected by an approved external access layer.

## Working notes (agent memory)

### fe-14 (2026-12-05) — หน้าแขก /book: ปุ่ม "จอง" + ข้อผูกพันชำระเงินภายใน 15 นาที
- คำขอผู้ใช้: เปลี่ยน CTA "ถือห้องไว้ 15 นาที" เป็นปุ่ม "จอง" และบังคับใจความเป็น "ชำระเงินภายใน 15 นาที" บนหน้าจองตรง
- สถานะ: PR #77 (`agent/frontend/fe-14-guest-book-pay-15min`) เปิดแล้ว รอ Lead merge; บันทึกเป็น ADR-025 ใน DECISIONS.md
- กลไกยังเป็น PENDING + DIRECT ตามสัญญา §4.7 — ข้อความใหม่เป็น copy ฝั่งแขกเท่านั้น ห้ามแตะ flow หน้าเคาน์เตอร์
- ระวัง: PowerShell `Get-Content | Set-Content` ทับไฟล์เป็นบรรทัดเดียว (เคยทำ test file เสีย) — ใช้ python io หรือ file_editor แทน
- กระบวนการ: แก้ frontend → vitest (ทั้งชุดใน `frontend/`: `npm test -- --run`) + tsc + eslint + build → commit บน branch `agent/frontend/*` → push → `gh pr create --base main` → รอ Lead merge (ห้าม merge เอง)
- ADR ที่เกี่ยวกับ hold: ADR-020 (PENDING 15 นาที), ADR-022 (wizard 3 ขั้น + มัดจำ CONFIRMED), ADR-023 (gate ห้าม expose public), ADR-024 (P3.2 ใช้ API เดิม), ADR-025 (CTA "จอง" + ชำระภายใน 15 นาที)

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

## Sub-agent delegation (mandatory, set by the user)

To finish work faster, **every change must be made through a sub-agent**, whichever AI model or agent runtime you are.

1. The session you are talking to is the orchestrator. Before any edit, create, delete, refactor, test run, or other action that changes files or runs project commands, hand it to a sub-agent (Claude Code: the Agent tool; other runtimes: their equivalent) instead of doing it yourself. Reading, planning, briefing, reviewing results and answering the user stay with the orchestrator.
2. Brief each sub-agent like a peer that knows nothing else: the goal, the exact files it may write (inside your own write paths), the files it must not touch, the contract/ADR sections to follow, the command that verifies the work, and what to report back.
3. Split independent work across several sub-agents and run them in parallel. Never give two sub-agents overlapping files, and never let one touch someone else's uncommitted changes (check `git status` first).
4. Sub-agents inherit every rule in this file: file ownership, no secrets, no real guest data, no invented routes or fields. A sub-agent never opens or merges a PR and never marks a task `DONE`; the orchestrator pushes the branch and opens the PR.
5. The orchestrator verifies. Read the diff (`git diff`), run the verification commands yourself, and report only what you observed. A sub-agent saying "success" is not evidence.
6. In your report (`AGENT_REPORT_TEMPLATE.md`, "Sub-agents used"), list which sub-agent did what, one line each.
7. If the runtime has no sub-agent mechanism, say so in your report and do the work directly. Do not block.
