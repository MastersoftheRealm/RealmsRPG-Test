import { describe, expect, it } from 'vitest';
import {
  PRODUCTION_SUPABASE_PROJECT_REF,
  assertLocalDatabaseUrl,
  assertNonProductionSupabaseUrl,
} from './supabase-production-url.mjs';

const PRODUCTION_SUPABASE_HOST_URL = `https://${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`;
const PREVIEW_SUPABASE_HOST_URL = 'https://vyczvsnmbxepootewrjy.supabase.co';
const LOCAL_SUPABASE_API_URL = 'http://127.0.0.1:54321';
const STARTUP_GUARD_MESSAGE =
  'Refusing to start: non-production environment is pointed at the production Supabase project.';

describe('assertNonProductionSupabaseUrl', () => {
  it('throws for non-production vercelEnv when supabaseUrl targets production (including path, slash, uppercase)', () => {
    for (const vercelEnv of ['preview', 'development', undefined]) {
      expect(() =>
        assertNonProductionSupabaseUrl({ vercelEnv, supabaseUrl: PRODUCTION_SUPABASE_HOST_URL }),
      ).toThrow(STARTUP_GUARD_MESSAGE);
      expect(() =>
        assertNonProductionSupabaseUrl({
          vercelEnv,
          supabaseUrl: `${PRODUCTION_SUPABASE_HOST_URL}/`,
        }),
      ).toThrow(STARTUP_GUARD_MESSAGE);
      expect(() =>
        assertNonProductionSupabaseUrl({
          vercelEnv,
          supabaseUrl: `${PRODUCTION_SUPABASE_HOST_URL}/rest/v1/`,
        }),
      ).toThrow(STARTUP_GUARD_MESSAGE);
      expect(() =>
        assertNonProductionSupabaseUrl({
          vercelEnv,
          supabaseUrl: `https://${PRODUCTION_SUPABASE_PROJECT_REF.toUpperCase()}.supabase.co`,
        }),
      ).toThrow(STARTUP_GUARD_MESSAGE);
    }
  });

  it('passes for production vercelEnv even with production supabase URL', () => {
    expect(() =>
      assertNonProductionSupabaseUrl({
        vercelEnv: 'production',
        supabaseUrl: PRODUCTION_SUPABASE_HOST_URL,
      }),
    ).not.toThrow();
  });

  it('passes for non-production vercelEnv with preview or local supabase URLs', () => {
    for (const vercelEnv of ['preview', 'development', undefined]) {
      expect(() =>
        assertNonProductionSupabaseUrl({ vercelEnv, supabaseUrl: PREVIEW_SUPABASE_HOST_URL }),
      ).not.toThrow();
      expect(() =>
        assertNonProductionSupabaseUrl({ vercelEnv, supabaseUrl: LOCAL_SUPABASE_API_URL }),
      ).not.toThrow();
    }
  });

  it('passes when supabaseUrl is missing or whitespace-only', () => {
    for (const vercelEnv of ['preview', 'development', undefined, 'production']) {
      expect(() =>
        assertNonProductionSupabaseUrl({ vercelEnv, supabaseUrl: undefined }),
      ).not.toThrow();
      expect(() => assertNonProductionSupabaseUrl({ vercelEnv, supabaseUrl: '' })).not.toThrow();
      expect(() => assertNonProductionSupabaseUrl({ vercelEnv, supabaseUrl: '   ' })).not.toThrow();
    }
  });
});

describe('assertLocalDatabaseUrl', () => {
  it('allows loopback postgres URLs with an explicit matching port', () => {
    expect(() =>
      assertLocalDatabaseUrl('postgresql://postgres:postgres@127.0.0.1:54322/postgres'),
    ).not.toThrow();
    expect(() =>
      assertLocalDatabaseUrl('postgres://postgres:postgres@localhost:54322/postgres'),
    ).not.toThrow();
    expect(() =>
      assertLocalDatabaseUrl('postgresql://postgres:postgres@[::1]:54322/postgres'),
    ).not.toThrow();
  });

  it('honors a custom expectedPort', () => {
    expect(() =>
      assertLocalDatabaseUrl('postgresql://postgres:postgres@127.0.0.1:55432/postgres', 55432),
    ).not.toThrow();
    expect(() =>
      assertLocalDatabaseUrl('postgresql://postgres:postgres@127.0.0.1:55432/postgres', 54322),
    ).toThrow(/port must be 54322/);
  });

  it('rejects empty, whitespace, and invalid URLs', () => {
    expect(() => assertLocalDatabaseUrl('')).toThrow(/non-empty postgres/i);
    expect(() => assertLocalDatabaseUrl('   ')).toThrow(/non-empty postgres/i);
    expect(() => assertLocalDatabaseUrl('not-a-url')).toThrow(/not a valid URL/i);
  });

  it('rejects omitted port, API port 54321, and other wrong ports', () => {
    expect(() =>
      assertLocalDatabaseUrl('postgresql://postgres:postgres@127.0.0.1/postgres'),
    ).toThrow(/port must be present/i);
    expect(() =>
      assertLocalDatabaseUrl('postgresql://postgres:postgres@127.0.0.1:54321/postgres'),
    ).toThrow(/port must be 54322/);
    expect(() =>
      assertLocalDatabaseUrl('postgresql://postgres:postgres@127.0.0.1:54323/postgres'),
    ).toThrow(/port must be 54322/);
  });

  it('rejects remote Supabase and pooler hosts', () => {
    expect(() =>
      assertLocalDatabaseUrl(
        `postgresql://postgres:postgres@db.${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co:5432/postgres`,
      ),
    ).toThrow(/remote Supabase database hosts/i);
    expect(() =>
      assertLocalDatabaseUrl(
        'postgresql://postgres:postgres@aws-0-us-east-1.pooler.supabase.com:6543/postgres',
      ),
    ).toThrow(/pooler hosts are not allowed/i);
  });

  it('rejects non-postgres protocols', () => {
    expect(() => assertLocalDatabaseUrl('http://127.0.0.1:54322')).toThrow(
      /protocol must be postgres/i,
    );
  });
});
