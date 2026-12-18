/**
 * Game Module Index
 * ==================
 * Re-export pure rules from `@/rules` plus remaining server/UI helpers in `src/lib/game/`.
 */

export * from '@/rules';

// Deep-import only (barrel re-export pulls `server-only` into client bundles):
// `@/lib/game/character-legality`, `@/lib/game/archetype-display` (Supabase fetch).
export * from './creator-cache';
export * from './mixed-encounter-view-tab';
