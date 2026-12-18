/**
 * Character save legality — server backstop (report 03 P1-7, TASK-738, audit B5).
 * Pure legality math lives in `@/rules/character-legality`; this file owns Supabase IO.
 */

export * from '@/rules/character-legality';

import type { CoreRulesMap } from '@/types/core-rules';
import { fetchFeatRequirementCatalogCached } from '@/lib/codex/feat-requirement-catalog-server';
import { fetchCoreRules } from '@/lib/core-rules-server';
import { logApiError } from '@/lib/api-error';
import type { TypedSupabaseClient } from '@/lib/supabase/database';
import {
  findCharacterLegalityViolations,
  type CharacterLegalityCandidate,
  type CharacterLegalityResult,
  type CharacterLegalityUncomputableCode,
  type EvaluateCharacterLegalityOptions,
  type FeatRequirementCatalog,
} from '@/rules/character-legality';

function rulesStatusFromFetch(
  rules: Partial<CoreRulesMap>,
): import('@/rules/character-legality').CharacterLegalityRulesStatus {
  return Object.keys(rules).length > 0 ? 'loaded' : 'missing';
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function toStrArray(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.map(String).filter(Boolean);
  if (typeof val === 'string') {
    return val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function speciesSkillRefsFromAncestry(candidate: CharacterLegalityCandidate): string[] {
  const ancestry = asRecord(candidate.ancestry);
  if (!ancestry) return [];
  const selected = ancestry.selectedSpeciesSkillIds;
  if (Array.isArray(selected) && selected.length > 0) {
    return selected.map(String);
  }
  return [];
}

async function resolveLegalitySpeciesSkillRefs(
  supabase: TypedSupabaseClient,
  candidate: CharacterLegalityCandidate,
): Promise<string[]> {
  const fromAncestry = speciesSkillRefsFromAncestry(candidate);
  if (fromAncestry.length > 0) return fromAncestry;

  const ancestry = asRecord(candidate.ancestry);
  const speciesId = ancestry?.id != null ? String(ancestry.id) : '';
  if (!speciesId) return [];

  const { data: userSpecies, error: userSpeciesError } = await supabase
    .from('user_species')
    .select('skills')
    .eq('id', speciesId)
    .maybeSingle();
  if (!userSpeciesError && userSpecies != null) {
    if (userSpecies.skills == null) return [];
    return toStrArray(userSpecies.skills);
  }

  const { data, error } = await supabase
    .from('codex_species')
    .select('skills')
    .eq('id', speciesId)
    .maybeSingle();
  if (error || data?.skills == null) return [];
  return toStrArray(data.skills);
}

export async function evaluateCharacterLegalityForSave(
  supabase: TypedSupabaseClient,
  candidate: CharacterLegalityCandidate,
  options: EvaluateCharacterLegalityOptions = {},
): Promise<CharacterLegalityResult> {
  const rules = await fetchCoreRules(supabase);
  let featCatalog: FeatRequirementCatalog | undefined;
  const extraUncomputable: CharacterLegalityUncomputableCode[] = [];

  if (options.loadFeatCatalog === false) {
    extraUncomputable.push('feat_requirements_skipped');
  } else {
    try {
      featCatalog = await fetchFeatRequirementCatalogCached();
    } catch (err) {
      logApiError('[character-legality] feat requirement catalog fetch', err);
      extraUncomputable.push('feat_catalog_unavailable');
    }
  }

  const speciesSkillRefs = await resolveLegalitySpeciesSkillRefs(supabase, candidate);

  const result = findCharacterLegalityViolations(
    candidate,
    rulesStatusFromFetch(rules),
    rules,
    featCatalog,
    { speciesSkillRefs },
  );
  if (extraUncomputable.length > 0) {
    result.uncomputable.push(...extraUncomputable);
  }
  return result;
}
