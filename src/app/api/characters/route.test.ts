import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/supabase/session', () => ({
  getSession: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/supabase/public-client', () => ({
  createPublicClient: vi.fn(),
}));

vi.mock('@/lib/supabase/cached-public-read', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/supabase/cached-public-read')>();
  return {
    ...actual,
    readCachedPublicDataWhenValid: vi.fn(
      async (
        _keyParts: string[],
        _tags: string[],
        _revalidate: number,
        loader: () => Promise<unknown>,
      ) => loader(),
    ),
  };
});

vi.mock('@/lib/role-policy', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/role-policy')>();
  return {
    ...actual,
    getRolePolicyForUser: vi.fn(),
  };
});

vi.mock('@/lib/ensure-user-profile', () => ({
  ensureUserProfile: vi.fn(),
}));

vi.mock('@/lib/game/archetype-display', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/game/archetype-display')>();
  return {
    ...actual,
    fetchArchetypeNameMap: vi.fn(),
  };
});

vi.mock('@/lib/rate-limit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/rate-limit')>();
  return {
    ...actual,
    standardLimiter: {
      check: vi.fn(() =>
        Promise.resolve({ success: true, remaining: 29, reset: Date.now() + 60_000 }),
      ),
    },
  };
});

import { GET, POST } from './route';
import { GUIDED_CREATOR_COPY } from '@/lib/constants/site-copy';
import { getSession } from '@/lib/supabase/session';
import { createClient } from '@/lib/supabase/server';
import { createPublicClient } from '@/lib/supabase/public-client';
import { getRolePolicyForUser } from '@/lib/role-policy';
import { ensureUserProfile } from '@/lib/ensure-user-profile';
import { fetchArchetypeNameMap } from '@/lib/game/archetype-display';
import { standardLimiter } from '@/lib/rate-limit';
import { getDefaultRolePolicy } from '@/lib/role-policy';
import { defined } from '@/lib/utils';

const mockGetSession = vi.mocked(getSession);
const mockCreateClient = vi.mocked(createClient);
const mockCreatePublicClient = vi.mocked(createPublicClient);
const mockGetRolePolicyForUser = vi.mocked(getRolePolicyForUser);
const mockEnsureUserProfile = vi.mocked(ensureUserProfile);
const mockFetchArchetypeNameMap = vi.mocked(fetchArchetypeNameMap);
const mockStandardLimiterCheck = vi.mocked(standardLimiter.check);

const TEST_USER = { uid: 'user-123', email: 'hero@example.com' };
const CREATE_FAILED = GUIDED_CREATOR_COPY.steps.reveal.saveFailed;

type MockSupabaseConfig = {
  characters?: unknown[] | undefined;
  charactersError?: { message: string } | null | undefined;
  characterCount?: number | undefined;
  insertId?: string | undefined;
  /** Row the idempotency lookup finds for the request's `clientRequestId`. */
  replayCharacterId?: string | null | undefined;
  /**
   * Row the lookup finds only once an insert has been attempted — the concurrent-retry
   * race, where both requests miss the lookup and the unique index picks a winner.
   */
  replayCharacterIdAfterInsert?: string | null | undefined;
  /** Error the insert rejects with (e.g. a 23505 from the idempotency index). */
  insertError?: {
    code?: string | undefined;
    message?: string | undefined;
    details?: string | undefined;
  } | null;
  coreRules?: Array<{ id: string; data: unknown }> | undefined;
  /** Official feats for the level-1 requirement check. Default [] skips the check. */
  codexFeats?: unknown[] | undefined;
  codexSkills?: unknown[] | undefined;
  /** When set, the catalog skill select fails (e.g. a 42703 from a wrong column). */
  codexSkillsError?: {
    message?: string | undefined;
    hint?: string | undefined;
    code?: string | undefined;
  } | null;
  /** Relational document returned for the duplicate source lookup. */
  duplicateSource?: { id: string; document: Record<string, unknown> } | null | undefined;
  /** Relational document returned for idempotent replay (else last RPC insert). */
  replayCharacterSheet?: Record<string, unknown> | null | undefined;
};

