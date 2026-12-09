# Deferred areas

These trees are out of scope as **pattern sources** for new work elsewhere in the app. Fix bugs inside them; do not copy their helpers, layout, or data flow into active surfaces.

**Rule:** Do not copy patterns from the paths below; use them only for their own bug fixes. Remove a path (or section) from this file when that area is reworked.

## Crafting

- `src/app/(main)/crafting/`
- `src/components/crafting/`
- `src/app/api/crafting/`

## Encounter tracker (legacy helpers)

Play pages under `src/app/(main)/encounters/[id]/` are active pattern targets after the shared shell work; do not copy from these legacy trees. This list is the marker. Character-sheet pool allocation is the locked autosave in `src/lib/character/`, not a helper under `src/lib/encounter/`.

- `src/components/encounters/` except `src/components/encounters/add-combatant-modal.tsx` (extend that file; realms-unification.mdc:23). Do not copy any other file in this folder.
- `src/lib/encounter/`

## Empowered technique creator

- `src/app/(main)/empowered-technique-creator/`