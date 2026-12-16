import { afterEach, describe, expect, it } from 'vitest';
import {
  OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV,
  assertOAuthDeleteGrantSigningSecretAtBuild,
} from '@/lib/auth/assert-oauth-delete-grant-signing-secret-at-build';

const VALID_32_BYTE_SECRET = 'abcdefghijklmnopqrstuvwxyz123456';
const TOO_SHORT_SECRET = 'abcdefghijklmnopqrstuvwxyz12345';
/** 30 ASCII + one 2-byte UTF-8 char (é): 31 code units, 32 UTF-8 bytes (31 ASCII “slots” plus multibyte). */
const MULTIBYTE_SECRET_32_UTF8_BYTES = `${'a'.repeat(30)}é`;
/** 29 ASCII + é: 30 code units, 31 UTF-8 bytes (would pass if validated with .length >= 32). */
const MULTIBYTE_SECRET_31_UTF8_BYTES = `${'a'.repeat(29)}é`;

describe('assertOAuthDeleteGrantSigningSecretAtBuild', () => {
  const originalVercelEnv = process.env.VERCEL_ENV;
  const originalSecret = process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV];

  afterEach(() => {
    if (originalVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = originalVercelEnv;
    if (originalSecret === undefined) delete process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV];
    else process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV] = originalSecret;
  });

  it('fails production and preview builds when the secret is unset, blank, or too short', () => {
    for (const vercelEnv of ['production', 'preview'] as const) {
      process.env.VERCEL_ENV = vercelEnv;
      delete process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV];
      expect(() => assertOAuthDeleteGrantSigningSecretAtBuild()).toThrow(
        OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV,
      );

      process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV] = '   ';
      expect(() => assertOAuthDeleteGrantSigningSecretAtBuild()).toThrow(
        OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV,
      );

      process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV] = TOO_SHORT_SECRET;
      expect(() => assertOAuthDeleteGrantSigningSecretAtBuild()).toThrow(
        OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV,
      );
    }
  });

  it('allows production and preview builds when the secret is at least 32 bytes', () => {
    process.env.VERCEL_ENV = 'production';
    process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV] = VALID_32_BYTE_SECRET;
    expect(() => assertOAuthDeleteGrantSigningSecretAtBuild()).not.toThrow();

    process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV] = `  ${VALID_32_BYTE_SECRET}  `;
    expect(() => assertOAuthDeleteGrantSigningSecretAtBuild()).not.toThrow();
  });

  it('counts UTF-8 byte length, not JavaScript string length, for multibyte secrets', () => {
    expect(Buffer.byteLength(MULTIBYTE_SECRET_32_UTF8_BYTES, 'utf8')).toBe(32);
    expect(MULTIBYTE_SECRET_32_UTF8_BYTES.length).toBe(31);
    expect(Buffer.byteLength(MULTIBYTE_SECRET_31_UTF8_BYTES, 'utf8')).toBe(31);
    expect(MULTIBYTE_SECRET_31_UTF8_BYTES.length).toBe(30);

    process.env.VERCEL_ENV = 'production';

    process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV] = MULTIBYTE_SECRET_32_UTF8_BYTES;
    expect(() => assertOAuthDeleteGrantSigningSecretAtBuild()).not.toThrow();

    process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV] = MULTIBYTE_SECRET_31_UTF8_BYTES;
    expect(() => assertOAuthDeleteGrantSigningSecretAtBuild()).toThrow(
      OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV,
    );
  });

  it('does not require the secret when VERCEL_ENV is development or unset', () => {
    process.env.VERCEL_ENV = 'development';
    delete process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV];
    expect(() => assertOAuthDeleteGrantSigningSecretAtBuild()).not.toThrow();

    delete process.env.VERCEL_ENV;
    delete process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV];
    expect(() => assertOAuthDeleteGrantSigningSecretAtBuild()).not.toThrow();
  });
});
