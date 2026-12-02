# Remediate

Writer pass after the Critic flags changes. Fix the product code, then stop for a new Critic session.

Authority: `AGENTS.md` ([In review](../../AGENTS.md#in-review)). Critic: `.cursor/commands/audit.md`.

## When to run

The Critic returned **REQUEST CHANGES** and this is still the first failed review. After two failed reviews the task returns to Root cause. Do not patch it again from here.

## Procedure

1. Fix only what the Critic flagged.
2. Re-run the repro. For a fix, it failed on `master` for the stated reason and passes after.
3. Commit and push. The new head has no App check until a Critic session posts one. That session rechecks only what changed.
4. Stop. Do not post the App check from this session. Do not run `/audit` as the Critic here.

## Do not

- Combine the Critic review into the writer turn.
- Type an approval Kadin did not write.
