/**
 * Campaign Rolls API
 * ==================
 * List and add campaign rolls. Uses Supabase.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { getSession } from '@/lib/supabase/session';
import {
  validateJson,
  campaignRollCreateSchema,
  resourceIdParamSchema,
  validateRouteParams,
} from '@/lib/api-validation';
import { standardLimiter, buildRateLimitKey, resolveClientIp } from '@/lib/rate-limit';
import { MAX_CAMPAIGN_ROLLS } from '@/app/(main)/campaigns/constants';
import { realmMasterRolledForCharacter } from '@/lib/rolls/campaign-roll-attribution';
import {
  computeRollOutcome,
  normalizeCampaignRollDice,
  resolveRollOutcomeKind,
} from '@/lib/rolls/die';
import type { CampaignRollEntry } from '@/types/campaign-roll';
import { reportServerError } from '@/lib/observability';

type RollRow = {
  id: string;
  data: unknown;
  created_at: string | null;
  character_id?: string | null | undefined;
  user_id?: string | null | undefined;
  type?: string | null | undefined;
  title?: string | null | undefined;
};

function toEntry(row: RollRow): CampaignRollEntry {
  const d = (row.data as Record<string, unknown>) ?? {};
  const ts = d.timestamp;
  return {
    id: row.id,
    characterId: (row.character_id ?? d.characterId) as string,
    characterName: d.characterName as string,
    userId: (row.user_id ?? d.userId) as string,
    type: (row.type ?? d.type) as CampaignRollEntry['type'],
    title: (row.title ?? d.title) as string,
    dice: (d.dice as CampaignRollEntry['dice']) || [],
    modifier: (d.modifier as number) ?? 0,
    modifierLabel: typeof d.modifierLabel === 'string' ? d.modifierLabel : undefined,
    total: (d.total as number) ?? 0,
    isCrit: d.isCrit as boolean | undefined,
    isCritFail: d.isCritFail as boolean | undefined,
    critMessage: d.critMessage as string | undefined,
    rolledByRealmMaster: d.rolledByRealmMaster === true,
    timestamp:
      ts instanceof Date
        ? ts
        : typeof ts === 'string'
          ? new Date(ts)
          : (ts as { seconds?: number | undefined })?.seconds
            ? new Date((ts as { seconds: number }).seconds * 1000)
            : new Date(),
  };
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const paramResult = await validateRouteParams(params, resourceIdParamSchema);
    if (!paramResult.success) return paramResult.error;
    const { id: campaignId } = paramResult.data;
    const supabase = await createClient();

    const { data: campaign, error: campaignError } = await supabase
      .from('campaigns')
      .select('id, owner_id, characters')
      .eq('id', campaignId)
      .maybeSingle();
    if (campaignError) {
      reportServerError('GET /api/campaigns/[id]/rolls campaigns', campaignError, {
        status: 500,
        campaignId,
      });
      return NextResponse.json({ error: 'Failed to load campaign' }, { status: 500 });
    }
    if (!campaign) {
      return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
    }

    const isOwner = campaign.owner_id === user.uid;
    let isMember = isOwner;
    if (!isOwner) {
      const { data: memberRow, error: memberError } = await supabase
        .from('campaign_members')
        .select('user_id')
        .eq('campaign_id', campaignId)
        .eq('user_id', user.uid)
        .maybeSingle();
      if (memberError) {
        reportServerError('GET /api/campaigns/[id]/rolls campaign_members', memberError, {
          status: 500,
          campaignId,
        });
        return NextResponse.json({ error: 'Failed to verify campaign access' }, { status: 500 });
      }
      isMember = !!memberRow;
    }
    if (!isMember) {
      return NextResponse.json({ error: 'Not a campaign member' }, { status: 403 });
    }

    // Only id + data + created_at: works on DBs that have not run campaign_rolls list-column migration;
    // toEntry() already reads characterId, type, etc. from JSONB `data` when list columns are absent.
    // Order: newest first. Rows with NULL created_at (legacy inserts) sort last so LIMIT 50 still returns
    // recent rolls once POST sets created_at; id breaks ties.
    const { data: rows, error: rollsError } = await supabase
      .from('campaign_rolls')
      .select('id, data, created_at')
      .eq('campaign_id', campaignId)
      .order('created_at', { ascending: false, nullsFirst: false })
      .order('id', { ascending: false })
      .limit(MAX_CAMPAIGN_ROLLS);

    if (rollsError) {
      reportServerError('GET /api/campaigns/[id]/rolls campaign_rolls', rollsError, {
        status: 500,
        campaignId,
      });
      return NextResponse.json({ error: 'Failed to load rolls' }, { status: 500 });
    }

    const roster =
      (campaign.characters as Array<{
        characterId?: string | undefined;
        userId?: string | undefined;
      }> | null) ?? [];
    const rosterCharacterIds = new Set(
      roster
        .map((entry) => entry.characterId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    );
    const characterOwnerById = new Map(
      roster
        .filter(
          (entry): entry is { characterId: string; userId?: string | undefined } =>
            typeof entry.characterId === 'string' && entry.characterId.length > 0,
        )
        .map((entry) => [entry.characterId, entry.userId] as const),
    );

    const rolls = (rows ?? [])
      .map((r) => toEntry(r as RollRow))
      .filter((entry) => rosterCharacterIds.has(entry.characterId))
      .map((entry) => ({
        ...entry,
        rolledByRealmMaster:
          entry.rolledByRealmMaster ||
          realmMasterRolledForCharacter(
            entry.userId,
            characterOwnerById.get(entry.characterId),
            campaign.owner_id,
          ),
      }));
    return NextResponse.json(rolls);
  } catch (err) {
    reportServerError('GET /api/campaigns/[id]/rolls', err, { status: 500 });
    return NextResponse.json({ error: 'Failed to load rolls' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // SEC-05: rate-limit roll submissions per user/IP (realtime fan-out makes
    // this endpoint abuse-prone).
    const { success } = await standardLimiter.check(
      buildRateLimitKey('campaign-roll', {
        userId: user.uid,
        ip: resolveClientIp(request.headers),
      }),
    );
    if (!success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }

    const paramResult = await validateRouteParams(params, resourceIdParamSchema);
    if (!paramResult.success) return paramResult.error;
    const { id: campaignId } = paramResult.data;
    const supabase = await createClient();

    const { data: campaign, error: campaignError } = await supabase
      .from('campaigns')
      .select('id, owner_id, characters')
      .eq('id', campaignId)
      .maybeSingle();
    if (campaignError) {
      reportServerError('POST /api/campaigns/[id]/rolls campaigns', campaignError, {
        status: 500,
        campaignId,
      });
      return NextResponse.json({ error: 'Failed to load campaign' }, { status: 500 });
    }
    if (!campaign) {
      return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
    }

    const isOwner = campaign.owner_id === user.uid;
    let isMember = isOwner;
    if (!isOwner) {
      const { data: memberRow, error: memberError } = await supabase
        .from('campaign_members')
        .select('user_id')
        .eq('campaign_id', campaignId)
        .eq('user_id', user.uid)
        .maybeSingle();
      if (memberError) {
        reportServerError('POST /api/campaigns/[id]/rolls campaign_members', memberError, {
          status: 500,
          campaignId,
        });
        return NextResponse.json({ error: 'Failed to verify campaign access' }, { status: 500 });
      }
      isMember = !!memberRow;
    }
    if (!isMember) {
      return NextResponse.json({ error: 'Not a campaign member' }, { status: 403 });
    }

    const validation = await validateJson(request, campaignRollCreateSchema);
    if (!validation.success) return validation.error;
    const { characterId, characterName, roll } = validation.data;

    // Verify the roll is attributed to a character the caller is allowed to
    // roll for: their own roster entry, or any roster character if they are the
    // RM (owner). This stops a member spoofing a roll as another player's
    // character. The displayed name is taken from the roster, not the client.
    const roster =
      (campaign.characters as Array<{
        userId?: string | undefined;
        characterId?: string | undefined;
        characterName?: string | undefined;
      }> | null) ?? [];
    const ownEntry = roster.find((c) => c.userId === user.uid && c.characterId === characterId);
    const ownerEntry = isOwner ? roster.find((c) => c.characterId === characterId) : undefined;
    const rosterEntry = ownEntry ?? ownerEntry;
    if (!rosterEntry) {
      return NextResponse.json(
        { error: 'You can only roll for your own character in this campaign.' },
        { status: 403 },
      );
    }
    const resolvedCharacterName = rosterEntry.characterName ?? characterName;
    const rolledByRealmMaster = realmMasterRolledForCharacter(
      user.uid,
      rosterEntry.userId,
      campaign.owner_id,
    );

    const dice = normalizeCampaignRollDice(roll.dice ?? []);
    const modifier = roll.modifier ?? 0;
    const outcomeKind = resolveRollOutcomeKind(roll.type, roll.outcomeKind);
    const outcome = computeRollOutcome(dice, modifier, outcomeKind);

    const rollData = {
      characterId,
      characterName: resolvedCharacterName,
      userId: user.uid,
      rolledByRealmMaster,
      type: roll.type,
      title: roll.title,
      dice,
      modifier,
      modifierLabel: roll.modifierLabel,
      total: outcome.total,
      isCrit: outcome.isCrit,
      isCritFail: outcome.isCritFail,
      critMessage: outcome.critMessage,
      timestamp: new Date().toISOString(),
    };

    const rollId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const { error: insertError } = await supabase.from('campaign_rolls').insert({
      id: rollId,
      campaign_id: campaignId,
      data: rollData,
      created_at: createdAt,
      character_id: characterId,
      user_id: user.uid,
      type: roll.type,
      title: roll.title ?? '',
    });

    if (insertError) {
      reportServerError('POST /api/campaigns/[id]/rolls insert', insertError, {
        status: 500,
        campaignId,
      });
      return NextResponse.json({ error: 'Failed to save roll' }, { status: 500 });
    }

    // Trim is best-effort: the roll is already saved, so a failure here only
    // leaves history longer than intended.
    const { count, error: countError } = await supabase
      .from('campaign_rolls')
      .select('id', { count: 'exact', head: true })
      .eq('campaign_id', campaignId);
    if (countError) {
      console.warn('[API] Roll history trim skipped (count failed):', countError);
    }

    if ((count ?? 0) > MAX_CAMPAIGN_ROLLS) {
      // The trim deletes the oldest rolls regardless of who authored them, so it
      // must run with the service role (players can now only delete their own
      // rolls via RLS — TASK-329). If the key is unavailable, skip the trim
      // rather than fail the roll.
      let dbAdmin: ReturnType<typeof createServiceRoleClient> | null = null;
      try {
        dbAdmin = createServiceRoleClient();
      } catch {
        dbAdmin = null;
      }
      if (dbAdmin) {
        const { data: oldRows, error: oldRowsError } = await dbAdmin
          .from('campaign_rolls')
          .select('id')
          .eq('campaign_id', campaignId)
          .order('created_at', { ascending: true, nullsFirst: true })
          .order('id', { ascending: true })
          .limit((count ?? 0) - MAX_CAMPAIGN_ROLLS);
        if (oldRowsError) {
          console.warn('[API] Roll history trim skipped (select failed):', oldRowsError);
        }
        const idsToDelete = (oldRows ?? []).map((r: { id: string }) => r.id);
        if (idsToDelete.length) {
          const { error: trimError } = await dbAdmin
            .from('campaign_rolls')
            .delete()
            .in('id', idsToDelete);
          if (trimError) {
            console.warn('[API] Roll history trim failed:', trimError);
          }
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    reportServerError('POST /api/campaigns/[id]/rolls', err, { status: 500 });
    return NextResponse.json({ error: 'Failed to save roll' }, { status: 500 });
  }
}
