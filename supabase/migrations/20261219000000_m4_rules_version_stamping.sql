-- M4: stamp rules_version on every character and content save (ClickUp 1dfe8wf68eh).
-- Additive expand only. Postgres trigger is the single write source of truth.

ALTER TABLE public.characters
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.user_powers
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.user_techniques
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.user_empowered_techniques
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.user_items
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.user_enhanced_items
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.user_creatures
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.user_species
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.encounters
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.crafting_sessions
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.official_powers
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.official_techniques
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.official_empowered_techniques
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.official_items
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.official_enhanced_items
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

ALTER TABLE public.official_creatures
  ADD COLUMN rules_version text NOT NULL DEFAULT 'soc-v1'
    REFERENCES public.rules_releases(version);

CREATE FUNCTION public.active_rules_version() RETURNS text
    LANGUAGE sql
    STABLE
    SECURITY INVOKER
    SET search_path = 'pg_catalog', 'public'
    AS $$
  SELECT COALESCE(
    (
      SELECT version
      FROM public.rules_releases
      WHERE status = 'released'
      ORDER BY released_at DESC NULLS LAST, version DESC
      LIMIT 1
    ),
    'soc-v1'
  );
$$;

REVOKE ALL ON FUNCTION public.active_rules_version() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.active_rules_version() TO authenticated, service_role;

CREATE FUNCTION public.enforce_rules_version_stamp() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER
    SET search_path = 'pg_catalog', 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.rules_version := public.active_rules_version();
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.rules_version := OLD.rules_version;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_rules_version_stamp() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enforce_rules_version_stamp() TO authenticated, service_role;

DROP TRIGGER IF EXISTS characters_enforce_rules_version_stamp ON public.characters;
CREATE TRIGGER characters_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.characters
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS user_powers_enforce_rules_version_stamp ON public.user_powers;
CREATE TRIGGER user_powers_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.user_powers
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS user_techniques_enforce_rules_version_stamp ON public.user_techniques;
CREATE TRIGGER user_techniques_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.user_techniques
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS user_empowered_techniques_enforce_rules_version_stamp ON public.user_empowered_techniques;
CREATE TRIGGER user_empowered_techniques_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.user_empowered_techniques
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS user_items_enforce_rules_version_stamp ON public.user_items;
CREATE TRIGGER user_items_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.user_items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS user_enhanced_items_enforce_rules_version_stamp ON public.user_enhanced_items;
CREATE TRIGGER user_enhanced_items_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.user_enhanced_items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS user_creatures_enforce_rules_version_stamp ON public.user_creatures;
CREATE TRIGGER user_creatures_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.user_creatures
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS user_species_enforce_rules_version_stamp ON public.user_species;
CREATE TRIGGER user_species_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.user_species
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS encounters_enforce_rules_version_stamp ON public.encounters;
CREATE TRIGGER encounters_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.encounters
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS crafting_sessions_enforce_rules_version_stamp ON public.crafting_sessions;
CREATE TRIGGER crafting_sessions_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.crafting_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS official_powers_enforce_rules_version_stamp ON public.official_powers;
CREATE TRIGGER official_powers_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.official_powers
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS official_techniques_enforce_rules_version_stamp ON public.official_techniques;
CREATE TRIGGER official_techniques_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.official_techniques
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS official_empowered_techniques_enforce_rules_version_stamp ON public.official_empowered_techniques;
CREATE TRIGGER official_empowered_techniques_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.official_empowered_techniques
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS official_items_enforce_rules_version_stamp ON public.official_items;
CREATE TRIGGER official_items_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.official_items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS official_enhanced_items_enforce_rules_version_stamp ON public.official_enhanced_items;
CREATE TRIGGER official_enhanced_items_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.official_enhanced_items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

DROP TRIGGER IF EXISTS official_creatures_enforce_rules_version_stamp ON public.official_creatures;
CREATE TRIGGER official_creatures_enforce_rules_version_stamp
  BEFORE INSERT OR UPDATE ON public.official_creatures
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_rules_version_stamp();

