/**
 * Characters API
 * ==============
 * List and create characters. Uses Supabase. Requires Supabase session.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import type { TypedSupabaseClient } from '@/lib/supabase/database';
import { getSession } from '@/lib/supabase/session';
import { ensureUserProfile } from '@/lib/ensure-user-profile';
import { getRolePolicyForUser } from '@/lib/role-policy';
import {
  buildRoleQuotaExceededResponse,
  parseRoleQuotaExceededDbError,
} from '@/lib/role-quota-messages';
import { validateJson, characterCreateSchema } from '@/lib/api-validation';
import {
  migrateDeprecatedAncestryTraitFields,
  prepareCharacterForCreate,
  stripDeprecatedCharacterSaveKeys,
} from '@/lib/character-save';
import {
  leanCharacterArrayFieldsForRelationalSave,
  stripEquipmentInventoryRowIdsForDuplicate,
} from '@/lib/character/relational-lean-save';
import { characterRelationalValidationResponse } from '@/lib/character/character-relational-save-errors';
import {
  normalizeCharacterForSave,
  normalizeCharacterOnLoad,
} from '@/lib/character/schema-normalize';
import { buildRateLimitKey, resolveClientIp, standardLimiter } from '@/lib/rate-limit';
import { resolveCharacterVisibility } from '@/lib/character-list-columns';
import {
  createRelationalCharacter,
  getRelationalCharacterDocument,
} from '@/lib/character-persistence-server';
import { evaluateCharacterLegalityForSave } from '@/lib/game/character-legality';
import {
  appendCharacterLegalityToResponse,
  type CharacterLegalityCandidate,
} from '@/rules/character-legality';
import { apiErrorResponse } from '@/lib/api-error';
import { GUIDED_CREATOR_COPY } from '@/lib/constants/site-copy';
import { resolveRulesVersion, stripClientRulesVersion } from '@/rules/rules-version';
import type { Character, CharacterSummary } from '@/types';
import { reportServerError } from '@/lib/observability';

/** The character this user already created with this idempotency key, if any. */
async function characterQuotaBlockedResponse(
  supabase: TypedSupabaseClient,
  userId: string,
): Promise<NextResponse | null> {
  const rolePolicy = await getRolePolicyForUser(userId, supabase);
  const { count: characterCount, error: countError } = await supabase
    .from('characters')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);
  if (countError) throw countError;
  if ((characterCount ?? 0) >= rolePolicy.maxCharacters) {
    return NextResponse.json(
      buildRoleQuotaExceededResponse({
        role: rolePolicy.role,
        resource: 'characters',
        currentCount: characterCount ?? 0,
        maxAllowed: rolePolicy.maxCharacters,
      }),
      { status: 403 },
    );
  }
  return null;
}

