/**
 * Studio fake API fixtures (knip ignores *.fixture.ts).
 */

import { EMPTY_LIBRARY_TAB_COUNTS } from '@/lib/library/library-tab-counts';
import type { CodexPayload } from '@/types/codex';

/** Copied from admin-skills-parent-options.test.tsx */
export const STUDIO_SKILLS_FIXTURE: CodexPayload['skills'] = [
  { id: '1', name: 'Athletics', ability: 'strength', description: '' },
];

export const STUDIO_EMPTY_COLLECTIONS = {
  feats: [] as CodexPayload['feats'],
  traits: [] as CodexPayload['traits'],
  parts: [] as CodexPayload['parts'],
  itemProperties: [] as CodexPayload['itemProperties'],
  equipment: [] as CodexPayload['equipment'],
  creatureFeats: [] as CodexPayload['creatureFeats'],
  archetypes: [] as CodexPayload['archetypes'],
  species: [] as CodexPayload['species'],
};

export const STUDIO_CORE_RULES_EMPTY = {} as CodexPayload['coreRules'];

export const STUDIO_LIBRARY_TAB_COUNTS = EMPTY_LIBRARY_TAB_COUNTS;

export const STUDIO_FAKE_404 = { error: 'STUDIO FAKE 404' } as const;

export const STUDIO_FAKE_SAVED_ID = 'studio-fake-1';
