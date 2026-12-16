# Audit (critic)

Read-only adversarial review. No product edits from this chat unless the owner orders doc updates in this thread.

Review rules: root [`AGENTS.md`](../../AGENTS.md) ([In review](../../AGENTS.md#4-pipeline-clickup--pr--merge), [Plan approved](../../AGENTS.md#4-pipeline-clickup--pr--merge)). Checklist: `src/docs/ai/ARCHITECTURE_CONSTITUTION.md`. Posting the check: `src/docs/ai/REALMS_CRITIC_GITHUB_APP.md`.

## Session

New Cursor session or cloud agent. No commits on the PR branch from this session. A different agent from the writer. Model pairing is `AGENTS.md` (Models). Never `-fast`.

**Head SHA:** The verdict and the App check target the current PR head. A new commit needs a new check. On a follow-up, recheck only what changed.

Do not treat the writer's PR description, run notes, or plan as evidence. Trace the code yourself. Post plan and PR review verdicts on the linked ClickUp task as comments. Move status only when `AGENTS.md` assigns that move to this Critic session (Plan to Plan approved when the Critic is the sole approver). At plan and PR review, follow `AGENTS.md` [ClickUp writes](../../AGENTS.md#7-clickup-statuses-order-of-work-done-and-testing): diff against Web Manager's latest snapshot at `/workspace/clickup-snapshots/<taskId>/` (Plan section exact match; review the PR against the snapshot plan). Fail closed if the snapshot is missing until Web Manager creates one. Fail review if a coding agent edited the task description and Kadin did not ask for that edit on ClickUp. Do not quote an approval Kadin did not type.

## Before posting the App check

1. **`base.ref` is `master`.** Otherwise post **`failure`** and stop.
2. **High-risk label matches the diff.** Compare the PR files to `AGENTS.md` [High-risk PRs](../../AGENTS.md#4-pipeline-clickup--pr--merge), including saving data. Post **`failure`** and stop if high-risk work has no `high-risk` label, or the label is present and the diff is not high-risk.
3. Run the repro (it must fail on `master` for a fix). For SQL, verify grants, `SECURITY DEFINER`, and `search_path` on live prod, read-only. Optionally `npm run critic:gate`.
4. On pass, post **`success`** for **`Realms Independent Critic`** on that head (`REALMS_CRITIC_GITHUB_APP.md`). A writer session never posts it.

No repo Actions `workflow_dispatch`. No `CRITIC_*` repo secrets.

## Verdict

Use the block in `ARCHITECTURE_CONSTITUTION.md`. Answer the In review judgments in `AGENTS.md` in one line each before the checklist.

- **APPROVE:** gates pass; checklist pass or n/a; this session is independent; head SHA matches; PATCH is not unaccepted. Post App **`success`**.
- **REQUEST CHANGES:** the writer fixes only what was flagged (`.cursor/commands/remediate.md`). This session does not post the App check.
- **HOLD FOR HUMAN:** a missing or conflicting rule, a product decision, an unaccepted PATCH, a writer session, a stale SHA, a missing plan, or a missing rollout matrix.

Failed plan reviews and failed PR reviews count together (`AGENTS.md`, In review). The count does not reset when the task returns to [Investigation + plan step](../../AGENTS.md#4-pipeline-clickup--pr--merge). On the second failure, and on each failure after a warning, warn Kadin in plain English and write on the task why it keeps failing before any more coding. Do not change the task's status on that return. A task must never loop silently.