-- Round-trip: emit and accept rulesVersion; ignore client mutation of the stamp.

CREATE OR REPLACE FUNCTION public.assert_character_document_mapped(p_document jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_bad text;
  v_shape record;
BEGIN
  IF jsonb_typeof(p_document) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Character document must be an object' USING ERRCODE = '22023';
  END IF;
  v_bad := (
    SELECT key FROM jsonb_object_keys(p_document) key
    WHERE key <> ALL (ARRAY[
    'id','userId','name','level','status','visibility','createdAt','updatedAt',
    'lastPlayedAt','portrait','portraitUrl','portrait_url','gender','xp',
    'experience','description','notes','namedNotes','backstory','appearance',
    'archetypeDesc','weight','height','age','abilities','baseAbilities',
    'ancestryAbilities','defenseVals','defenseSkills','healthPoints',
    'energyPoints','currentHealth','currentEnergy','actionPoints','health',
    'energy','speedBase','evasionBase','innateEnergy','skills','archetype',
    'archetypePathId','mart_prof','pow_prof','martialProficiency',
    'powerProficiency','mart_abil','pow_abil','archetypeChoices','feats',
    'archetypeFeats','techniques','powers','traits','traitUses',
    'traitCustomizations','stateUsesCurrent','unarmedProwess','equipment',
    'currency','trainingPointsSpent','proficiencies','allies',
    'organizations','speedDisplayUnit','libraryTabVisibility',
    'librarySectionVisibility','notesSectionOrder','notesSectionVisibility',
    'tempModifiers',
    'ancestry','species','conditions','health_energy_points','creationMode',
    'allTraits','_displayFeats','speciesTraits','defenses','defenseBonuses',
    'speed','evasion','armor','rulesVersion'
    ]) LIMIT 1
  );
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Unmapped character key: %', v_bad USING ERRCODE = '22023';
  END IF;

  FOR v_shape IN SELECT * FROM (VALUES
    ('archetype', ARRAY['id','type']::text[]),
    ('ancestry', ARRAY['id','name','size','speed','selectedTraits','selectedFlaw',
      'selectedCharacteristic','mixed','speciesIds','speciesNames',
      'selectedSize','selectedSpeciesTraits','selectedFlawSpeciesId',
      'mixedPhysical','selectedSpeciesSkillIds','selectedSpeciesTraitChoices']::text[]),
    ('abilities', ARRAY['strength','vitality','agility','acuity','intelligence','charisma']::text[]),
    ('defenseVals', ARRAY['might','fortitude','reflex','discernment','mentalFortitude','resolve']::text[]),
    ('defenseSkills', ARRAY['might','fortitude','reflex','discernment','mentalFortitude','resolve']::text[]),
    ('libraryTabVisibility', ARRAY['powers','techniques','inventory','feats',
      'proficiencies','notes']::text[]),
    ('librarySectionVisibility', ARRAY['stateFeats','weapons','shields','armor']::text[]),
    ('notesSectionVisibility', ARRAY['physical','appearance','backstory',
      'archetypeDesc','generalNotes','customNotes']::text[]),
    ('tempModifiers', ARRAY['speed','evasion','damageReduction','criticalRange',
      'terminal','abilities','defenses','skills','applyAbilityToResourceMaxima']::text[]),
    ('equipment', ARRAY['mainHand','offHand','armor','weapons','shields','items',
      'accessories','inventory']::text[]),
    ('health', ARRAY['current','max']::text[]),
    ('energy', ARRAY['current','max']::text[]),
    ('health_energy_points', ARRAY['health','energy']::text[]),
    ('baseAbilities', ARRAY['strength','vitality','agility','acuity','intelligence','charisma']::text[]),
    ('ancestryAbilities', ARRAY['strength','vitality','agility','acuity','intelligence','charisma']::text[])
  ) s(collection, allowed_keys) LOOP
    IF p_document ? v_shape.collection AND p_document->v_shape.collection <> 'null'::jsonb
       AND jsonb_typeof(p_document->v_shape.collection) <> 'object' THEN
      RAISE EXCEPTION 'Character % must be an object', v_shape.collection
        USING ERRCODE = '22023';
    END IF;
    v_bad := (
      SELECT e.key FROM jsonb_each(
        CASE WHEN jsonb_typeof(p_document->v_shape.collection) = 'object'
          THEN p_document->v_shape.collection ELSE '{}'::jsonb END
      ) e WHERE NOT e.key = ANY(v_shape.allowed_keys) LIMIT 1
    );
    IF v_bad IS NOT NULL THEN
      RAISE EXCEPTION 'Unmapped character %.%', v_shape.collection, v_bad
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  FOR v_shape IN SELECT * FROM (VALUES
    ('feats', ARRAY['id','name','description','currentUses','customName','note']::text[]),
    ('archetypeFeats', ARRAY['id','name','description','currentUses','customName','note']::text[]),
    ('powers', ARRAY['id','name','innate','selectedVariantId']::text[]),
    ('techniques', ARRAY['id','name']::text[]),
    ('skills', ARRAY['id','name','skill_val','prof','selectedBaseSkillId',
      'ability','baseSkill','category']::text[]),
    ('traits', ARRAY['id','name']::text[]),
    ('conditions', ARRAY['name','level','decaying','description']::text[]),
    ('namedNotes', ARRAY['id','name','content','hidden']::text[]),
    ('proficiencies', ARRAY['kind','id','refId','name','damageType',
      'op1Level','op2Level','op3Level','baseTP','op1TP','op2TP','op3TP','custom']::text[])
  ) s(collection, allowed_keys) LOOP
    v_bad := (
      SELECT e.key
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(p_document->v_shape.collection) = 'array'
          THEN p_document->v_shape.collection ELSE '[]'::jsonb END
      ) item
      CROSS JOIN LATERAL jsonb_each(
        CASE WHEN jsonb_typeof(item.value) = 'object'
          THEN item.value ELSE '{}'::jsonb END
      ) e WHERE NOT e.key = ANY(v_shape.allowed_keys) LIMIT 1
    );
    IF v_bad IS NOT NULL THEN
      RAISE EXCEPTION 'Unmapped character % entry key %', v_shape.collection, v_bad
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  v_bad := (
    SELECT e.key FROM jsonb_each(
      CASE WHEN jsonb_typeof(p_document#>'{ancestry,mixedPhysical}') = 'object'
        THEN p_document#>'{ancestry,mixedPhysical}' ELSE '{}'::jsonb END
    ) e WHERE e.key <> ALL (ARRAY['aveHeight','aveWeight','adulthood','maxAge']) LIMIT 1
  );
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'Unmapped mixedPhysical key %', v_bad
    USING ERRCODE = '22023'; END IF;
  v_bad := (
    SELECT e.key FROM jsonb_each(
      CASE WHEN jsonb_typeof(p_document#>'{tempModifiers,abilities}') = 'object'
        THEN p_document#>'{tempModifiers,abilities}' ELSE '{}'::jsonb END
    ) e WHERE e.key <> ALL (ARRAY['strength','vitality','agility','acuity',
        'intelligence','charisma']) LIMIT 1
  );
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'Unmapped temp ability %', v_bad
    USING ERRCODE = '22023'; END IF;
  v_bad := (
    SELECT e.key FROM jsonb_each(
      CASE WHEN jsonb_typeof(p_document#>'{tempModifiers,defenses}') = 'object'
        THEN p_document#>'{tempModifiers,defenses}' ELSE '{}'::jsonb END
    ) e WHERE e.key <> ALL (ARRAY['might','fortitude','reflex','discernment',
        'mentalFortitude','resolve']) LIMIT 1
  );
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'Unmapped temp defense %', v_bad
    USING ERRCODE = '22023'; END IF;

  IF p_document ? 'notesSectionOrder'
     AND p_document->'notesSectionOrder' <> 'null'::jsonb
     AND jsonb_typeof(p_document->'notesSectionOrder') <> 'array' THEN
    RAISE EXCEPTION 'Character notesSectionOrder must be an array'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_document->'notesSectionOrder') = 'array'
        THEN p_document->'notesSectionOrder' ELSE '[]'::jsonb END
    ) entry(value)
    WHERE jsonb_typeof(value) <> 'string'
       OR value #>> '{}' <> ALL (ARRAY[
         'physical','appearance','backstory','archetypeDesc','generalNotes','customNotes'
       ])
  ) THEN
    v_bad := (
      SELECT value #>> '{}'
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(p_document->'notesSectionOrder') = 'array'
          THEN p_document->'notesSectionOrder' ELSE '[]'::jsonb END
      ) entry(value)
      WHERE jsonb_typeof(value) <> 'string'
         OR value #>> '{}' <> ALL (ARRAY[
           'physical','appearance','backstory','archetypeDesc','generalNotes','customNotes'
         ])
      LIMIT 1
    );
    RAISE EXCEPTION 'Unmapped notes section order entry %', v_bad
      USING ERRCODE = '22023';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_character_relational_document(p_character_id text) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
