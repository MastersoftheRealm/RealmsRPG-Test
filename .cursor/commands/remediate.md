# Remediate

Writer pass after the Critic flags changes. Fix the product code, then stop for a new Critic session.

Authority: `AGENTS.md` ([In review](../../AGENTS.md#in-review)). Critic: `.cursor/commands/audit.md`.

## When to run

The Critic returned **REQUEST CHANGES** and the combined count of failed plan reviews and failed PR reviews is still one. The count does not reset when the task returns to [Investigation + plan step](../../AGENTS.md#investigation--plan-step-one-step-one-agent). After the second failure, and after any failure that follows a warning, do not run this command and do not keep coding. The task returns to [Investigation + plan step](../../AGENTS.md#investigation--plan-step-one-step-one-agent), the coding agent moves that status, and the Critic's answer is on the task before any more coding (`AGENTS.md`, In review). A task must never loop silently.

## Procedure

1. Fix only what the Critic flagged.
2. Re-run the repro. For a fix, it failed on `master` for the stated reason and passes after.
3. Commit and push. The new head has no App check until a Critic session posts one. That session rechecks only what changed.
4. Stop. Do not post the App check from this session. Do not run `/audit` as the Critic here.

## Do not

- Combine the Critic review into the writer turn.
- Type an approval Kadin did not write.
