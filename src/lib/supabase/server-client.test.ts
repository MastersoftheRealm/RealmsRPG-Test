import { NextResponse } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { createSupabaseAuthCookieMethods } from '@/lib/supabase/supabase-auth-cookies';

type CapturedCookieMethods = ReturnType<typeof createSupabaseAuthCookieMethods>;

let capturedCookies: CapturedCookieMethods | null = null;

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(
    (_url: string, _key: string, opts: { cookies: CapturedCookieMethods }) => {
      capturedCookies = opts.cookies;
      return {};
    },
  ),
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    getAll: () => [],
    set: () => {
      throw new Error('cookieStore.set blocked in Server Component');
    },
  })),
}));

import { createClient } from './server';

describe('createClient', () => {
  it('createClient({ response }) writes every auth cookie to the response even when cookieStore.set throws', async () => {
    capturedCookies = null;
    const response = NextResponse.redirect('https://example.com/home');

    await createClient({ response });

    expect(capturedCookies).not.toBeNull();
    capturedCookies!.setAll([
      { name: 'sb-auth-token', value: 'session-a', options: { path: '/' } },
      { name: 'sb-auth-token-code-verifier', value: 'verifier', options: { path: '/' } },
    ]);

    expect(response.cookies.get('sb-auth-token')?.value).toBe('session-a');
    expect(response.cookies.get('sb-auth-token-code-verifier')?.value).toBe('verifier');
  });
});