SELECT jsonb_strip_nulls(jsonb_build_object(
  'id', c.id,
  'userId', c.user_id,
  'rulesVersion', c.rules_version,
  'name', c.name,
  'level', c.level,
  'status', c.status,
  'visibility', c.visibility,
  'createdAt', c.created_at,
  'updatedAt', c.updated_at,
  'lastPlayedAt', c.last_played_at,
  'experience', c.experience,
  'portrait', c.portrait,
  'gender', c.gender,
  'description', c.description,
  'notes', c.notes,
  'backstory', c.backstory,
  'appearance', c.appearance,
  'archetypeDesc', c.archetype_desc,
  'age', c.age,
  'height', c.height,
  'weight', c.weight,
  'currency', c.currency,
  'healthPoints', c.health_points,
  'energyPoints', c.energy_points,
  'innateEnergy', c.innate_energy,
  'trainingPointsSpent', c.training_points_spent,
  'currentHealth', c.current_health,
  'currentEnergy', c.current_energy,
  'actionPoints', c.action_points,
  'stateUsesCurrent', c.state_uses_current,
  'unarmedProwess', c.unarmed_prowess,
  'speedBase', c.speed_base,
  'evasionBase', c.evasion_base,
  'pow_prof', c.pow_prof,
  'mart_prof', c.mart_prof,
  'pow_abil', c.pow_abil,
  'mart_abil', c.mart_abil,
  'archetypePathId', coalesce(c.archetype_path_id_snapshot,c.archetype_path_id),
  'archetype', CASE WHEN c.archetype_source_id IS NOT NULL
                         OR c.archetype_category IS NOT NULL
    THEN jsonb_strip_nulls(jsonb_build_object(
      'id', c.archetype_source_id, 'type', c.archetype_category)) END,
  'abilities', jsonb_strip_nulls(jsonb_build_object(
    'strength', c.ability_strength, 'vitality', c.ability_vitality,
    'agility', c.ability_agility, 'acuity', c.ability_acuity,
    'intelligence', c.ability_intelligence, 'charisma', c.ability_charisma)),
  'defenseVals', jsonb_strip_nulls(jsonb_build_object(
    'might', c.defense_might, 'fortitude', c.defense_fortitude,
    'reflex', c.defense_reflex, 'discernment', c.defense_discernment,
    'mentalFortitude', c.defense_mental_fortitude, 'resolve', c.defense_resolve)),
  'ancestry', CASE WHEN c.ancestry_id_snapshot IS NOT NULL
                         OR c.ancestry_name_snapshot IS NOT NULL
    THEN jsonb_strip_nulls(jsonb_build_object(
      'id', c.ancestry_id_snapshot,
      'name', c.ancestry_name_snapshot,
      'size', c.ancestry_size,
      'speed', c.ancestry_speed,
      'mixed', CASE WHEN c.ancestry_mixed THEN true END,
      'selectedSize', c.ancestry_selected_size,
      'selectedFlawSpeciesId', c.ancestry_flaw_species_source_id,
      'mixedPhysical', CASE WHEN num_nonnulls(c.ancestry_mixed_height,
        c.ancestry_mixed_weight,c.ancestry_mixed_adulthood,
        c.ancestry_mixed_max_age) > 0 THEN jsonb_strip_nulls(jsonb_build_object(
          'aveHeight',c.ancestry_mixed_height,
          'aveWeight',c.ancestry_mixed_weight,
          'adulthood',c.ancestry_mixed_adulthood,
          'maxAge',c.ancestry_mixed_max_age)) END,
      'speciesIds', CASE WHEN c.ancestry_mixed THEN
        (SELECT coalesce(jsonb_agg(s.source_id ORDER BY s.position),'[]'::jsonb)
         FROM public.character_species s WHERE s.character_id=c.id) END,
      'speciesNames', CASE WHEN c.ancestry_mixed THEN
        (SELECT coalesce(jsonb_agg(s.name_snapshot ORDER BY s.position),'[]'::jsonb)
         FROM public.character_species s WHERE s.character_id=c.id) END,
      'selectedTraits', (SELECT coalesce(jsonb_agg(t.source_id ORDER BY t.position),'[]'::jsonb)
        FROM public.character_traits t WHERE t.character_id=c.id
          AND t.selection_role='ancestry'),
      'selectedFlaw', (SELECT t.source_id FROM public.character_traits t
        WHERE t.character_id=c.id AND t.selection_role='flaw'
        ORDER BY t.position LIMIT 1),
      'selectedCharacteristic', (SELECT t.source_id FROM public.character_traits t
        WHERE t.character_id=c.id AND t.selection_role='characteristic'
        ORDER BY t.position LIMIT 1),
      'selectedSpeciesTraits', CASE WHEN c.ancestry_mixed THEN
        (SELECT coalesce(jsonb_agg(t.source_id ORDER BY t.species_position),'[]'::jsonb)
         FROM public.character_traits t WHERE t.character_id=c.id
           AND t.selection_role='species') END,
      'selectedSpeciesSkillIds', CASE WHEN c.ancestry_mixed THEN
        (SELECT coalesce(jsonb_agg(s.source_id ORDER BY s.species_selection_position),'[]'::jsonb)
         FROM public.character_skills s WHERE s.character_id=c.id
           AND s.species_selected) END,
      'selectedSpeciesTraitChoices',
        (SELECT jsonb_object_agg(t.option_parent_source_id,t.source_id)
         FROM public.character_traits t WHERE t.character_id=c.id
           AND t.selection_role='choice')
    )) END
) || jsonb_build_object(
  'feats', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',f.source_id,'name',f.name_snapshot,
      'description',f.description_snapshot,'currentUses',f.current_uses,
      'customName',f.custom_name,'note',f.note)) ORDER BY f.position),'[]'::jsonb)
    FROM public.character_feats f WHERE f.character_id=c.id AND f.feat_kind='character'),
  'archetypeFeats', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',f.source_id,'name',f.name_snapshot,
      'description',f.description_snapshot,'currentUses',f.current_uses,
      'customName',f.custom_name,'note',f.note)) ORDER BY f.position),'[]'::jsonb)
    FROM public.character_feats f WHERE f.character_id=c.id AND f.feat_kind='archetype'),
  'skills', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',s.source_id,'name',s.name_snapshot,'skill_val',s.skill_val,
      'prof',s.proficient,'ability',s.selected_ability,
      'selectedBaseSkillId',s.selected_base_skill_source_id,
      'category',s.category_snapshot,'baseSkill',s.base_skill_snapshot))
      ORDER BY s.position),'[]'::jsonb)
    FROM public.character_skills s WHERE s.character_id=c.id AND s.selection_present),
  'powers', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',p.source_id,'name',p.name_snapshot,'innate',p.innate,
      'selectedVariantId',p.selected_variant_id)) ORDER BY p.position),'[]'::jsonb)
    FROM public.character_powers p WHERE p.character_id=c.id),
  'techniques', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',t.source_id,'name',t.name_snapshot)) ORDER BY t.position),'[]'::jsonb)
    FROM public.character_techniques t WHERE t.character_id=c.id),
  'traits', (SELECT jsonb_agg(coalesce(t.name_snapshot,t.source_id) ORDER BY t.position)
    FROM public.character_traits t WHERE t.character_id=c.id AND t.selection_role='owned'),
  'traitUses', (SELECT jsonb_object_agg(t.name_snapshot,t.current_uses)
    FROM public.character_traits t WHERE t.character_id=c.id AND t.selection_role='uses'),
  'traitCustomizations', (SELECT jsonb_object_agg(t.source_id,
      jsonb_strip_nulls(jsonb_build_object('customName',t.custom_name,'note',t.note)))
    FROM public.character_traits t WHERE t.character_id=c.id
      AND t.selection_role='customization'),
  'conditions', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'name',x.name,'level',x.level,'decaying',x.decaying,
      'description',x.description)) ORDER BY x.position),'[]'::jsonb)
    FROM public.character_conditions x WHERE x.character_id=c.id),
  'namedNotes', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',n.note_id,'name',n.name,'content',n.content,
      'hidden',n.hidden)) ORDER BY n.position),'[]'::jsonb)
    FROM public.character_named_notes n WHERE n.character_id=c.id),
  'archetypeChoices', (SELECT jsonb_object_agg(a.milestone_level::text,a.choice)
    FROM public.character_archetype_choices a WHERE a.character_id=c.id),
  'proficiencies', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'kind',p.kind,'id',p.source_id,'refId',p.ref_id,'name',p.name,
      'damageType',p.damage_type,'op1Level',p.op_1_level,
      'op2Level',p.op_2_level,'op3Level',p.op_3_level,
      'baseTP',p.base_tp,'op1TP',p.op_1_tp,'op2TP',p.op_2_tp,
      'op3TP',p.op_3_tp,'custom',CASE WHEN p.custom THEN true END))
      ORDER BY p.position),'[]'::jsonb)
    FROM public.character_proficiencies p WHERE p.character_id=c.id),
  'equipment', jsonb_build_object(
    'mainHand', (SELECT jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot))
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.slot='mainHand' ORDER BY i.position LIMIT 1),
    'offHand', (SELECT jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot))
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.slot='offHand' ORDER BY i.position LIMIT 1),
    'weapons', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot)) ORDER BY i.position),'[]'::jsonb)
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.category='weapon' AND i.slot IS NULL),
    'shields', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot)) ORDER BY i.position),'[]'::jsonb)
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.category='shield' AND i.slot IS NULL),
    'armor', coalesce(
      (SELECT jsonb_strip_nulls(jsonb_build_object(
        'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
        'equipped',CASE WHEN i.equipped THEN true END,
        'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
        'type',i.custom_type,'description',i.custom_description,
        'cost',i.cost_snapshot))
       FROM public.character_inventory i WHERE i.character_id=c.id
         AND i.category='armor' AND i.slot='armor'
       ORDER BY i.position LIMIT 1),
      (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
        'equipped',CASE WHEN i.equipped THEN true END,
        'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
        'type',i.custom_type,'description',i.custom_description,
        'cost',i.cost_snapshot)) ORDER BY i.position),'[]'::jsonb)
       FROM public.character_inventory i WHERE i.character_id=c.id
         AND i.category='armor' AND i.slot IS NULL)
    ),
    'items', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot)) ORDER BY i.position),'[]'::jsonb)
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.category='equipment' AND i.slot IS NULL),
    'accessories', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot)) ORDER BY i.position),'[]'::jsonb)
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.category='accessory' AND i.slot IS NULL)
  ),
  'baseAbilities', (SELECT jsonb_strip_nulls(jsonb_build_object(
      'strength',a.strength,'vitality',a.vitality,'agility',a.agility,
      'acuity',a.acuity,'intelligence',a.intelligence,'charisma',a.charisma))
    FROM public.character_ability_components a WHERE a.character_id=c.id
      AND a.component_kind='base'),
  'ancestryAbilities', (SELECT jsonb_strip_nulls(jsonb_build_object(
      'strength',a.strength,'vitality',a.vitality,'agility',a.agility,
      'acuity',a.acuity,'intelligence',a.intelligence,'charisma',a.charisma))
    FROM public.character_ability_components a WHERE a.character_id=c.id
      AND a.component_kind='ancestry'),
  'allies', (SELECT jsonb_agg(a.name ORDER BY a.position)
    FROM public.character_affiliations a WHERE a.character_id=c.id
      AND a.affiliation_kind='ally'),
  'organizations', (SELECT jsonb_agg(a.name ORDER BY a.position)
    FROM public.character_affiliations a WHERE a.character_id=c.id
      AND a.affiliation_kind='organization'),
  'speedDisplayUnit', c.speed_display_unit,
  'libraryTabVisibility', CASE WHEN num_nonnulls(
    c.library_powers_visible,c.library_techniques_visible,
    c.library_inventory_visible,c.library_feats_visible,
    c.library_proficiencies_visible,c.library_notes_visible) > 0
    THEN jsonb_strip_nulls(jsonb_build_object(
      'powers',c.library_powers_visible,
      'techniques',c.library_techniques_visible,
      'inventory',c.library_inventory_visible,
      'feats',c.library_feats_visible,
      'proficiencies',c.library_proficiencies_visible,
      'notes',c.library_notes_visible)) END,
  'librarySectionVisibility', (SELECT jsonb_object_agg(p.section_id,p.visible)
    FROM public.character_library_section_preferences p WHERE p.character_id=c.id),
  'notesSectionOrder', (SELECT jsonb_agg(p.section_id ORDER BY p.position)
    FROM public.character_note_section_preferences p
    WHERE p.character_id=c.id AND p.position IS NOT NULL),
  'notesSectionVisibility', (SELECT jsonb_object_agg(p.section_id,p.visible)
    FROM public.character_note_section_preferences p
    WHERE p.character_id=c.id AND p.visible IS NOT NULL),
  'tempModifiers', (SELECT jsonb_strip_nulls(jsonb_build_object(
      'speed',t.speed,'evasion',t.evasion,
      'damageReduction',t.damage_reduction,
      'criticalRange',t.critical_range,'terminal',t.terminal,
      'applyAbilityToResourceMaxima',t.apply_ability_to_resource_maxima,
      'abilities',CASE WHEN num_nonnulls(t.ability_strength,t.ability_vitality,
        t.ability_agility,t.ability_acuity,t.ability_intelligence,
        t.ability_charisma)>0 THEN jsonb_strip_nulls(jsonb_build_object(
          'strength',t.ability_strength,'vitality',t.ability_vitality,
          'agility',t.ability_agility,'acuity',t.ability_acuity,
          'intelligence',t.ability_intelligence,'charisma',t.ability_charisma)) END,
      'defenses',CASE WHEN num_nonnulls(t.defense_might,t.defense_fortitude,
        t.defense_reflex,t.defense_discernment,t.defense_mental_fortitude,
        t.defense_resolve)>0 THEN jsonb_strip_nulls(jsonb_build_object(
          'might',t.defense_might,'fortitude',t.defense_fortitude,
          'reflex',t.defense_reflex,'discernment',t.defense_discernment,
          'mentalFortitude',t.defense_mental_fortitude,
          'resolve',t.defense_resolve)) END,
      'skills',(SELECT jsonb_object_agg(coalesce(s.source_id,s.name_snapshot),s.temp_delta)
        FROM public.character_skills s WHERE s.character_id=c.id
          AND s.temp_delta IS NOT NULL)
    )) FROM public.character_temp_modifiers t WHERE t.character_id=c.id)
))
FROM public.characters c WHERE c.id = p_character_id;
$$;

