> Back: [`AGENT_GUIDE.md`](../AGENT_GUIDE.md) · Core: [`ARCHITECTURE_CONSTITUTION.md`](../ARCHITECTURE_CONSTITUTION.md)

# Database Operations (Canonical Policy)

Approvals, the one production database, and what an agent may apply: root `AGENTS.md` (**Database safety**) and `.cursor/rules/realms-codex-data.mdc`. This page is the tool list. It does not add a second approval rule.

| Operation | Preferred tool | Notes |
|-----------|----------------|-------|
| DDL | Supabase MCP `apply_migration`, after the approvals in `AGENTS.md` | Draft SQL from `sql/_TEMPLATE_new_table.sql` |
| Read-only checks | MCP `list_tables`, schema doc | Match `SUPABASE_SCHEMA.md`. Critic SQL checks on live prod are read-only (`AGENTS.md`, In review). |
| Post-flight (after an approved change) | MCP `get_advisors` | After RLS or policy changes |

SQL file layout and the apply sequence: `sql/README.md`.
