import { describe, it, expect, vi, beforeEach } from 'vitest';

const { captureException } = vi.hoisted(() => ({
  captureException: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
  captureException,
}));

vi.mock('@/lib/supabase/cached-public-read', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/supabase/cached-public-read')>();
  return {
    ...actual,
    readCachedPublicDataWhenValid: vi.fn(
      (...args: Parameters<typeof actual.readCachedPublicDataWhenValid>) =>
        actual.readCachedPublicDataWhenValid(...args),
    ),
  };
});

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
}));

vi.mock('@/lib/supabase/public-client', () => ({
  createPublicClient: vi.fn(() => null),
}));

vi.mock('@/lib/supabase/session', () => ({
  getSession: vi.fn(),
}));

vi.mock('@/lib/admin', () => ({
  isAdmin: vi.fn(),
}));

vi.mock('@/lib/core-rules-server', () => ({
  fetchCoreRules: vi.fn(async () => ({ PROGRESSION_PLAYER: { baseHealth: 8 } })),
  fetchCoreRulesUncached: vi.fn(async () => ({ PROGRESSION_PLAYER: { baseHealth: 8 } })),
}));

vi.mock('@/lib/entity-image-enrich-server', () => ({
  enrichRowsWithBankImageUrls: vi.fn(async () => undefined),
}));

import { readCachedPublicDataWhenValid } from '@/lib/supabase/cached-public-read';
import { GET } from './route';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { FakeSupabase } from '@/lib/codex/fake-supabase';
import { getSession } from '@/lib/supabase/session';
import { isAdmin } from '@/lib/admin';
import { fetchCoreRules } from '@/lib/core-rules-server';
import { enrichRowsWithBankImageUrls } from '@/lib/entity-image-enrich-server';
import { CODEX_SKILLS_PUBLIC_SELECT } from '@/lib/codex/public-table-select';
import {
  CODEX_PUBLIC_CDN_CACHE_CONTROL,
  PRIVATE_MUST_REVALIDATE_CACHE_CONTROL,
  PRIVATE_NO_STORE_CACHE_CONTROL,
  VERCEL_CACHE_TAG_HEADER,
} from '@/lib/api/public-cdn-cache';
import { codexPublicCollectionCdnCacheTag } from '@/lib/codex/cache-tags';
import { createPublicClient } from '@/lib/supabase/public-client';
import { CODEX_PAYLOAD_KEYS, type CodexPayload } from '@/types/codex';

const mockCreateClient = vi.mocked(createClient);
const mockCreateServiceRoleClient = vi.mocked(createServiceRoleClient);
const mockCreatePublicClient = vi.mocked(createPublicClient);
const mockGetSession = vi.mocked(getSession);
const mockIsAdmin = vi.mocked(isAdmin);
const mockFetchCoreRules = vi.mocked(fetchCoreRules);
const mockEnrichRows = vi.mocked(enrichRowsWithBankImageUrls);

const ROWS: Record<string, Record<string, unknown>[]> = {
  codex_feats: [{ id: 'feat-1', name: 'Cleave' }],
  codex_skills: [{ id: 'skill-1', name: 'Athletics', ability: 'STR' }],
  codex_species: [
    { id: 'species-1', name: 'Human', sizes: 'Medium', catalog_listing: 'listed' },
    { id: 'species-hidden', name: 'Admin Only', sizes: 'Medium', catalog_listing: 'unlisted' },
  ],
  codex_traits: [{ id: 'trait-1', name: 'Keen Sight' }],
  codex_parts: [
    { id: 'part-1', name: 'Damage', type: 'power' },
    { id: 'part-2', name: 'Feint', type: 'technique' },
  ],
  codex_properties: [{ id: 'prop-1', name: 'Heavy' }],
  codex_equipment: [{ id: 'equip-1', name: 'Rope', currency: 5 }],
  official_items: [],
  codex_archetypes: [{ id: 'arch-1', name: 'Guardian', type: 'martial' }],
  codex_archetype_levels: [{ archetype_id: 'arch-1', level: 2, feats: 'feat-1' }],
  codex_creature_feats: [{ id: 'cfeat-1', name: 'Pounce', feat_points: 2 }],
};

