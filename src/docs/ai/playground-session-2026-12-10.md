# Playground session, 10 Dec 2026

Branch: `cursor/kadins-playground`. Chat covered the branch setup and a long creature-creator visual pass. This note is a record of that chat. It is not a workflow authority. `AGENTS.md` still governs `master`. Do not merge this branch as-is. The UI sketch from the same chat is still uncommitted on the branch; this file is only the analysis.

## What the chat was for

Kadin asked for a process-free branch to make the real site look right and work right, with no database edits, so later work on `master` can reuse the **goals** even if the code is rewritten. He then drove the creature creator by selecting live nodes and saying what felt wrong. The standing request, repeated in plain language, was uniformity: one section frame, one resource counter, one stepper, one tile, shared components changed sitewide rather than patched on one page.

## What Kadin pointed out

Grouped by the pattern, not by message. Several of these were pointed at more than once.

| Pattern he named | What he actually rejected |
|---|---|
| Save and field chrome | A standing “enter a name to save” warning, versus errors that appear when you try to save. Character-count helper and overly wide level / type / size fields as clutter. Portrait not lined up with the name. |
| Summary strip | Health, energy, speed, evasion, and proficiency shown as a one-off, abbreviated, uneven chip row. “2 power · 0 martial” that did not explain itself. |
| Section frames | Creature sections should collapse like the other creators, using the same control. Skills sat outside that frame. Titles, colors, and steppers disagreed inside one page (defense title vs abilities vs skill bonuses). |
| Resource counters | Health/energy, skills, abilities, feats, and movement each tracked points differently. Movement still said “Feat points +2.5” in a sentence after the others had moved to a header counter. The inventory “currency from inventory” card repeated the summary. |
| Steppers vs the number you read | Skills showed Bonus and Value as two columns for one adjustment. Speed showed the real speed (6, 3) apart from the step the buttons change (0, 1). |
| Stat tiles | Ability tiles, defense tiles, and Speed were three versions of one card. After they were forced toward squares, the squares were too chunky. |
| Tooltips | Help panels looked see-through, sat under section text, sat under the sticky navbar, and failed inside an open modal. He reported the layering failure across several different triggers. |
| Modal footer | The Add Skill footer was too tall, the divider was always on, then after a “fix” the line sat against Cancel and Add Selected again. The close control was not aligned with the title. |
| Local spacing and duplicates | Traits dividers flush against the block above. Movement checkbox not aligned with its label; the info icon as far from its label as from the next checkbox. Collapsed Movement subtitle replaced by the speed number. Power list drawn inside a second wireframe. A boxed star next to an innate control that was already a star. |
| Scope | Shared UI fixes belong on the shared component, everywhere, not only on the creature creator. |

He also asked, twice, for research before code: sticky footers in scrollable modals, and whether ability, defense, and speed cards should be one tile.

## What the work identified

These are product facts the pass actually settled, as goals. The code on this branch is a sketch of them.

- A collapsible section is the frame. The subtitle stays a description of the section. The cost, when there is one, is a compact header counter (`remaining / total` or `+N pts`), not a paragraph and not a second card.
- Steppers wrap the number a person reads (skill bonus, speed). The stored step (skill rank, movement level) still changes, and if it is a different number it is a quiet caption. The character sheet’s stacked stepper is a different layout on purpose.
- Ability, defense, and creature speed allocation share one tile. It is a short centered card, not a square and not the sheet’s glance strip.
- Help panels are one opaque control on the browser top layer, including over the sticky header and over modals.
- A modal list footer shows its hairline only while the list is clipped, and the space under that line belongs to the footer, not to the dialog’s outer padding. The close control sits in the title row.
- One star is the innate control. The section card is the list frame. Currency left in the header is the inventory counter.

## What this workflow did well

- The branch charter matched the ask. No ClickUp task, no database edits, no invented game numbers, and no merge to `master`.
- He could point at a live node and get a change in the real creature creator, not a studio mock.
- When he said a fix was shared, later work tended to land in the shared piece (`CollapsibleSection`, skill row, allocation tile, floating help, modal footer) instead of a creature-only copy.
- When he asked for research first, the footer and the tile pass started from an outside pattern (pinned footer, hairline only when clipped, one padding owner; one allocation tile rather than three cards) instead of inventing a fourth style.
- The innate note was not taken literally in a way that would delete the only control. The extra star chip went away. The toggle stayed, and that was said out loud.
- The sheet skill stepper was left alone when the creator column changed.
- The last movement change was checked in the browser, and the movement/senses tests were updated to the new caption and to sections that start collapsed.

## What this workflow did poorly

- The same complaints came back. Tooltips were reported as “not the top layer” across the page, then inside a modal, then under the navbar. The skill-modal divider was fixed, then reported again as flush against the buttons. Each first fix treated the last screenshot.
- A researched idea was implemented past the layout. Square tiles were applied, then immediately called chunky, because the conclusion was not checked at the real column width before it spread.
- The pass behaved as an infinite visual loop. There was no written stop. Each section that still looked unlike the last section became the next task. That is what he had allowed (“take some creative license”), and the chat used that license to keep painting instead of locking a rule and sweeping the leftovers once.
- Early changes followed the node he clicked. He had to say that shared components change everywhere. Even after that, the senses cost pill was written inline beside a movement helper that does the same job.
- Verification lagged the user’s eyes. Browser checks were not the end of every visual change. One test command was broad enough to pick up unrelated files, was left running, and later reported failure after the follow-up run had already passed. A pre-existing assertion that fails on Windows line endings was left red.
- One chat held the branch setup plus save chrome, summary, collapse, skills, defenses, tooltips, modals, traits, movement, loadout, inventory, and tiles. It ran long enough to compact. Later turns had to reconstruct intent from a summary. Duplicate sends of the same note (sections, skill columns, movement cost) are a symptom of that length.
- The playground rule “full CI is not required” was used as a reason to ship the next tweak to his screen. He became the regression test for the footer, the tooltips, and the tile size.