async function findCharacterByRequestId(
  supabase: TypedSupabaseClient,
  userId: string,
  clientRequestId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('characters')
    .select('id')
    .eq('user_id', userId)
    .eq('client_request_id', clientRequestId)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

async function loadStoredSheetForLegality(
  supabase: TypedSupabaseClient,
  userId: string,
  characterId: string,
): Promise<CharacterLegalityCandidate | null> {
  const { data: owned, error } = await supabase
    .from('characters')
    .select('id')
    .eq('id', characterId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!owned) return null;
  return getRelationalCharacterDocument(supabase, characterId);
}

async function evaluateLegalityForReplayedCharacter(
  supabase: TypedSupabaseClient,
  userId: string,
  characterId: string,
): Promise<Awaited<ReturnType<typeof evaluateCharacterLegalityForSave>>> {
  const stored = await loadStoredSheetForLegality(supabase, userId, characterId);
  if (!stored || Object.keys(stored).length === 0) {
    throw new Error('Idempotent replay row missing stored sheet data');
  }
  return evaluateCharacterLegalityForSave(supabase, stored);
}

async function jsonForIdempotentReplay(
  supabase: TypedSupabaseClient,
  userId: string,
  replayedId: string,
): Promise<NextResponse> {
  const legality = await evaluateLegalityForReplayedCharacter(supabase, userId, replayedId);
  return NextResponse.json(appendCharacterLegalityToResponse({ id: replayedId }, legality));
}

export async function GET() {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = await createClient();
    const { data: rows, error: dbError } = await supabase
      .from('characters')
      .select(
        'id, name, level, portrait, archetype_name, ancestry_name, status, visibility, updated_at, rules_version',
      )
      .eq('user_id', user.uid)
      .order('updated_at', { ascending: false });

    if (dbError) {
      reportServerError('GET /api/characters', dbError, { status: 500, userId: user.uid });
      return NextResponse.json({ error: 'Failed to load characters' }, { status: 500 });
    }

    const list = (rows ?? []) as {
      id: string;
      updated_at: string | null;
      name?: string | null | undefined;
      level?: number | null | undefined;
      portrait?: string | null | undefined;
      archetype_name?: string | null | undefined;
      ancestry_name?: string | null | undefined;
      status?: string | null | undefined;
      visibility?: string | null | undefined;
      rules_version?: string | null | undefined;
    }[];

    const characters: CharacterSummary[] = list.map((r) => {
      return {
        id: r.id,
        name: r.name ?? 'Unnamed',
        level: r.level ?? 1,
        portrait: r.portrait ?? undefined,
        archetypeName: r.archetype_name ?? undefined,
        ancestryName: r.ancestry_name ?? undefined,
        status: r.status as CharacterSummary['status'],
        visibility: resolveCharacterVisibility({ visibility: r.visibility }),
        updatedAt: r.updated_at ?? undefined,
        rulesVersion: resolveRulesVersion(r.rules_version),
      };
    });

    return NextResponse.json(characters);
  } catch (err) {
    reportServerError('GET /api/characters', err, { status: 500 });
    return NextResponse.json({ error: 'Failed to load characters' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { success } = await standardLimiter.check(
      buildRateLimitKey('char-post', { userId: user.uid, ip: resolveClientIp(request.headers) }),
    );
    if (!success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }

    const validation = await validateJson(request, characterCreateSchema);
    if (!validation.success) return validation.error;
    const { duplicateOf, clientRequestId, ...rest } = validation.data;
    const data = stripClientRulesVersion(rest as Record<string, unknown>) as Partial<Character>;

    const supabase = await createClient();

    // Idempotent replay ahead of the quota check: a retry after a lost response must not
    // be refused because the first attempt already consumed the caller's last slot.
    if (clientRequestId) {
      const replayed = await findCharacterByRequestId(supabase, user.uid, clientRequestId);
      if (replayed) {
        return jsonForIdempotentReplay(supabase, user.uid, replayed);
      }
    }

    if (duplicateOf) {
      const { data: existing, error: existingErr } = await supabase
        .from('characters')
        .select('id')
        .eq('id', duplicateOf)
        .eq('user_id', user.uid)
        .maybeSingle();
      if (existingErr) throw existingErr;
      if (!existing) {
        return NextResponse.json({ error: 'Character not found' }, { status: 404 });
      }
      const relational = await getRelationalCharacterDocument(supabase, duplicateOf);
      if (!relational) {
        return NextResponse.json({ error: 'Character not found' }, { status: 404 });
      }
      const baseData = normalizeCharacterOnLoad({ ...relational });
      delete baseData.createdAt;
      delete baseData.updatedAt;
      const newData = {
        ...baseData,
        name: `${(baseData.name as string) || 'Unnamed'} (Copy)`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      normalizeCharacterForSave(newData);
      migrateDeprecatedAncestryTraitFields(newData as Record<string, unknown>, relational);
      stripDeprecatedCharacterSaveKeys(newData as Record<string, unknown>);
      leanCharacterArrayFieldsForRelationalSave(newData as Record<string, unknown>);
      stripEquipmentInventoryRowIdsForDuplicate(
        (newData as Record<string, unknown>).equipment as Character['equipment'],
      );
      const duplicateDocument = stripClientRulesVersion(newData as Record<string, unknown>);
      const newId = crypto.randomUUID();

      await ensureUserProfile(supabase, user.uid);

      const quotaBlocked = await characterQuotaBlockedResponse(supabase, user.uid);
      if (quotaBlocked) return quotaBlocked;

      const legality = await evaluateCharacterLegalityForSave(
        supabase,
        newData as CharacterLegalityCandidate,
      );
      let inserted;
      try {
        inserted = await createRelationalCharacter(supabase, {
          characterId: newId,
          document: duplicateDocument,
          clientRequestId,
        });
      } catch (createErr) {
        const quota = parseRoleQuotaExceededDbError(
          createErr as { code?: string; message?: string; details?: string },
        );
        if (quota) return NextResponse.json(quota, { status: 403 });
        const validation = characterRelationalValidationResponse(
          'POST /api/characters (duplicate create)',
          createErr as { code?: string; message?: string },
          { userId: user.uid },
        );
        if (validation) return validation;
        throw createErr;
      }
      if (inserted.replayed) {
        return jsonForIdempotentReplay(supabase, user.uid, inserted.id);
      }
      return NextResponse.json(appendCharacterLegalityToResponse({ id: inserted.id }, legality));
    }

    const cleanedData = prepareCharacterForCreate(data);

    const legality = await evaluateCharacterLegalityForSave(supabase, cleanedData);

    const newId = crypto.randomUUID();

    await ensureUserProfile(supabase, user.uid);

    const quotaBlocked = await characterQuotaBlockedResponse(supabase, user.uid);
    if (quotaBlocked) return quotaBlocked;

    let inserted;
    try {
      inserted = await createRelationalCharacter(supabase, {
        characterId: newId,
        document: cleanedData as Record<string, unknown>,
        clientRequestId,
      });
    } catch (createErr) {
      const quota = parseRoleQuotaExceededDbError(
        createErr as { code?: string; message?: string; details?: string },
      );
      if (quota) return NextResponse.json(quota, { status: 403 });
      const validation = characterRelationalValidationResponse(
        'POST /api/characters (create)',
        createErr as { code?: string; message?: string },
        { userId: user.uid },
      );
      if (validation) return validation;
      throw createErr;
    }
    if (inserted.replayed) {
      return jsonForIdempotentReplay(supabase, user.uid, inserted.id);
    }
    const responseBody = appendCharacterLegalityToResponse({ id: inserted.id }, legality);
    return NextResponse.json(responseBody);
  } catch (err) {
    return apiErrorResponse(
      GUIDED_CREATOR_COPY.steps.reveal.saveFailed,
      500,
      'POST /api/characters',
      err,
    );
  }
}