function createMockSupabase(config: MockSupabaseConfig = {}) {
  const {
    characters = [],
    charactersError = null,
    characterCount = 0,
    insertId = 'char-new-uuid',
    replayCharacterId = null,
    replayCharacterIdAfterInsert = null,
    insertError = null,
    coreRules = [{ id: 'PROGRESSION_PLAYER', data: {} }],
    codexFeats = [],
    codexSkills = [],
    codexSkillsError = null,
    duplicateSource = null,
    replayCharacterSheet = null,
  } = config;

  let insertAttempted = false;
  let skillSelectColumns: string | undefined;
  let storedSheetSelectCalls = 0;
  let headQuotaSelectCalls = 0;
  const insertedRows: Array<Record<string, unknown>> = [];
  const insert = vi.fn((row: Record<string, unknown>) => {
    insertAttempted = true;
    insertedRows.push(row);
    return {
      select: vi.fn().mockReturnValue({
        single: vi
          .fn()
          .mockResolvedValue(
            insertError
              ? { data: null, error: insertError }
              : { data: { id: insertId }, error: null },
          ),
      }),
    };
  });

  const replayedId = () =>
    (insertAttempted ? (replayCharacterIdAfterInsert ?? replayCharacterId) : replayCharacterId) ??
    null;

  const client = {
    from: vi.fn((table: string) => {
      if (table === 'characters') {
        return {
          select: vi.fn(
            (cols?: string, opts?: { count?: string | undefined; head?: boolean | undefined }) => {
              if (opts?.head) {
                headQuotaSelectCalls += 1;
                return {
                  eq: vi.fn().mockResolvedValue({ count: characterCount, error: null }),
                };
              }
              const eqCalls: [string, unknown][] = [];
              // `.eq()` returns itself so the idempotency lookup can chain user_id +
              // client_request_id before `.maybeSingle()`.
              const query: Record<string, unknown> = {
                order: vi.fn().mockResolvedValue({ data: characters, error: charactersError }),
                maybeSingle: vi.fn(async () => {
                  const filters = Object.fromEntries(eqCalls);
                  if (duplicateSource && filters.id === duplicateSource.id) {
                    return { data: { id: duplicateSource.id }, error: null };
                  }
                  const id = cols === 'id' ? replayedId() : null;
                  return { data: id ? { id } : null, error: null };
                }),
              };
              query.eq = vi.fn((column: string, value: unknown) => {
                eqCalls.push([column, value]);
                return query;
              });
              return query;
            },
          ),
          insert,
        };
      }
      if (table === 'core_rules') {
        return { select: vi.fn().mockResolvedValue({ data: coreRules, error: null }) };
      }
      if (table === 'codex_feats') {
        return { select: vi.fn().mockResolvedValue({ data: codexFeats, error: null }) };
      }
      if (table === 'codex_skills') {
        return {
          select: vi.fn((cols?: string) => {
            skillSelectColumns = cols;
            return Promise.resolve(
              codexSkillsError
                ? { data: null, error: codexSkillsError }
                : { data: codexSkills, error: null },
            );
          }),
        };
      }
      if (table === 'user_profiles') {
        return {
          upsert: vi.fn().mockResolvedValue({ error: null }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      if (name === 'get_character_relational_document') {
        const characterId = args.p_character_id as string;
        if (duplicateSource?.id === characterId) {
          return { data: duplicateSource.document, error: null };
        }
        storedSheetSelectCalls++;
        const inserted = insertedRows.find((row) => row.id === characterId);
        const sheet =
          replayCharacterSheet ??
          (inserted?.document as Record<string, unknown> | undefined) ??
          null;
        return { data: sheet, error: null };
      }
      if (name === 'create_character_relational') {
        if (insertError && insertError.code !== '23505') {
          return { data: null, error: insertError };
        }
        const document = args.p_document as Record<string, unknown>;
        insert({
          id: args.p_character_id,
          user_id: TEST_USER.uid,
          document,
          name: document.name,
          level: document.level,
          client_request_id: args.p_client_request_id,
        });
        const id =
          insertError?.code === '23505'
            ? (replayCharacterIdAfterInsert ?? replayCharacterId ?? insertId)
            : insertId;
        return { data: { status: insertError ? 'replayed' : 'created', id }, error: null };
      }
      throw new Error(`Unexpected RPC: ${name}`);
    }),
    insertMock: insert,
    insertedRows,
    get skillSelectColumns() {
      return skillSelectColumns;
    },
    get storedSheetSelectCalls() {
      return storedSheetSelectCalls;
    },
    get headQuotaSelectCalls() {
      return headQuotaSelectCalls;
    },
  };

  mockCreatePublicClient.mockReturnValue(client as never);
  return client;
}

/** A legal level-1 build, so legality checks pass and the create path is exercised. */
function legalLevel1Payload(extra: Record<string, unknown> = {}) {
  return {
    name: 'New Hero',
    level: 1,
    abilities: { strength: 2, vitality: 2, agility: 1, acuity: 1, intelligence: 1, charisma: 0 },
    skills: [{ id: '1', skill_val: 1, prof: true }],
    archetype: { id: 'a1', type: 'power' },
    archetypeFeats: [{ id: 'f1' }],
    feats: [{ id: 'c1' }],
    currency: 40,
    healthPoints: 10,
    energyPoints: 8,
    ...extra,
  };
}

function makePostRequest(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/characters', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': '203.0.113.1',
      origin: 'http://localhost',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

async function readJson<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

describe('GET /api/characters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchArchetypeNameMap.mockResolvedValue(new Map());
  });

  it('returns 401 when session is missing', async () => {
    mockGetSession.mockResolvedValue({ user: null, error: 'No session' });

    const response = await GET();

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toEqual({ error: 'Unauthorized' });
  });

  it('returns character summaries for an authenticated user', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
    mockCreateClient.mockResolvedValue(
      createMockSupabase({
        characters: [
          {
            id: 'char-1',
            portrait: 'https://example.com/p.png',
            updated_at: '2026-07-01T12:00:00.000Z',
            name: 'Aria',
            level: 3,
            archetype_name: 'Martial Artist',
            ancestry_name: 'Human',
            status: 'active',
            visibility: 'private',
          },
        ],
      }) as never,
    );

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(readJson(response)).resolves.toEqual([
      {
        id: 'char-1',
        name: 'Aria',
        level: 3,
        portrait: 'https://example.com/p.png',
        archetypeName: 'Martial Artist',
        ancestryName: 'Human',
        status: 'active',
        visibility: 'private',
        updatedAt: '2026-07-01T12:00:00.000Z',
        rulesVersion: 'soc-v1',
      },
    ]);
  });

  it('exposes a stored rules_version and falls back for legacy rows', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
    mockCreateClient.mockResolvedValue(
      createMockSupabase({
        characters: [
          {
            id: 'char-stamped',
            updated_at: '2026-07-01T12:00:00.000Z',
            name: 'Stamped',
            level: 1,
            rules_version: 'soc-v2',
          },
          {
            id: 'char-legacy',
            updated_at: '2026-07-01T12:00:00.000Z',
            name: 'Legacy',
            level: 1,
          },
        ],
      }) as never,
    );

    const response = await GET();
    const body = await readJson<Array<{ id: string; rulesVersion: string }>>(response);
    expect(body.find((row) => row.id === 'char-stamped')?.rulesVersion).toBe('soc-v2');
    expect(body.find((row) => row.id === 'char-legacy')?.rulesVersion).toBe('soc-v1');
  });

  it('returns 500 when the database query fails', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
    mockCreateClient.mockResolvedValue(
      createMockSupabase({ charactersError: { message: 'db down' } }) as never,
    );

    const response = await GET();

    expect(response.status).toBe(500);
    await expect(readJson(response)).resolves.toEqual({ error: 'Failed to load characters' });
  });
});

