/** Env var for HMAC signing of OAuth delete grant/intent cookies (see oauth-delete-grant-core.ts). */
export const OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV = 'OAUTH_DELETE_GRANT_SIGNING_SECRET';

const MIN_SIGNING_SECRET_BYTES = 32;

function vercelDeployRequiresSigningSecret(vercelEnv: string | undefined): boolean {
  return vercelEnv === 'production' || vercelEnv === 'preview';
}

function oauthDeleteGrantSigningSecretMeetsDeployRequirement(
  secret: string | undefined | null,
): boolean {
  const trimmed = secret?.trim() ?? '';
  return Buffer.byteLength(trimmed, 'utf8') >= MIN_SIGNING_SECRET_BYTES;
}

/** Throws during `next build` on Vercel production/preview when the signing secret is missing or too short. */
export function assertOAuthDeleteGrantSigningSecretAtBuild(): void {
  const vercelEnv = process.env.VERCEL_ENV;
  if (!vercelDeployRequiresSigningSecret(vercelEnv)) {
    return;
  }
  if (
    oauthDeleteGrantSigningSecretMeetsDeployRequirement(
      process.env[OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV],
    )
  ) {
    return;
  }
  throw new Error(
    `Build aborted: ${OAUTH_DELETE_GRANT_SIGNING_SECRET_ENV} must be set (Sensitive, server-only, at least ${MIN_SIGNING_SECRET_BYTES} bytes) for Vercel ${vercelEnv} builds.`,
  );
}
