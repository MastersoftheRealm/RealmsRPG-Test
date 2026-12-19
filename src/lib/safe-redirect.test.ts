import { describe, expect, it } from 'vitest';
import {
  buildLoginRedirectUrl,
  buildRegisterRedirectUrl,
  isGuestTransferSuppressedPath,
  sanitizeAuthConfirmNext,
  sanitizeRedirectPath,
} from '@/lib/safe-redirect';

describe('sanitizeRedirectPath', () => {
  it('allows same-origin relative paths', () => {
    expect(sanitizeRedirectPath('/my-account')).toBe('/my-account');
    expect(sanitizeRedirectPath('/characters/new?foo=1')).toBe('/characters/new?foo=1');
  });

  it('rejects protocol-relative, external, and scheme-embedded paths', () => {
    expect(sanitizeRedirectPath('//evil.example/path')).toBe('/');
    expect(sanitizeRedirectPath('https://evil.example')).toBe('/');
    expect(sanitizeRedirectPath('/\\evil.example')).toBe('/');
    expect(sanitizeRedirectPath('/javascript:alert(1)')).toBe('/');
  });

  it('rejects backslashes and control characters', () => {
    expect(sanitizeRedirectPath('/foo\\bar')).toBe('/');
    expect(sanitizeRedirectPath('/foo%5Cbar')).toBe('/');
    expect(sanitizeRedirectPath('/foo%5cbar')).toBe('/');
    expect(sanitizeRedirectPath('/foo\n/bar')).toBe('/');
    expect(sanitizeRedirectPath('/foo\r/bar')).toBe('/');
    expect(sanitizeRedirectPath('/foo\u0000/bar')).toBe('/');
  });

  it('rejects auth-only paths', () => {
    expect(sanitizeRedirectPath('/login')).toBe('/');
    expect(sanitizeRedirectPath('/register')).toBe('/');
    expect(sanitizeRedirectPath('/forgot-password')).toBe('/');
    expect(sanitizeRedirectPath('/reset-password')).toBe('/');
    expect(sanitizeRedirectPath('/reset-password?returnTo=%2Fcampaigns')).toBe('/');
  });
});

describe('isGuestTransferSuppressedPath', () => {
  it('covers auth-only and confirm paths', () => {
    expect(isGuestTransferSuppressedPath('/reset-password')).toBe(true);
    expect(isGuestTransferSuppressedPath('/login')).toBe(true);
    expect(isGuestTransferSuppressedPath('/auth/confirm')).toBe(true);
    expect(isGuestTransferSuppressedPath('/encounters')).toBe(false);
  });
});

describe('sanitizeAuthConfirmNext', () => {
  it('allows the password-recovery landing page and keeps returnTo', () => {
    expect(sanitizeAuthConfirmNext('/reset-password')).toBe('/reset-password');
    expect(
      sanitizeAuthConfirmNext('/reset-password?returnTo=%2Fcampaigns%3Ftab%3Djoin%26code%3DABCD1234'),
    ).toBe('/reset-password?returnTo=%2Fcampaigns%3Ftab%3Djoin%26code%3DABCD1234');
  });

  it('still rejects open redirects and login loops', () => {
    expect(sanitizeAuthConfirmNext('//evil.example/path')).toBe('/');
    expect(sanitizeAuthConfirmNext('/login')).toBe('/');
  });
});

describe('buildLoginRedirectUrl', () => {
  it('builds bare login when destination is empty, home, or unsafe', () => {
    expect(buildLoginRedirectUrl(null)).toBe('/login');
    expect(buildLoginRedirectUrl('/')).toBe('/login');
    expect(buildLoginRedirectUrl('//evil.example')).toBe('/login');
  });

  it('encodes an allowlisted returnTo path', () => {
    expect(buildLoginRedirectUrl('/my-account')).toBe('/login?returnTo=%2Fmy-account');
    expect(buildLoginRedirectUrl('/campaigns/abc?tab=rolls')).toBe(
      '/login?returnTo=%2Fcampaigns%2Fabc%3Ftab%3Drolls',
    );
    expect(buildLoginRedirectUrl('/campaigns?tab=join&code=ABCD1234')).toBe(
      '/login?returnTo=%2Fcampaigns%3Ftab%3Djoin%26code%3DABCD1234',
    );
  });

  it('blocks open redirects and auth-loop destinations', () => {
    expect(buildLoginRedirectUrl('//evil.example')).toBe('/login');
    expect(buildLoginRedirectUrl('/login')).toBe('/login');
    expect(buildLoginRedirectUrl('/register')).toBe('/login');
  });
});

describe('buildRegisterRedirectUrl', () => {
  it('builds bare register when destination is empty, home, or unsafe', () => {
    expect(buildRegisterRedirectUrl(null)).toBe('/register');
    expect(buildRegisterRedirectUrl('/')).toBe('/register');
    expect(buildRegisterRedirectUrl('//evil.example')).toBe('/register');
  });

  it('encodes an allowlisted returnTo path', () => {
    expect(buildRegisterRedirectUrl('/my-account')).toBe('/register?returnTo=%2Fmy-account');
    expect(buildRegisterRedirectUrl('/campaigns?tab=join&code=ABCD1234')).toBe(
      '/register?returnTo=%2Fcampaigns%3Ftab%3Djoin%26code%3DABCD1234',
    );
  });

  it('blocks open redirects and auth-loop destinations', () => {
    expect(buildRegisterRedirectUrl('//evil.example')).toBe('/register');
    expect(buildRegisterRedirectUrl('/login')).toBe('/register');
    expect(buildRegisterRedirectUrl('/register')).toBe('/register');
  });
});
