import { describe, expect, it } from 'vitest';
import { buildProtectedRouteLoginUrl, loginRedirectSessionDestination } from './sign-in-guard';

describe('loginRedirectSessionDestination (1dfe8wf68ep)', () => {
  it('concatenates pathname and search for header sessionStorage', () => {
    expect(loginRedirectSessionDestination('/campaigns', '?tab=join&code=ABCD1234')).toBe(
      '/campaigns?tab=join&code=ABCD1234',
    );
    expect(loginRedirectSessionDestination('/library', '')).toBe('/library');
  });
});

describe('buildProtectedRouteLoginUrl', () => {
  it('preserves pathname and query in returnTo', () => {
    expect(buildProtectedRouteLoginUrl('/my-account', 'tab=security')).toBe(
      '/login?returnTo=%2Fmy-account%3Ftab%3Dsecurity',
    );
  });

  it('preserves campaigns join tab and invite code for the guest sign-in gate', () => {
    expect(buildProtectedRouteLoginUrl('/campaigns', 'tab=join&code=ABCD1234')).toBe(
      '/login?returnTo=%2Fcampaigns%3Ftab%3Djoin%26code%3DABCD1234',
    );
    expect(buildProtectedRouteLoginUrl('/campaigns', '')).toBe('/login?returnTo=%2Fcampaigns');
  });

  it('rejects open redirects embedded in the path', () => {
    expect(buildProtectedRouteLoginUrl('//evil.example', '')).toBe('/login');
  });
});