describe('POST /api/characters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchArchetypeNameMap.mockResolvedValue(new Map());
    mockEnsureUserProfile.mockResolvedValue(undefined);
    mockGetRolePolicyForUser.mockResolvedValue(getDefaultRolePolicy('new_player'));
    mockStandardLimiterCheck.mockResolvedValue({
      success: true,
      remaining: 29,
      reset: Date.now() + 60_000,
    });
  });

  it('returns 401 when session is missing', async () => {
    mockGetSession.mockResolvedValue({ user: null, error: 'No session' });

    const response = await POST(makePostRequest({ name: 'New Hero' }));

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toEqual({ error: 'Unauthorized' });
  });

  it('returns 415 when Content-Type is not JSON', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });

    const request = new NextRequest('http://localhost/api/characters', {
      method: 'POST',
      headers: { 'content-type': 'text/html', origin: 'http://localhost' },
      body: '<p>not json</p>',
    });

    const response = await POST(request);

    expect(response.status).toBe(415);
    await expect(readJson(response)).resolves.toEqual({
      error: 'Content-Type must be application/json',
    });
  });

  it('returns 415 for text/plain (no CORS preflight content type)', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });

    const request = new NextRequest('http://localhost/api/characters', {
      method: 'POST',
      headers: { 'content-type': 'text/plain', origin: 'http://localhost' },
      body: JSON.stringify({ name: 'Sneaky Hero' }),
    });

    const response = await POST(request);

    expect(response.status).toBe(415);
  });

  it('returns 403 for a cross-origin create', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });

    const response = await POST(
      makePostRequest({ name: 'New Hero' }, { origin: 'https://evil.example' }),
    );

    expect(response.status).toBe(403);
  });

  it('returns 400 when the body fails Zod validation', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });

    const response = await POST(makePostRequest({ name: '' }));

    expect(response.status).toBe(400);
    const body = await readJson<{ error: string; details?: string[] | undefined }>(response);
    expect(body.error).toBe('Validation failed');
    expect(body.details?.some((d) => d.includes('name'))).toBe(true);
  });

  it('copies a character when the body sends only duplicateOf (86e3jmcn3)', async () => {
    const sourceId = '11111111-1111-4111-8111-111111111111';
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
    const supabase = createMockSupabase({
      insertId: 'copied-char-id',
      duplicateSource: {
        id: sourceId,
        document: {
          name: 'Aria',
          level: 4,
          notes: 'kept',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      },
    });
    mockCreateClient.mockResolvedValue(supabase as never);

    const response = await POST(makePostRequest({ duplicateOf: sourceId }));

    expect(response.status).toBe(200);
    await expect(readJson(response)).resolves.toEqual({ id: 'copied-char-id' });
    const saved = defined(supabase.insertedRows[0]);
    expect(saved.id).not.toBe(sourceId);
    expect(saved.user_id).toBe(TEST_USER.uid);
    expect(saved.name).toBe('Aria (Copy)');
    expect(saved.level).toBe(4);
    const savedData = saved.document as Record<string, unknown>;
    expect(savedData.name).toBe('Aria (Copy)');
    expect(savedData.level).toBe(4);
    expect(savedData.notes).toBe('kept');
    expect(savedData.createdAt).not.toBe('2026-01-01T00:00:00.000Z');
  });

  it('duplicate strips source inventoryRowId from gear (1dfe8wf550e)', async () => {
    const sourceId = '22222222-2222-4222-8222-222222222222';
    const weaponRowId = '33333333-3333-4333-8333-333333333333';
    const armorRowId = '44444444-4444-4444-8444-444444444444';
    const mainHandRowId = '55555555-5555-4555-8555-555555555555';
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
    const supabase = createMockSupabase({
      insertId: 'copied-char-with-gear',
      duplicateSource: {
        id: sourceId,
        document: {
          name: 'Bryn',
          level: 2,
          equipment: {
            weapons: [
              {
                id: 'codex-sword',
                name: 'Longsword',
                type: 'weapon',
                inventoryRowId: weaponRowId,
              },
            ],
            armor: {
              id: 'codex-plate',
              name: 'Plate',
              type: 'armor',
              inventoryRowId: armorRowId,
            },
            mainHand: {
              id: 'codex-sword',
              name: 'Longsword',
              type: 'weapon',
              inventoryRowId: mainHandRowId,
              equipped: true,
            },
          },
        },
      },
    });
    mockCreateClient.mockResolvedValue(supabase as never);

    const response = await POST(makePostRequest({ duplicateOf: sourceId }));

    expect(response.status).toBe(200);
    await expect(readJson(response)).resolves.toEqual({ id: 'copied-char-with-gear' });
    const savedData = defined(supabase.insertedRows[0]).document as Record<string, unknown>;
    const equipment = savedData.equipment as Record<string, unknown>;
    const weapons = equipment.weapons as Array<Record<string, unknown>>;
    expect(weapons).toHaveLength(1);
    expect(weapons[0]?.inventoryRowId).toBeUndefined();
    expect(weapons[0]?.name).toBe('Longsword');
    const armor = equipment.armor as Record<string, unknown>;
    expect(armor.inventoryRowId).toBeUndefined();
    expect(armor.name).toBe('Plate');
    const mainHand = equipment.mainHand as Record<string, unknown>;
    expect(mainHand.inventoryRowId).toBeUndefined();
    expect(mainHand.equipped).toBe(true);
  });

  it('still requires a name when the body is not a duplicate', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });

    const response = await POST(makePostRequest({}));

    expect(response.status).toBe(400);
    const body = await readJson<{ error: string; details?: string[] | undefined }>(response);
    expect(body.error).toBe('Validation failed');
    expect(body.details?.some((d) => d.includes('name'))).toBe(true);
  });

  it('returns 400 when the relational create RPC rejects an unmapped field', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
    mockCreateClient.mockResolvedValue(
      createMockSupabase({
        insertError: {
          code: '22023',
          message: 'Unmapped character key: staleField',
        },
      }) as never,
    );

    const response = await POST(makePostRequest({ name: 'New Hero', level: 2 }));

    expect(response.status).toBe(400);
    const body = await readJson<{ error: string; details: string[] }>(response);
    expect(body.details[0]).toContain('staleField');
    expect(body.error).toBe('Failed to save character');
    expect(body.error).not.toContain('Unmapped character');
  });

  it('does not send deprecated trait keys on create', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
    const supabase = createMockSupabase({ characterCount: 1, insertId: 'legacy-trait-strip' });
    mockCreateClient.mockResolvedValue(supabase as never);

    const response = await POST(
      makePostRequest({
        name: 'Legacy Trait',
        level: 1,
        ancestryTraits: ['t1'],
        flawTrait: 'flaw',
        characteristicTrait: 'char',
      }),
    );

    expect(response.status).toBe(200);
    const saved = defined(supabase.insertedRows[0]).document as Record<string, unknown>;
    expect(saved).not.toHaveProperty('ancestryTraits');
    expect(saved).not.toHaveProperty('flawTrait');
    expect(saved).not.toHaveProperty('characteristicTrait');
  });

  it('creates a character and returns the new id', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
    const supabase = createMockSupabase({ characterCount: 1, insertId: 'created-char-id' });
    mockCreateClient.mockResolvedValue(supabase as never);

    const response = await POST(makePostRequest({ name: 'New Hero', level: 2 }));

    expect(response.status).toBe(200);
    await expect(readJson(response)).resolves.toEqual({ id: 'created-char-id' });
    expect(mockEnsureUserProfile).toHaveBeenCalled();
    expect(supabase.headQuotaSelectCalls).toBe(1);
  });

  it('returns 403 when the user is at the character quota', async () => {
    const policy = getDefaultRolePolicy('new_player');
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
    mockGetRolePolicyForUser.mockResolvedValue(policy);
    mockCreateClient.mockResolvedValue(
      createMockSupabase({ characterCount: policy.maxCharacters }) as never,
    );

    const response = await POST(makePostRequest({ name: 'One Too Many' }));

    expect(response.status).toBe(403);
    const body = await readJson<{ error: string; code?: string | undefined }>(response);
    expect(body.error).toMatch(/character/i);
  });

  describe('character legality (B5)', () => {
    it('returns 200 with legalityWarnings for an over-budget level-1 build', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      mockCreateClient.mockResolvedValue(createMockSupabase({ insertId: 'over-l1-id' }) as never);

      const response = await POST(
        makePostRequest(
          legalLevel1Payload({
            abilities: {
              strength: 3,
              vitality: 3,
              agility: 3,
              acuity: 0,
              intelligence: 0,
              charisma: 0,
            },
          }),
        ),
      );

      expect(response.status).toBe(200);
      const body = await readJson<{
        id: string;
        legalityWarnings?: Array<{ code: string; level: number }> | undefined;
      }>(response);
      expect(body.id).toBe('over-l1-id');
      expect(
        body.legalityWarnings?.some(
          (w) => w.code === 'ability_points_over_budget' && w.level === 1,
        ),
      ).toBe(true);
    });

    it('creates a legal level-1 build with overspent currency floored to 0', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      const supabase = createMockSupabase({ insertId: 'clamped-currency-id' });
      mockCreateClient.mockResolvedValue(supabase as never);

      const response = await POST(makePostRequest(legalLevel1Payload({ currency: -25 })));

      expect(response.status).toBe(200);
      await expect(readJson(response)).resolves.toEqual({ id: 'clamped-currency-id' });
      const inserted = supabase.insertedRows[0]?.document as
        | { currency?: number | undefined }
        | undefined;
      expect(inserted?.currency).toBe(0);
    });

    it('creates a legal level-1 build without legality fields', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      mockCreateClient.mockResolvedValue(
        createMockSupabase({ insertId: 'legal-char-id' }) as never,
      );

      const response = await POST(makePostRequest(legalLevel1Payload()));

      expect(response.status).toBe(200);
      const body = await readJson<{ id: string; legalityWarnings?: unknown }>(response);
      expect(body).toEqual({ id: 'legal-char-id' });
    });

    it('returns structured legalityWarnings for illegal high-level builds and still saves', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      mockCreateClient.mockResolvedValue(createMockSupabase({ insertId: 'lvl5-id' }) as never);

      const response = await POST(
        makePostRequest(
          legalLevel1Payload({
            level: 5,
            abilities: {
              strength: 50,
              vitality: 50,
              agility: 50,
              acuity: 50,
              intelligence: 0,
              charisma: 0,
            },
          }),
        ),
      );

      expect(response.status).toBe(200);
      const body = await readJson<{
        id: string;
        legalityWarnings?: Array<{ code: string; level: number }> | undefined;
      }>(response);
      expect(body.id).toBe('lvl5-id');
      expect(
        body.legalityWarnings?.some(
          (w) => w.code === 'ability_points_over_budget' && w.level === 5,
        ),
      ).toBe(true);
    });

    it('saves level-1 create when a catalog feat fails requirements and returns warnings', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      mockCreateClient.mockResolvedValue(
        createMockSupabase({
          insertId: 'feat-warn-id',
          codexFeats: [{ id: 'c1', name: 'Needs Level 4', lvl_req: 4 }],
        }) as never,
      );

      const response = await POST(makePostRequest(legalLevel1Payload()));

      expect(response.status).toBe(200);
      const body = await readJson<{
        id: string;
        legalityWarnings?: Array<{ code: string; featId?: string | undefined }> | undefined;
      }>(response);
      expect(body.id).toBe('feat-warn-id');
      expect(body.legalityWarnings?.some((w) => w.code === 'feat_requirements_unmet')).toBe(true);
    });

    it('returns 200 with warnings for over-budget level-1 create when core_rules is empty', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      mockCreateClient.mockResolvedValue(
        createMockSupabase({ insertId: 'no-rules-over-id', coreRules: [] }) as never,
      );

      const response = await POST(
        makePostRequest(
          legalLevel1Payload({
            abilities: {
              strength: 3,
              vitality: 3,
              agility: 3,
              acuity: 0,
              intelligence: 0,
              charisma: 0,
            },
          }),
        ),
      );

      expect(response.status).toBe(200);
      const body = await readJson<{
        id: string;
        legalityWarnings?: Array<{ code: string; level: number }> | undefined;
        legalityUncomputable?: string[] | undefined;
      }>(response);
      expect(body.id).toBe('no-rules-over-id');
      expect(body.legalityUncomputable).toContain('core_rules_unavailable');
      expect(
        body.legalityWarnings?.some(
          (w) => w.code === 'ability_points_over_budget' && w.level === 1,
        ),
      ).toBe(true);
    });

    it('returns legalityUncomputable codes when core_rules is empty on a legal level-1 create', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      mockCreateClient.mockResolvedValue(
        createMockSupabase({ insertId: 'no-rules-id', coreRules: [] }) as never,
      );

      const response = await POST(makePostRequest(legalLevel1Payload()));

      expect(response.status).toBe(200);
      const body = await readJson<{
        id: string;
        legalityUncomputable?: string[] | undefined;
      }>(response);
      expect(body.id).toBe('no-rules-id');
      expect(body.legalityUncomputable).toEqual(['core_rules_unavailable']);
    });

    it('returns legalityUncomputable when the feat catalog fails and still saves', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      mockCreateClient.mockResolvedValue(
        createMockSupabase({
          insertId: 'catalog-fail-id',
          codexSkillsError: { message: 'column missing', code: '42703' },
        }) as never,
      );

      const response = await POST(makePostRequest(legalLevel1Payload()));

      expect(response.status).toBe(200);
      const body = await readJson<{
        id: string;
        legalityUncomputable?: string[] | undefined;
      }>(response);
      expect(body.id).toBe('catalog-fail-id');
      expect(body.legalityUncomputable).toContain('feat_catalog_unavailable');
    });
  });

  describe('idempotency key (report 03 P1-8)', () => {
    const clientRequestId = '11111111-2222-4333-8444-555555555555';

    it('rejects a malformed key rather than silently ignoring it', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });

      const response = await POST(
        makePostRequest({ name: 'New Hero', clientRequestId: 'not-a-uuid' }),
      );

      expect(response.status).toBe(400);
    });

    it('replays the first character instead of inserting a second one', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      const supabase = createMockSupabase({
        replayCharacterId: 'already-created-id',
        replayCharacterSheet: legalLevel1Payload(),
      });
      mockCreateClient.mockResolvedValue(supabase as never);

      const response = await POST(makePostRequest(legalLevel1Payload({ clientRequestId })));

      expect(response.status).toBe(200);
      await expect(readJson(response)).resolves.toEqual({ id: 'already-created-id' });
      expect(supabase.insertMock).not.toHaveBeenCalled();
    });

    it('duplicate replay evaluates stored copy data, not empty duplicateOf body', async () => {
      const clientRequestId = '11111111-2222-4333-8444-555555555557';
      const sourceId = '11111111-1111-4111-8111-111111111112';
      const overSource = {
        name: 'Aria',
        level: 5,
        abilities: {
          strength: 50,
          vitality: 50,
          agility: 50,
          acuity: 50,
          intelligence: 0,
          charisma: 0,
        },
        skills: [{ id: '1', skill_val: 1 }],
        archetype: { id: 'a1', type: 'power' },
        archetypeFeats: [{ id: 'f1' }],
        feats: [{ id: 'c1' }],
      };

      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      const firstSupabase = createMockSupabase({
        insertId: 'duplicate-copy-id',
        duplicateSource: { id: sourceId, document: overSource },
      });
      mockCreateClient.mockResolvedValue(firstSupabase as never);

      const firstResponse = await POST(makePostRequest({ duplicateOf: sourceId, clientRequestId }));
      expect(firstResponse.status).toBe(200);
      const firstBody = await readJson<{
        id: string;
        legalityWarnings?: Array<{ code: string; level: number }> | undefined;
      }>(firstResponse);
      const savedSheet = defined(firstSupabase.insertedRows[0]).document as Record<string, unknown>;

      const replaySupabase = createMockSupabase({
        replayCharacterId: 'duplicate-copy-id',
        replayCharacterSheet: savedSheet,
        duplicateSource: { id: sourceId, document: overSource },
      });
      mockCreateClient.mockResolvedValue(replaySupabase as never);

      const replayResponse = await POST(
        makePostRequest({ duplicateOf: sourceId, clientRequestId }),
      );
      expect(replayResponse.status).toBe(200);
      const replayBody = await readJson<{
        id: string;
        legalityWarnings?: Array<{ code: string; level: number }> | undefined;
      }>(replayResponse);

      expect(replayBody.id).toBe('duplicate-copy-id');
      expect(replayBody.legalityWarnings).toEqual(firstBody.legalityWarnings);
      expect(replaySupabase.insertMock).not.toHaveBeenCalled();
    });

    it('23505 duplicate race uses winner stored sheet, not loser pre-insert legality', async () => {
      const clientRequestId = '11111111-2222-4333-8444-555555555558';
      const sourceId = '11111111-1111-4111-8111-111111111113';
      const winnerStoredSheet = {
        name: 'Aria (Copy)',
        level: 5,
        abilities: {
          strength: 50,
          vitality: 50,
          agility: 50,
          acuity: 50,
          intelligence: 0,
          charisma: 0,
        },
        skills: [{ id: '1', skill_val: 1 }],
        archetype: { id: 'a1', type: 'power' },
        archetypeFeats: [{ id: 'f1' }],
        feats: [{ id: 'c1' }],
      };
      const legalSource = {
        name: 'Aria',
        level: 1,
        abilities: {
          strength: 2,
          vitality: 2,
          agility: 1,
          acuity: 1,
          intelligence: 1,
          charisma: 0,
        },
        skills: [{ id: '1', skill_val: 1 }],
        archetype: { id: 'a1', type: 'power' },
        archetypeFeats: [{ id: 'f1' }],
        feats: [{ id: 'c1' }],
      };

      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      const raceSupabase = createMockSupabase({
        insertError: { code: '23505' },
        replayCharacterIdAfterInsert: 'race-dupe-id',
        replayCharacterSheet: winnerStoredSheet,
        duplicateSource: { id: sourceId, document: legalSource },
        codexFeats: [{ id: 'c1', name: 'Needs L4', lvl_req: 4 }],
      });
      mockCreateClient.mockResolvedValue(raceSupabase as never);

      const raceResponse = await POST(makePostRequest({ duplicateOf: sourceId, clientRequestId }));
      expect(raceResponse.status).toBe(200);
      const raceBody = await readJson<{
        id: string;
        legalityWarnings?: Array<{ code: string; level: number }> | undefined;
        legalityUncomputable?: string[] | undefined;
      }>(raceResponse);

      expect(raceBody.id).toBe('race-dupe-id');
      expect(
        raceBody.legalityWarnings?.some(
          (w) => w.code === 'ability_points_over_budget' && w.level === 5,
        ),
      ).toBe(true);
      expect(raceBody.legalityWarnings?.some((w) => w.level === 1)).toBe(false);
      expect(raceSupabase.storedSheetSelectCalls).toBeGreaterThan(0);
      expect(raceSupabase.insertMock).toHaveBeenCalledTimes(1);
    });

    it('replays with legality fields matching a fresh create for the same payload', async () => {
      const clientRequestId = '11111111-2222-4333-8444-555555555556';
      const overBudget = legalLevel1Payload({
        level: 5,
        abilities: {
          strength: 50,
          vitality: 50,
          agility: 50,
          acuity: 50,
          intelligence: 0,
          charisma: 0,
        },
      });

      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      const freshSupabase = createMockSupabase({ insertId: 'fresh-create-id' });
      mockCreateClient.mockResolvedValue(freshSupabase as never);

      const freshResponse = await POST(makePostRequest(overBudget));
      expect(freshResponse.status).toBe(200);
      const freshBody = await readJson<{
        id: string;
        legalityWarnings?: Array<{ code: string; level: number }> | undefined;
      }>(freshResponse);

      const replaySupabase = createMockSupabase({
        replayCharacterId: 'already-created-id',
        replayCharacterSheet: freshSupabase.insertedRows[0]?.document as Record<string, unknown>,
      });
      mockCreateClient.mockResolvedValue(replaySupabase as never);

      const replayResponse = await POST(makePostRequest({ ...overBudget, clientRequestId }));
      expect(replayResponse.status).toBe(200);
      const replayBody = await readJson<{
        id: string;
        legalityWarnings?: Array<{ code: string; level: number }> | undefined;
      }>(replayResponse);

      expect(replayBody.id).toBe('already-created-id');
      expect(replayBody.legalityWarnings).toEqual(freshBody.legalityWarnings);
      expect(replaySupabase.insertMock).not.toHaveBeenCalled();
    });

    it('replays ahead of the quota check, so a retry is not refused for the slot it took', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      mockCreateClient.mockResolvedValue(
        createMockSupabase({
          replayCharacterId: 'already-created-id',
          replayCharacterSheet: legalLevel1Payload(),
        }) as never,
      );

      const response = await POST(makePostRequest(legalLevel1Payload({ clientRequestId })));

      expect(response.status).toBe(200);
      await expect(readJson(response)).resolves.toEqual({ id: 'already-created-id' });
    });

    it('persists the key so a later retry can find the row', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      const supabase = createMockSupabase({ insertId: 'fresh-id' });
      mockCreateClient.mockResolvedValue(supabase as never);

      const response = await POST(makePostRequest(legalLevel1Payload({ clientRequestId })));

      expect(response.status).toBe(200);
      expect(supabase.insertMock).toHaveBeenCalledWith(
        expect.objectContaining({ client_request_id: clientRequestId }),
      );
      // The key is routing metadata, not character data.
      const savedData = defined(supabase.insertedRows[0]).document as Record<string, unknown>;
      expect(savedData.clientRequestId).toBeUndefined();
    });

    it('23505 create race uses winner stored sheet, not loser pre-insert legality', async () => {
      const winnerStoredSheet = legalLevel1Payload({
        level: 5,
        abilities: {
          strength: 50,
          vitality: 50,
          agility: 50,
          acuity: 50,
          intelligence: 0,
          charisma: 0,
        },
      });

      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      const raceSupabase = createMockSupabase({
        insertError: { code: '23505' },
        replayCharacterIdAfterInsert: 'race-winner-id',
        replayCharacterSheet: winnerStoredSheet,
      });
      mockCreateClient.mockResolvedValue(raceSupabase as never);

      const loserPayload = legalLevel1Payload({ clientRequestId });
      const response = await POST(makePostRequest(loserPayload));

      expect(response.status).toBe(200);
      const body = await readJson<{
        id: string;
        legalityWarnings?: Array<{ code: string; level: number }> | undefined;
        legalityUncomputable?: string[] | undefined;
      }>(response);
      expect(body.id).toBe('race-winner-id');
      expect(
        body.legalityWarnings?.some(
          (w) => w.code === 'ability_points_over_budget' && w.level === 5,
        ),
      ).toBe(true);
      expect(body.legalityWarnings?.some((w) => w.level === 1)).toBe(false);
      expect(raceSupabase.storedSheetSelectCalls).toBeGreaterThan(0);
    });

    it('still surfaces a non-idempotency insert failure as a 500 without Postgres fields', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      mockCreateClient.mockResolvedValue(
        createMockSupabase({ insertError: { code: '23503', message: 'fk violation' } }) as never,
      );

      const response = await POST(makePostRequest(legalLevel1Payload({ clientRequestId })));

      expect(response.status).toBe(500);
      const body = await readJson<Record<string, unknown>>(response);
      expect(body).toEqual({ error: CREATE_FAILED });
      expect(JSON.stringify(body)).not.toMatch(/fk violation|23503/);
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  describe('feat-requirement catalog columns (TASK-754)', () => {
    it('selects live codex_skills.base_skill, not the app-layer base_skill_id', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      const supabase = createMockSupabase();
      mockCreateClient.mockResolvedValue(supabase as never);

      const response = await POST(makePostRequest(legalLevel1Payload()));

      expect(response.status).toBe(200);
      expect(supabase.skillSelectColumns).toBe('id, name, base_skill, ability');
      expect(supabase.skillSelectColumns).not.toContain('base_skill_id');
    });

    it('still saves when the skill catalog query fails and returns feat_catalog_unavailable', async () => {
      mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
      mockCreateClient.mockResolvedValue(
        createMockSupabase({
          insertId: 'catalog-skill-fail-id',
          codexSkillsError: {
            code: '42703',
            message: 'column codex_skills.base_skill_id does not exist',
            hint: 'Perhaps you meant to reference the column "codex_skills.base_skill".',
          },
        }) as never,
      );

      const response = await POST(makePostRequest(legalLevel1Payload()));

      expect(response.status).toBe(200);
      const body = await readJson<{
        id: string;
        legalityUncomputable?: string[] | undefined;
      }>(response);
      expect(body.id).toBe('catalog-skill-fail-id');
      expect(body.legalityUncomputable).toContain('feat_catalog_unavailable');
    });
  });

  it('strips a spoofed rulesVersion before create_character_relational', async () => {
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
    const supabase = createMockSupabase({ insertId: 'char-strip-id' });
    mockCreateClient.mockResolvedValue(supabase as never);

    const response = await POST(
      makePostRequest(
        legalLevel1Payload({ rulesVersion: 'bogus-v99', rules_version: 'bogus-v99' }),
      ),
    );

    expect(response.status).toBe(200);
    const saved = defined(supabase.insertedRows[0]);
    const document = saved.document as Record<string, unknown>;
    expect(document.rulesVersion).toBeUndefined();
    expect(document.rules_version).toBeUndefined();
  });

  it('strips rulesVersion when duplicating a stamped character', async () => {
    const sourceId = '11111111-1111-4111-8111-111111111111';
    mockGetSession.mockResolvedValue({ user: TEST_USER, error: null });
    const supabase = createMockSupabase({
      insertId: 'copied-stamped-id',
      duplicateSource: {
        id: sourceId,
        document: {
          name: 'Aria',
          level: 4,
          rulesVersion: 'soc-v1',
        },
      },
    });
    mockCreateClient.mockResolvedValue(supabase as never);

    const response = await POST(makePostRequest({ duplicateOf: sourceId }));

    expect(response.status).toBe(200);
    const saved = defined(supabase.insertedRows[0]);
    const document = saved.document as Record<string, unknown>;
    expect(document.rulesVersion).toBeUndefined();
    expect(document.rules_version).toBeUndefined();
  });
});
