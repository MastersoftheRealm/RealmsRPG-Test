> **Website and code decisions live here.** Drive copy: [Realms Web Decisions](https://docs.google.com/document/d/1tGebelYXZPegt4iZiycOjI3RBHD6N_QKZW6CI0ckxkg/edit). Coding agents follow this file for those decisions, and root `AGENTS.md` for workflow (Kadin, Nov 10, 2026; pipeline updated Dec 1, 2026). When Kadin settles a website or code decision in chat, update this file and have the Editor copy it to Drive.

# Realms Web Decisions

**Status:** Website and code decisions for coding agents · Seeded 2026-10-05 from settled Kadin rulings  
**Owner:** Kadin Brooksby  
**Maintainers:** Web Manager proposes appends when Kadin settles website or code intent; Editor keeps the Drive **core rulebook text** catalog in sync. **Workflow:** root `AGENTS.md` only. Drive workflow text that disagrees with it is stale and the Editor updates Drive. **Game-rule rulings** are the [Realms Rulings Log](https://docs.google.com/document/d/1BkoBpSIBwxlyAzR-sVLlrUMctlax9825pJgiERcKkS8/edit), not this file (`AGENTS.md`). **Live rule values** are the `core_rules` table. Sections below that state game numbers were the in-repo copy before Dec 1, 2026. They stay so the text is not deleted with nowhere to move it. They do not override the [Realms Rulings Log](https://docs.google.com/document/d/1BkoBpSIBwxlyAzR-sVLlrUMctlax9825pJgiERcKkS8/edit) or the database.

**Related:** [Realms Dev Workflow & Agent Rules](https://docs.google.com/document/d/1F6iZUKP9nN0YTFzOkZ6Y82sySaw0iW101f_a-7ZeQdI/edit) · ClickUp wiki pointer after publish

Website, product, and QA decisions for realmsrpg.com agents. Strip: open questions, secrets, Restricted material. When Drive rulebook text and `GAME_RULES.md` disagree, flag it for the Editor. A newer website or code decision in this file wins over an older one here. Do not follow Drive workflow text over `AGENTS.md`.

Game runner = **RM (Realm Master)** — never GM.

---

## Team process (website and code)

The coding pipeline, statuses, review, and merge are root **`AGENTS.md`** only. The engineering checklist is **`src/docs/ai/ARCHITECTURE_CONSTITUTION.md`**. This section does not restate them.

- WCAG **2.2 AA** everywhere.
- ClickUp Manager (Grok) owns duplicate filing and Editor-driven queue hygiene (Kadin personal token). Duplicates go on the existing task, not a new comment from the finder.
- No bot starts sweeps, checks, or runs without Kadin or a bot he delegated.
- Game-rule rulings are the [Realms Rulings Log](https://docs.google.com/document/d/1BkoBpSIBwxlyAzR-sVLlrUMctlax9825pJgiERcKkS8/edit) (`AGENTS.md`). They are not written in this file.
- Editor: Drive **core rulebook text** catalog consistency; flag or comment through ClickUp Manager only. No silent core or sub-rule text edits unless Kadin okays.

---

## Scope / MVP (Oct 1–3, 2026)

- Website MVP due **Dec 22, 2026**. Live scope = ClickUp tasks tagged `m1-mvp` (prefer over legacy `mvp`).
- VTT stays in Dec 22 MVP goal. Secure campaign joins and role-based security are urgent.
- VTT renderer (ClickUp 86e2y4dmy, Oct 13, 2026; that comment labels the decisions "relayed by Web Manager"): "Renderer: PixiJS v8 replaces the Konva canvas on feat/virtual-tabletop (Collin is fine with it). Live sync uses Supabase Realtime." Until the PixiJS rewrite replaces `src/components/tabletop/tabletop-canvas.tsx`, do not copy the Konva tabletop: `src/app/(main)/campaigns/[id]/tabletop/`, `src/components/tabletop/`, `src/lib/tabletop/`, `src/app/api/tabletop/`, `src/app/api/encounters/[id]/tabletop/`, `src/app/api/upload/vtt-map/`, `src/hooks/use-tabletop.ts`, `src/services/tabletop-service.ts`, `src/types/tabletop.ts`.
- Outside Open Beta scope (low priority): downtime, crafting, harvesting, companions, user homebrew rules, user custom codex. Craft Creator is a later expansion during Open Beta.
- Online rulebook can lag Drive; text Drive never had, or missing/garbled/misplaced text = bug.
- Codex Alpha in Drive is an artifact; website/Supabase is Codex SoT for sub rules.

---

## Creators / powers / TP / EN (Oct 4–5, 2026)
- Final Energy for every power, technique, and empowered technique is **`max(1, ceil(raw))`**, including zero parts and empty creators; **no energy dash** in calculator or list EN columns (Kadin, Dec 3, 2026). This supersedes the Nov 10, 2026 EN dash and “floor only when calculable” bullets at [`:174`](#creators--powers--tp--en-oct-45-2026) in this file.
- Site max(0) on a power that had positive energy is a bug.
- Max Power EN = max(Power Prof, ½ Archetype Prof) × **15**, applied to calculated cost **before** feat/attribute reductions. Reductions cannot make an over-limit power usable.
- Max EN in creator: **informational** (like Innate Power), not limiting.
- Range (and similar mechanics) **does cost TP**. Each option is raised to the lowest whole-number level before summing with the base (same rule as **TP and proficiency** below). Published ladder and TP prices for Power Range and similar mechanics: [Realms Rulings Log](https://docs.google.com/document/d/1BkoBpSIBwxlyAzR-sVLlrUMctlax9825pJgiERcKkS8/edit) and `core_rules` (see the file header — in-repo bullets here do not override those sources). A power's TP total is informational (see Power composition pricing below).
- Duration: 1 round and Instant cost the same (no duration). Duration modifiers multiply each other before applying. Rounds capped at 5; 6 rounds = 1 minute option only. 1 minute = 6 rounds (10-second rounds). Sustain up to 4 AP is fine.
- Empowered techniques: whole-thing scalers (e.g. action type / Quick Action) apply to both halves; type-specific only to that half. Creator out of MVP/Open Beta scope for remaining empowered design.

## Power composition pricing (Oct 5–6, 2026)
Kadin adopted composed-power pricing Oct 5 (10:21 PM ET) and revised it Oct 6 (7:15–7:17 AM, QA Tester footprint ruling, 9:33 AM, 12:08 PM ET). The 12:08 PM ET range rule is final for Modify and Choice: range bought on Shared is paid once, a tab that adds its own range pays that range in full, and a shorter range is never refunded. The Oct 6 rulings win where they differ. Covers Choice, Alternate, Modify (Split Power Parts into Groups), Randomize, and Reverse Effects. Live Codex text for parts 371, 388, 401, and 402 is older until Kadin approves new wording.
- **Shared.** Action type is the only mechanic every tab must share. Exception: each Alternate version keeps its own action type. Other tabs start with Shared's range, area, and duration and may change them.
- **Modify and Choice price the same way.** Shared is paid once, including its range and action type. Any tab may use that range for free. A tab that adds its own range has a separate range and pays that range's full cost at the tab's area and action, including when it is shorter than Shared. There is no refund. A larger area or longer duration raises only that tab's parts; a smaller area or shorter duration lowers them. Randomize faces and Alternate versions price range inside the face. Modify = Shared + every piece. Choice = Shared + the most expensive option. How the creator decides that a tab added its own range is pending below.
- **Reverse range.** On a Reverse tab, its own range is part of the drawback and is priced with it like the tab's other parts, so a farther-reaching drawback deepens the discount (Kadin, Oct 6, 4:44 PM ET).
- **Energy rounding.** A power's Energy is rounded up once, at the very end of the whole power, never per part or per tab.
- **Alternate.** Each version is a complete power with its own action type; you pay for the version you use. Proficiency is required in every version, Innate is checked per version, and a part's TP is counted once.
- **Randomize.** Faces are independent, like Alternate versions, and share only the action type (spend the action, then roll). Each face is priced at its own range, area, duration, parts, and damage. The user marks each face good or bad. A bad face never pays for another face's range or area. What the Randomize Shared tab stores, and whether a face left off the die adds cost, are pending below.
  - **EN** = Σ good faces (p × face energy) − Σ bad faces (p × ½ × face basic-action energy ÷ action-type multiplier). p = 1 ÷ die sides, once per side a face fills. Round up once.
  - Kadin's example: free action (×1.5), d10. 2 faces Stunned 3 on self: basic 15 EN, reduction ½ × 15 ÷ 1.5 = 5. 8 faces ranged sphere heal with a third target: 10.3125 EN at free action. 0.8 × 10.3125 − 0.2 × 5 = 7.25 → **8 EN**.
- **Inverse action scaling on drawbacks.** Reverse Effects and Randomize bad faces: reduction = ½ × drawback energy priced as a Basic Action ÷ action-type multiplier. Slower action = bigger reduction, quicker action = smaller reduction, Basic stays ½. Reaction is part of the multiplier. Good faces and benefits pay the normal action-type increase or decrease.
- **Published EN.** **`max(1, ceil(raw))`** for every power, technique, and empowered technique; no dash (Kadin, Dec 3, 2026). Supersedes the Nov 10 dash-vs-floor bullet in this section.
- **TP and proficiency.** Proficiency is per part and per option (Kadin, Oct 6, 2026, 4:41 PM ET). Across all of a character's powers, the base part is paid once. Each option is taken at its highest level used, then rounded up to the lowest option level whose Training Points are a whole number: 0.5 TP per level used up to level 3 needs level 4 (2 TP); 0.25 TP per level used up to level 3 needs level 4 (1 TP). That rounded-up level covers that level everywhere. A fractional base is rounded up with the total so the cost is a whole number. This replaces rounding the base and every option up once as a single sum. Damage type still splits a damage part (fire and ice are two proficiencies; fire on several tabs counts once). A different part that shares a damage type is compared by that rounded total. A power's TP total is informational, not spent when the power is used. The guided bar, the creature creator, and the character sheet use this character-wide total. Matching a saved proficiency that has no part id, and a face left off the die, are pending below. Technique Additional Damage option 1 rounds up like every other option; the old per-full-1d4 floor is removed (Kadin, Oct 6, 9:19 PM ET).
- **Official powers** always compute from live Codex part data plus this math; their energy is never overridden. Published numbers are results of that math, not targets.

## Pending / implementation notes (not Kadin-confirmed)

- **Own-range detection.** A tab counts as adding its own range when its override flags include range, or when its stored range steps differ from Shared's. A stored range equal to Shared's, with no range override, uses Shared's range and adds nothing. `overrides` lists the creator-forced fields (`action`, `attack`, `range`, `area`, `duration`, `damage`). Explicit none or Instant stays stored when that flag is set. This detection does not pin an official power's energy. Randomize faces are complete specs, so they do not store overlay overrides.
- **Proficiency name fallback.** When a saved proficiency has no part id, coverage matches by part name and the same kind (power, technique, or item) before Training Points, so 1d6 does not cover 1d8 of that same kind. Different part ids still compare Training Points.
- **Stripped Randomize Shared.** The Randomize Shared tab is the action type plus range, area, and duration defaults. It has no parts or damage sections. It is shown as not priced, and editing it does not change faces that already exist. A good face that omits range, area, duration, or damage, or that stores only the empty default, is expanded on read: that face receives Shared's range, area, duration, parts, and damage, plus its own parts. A bad face keeps only its own parts and is not given Shared's range, area, duration, damage, or parts. A face that already stores all four fields stays as saved. The conversion is read-only. Legacy Shared parts are read only to convert good faces.
- **Off-die face.** A Randomize face that is not on any die result adds no Energy and no Training Points, and the creator warns that the face is not on any die result.
- Breakdowns show the action-type multiplier at its Codex value (0.875, not 0.88). Energy intermediates stay at most 2 decimals.

---

## Sheet / combat (Oct 4–5, 2026)

- Speed floor = **1 space** (5 ft / 1.5 m). Speed (incl. temp mods) in **spaces** by default; feet/metres only when settings pick that unit.
- Dying damage/condition at **0 HP or below**. Progression 1d4 → 2d4 → 4d4 → 8d4 (as applied).
- Overheal (HP) and Over Energized (EN): do **not** reset to max on recovery by default — only when an effect says so.
- When max HP/EN drops, current drops to new max. If current ≥ max and max rises, current rises by the same amount. Leveling up raises current with max.
- EN may go above max (Over Energized). Negative EN allowed when **manually** set; not from power usage.
- HP colors: gold when overhealed; dark red when below 0; black at or below −max HP. HP may go past −max and past −99.
- Energy gold when Over Energized.
- Temp mods are player overrides; recovery does not clear them. Limits: −99 min, +1000 max.
- d20 ±2 (nat 20 / nat 1) applies only to **single** d20 rolls, not group rolls that include d20s.
- Feat deletion may confirm (same as notes). 30 roll-log rolls/minute is fine.
- Unarmed proficient damage uses **full Attack Bonus**; table Level = prowess level; dice steps 1d2 → 1d4 → 1d6… are intended.
- Weapon damage adds Martial Bonus (Ability + Martial Prof) when proficient.
- "Forge Your Own" archetype label on site should be **Custom Archetype** (code/UI only; not creative rename of lore).

---

## Abilities / creatures / species (Oct 5, 2026)

- Player ability floor **−2**, hard cap **+10** (Kadin, Nov 10, 2026; replaces the −5 floor in the Oct 5 seed). Soft cap = doubled point cost after +4. The "+5 max" / hard +5 lines are wrong.
- Creature ability limits: **+10 / −4** everywhere (Kadin, Nov 9 and Nov 10, 2026). Doubled cost above +4 applies to creatures.
- Creature HP: **pool of 30**; retire older RMG "6 base HP" lines.
- Species creator: block impossible values (negative/decimal height/weight; adulthood age higher than lifespan).
- Darkvision: creature Darkvision II (12sp) cost 2 stays; species naming/ranges need design alignment (filed separately). Cost mismatch species vs creature is a bug to fix consistently.

---

## Product / UX (creators & sheets) (Oct 5, 2026)

- Save loaded library item under a new name = rename/update in place (not duplicate).
- Unsaved-changes warning when leaving, reloading, or loading over draft work: yes.
- Names ≤ 100 chars with counter; descriptions ≤ 10,000.
- Create Armor / Create Shield open creator set to that type (not Weapon). Shields can be Two-Handed.
- Weapons: same property not more than once; identical parts may be added twice.
- Innate Power label is informational; needs a character set to judge against innate threshold.
- Two-tab edit/delete/save: warn; do not silently recreate under a new ID.
- Quantity 0 does not delete; separate remove control. Notes reorderable/hideable; confirm note delete.
- Viewers see live sheet updates but never edit; Hidden Powers/Techniques stay hidden for viewers.
- Feats with unmet requirements may still be added as override, with the unmet-requirement flag.

---

## Character sheet visibility (Oct 14, 2026)

Owner ruling (Kadin, Oct 14, 2026). Supersedes the earlier campaign-member visibility fix for **Realm Master** access; other members stay on the prior rule (no private sheet).

- **Realm Master:** May always view the **full** character sheet (and encounter vitals on the campaign character route) for any player **actively on the roster** of a campaign they run, including **private** visibility.
- **Other campaign members:** Cannot view a **private** sheet (full or encounter vitals) even when rostered in the same campaign.
- **Campaign visibility:** A sheet set to **campaign** is hidden from anyone who is not a member of that campaign (including unauthenticated and non-rostered users). **Public** sheets follow the existing public rules.

Implementation tracked in ClickUp (engineering queue).

---

## Codex sources (Oct 17, 2026)

Owner decisions for Admin > Sources page.

- Core may be renamed. A source is the values stored on item rows.
- This change does not change the column default `{Core}` or the code constant `CORE_CODEX_SOURCE`. Items with no source are still saved as Core until a developer changes that default. That default is a follow-up task.
- Merging any source into Core, or Core into another source, is allowed. The merge confirm is required. The two sources become one and cannot be split later.
- Rename changelog rows commit in the same transaction as the rename. A log failure rolls back the whole rename.
- There is no control that removes one source from every item.
- `rename_codex_source` was applied on production on 2026-10-18 (re-applied same day after fixing control-character validation in the SQL file). The function only; no rows changed. The first real rename has not run. Re-running `sql/codex-rename-source.sql` is safe because it only replaces the function. The first real rename is a live update and needs a backup first.

---

## QA / accounts (Oct 5, 2026)

- QA accounts are for testing. Prefix records `QA` / `QA Test`. During alpha those records may be published on official pages for a test. Delete them from the official pages when the test is done (Kadin, Nov 10, 2026). They stay QA content, not permanent official library entries.
- Test accounts: credentials live in owner-controlled secure storage (not the public repo). Authorized for bots; never paste passwords into chat.
- Never paste API keys in chat, ClickUp, ordinary Drive docs, or the repo.
- After any dependency or framework bump merges, QA Tester repeats a short production smoke covering home, sign-in, characters and sheet, one creator (load-only), codex, rules, the /opengraph-image PNG and console/hydration.
- Page-speed budgets come from the S25 medians. Re-run them after each perf fix, not on every small UI PR. TBT alone is not filed as a bug.
- Security-header checks are re-run when CSP, CORS or header fixes land. Role-separation checks are re-run on any PR touching RLS, auth or permissions, and any exposure is reported to Kadin privately.
- Bots may retest ClickUp tasks in Testing and add dated comments. Who moves a task out of Testing: `AGENTS.md` [Testing](../../../AGENTS.md#7-clickup-statuses-order-of-work-done-and-testing). Final human QA when assigned (Bob / James Owenby for high-importance or obvious visual-issue tasks per Oct 13, 2026).
- The Website QA check routine and these standing triggers are delegated to QA Tester. New ad-hoc sweeps still need Kadin or Web Manager.
- CI security audit (PR #128): `npm audit --audit-level=high --omit=dev` blocks merges, and a full-tree audit runs as a warning only.
- Advisory and vulnerability IDs stay out of public repo files, PR text and commit messages (the repo is public). ClickUp holds them.

---

## Changelog

**2026-12-16, 9:04 AM ET (Kadin, in Critic's chat):** Order of work — "Master plans order is good." Master Plan v3's order wins over the Dec 3 implementation priority order. Authority: `AGENTS.md` [order of work](../../../AGENTS.md#7-clickup-statuses-order-of-work-done-and-testing).

- **2026-12-03, 10:16 AM ET (Critic proposal; Kadin agreed after his 10:16 AM question, relayed by Critic):** ClickUp snapshot enforcement — Web Manager saves full task GET JSON (with `markdown_description`) to `/workspace/clickup-snapshots/<taskId>/` whenever it writes the task description (latest file is baseline). Critic diffs at plan and PR review; Plan section must match exactly; PR is checked against snapshot plan; mismatch never escalates to Kadin; lost Plan content fails; Web Manager restores only lost sections or posts lost text as a comment. Authority: `AGENTS.md` [ClickUp writes](../../../AGENTS.md#7-clickup-statuses-order-of-work-done-and-testing).
- **2026-12-03, 10:09 AM ET (Kadin, typed concern):** ClickUp writes for the coding loop — coding agents keep Kadin's ClickUp key and may GET the linked task, POST comments, and change status with PUT bodies that contain only `status`; they must not edit name, description, `markdown_description`, assignees, or custom fields unless Kadin specifically asks for that edit on ClickUp (Kadin, 2026-12-03, 11:14 AM ET, comment 1600280000045629), and a description edit he did not ask for fails Critic review. Web Manager writes the plan in the task description and snapshots per 10:16 AM entry above; later plan revisions are comments. ClickUp has no task-history API. ClickUp Manager is out of the coding loop; Web Manager still launches cloud agents and PC queue work. Authority: `AGENTS.md` [ClickUp writes](../../../AGENTS.md#7-clickup-statuses-order-of-work-done-and-testing). Supersedes the GET-only coding-agent ClickUp rule and ClickUp Manager relay steps.
- **2026-12-03, 9:59 AM ET (Kadin):** Plan approval — card answer: `Only player-facing or rules plans need me`  
  Meaning (Critic's wording): second plan OK only for player-visible change or a rule/game value (Rules Balance Analyst before his OK on rules or values); high-risk alone is Critic-only to Plan approved; when his OK is required the Critic adds a one-line plain-English note on what players will notice.  
  Typed reason (9:58 AM ET): *"It's a bit of a rubber stamp since idk what difference it makes if I okay it or not when I don't understand what I am okay-ing, that's where you come in."*  
  Authority: root `AGENTS.md` [Plan approved](../../../AGENTS.md#4-pipeline-clickup--pr--merge). Kadin still merges high-risk PRs; other gates unchanged.
- *(Sequencing superseded 2026-12-16: Master Plan v3's order is the order of work; see `AGENTS.md` [order of work](../../../AGENTS.md#7-clickup-statuses-order-of-work-done-and-testing).)* **2026-12-03 (Kadin):** Coding agents' **implementation priority order** when picking and sequencing work lives in root `AGENTS.md` ([order of work](../../../AGENTS.md#7-clickup-statuses-order-of-work-done-and-testing)). ClickUp field priority (`urgent` / `high` / `normal` / `low`) is unchanged; it applies after dependencies and this sequence.
- **2026-12-02 (Kadin):** Rulings log linked in `AGENTS.md`; [Realms Rulings Log](https://docs.google.com/document/d/1BkoBpSIBwxlyAzR-sVLlrUMctlax9825pJgiERcKkS8/edit). RBA writes it directly.
- **2026-12-01 (Kadin):** The AI Dev Pipeline in root `AGENTS.md` is the coding workflow. This file is website and code decisions. Game-rule rulings are the Rules Balance Analyst's shared rulings log. Game-number sections already in this file were not deleted; they are not the authority. **~10:46 PM ET, relayed by the Critic on PR #627:** QA, or the bot that found a prod failure, moves a task out of Testing. The rulings-log path is still for the Rules Balance Analyst to supply.
- **2026-12-01, 10:47 PM ET (Kadin, his own words via the Critic, PR #627):** *(Plan-approval scope superseded 2026-12-03 — see entry above. Two-strikes pause superseded 2026-12-03 — `AGENTS.md` [In review](../../../AGENTS.md#4-pipeline-clickup--pr--merge).)* The Critic approves every plan. Kadin also approved only plans that were high-risk, a product decision, or a rules or game value. He does not read code and cannot make an engineering call, so an engineering-only plan is not routed to him. Plan approved has one approver for most tasks, and two only for those three kinds. Two failed reviews return the task to Root cause. On the second failure the Critic warns Kadin in plain English and records why it keeps failing: a wrong root cause, a wrong task framing, a missing test, or a process gap. That answer is on the task before more coding. A task must never loop silently. Blocked, already fixed on master, superseded, duplicate, or stopped with no PR uses the existing `cancelled` status, with a required note saying why. No new status was added.
- **2026-11-19 (~1:49 PM ET, Kadin):** Interim critic App key in Personal Cursor secret **`REALMS_CRITIC_APP_KEY_B64`** — Kadin: *“Store the key as a Cursor secret for now and replace it when we split accounts”* (after Web Manager ~1:46 PM ET noted bots could read it); App **5837498**, installation **183782952** — `REALMS_CRITIC_GITHUB_APP.md`. Writers must not use the secret.
- **2026-11-19 (proposed until PR #609 merges; Kadin Nov 19 ET):** **Enforcement via Realms Critic GitHub App** (not repo Actions): check on **PR head SHA**; ruleset pins **integration_id = App ID**; critic **`/audit`** does not treat writer PR description as evidence (five questions + checklist 1–15; separate session/model from writer). Gate binds **writer bots** once they stop using **owner/admin** credentials (**pending** — writers today act as owner). **Collin Morrison** (`94765159`) sole ruleset bypass User (no admin bypass on ruleset). Critic enforces **`high-risk`** label ↔ diff (two-way, Risk by path). Ruleset JSON in `REALMS_CRITIC_GITHUB_APP.md`.
- **2026-11-12 (~4:51 PM ET):** *(ClickUp write scope superseded 2026-12-03 — see entry above.)* Kadin ordered Cursor and Cloud coding agents to **keep linked ClickUp tasks current** (status moves and workflow comments per `AGENTS.md`). Restored `.cursor/rules/realms-tasks.mdc`. Supersedes the Oct 5 line that limited Cursor agents to writing only on Kadin's orders.
- **2026-11-12:** Kadin restored `/audit` as the critic: constitution checklist 1–15, five questions, critic/writer model split, AI-bloat checks. **`/remediate`** replaces `/cleanup`. Same-session writer `/audit` is prep only; merge gate = App check (proposed PR #609). Writer PR text is not audit evidence (reinforced Nov 19).
- **2026-11-10, 11:27 AM ET (superseded Dec 3, 2026 EN floor; see Creators / powers above):** A dash meant energy was not calculable yet (no value, not 0 and not 1), including only 0 EN parts, No Attack alone, and an all-drawback Randomize. QA-prefixed records may be published on official pages during alpha and deleted after the test. Approvals Kadin gives are short plain English. One GitHub account for now; agents do not type his approval sentences. If Grok High misses inside a tight scope, use extra-high reasoning or a larger context.
- **2026-11-10, 11:10 AM ET:** Kadin ruled character ability floor **−2** (cap +10), creature abilities **−4 to +10**, and that codebase workflow docs outrank Drive for coding agents. Alpha play can break; corrupting official codex, `core_rules`, or schema is the harm that matters. QA-prefixed rows stay editable by agents. A blank power's dash is the UI for "not written yet," not an energy value. The 1 EN floor is the rule for a power.
- **2026-11-10 (proposed; takes effect when merged):** *(Review and merge rules superseded by the 2026-12-01 AI Dev Pipeline: `AGENTS.md` [In review](../../../AGENTS.md#4-pipeline-clickup--pr--merge).)* Workflow consolidated into root `AGENTS.md` (charter: survey first, REAL FIX vs PATCH labels, stop rather than hack; Kadin decides what, Collin approves how; two review rounds; agents do not merge) and `src/docs/ai/ARCHITECTURE_CONSTITUTION.md` (one checklist for writer and reviewer). `PR_REVIEWER_BRIEF.md`, `PR_CHECKLIST.md`, `realms-tasks.mdc`, `realms-project.mdc`, `realms-model-routing.mdc` and `realms-ai-policy.mdc` were archived and later deleted (git history). Kadin (Nov 10, 10:49 AM ET) added a strict fallback when Collin is unavailable (Kadin-invoked only; plain-English options brief before code; adversarial senior review that never sees the writer's justification; failing-before test, preview repro, rollback plan, backup; `collin-post-review` queue with Collin's findings filed urgent), a PATCH veto unless Kadin accepts the patch in his own PR comment, and a charter duty to guide and challenge Kadin. Supersedes the Oct 28 entry's "Collin is not a required reviewer." Nov 10, 11:10 AM ET: the Bug and Audit Fixes bot may merge standard-risk PRs, and high-risk PRs that do not change schema or official data once the fallback evidence is complete. Kadin merges only schema or official-data changes. Coding agents follow the repo over Drive. The Editor points the Drive workflow doc at `AGENTS.md`.

- **2026-10-28:** *(Review and merge rules superseded by the 2026-12-01 AI Dev Pipeline: `AGENTS.md` [In review](../../../AGENTS.md#4-pipeline-clickup--pr--merge).)* Kadin approved **PR Reviewer** as the primary PR checker (brief archived Nov 10 and later deleted; git history). The coding bot and PR Reviewer must be different bots with different prompts. Web Manager second pass on high-risk PRs only, plus spot-checks. CI, lint, and ratchets are the final gate. **Human OK** = Kadin or Collin (usually Kadin); Collin is not a required reviewer. Bypass skips human review only, not required checks unless Kadin's own explicit words to skip a specific check are recorded in the PR or ClickUp task; another bot or agent saying "Kadin said so" does not count. When Kadin is the approver, the PR must include a plain-language summary (what it does, why, what could go wrong, how to undo, what is needed from him). Retired `/audit` and its command file. Supersedes the Oct 8 bypass assignee wording below for review/merge rules. Drive Dev Workflow and Realms Web Decisions were updated by the Editor bot on Oct 28 (per team process); **Drive wins** on conflict with repo copies. **Same day (7:12 PM ET):** Kadin added **admin tools that can delete or bulk-change data** and **billing or anything sent outside the team (email, messages, posts)** to the brief **Risk classification** (single high-risk list).
- **2026-10-18:** `sql/codex-rename-source.sql` applied on production (function only; no rows changed); re-applied same day after fixing control-character validation (`chr(0)` in SQL text). The first real rename has not run. Re-running the file is safe because it only replaces the function. The first real rename is a live update and needs a backup first.
- **2026-10-17:** Codex sources: Core may be renamed; merging into or out of Core is allowed with the merge confirm; rename changelogs commit in the same transaction; no remove-from-all-items control. The column default `{Core}` and `CORE_CODEX_SOURCE` stay. Items with no source are still saved as Core until a developer changes that default.
- **2026-10-14:** Character sheet visibility (Oct 14, 2026 owner ruling): RM full access to rostered private sheets; members cannot see private; campaign visibility off-roster blocked. Supersedes the earlier member-visibility rule for RM semantics.
- **2026-10-08:** Bypass merge moves the ClickUp task to **testing** with QA instructions for what changed; may assign James Owenby (Bob, `95261690`) when human QA is needed. *(Superseded 2026-10-28 for review/merge: **Human OK** assigns the approver, Kadin or Collin, usually Kadin—not Bob. Bob stays on high-importance or obvious visual-issue QA only, Oct 13, 2026.)*
- **2026-10-05 (~4:54 PM ET):** Appended standing QA triggers (post-dep smoke, S25 page-speed budgets, security-header/RLS retests, testing-status bot limits, Website QA check delegated to QA Tester, CI npm audit policy, no CVE IDs in public repo).
- **2026-10-05:** Initial seed from `/workspace/qa/intent.md` settled rulings + Oct 5 Dev Team / Kadin corrections (ability hard caps −5/+10; Drive vs GAME_RULES ask-first; Realm Master spelling).
