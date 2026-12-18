import { parseArchetypePathData, parseLevel1LoadoutsField } from '@/rules/archetype-path';
import type { TypedSupabaseClient } from '@/lib/supabase/database';
import type { Archetype, ArchetypeCategory } from '@/types';

export * from '@/rules/archetype-display';

export async function fetchArchetypeNameMap(
  supabase: TypedSupabaseClient,
): Promise<Map<string, string>> {
  const { data, error } = await supabase.from('codex_archetypes').select('id, name');
  if (error) {
    return new Map();
  }
  const map = new Map<string, string>();
  for (const row of data ?? []) {
    const id = row.id != null ? String(row.id) : '';
    const name = row.name != null ? String(row.name).trim() : '';
    if (id && name) map.set(id, name);
  }
  return map;
}

function rowToArchetype(row: Record<string, unknown>): Archetype {
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? ''),
    type: (row.type as ArchetypeCategory) || 'power',
    description: row.description ? String(row.description) : undefined,
    archetype_ability: row.archetype_ability as Archetype['archetype_ability'],
    secondary_ability: row.secondary_ability as Archetype['secondary_ability'],
    power_prof_start: row.power_prof_start != null ? Number(row.power_prof_start) : undefined,
    martial_prof_start: row.martial_prof_start != null ? Number(row.martial_prof_start) : undefined,
    power_prof_level5: row.power_prof_level5 != null ? Number(row.power_prof_level5) : undefined,
    martial_prof_level5:
      row.martial_prof_level5 != null ? Number(row.martial_prof_level5) : undefined,
    path_data: parseArchetypePathData(row.path_data),
  };
}

/** Fetch a single archetype with path_data composed like GET /api/codex (minimal columns). */
export async function fetchCodexArchetypeById(
  supabase: TypedSupabaseClient,
  id: string,
): Promise<Archetype | null> {
  if (!id.trim()) return null;

  const { data: row, error } = await supabase
    .from('codex_archetypes')
    .select('*')
    .eq('id', id.trim())
    .maybeSingle();

  if (error || !row) return null;

  const { data: levelRows } = await supabase
    .from('codex_archetype_levels')
    .select('*')
    .eq('archetype_id', id.trim());

  const toStrArray = (v: unknown): string[] => {
    if (!v) return [];
    if (Array.isArray(v)) return v.map(String).filter(Boolean);
    if (typeof v === 'string') {
      return v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return [];
  };

  const levels = (levelRows ?? [])
    .map((entry) => ({
      level: Number(entry.level),
      feats: toStrArray(entry.feats),
      skills: toStrArray(entry.skills),
      powers: toStrArray(entry.powers),
      techniques: toStrArray(entry.techniques),
      armaments: toStrArray(entry.armaments),
      equipment: toStrArray(entry.equipment),
      removeFeats: toStrArray(entry.remove_feats),
      removePowers: toStrArray(entry.remove_powers),
      removeTechniques: toStrArray(entry.remove_techniques),
      removeArmaments: toStrArray(entry.remove_armaments),
      notes: entry.notes ? String(entry.notes) : undefined,
    }))
    .filter((e) => Number.isFinite(e.level))
    .sort((a, b) => a.level - b.level);

  const r = row as Record<string, unknown>;
  const legacyPath =
    r.path_data && typeof r.path_data === 'object'
      ? (r.path_data as Record<string, unknown>)
      : undefined;
  const level1FromLegacy =
    legacyPath && typeof legacyPath.level1 === 'object' && legacyPath.level1 !== null
      ? (legacyPath.level1 as Record<string, unknown>)
      : undefined;

  const loadoutsField = parseLevel1LoadoutsField(r.level1_loadouts ?? level1FromLegacy?.loadouts);

  const level1Raw: Record<string, unknown> = {
    feats: toStrArray(r.level1_feats),
    skills: toStrArray(r.level1_skills),
    powers: toStrArray(r.level1_powers),
    innatePowers: toStrArray(
      r.level1_innate_powers ?? level1FromLegacy?.innate_powers ?? level1FromLegacy?.innatePowers,
    ),
    techniques: toStrArray(r.level1_techniques),
    armaments: toStrArray(r.level1_armaments),
    equipment: toStrArray(r.level1_equipment),
    recommendUnarmedProwess: r.level1_recommend_unarmed_prowess === true,
    removeFeats: toStrArray(r.level1_remove_feats),
    removePowers: toStrArray(r.level1_remove_powers),
    removeTechniques: toStrArray(r.level1_remove_techniques),
    removeArmaments: toStrArray(r.level1_remove_armaments),
    notes: r.level1_notes ? String(r.level1_notes) : undefined,
    guidance_groups: r.level1_guidance_groups ?? level1FromLegacy?.guidance_groups,
    recommended_abilities:
      r.level1_recommended_abilities ?? level1FromLegacy?.recommended_abilities,
    loadouts: loadoutsField.loadouts,
    armorStep: loadoutsField.armorStep ?? level1FromLegacy?.armorStep,
    sharedEquipment: loadoutsField.sharedEquipment ?? level1FromLegacy?.sharedEquipment,
  };
  const level1FromColumns = parseArchetypePathData({ level1: level1Raw })?.level1;

  const hasLevel1 = Boolean(
    level1FromColumns &&
    Object.entries(level1FromColumns).some(([key, value]) => {
      if (key === 'recommendUnarmedProwess') return value === true;
      if (key === 'armamentRecommendations' || key === 'equipmentRecommendations') return false;
      if (Array.isArray(value)) return value.length > 0;
      return Boolean(value);
    }),
  );

  const legacyPathOnly = legacyPath && typeof legacyPath === 'object' ? legacyPath : undefined;

  const path_data =
    hasLevel1 || levels.length > 0
      ? {
          ...(hasLevel1 && level1FromColumns ? { level1: level1FromColumns } : {}),
          ...(levels.length > 0 ? { levels } : {}),
        }
      : parseArchetypePathData(legacyPathOnly ?? r.path_data);

  return {
    ...rowToArchetype({ ...r, path_data }),
    path_data,
  };
}
