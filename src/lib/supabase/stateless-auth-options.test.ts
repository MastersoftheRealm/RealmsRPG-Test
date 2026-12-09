import { afterEach, describe, expect, it, vi } from 'vitest';

const createClientMock = vi.hoisted(() => vi.fn(() => ({})));

vi.mock('@supabase/supabase-js', () => ({
  createClient: createClientMock,
}));

describe('stateless Supabase client auth options', () => {
  afterEach(() => {
    createClientMock.mockClear();
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  const statelessAuth = {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  };

  it('passes disabled session auth flags to createServiceRoleClient', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role-key');
    const { createServiceRoleClient } = await import('./server');

    createServiceRoleClient();

    expect(createClientMock).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'service-role-key',
      statelessAuth,
    );
  });

  it('passes disabled session auth flags to createPublicClient', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY', 'publishable-key');
    vi.stubEnv('REALMS_DISABLE_PUBLIC_SUPABASE', '');
    const { createPublicClient } = await import('./public-client');

    createPublicClient();

    expect(createClientMock).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'publishable-key',
      statelessAuth,
    );
  });
});