CREATE OR REPLACE FUNCTION public.patch_character_relational(p_character_id text, p_patch jsonb, p_expected_updated_at text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'auth'
    AS $$
DECLARE
  v_owner_id text := auth.uid()::text;
  v_row public.characters%ROWTYPE;
  v_document jsonb;
  v_entry record;
  v_now timestamp without time zone;
  v_inventory_patch jsonb;
  v_skip_sync text;
  v_patch_body jsonb;
  v_legacy_equipment_rejected boolean := false;
  v_inventory_result jsonb;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Character patch must be an object' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.characters
  WHERE id = p_character_id AND user_id = v_owner_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','not_found');
  END IF;
  v_row := (
    SELECT c
    FROM public.characters AS c
    WHERE c.id = p_character_id AND c.user_id = v_owner_id
  );

  IF p_expected_updated_at IS NOT NULL
     AND v_row.updated_at IS DISTINCT FROM
       (p_expected_updated_at::timestamptz AT TIME ZONE 'UTC') THEN
    RETURN jsonb_build_object(
      'status','conflict','updatedAt',to_jsonb(v_row.updated_at)
    );
  END IF;

  v_patch_body := p_patch;
  IF v_patch_body ? 'equipment' THEN
    v_legacy_equipment_rejected := true;
    v_patch_body := v_patch_body - 'equipment';
  END IF;

  v_inventory_patch := v_patch_body->'inventoryPatch';
  IF v_inventory_patch IS NOT NULL AND v_inventory_patch <> 'null'::jsonb THEN
    BEGIN
      v_inventory_result := public.apply_character_inventory_patch(
        p_character_id, v_owner_id, v_inventory_patch);
    EXCEPTION
      WHEN SQLSTATE '40001' THEN
        RETURN jsonb_build_object(
          'status','conflict','code','inventory_cas_conflict',
          'updatedAt',to_jsonb(v_row.updated_at)
        );
    END;
  END IF;

  v_document := public.get_character_relational_document(p_character_id);
  FOR v_entry IN SELECT key, value FROM jsonb_each(v_patch_body) LOOP
    IF v_entry.key IN ('id','userId','createdAt','updatedAt','lastPlayedAt','inventoryPatch','rulesVersion','rules_version') THEN
      CONTINUE;
    ELSIF v_entry.value = 'null'::jsonb THEN
      v_document := v_document - v_entry.key;
    ELSE
      v_document := jsonb_set(v_document, ARRAY[v_entry.key], v_entry.value, true);
    END IF;
  END LOOP;

  v_now := greatest(
    clock_timestamp() AT TIME ZONE 'UTC',
    coalesce(v_row.updated_at, clock_timestamp() AT TIME ZONE 'UTC')
      + interval '1 millisecond'
  )::timestamp(3);

  v_skip_sync := current_setting('app.skip_inventory_full_sync', true);
  PERFORM set_config('app.skip_inventory_full_sync','on',true);
  PERFORM public.apply_character_relational_document(p_character_id, v_document, v_now);
  PERFORM set_config('app.skip_inventory_full_sync',coalesce(v_skip_sync,''),true);

  IF v_legacy_equipment_rejected THEN
    RETURN jsonb_build_object(
      'status','conflict',
      'code','legacy_equipment_rejected',
      'updatedAt',to_jsonb(v_now),
      'inventoryPatchResult',coalesce(v_inventory_result, 'null'::jsonb)
    );
  END IF;

  RETURN jsonb_build_object(
    'status','updated',
    'updatedAt',to_jsonb(v_now),
    'inventoryPatchResult',coalesce(v_inventory_result, 'null'::jsonb)
  );
END;
$$;
