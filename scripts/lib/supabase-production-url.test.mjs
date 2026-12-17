import { describe, expect, it } from 'vitest';
import {
  PRODUCTION_SUPABASE_PROJECT_REF,
  assertLocalDatabaseUrl,
} from './supabase-production-url.mjs';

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