## Root causes

These are the causes behind most of the notes above. They are one system, not a list of spacing bugs.

### 1. The same job has several components

Resource remaining, a ± control, a stat tile, a help panel, a section frame, and a modal footer each existed in more than one implementation. Health/energy, skills, abilities, feats, movement, and inventory did not share a counter. Ability, defense, and speed did not share a tile. Bonus and Value were two columns for one edit. A power row had a star chip and a star toggle. A list had a section card and an inner wireframe.

He found each leftover variant by eye. Fixing the one on screen left the next variant looking wrong, so the pass could not finish.

**What fixes it:** one component and one class per job. Callers pass data (remaining, total, unit, the glance number, the step). A change to that component is the change. Do not add a local paragraph, card, or column beside it.

### 2. The UI was built from the stored number, not the number you read

Skills stored a rank and also displayed a bonus, so the table grew a Value column. Movement stored a level and also displayed a speed, so the stepper sat on `0` or `1` while `6` and `3` floated beside it. Both felt redundant for the same reason: the control was wired to the database-shaped field, and the derived number was treated as a label.

**What fixes it:** a written rule for every stepper. The buttons surround the glance value. If the stored step is a different number, it is secondary caption, or it is omitted when it is the same number (jump distance). Apply that rule to the next stepper that shows two numbers, instead of redesigning that row from scratch.

### 3. There was no locked plan, so iteration had no end

He asked for creative license and best practice, which was right for a sketch. The failure mode was applying a new look to one section, then discovering the next section, then revising the look (squares, then not squares; divider always, then never, then only when clipped, then clipped but flush). Nothing in the chat said “this pattern is the one; stop when these callers use it.”

Research did not prevent that. The square-tile pass had a rationale and still missed the size of a six-column track. Research has to end in a constraint that can be checked (“min height about six lines, not a square in this grid”), not in a metaphor (“they should feel like squares”).

**What fixes it:** before the third variant of a control, write one sentence: what it shows, what it edits, and where it is not used. Then change every current caller in that same pass. The stop condition is “the known callers match,” not “this screenshot looks better.” New visual ideas wait until that sentence exists. Playground can still move fast. It should not move by repainting one node forever.

The goals worth carrying to `master` are the sentences in “What the work identified,” not the class strings in the uncommitted diff.

### 4. Layering and spacing had two owners

Tooltips failed for stacked, different reasons: the fade was on the whole panel so the page showed through; `z-index` could not escape `overflow-x-clip` and the sticky header; a portal still lost to the modal. Each repair answered the last screenshot. The root is the shell: a clipping page and a sticky bar define a trap, so a help panel has to use the browser top layer (or a portal that is actually outside the trap), with an opaque plate and the fade only on the text.

The footer failed the same way. Outer dialog padding and an inner `border-t` were two owners. Padding on the parent sits above the child’s border, so the line landed on the buttons. The root is one owner: the hairline and the space beneath it live on the footer, and only while the list is not scrolled flush to the end.

**What fixes it:** one floating-layer contract, tested once against a card, the sticky header, and an open modal. One footer contract, tested with a short list (no line) and a long list (line, then gap, then buttons). Do not tune padding on the dialog shell to fix a line drawn by the footer.

### 5. Every feature added its own frame

Condition blocks, power lists, currency notes, and innate badges each brought a border, a card, or a second icon. The section heading already framed the block. The summary already showed currency. The toggle already showed innate. Extra frames read as clutter because they repeated a job the page already had.

**What fixes it:** the section card is the only frame. A heading holds the counter. A control is the identifier. A second border or a second icon needs a job the first one does not do.

### 6. The default was “the node he selected”

Until he said shared fixes are sitewide, the natural move was to edit the creature creator file in the component stack. That produces a page that looks right and a product that still has the old control everywhere else, which is the next thing he notices.

**What fixes it:** the component stack in the selection is a hint, not the scope. If the node is a shared pattern, the edit is the shared pattern plus the other callers that still fork it. Creature-only markup is a bug unless the sheet or another creator has a documented different layout (the inline skill stepper is the example).

### 7. He was the test suite

Playground correctly skips full CI for a tweak. It does not correctly skip looking at the result. Regressions he reported (divider flush again, tooltip still behind, tiles chunky) are what you get when the check is his next message. Tests that assume a section is open, or that match source text with a Unix newline on Windows, go red for reasons that are not the visual bug and waste the next run.

**What fixes it:** for a visual change, open the affected flow and the one neighbor that shares the component (other creator, sheet, or modal) before calling it done. Update the test that encodes the old look in the same change. Do not start the next screenshot until that check has been done.

## How to use this on a later branch

Ship goals, not this diff. A production change should be one cause from the list above, on a fresh branch from `master`, with the callers of that one pattern and a test or a browser check that would have caught the regression he had to report twice. The uncommitted playground sketch can show the intended look. It is not the patch to cherry-pick whole.