/** Records which tables the request actually queried. */
let queriedTables: string[] = [];
let lastSelectByTable: Record<string, string> = {};

function supabaseSelectResult(table: string, columns: string) {
  queriedTables.push(table);
  lastSelectByTable[table] = columns;
  const result = { data: ROWS[table] ?? [], error: null as null };
  return {
    eq: async () => result,
    then: (
      onFulfilled?: (value: typeof result) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(onFulfilled, onRejected),
  };
}

function mockSupabase() {
  return {
    from: (table: string) => ({
      select: (columns: string) => supabaseSelectResult(table, columns),
      in: async () => ({ data: [], error: null }),
    }),
  } as never;
}

async function getJson(url: string): Promise<Partial<CodexPayload>> {
  const response = await GET(new Request(url));
  return (await response.json()) as Partial<CodexPayload>;
}

const mockReadCachedPublicDataWhenValid = vi.mocked(readCachedPublicDataWhenValid);

describe('GET /api/codex', () => {
  it('keeps one hour-long Data Cache on the mapped payload only (API-019)', async () => {
    mockReadCachedPublicDataWhenValid.mockClear();
    mockCreatePublicClient.mockReturnValue(mockSupabase() as never);
    await GET(new Request('http://localhost/api/codex'));
    expect(mockReadCachedPublicDataWhenValid).toHaveBeenCalledTimes(1);
    const keyParts = mockReadCachedPublicDataWhenValid.mock.calls[0]?.[0] ?? [];
    expect(keyParts[0]).toBe('codex-api-payload');
    expect(
      mockReadCachedPublicDataWhenValid.mock.calls.every((call) => call[0]?.[0] !== 'codex-api'),
    ).toBe(true);
    const tags = mockReadCachedPublicDataWhenValid.mock.calls[0]?.[1] ?? [];
    expect(tags).toEqual(expect.arrayContaining(['codex-api']));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    queriedTables = [];
    lastSelectByTable = {};
    mockFetchCoreRules.mockResolvedValue({
      PROGRESSION_PLAYER: { baseHealth: 8 },
    } as never);
    mockCreateClient.mockResolvedValue(mockSupabase());
    mockCreatePublicClient.mockReturnValue(null);
    mockIsAdmin.mockResolvedValue(false);
    mockCreateServiceRoleClient.mockReturnValue(new FakeSupabase({ ...ROWS }) as never);
  });

  it('returns every collection when ?collection= is omitted', async () => {
    mockCreatePublicClient.mockReturnValue(mockSupabase() as never);
    const response = await GET(new Request('http://localhost/api/codex'));
    const body = (await response.json()) as Partial<CodexPayload>;

    expect(response.headers.get('Cache-Control')).toBe(CODEX_PUBLIC_CDN_CACHE_CONTROL);
    expect(Object.keys(body).sort()).toEqual([...CODEX_PAYLOAD_KEYS].sort());
    expect(body.feats).toHaveLength(1);
    expect(body.species?.map((species) => species.id)).toEqual(['species-1']);
    expect(body.coreRules).toEqual({ PROGRESSION_PLAYER: { baseHealth: 8 } });
  });

  it('does not CDN-cache when the cookie-less client is unavailable', async () => {
    mockCreatePublicClient.mockReturnValue(null);
    const response = await GET(new Request('http://localhost/api/codex'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE_CACHE_CONTROL);
  });

  it('does not CDN-cache an empty collection', async () => {
    mockCreatePublicClient.mockReturnValue({
      from: () => ({
        select: async () => ({ data: [], error: null }),
        in: async () => ({ data: [], error: null }),
      }),
    } as never);
    const response = await GET(new Request('http://localhost/api/codex?collection=feats'));
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_MUST_REVALIDATE_CACHE_CONTROL);
  });

  it('returns only the requested slice and only queries its table', async () => {
    const body = await getJson('http://localhost/api/codex?collection=feats');

    expect(Object.keys(body)).toEqual(['feats']);
    expect(body.feats?.[0]?.name).toBe('Cleave');
    expect(queriedTables).toEqual(['codex_feats']);
    expect(mockFetchCoreRules).not.toHaveBeenCalled();
    expect(mockGetSession).not.toHaveBeenCalled();
  });

  it('projects codex_skills columns instead of select(*)', async () => {
    await getJson('http://localhost/api/codex?collection=skills');
    expect(lastSelectByTable.codex_skills).toBe(CODEX_SKILLS_PUBLIC_SELECT);
  });

  it('loads skills from the legacy source column when the sources column is missing', async () => {
    mockCreateClient.mockResolvedValue({
      from: (table: string) => ({
        select: async (columns: string) => {
          queriedTables.push(table);
          lastSelectByTable[table] = columns;
          if (
            table === 'codex_skills' &&
            columns.split(',').some((part) => part.trim() === 'sources')
          ) {
            return {
              data: null,
              error: { code: '42703', message: 'column codex_skills.sources does not exist' },
            };
          }
          const rows = ROWS[table] ?? [];
          if (table === 'codex_skills') {
            return {
              data: rows.map((row) => ({ ...row, source: 'Crafting Expansion' })),
              error: null,
            };
          }
          return { data: rows, error: null };
        },
      }),
    } as never);

    const response = await GET(new Request('http://localhost/api/codex?collection=skills'));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Partial<CodexPayload>;
    expect(body.skills).toHaveLength(1);
    expect(body.skills?.[0]?.name).toBe('Athletics');
    expect(body.skills?.[0]?.sources).toEqual(['Crafting Expansion']);
    expect(queriedTables.filter((table) => table === 'codex_skills')).toHaveLength(2);
  });

  it('returns an empty skills list when the table itself is missing', async () => {
    mockCreateClient.mockResolvedValue({
      from: (table: string) => ({
        select: async (columns: string) => {
          queriedTables.push(table);
          lastSelectByTable[table] = columns;
          if (table === 'codex_skills') {
            return {
              data: null,
              error: { code: '42P01', message: 'relation "public.codex_skills" does not exist' },
            };
          }
          return { data: ROWS[table] ?? [], error: null };
        },
      }),
    } as never);

    const response = await GET(new Request('http://localhost/api/codex?collection=skills'));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Partial<CodexPayload>;
    expect(body.skills).toEqual([]);
  });

  it('reads both archetype tables for the archetypes slice', async () => {
    const body = await getJson('http://localhost/api/codex?collection=archetypes');

    expect(Object.keys(body)).toEqual(['archetypes']);
    expect(queriedTables.sort()).toEqual(['codex_archetype_levels', 'codex_archetypes']);

    const archetype = body.archetypes?.[0];
    expect(archetype?.name).toBe('Guardian');
    const pathData = archetype?.path_data as
      | { levels?: { level?: number | undefined }[] }
      | undefined;
    expect(pathData?.levels?.[0]?.level).toBe(2);
  });

  it('does not set public CDN cache when coreRules is empty (86e3rb7ca)', async () => {
    mockCreatePublicClient.mockReturnValue(mockSupabase() as never);
    mockFetchCoreRules.mockResolvedValue({} as never);
    const response = await GET(new Request('http://localhost/api/codex?collection=coreRules'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, max-age=0, must-revalidate');
  });

  it('serves coreRules without touching codex tables', async () => {
    const body = await getJson('http://localhost/api/codex?collection=coreRules');

    expect(Object.keys(body)).toEqual(['coreRules']);
    expect(queriedTables).toEqual([]);
    expect(mockFetchCoreRules).toHaveBeenCalledTimes(1);
  });

  it('splits power and technique parts from one codex_parts read', async () => {
    const parts = await getJson('http://localhost/api/codex?collection=parts');
    expect(queriedTables).toEqual(['codex_parts']);
    expect(parts.parts).toHaveLength(2);

    queriedTables = [];
    const powerParts = await getJson('http://localhost/api/codex?collection=powerParts');
    expect(Object.keys(powerParts)).toEqual(['powerParts']);
    expect(powerParts.powerParts?.map((part) => part.id)).toEqual(['part-1']);
  });

  it('hides unlisted species from public catalog reads', async () => {
    const body = await getJson('http://localhost/api/codex?collection=species');
    expect(body.species?.map((s) => s.id)).toEqual(['species-1']);
    expect(mockGetSession).not.toHaveBeenCalled();
  });

  it('keeps unlisted species hidden when includeUnlisted=1 without admin', async () => {
    mockGetSession.mockResolvedValue({ user: null, error: 'No session' });
    const body = await getJson('http://localhost/api/codex?collection=species&includeUnlisted=1');
    expect(body.species?.map((s) => s.id)).toEqual(['species-1']);
    expect(mockGetSession).toHaveBeenCalled();
  });

  it('hides a species with no catalog_listing value from public reads (same rule as /api/official)', async () => {
    const species = ROWS.codex_species!;
    species.push({ id: 'species-no-listing', name: 'No Listing', sizes: 'Medium' });
    try {
      const body = await getJson('http://localhost/api/codex?collection=species');
      expect(body.species?.map((s) => s.id)).toEqual(['species-1']);
    } finally {
      species.pop();
    }
  });

  it('routes admin creatureFeats includeUnlisted=1 through the session client (not the CDN path)', async () => {
    mockCreatePublicClient.mockReturnValue(mockSupabase() as never);
    mockGetSession.mockResolvedValue({
      user: { uid: 'admin-1', email: 'admin@example.com' },
      error: null,
    });
    mockIsAdmin.mockResolvedValue(true);

    const response = await GET(
      new Request('http://localhost/api/codex?collection=creatureFeats&includeUnlisted=1'),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE_CACHE_CONTROL);
    expect(mockGetSession).toHaveBeenCalled();
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    const body = (await response.json()) as Partial<CodexPayload>;
    expect(body.creatureFeats).toHaveLength(1);
  });

  it('sends private no-store for creatureFeats when includeUnlisted=1 is requested without admin', async () => {
    mockCreatePublicClient.mockReturnValue(mockSupabase() as never);
    mockGetSession.mockResolvedValue({ user: null, error: 'No session' });

    const response = await GET(
      new Request('http://localhost/api/codex?collection=creatureFeats&includeUnlisted=1'),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE_CACHE_CONTROL);
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    expect(mockGetSession).toHaveBeenCalled();
  });

  it('CDN-caches a cookie-less coreRules collection read via the public client', async () => {
    mockCreatePublicClient.mockReturnValue(mockSupabase() as never);
    const response = await GET(new Request('http://localhost/api/codex?collection=coreRules'));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(CODEX_PUBLIC_CDN_CACHE_CONTROL);
    expect(response.headers.get(VERCEL_CACHE_TAG_HEADER)).toContain(
      codexPublicCollectionCdnCacheTag('coreRules'),
    );
    expect(mockGetSession).not.toHaveBeenCalled();
    expect(mockCreateClient).not.toHaveBeenCalled();
    expect(mockCreatePublicClient).toHaveBeenCalled();
  });

  it('sends private no-store for coreRules when an admin passes includeUnlisted=1', async () => {
    mockCreatePublicClient.mockReturnValue(mockSupabase() as never);
    mockGetSession.mockResolvedValue({
      user: { uid: 'admin-1', email: 'admin@example.com' },
      error: null,
    });
    mockIsAdmin.mockResolvedValue(true);

    const response = await GET(
      new Request('http://localhost/api/codex?collection=coreRules&includeUnlisted=1'),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE_CACHE_CONTROL);
    expect(mockGetSession).toHaveBeenCalled();
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    expect(mockReadCachedPublicDataWhenValid).not.toHaveBeenCalled();
  });

  it('CDN-caches a cookie-less creatureFeats collection read via the public client', async () => {
    mockCreatePublicClient.mockReturnValue(mockSupabase() as never);
    const response = await GET(new Request('http://localhost/api/codex?collection=creatureFeats'));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(CODEX_PUBLIC_CDN_CACHE_CONTROL);
    expect(mockGetSession).not.toHaveBeenCalled();
    expect(mockCreateClient).not.toHaveBeenCalled();
    expect(mockCreatePublicClient).toHaveBeenCalled();
  });

  it('includes unlisted species for an admin with includeUnlisted=1', async () => {
    mockGetSession.mockResolvedValue({
      user: { uid: 'admin-1', email: 'admin@example.com' },
      error: null,
    });
    mockIsAdmin.mockResolvedValue(true);
    const response = await GET(
      new Request('http://localhost/api/codex?collection=species&includeUnlisted=1'),
    );
    const body = (await response.json()) as Partial<CodexPayload>;
    expect(body.species?.map((s) => s.id)).toEqual(['species-1', 'species-hidden']);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('rejects an unknown collection without echoing the value', async () => {
    const response = await GET(new Request('http://localhost/api/codex?collection=secrets'));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: 'Validation failed',
      details: ['collection: Unknown codex collection'],
    });
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE_CACHE_CONTROL);
    expect(queriedTables).toEqual([]);
  });

  it('returns byte-identical JSON for repeated full payload reads', async () => {
    const first = await GET(new Request('http://localhost/api/codex'));
    const enrichCallsAfterFirst = mockEnrichRows.mock.calls.length;
    expect(enrichCallsAfterFirst).toBeGreaterThan(0);
    const second = await GET(new Request('http://localhost/api/codex'));
    const body1 = await first.text();
    const body2 = await second.text();
    expect(body1).toBe(body2);
    expect(mockEnrichRows.mock.calls.length).toBe(enrichCallsAfterFirst);
  });

  it('does not memoize an empty feats collection', async () => {
    mockCreateClient.mockResolvedValue({
      from: (table: string) => ({
        select: async (columns: string) => {
          queriedTables.push(table);
          lastSelectByTable[table] = columns;
          return { data: [], error: null };
        },
        in: async () => ({ data: [], error: null }),
      }),
    } as never);

    await GET(new Request('http://localhost/api/codex?collection=feats'));
    await GET(new Request('http://localhost/api/codex?collection=feats'));

    expect(queriedTables.filter((table) => table === 'codex_feats')).toHaveLength(2);
  });

  it('does not leak debug details to anonymous callers in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    mockGetSession.mockResolvedValue({ user: null, error: 'No session' });
    mockCreateClient.mockRejectedValue(new Error('secret connection string'));

    try {
      const response = await GET(new Request('http://localhost/api/codex?debug=1'));
      expect(response.status).toBe(500);
      expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE_CACHE_CONTROL);
      await expect(response.json()).resolves.toEqual({ error: 'Failed to load codex' });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('reports GET /api/codex 500 with the inner error, not the wrapper object', async () => {
    captureException.mockReset();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://example.ingest.sentry.io/1');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetSession.mockResolvedValue({ user: null, error: 'No session' });
    mockCreateClient.mockRejectedValue({
      name: 'PostgrestError',
      code: 'PGRST116',
      message: 'secret connection string',
      details: 'Key (email)=(alice@example.com) already exists.',
      hint: 'secret hint',
      stack: 'fake stack with secret',
    });

    try {
      const response = await GET(new Request('http://localhost/api/codex'));
      expect(response.status).toBe(500);
      expect(consoleError).toHaveBeenCalledTimes(1);
      await vi.waitFor(() => {
        expect(captureException).toHaveBeenCalledTimes(1);
      });
      const captured = captureException.mock.calls[0]?.[0] as Error;
      expect(captured.name).toBe('PostgrestError');
      expect(captured.message).toBe('GET /api/codex [PGRST116]');
      const dumped = `${captured.name} ${captured.message} ${captured.stack ?? ''} ${JSON.stringify(captureException.mock.calls[0]?.[1])}`;
      expect(dumped).not.toContain('alice@example.com');
      expect(dumped).not.toContain('secret hint');
      expect(dumped).not.toContain('secret connection string');
      expect(dumped).not.toContain('fake stack');
    } finally {
      consoleError.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});
