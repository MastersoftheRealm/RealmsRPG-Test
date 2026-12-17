/** @type {readonly string} */
export const PRODUCTION_SUPABASE_PROJECT_REF = 'lbqhiwudvifmkjtkccdg';

/**
 * @param {string | undefined | null} supabaseUrl
 * @returns {string | null}
 */
export function parseSupabaseProjectRef(supabaseUrl) {
  if (!supabaseUrl || typeof supabaseUrl !== 'string') return null;
  let hostname;
  try {
    hostname = new URL(supabaseUrl.trim()).hostname.toLowerCase();
  } catch {
    return null;
  }
  const hosted = hostname.match(/^([a-z0-9]+)\.supabase\.co$/);
  if (hosted) return hosted[1];
  return null;
}

/**
 * @param {string | undefined | null} supabaseUrl
 */
export function isProductionSupabaseUrl(supabaseUrl) {
  const ref = parseSupabaseProjectRef(supabaseUrl);
  if (ref === PRODUCTION_SUPABASE_PROJECT_REF) return true;
  const trimmed = typeof supabaseUrl === 'string' ? supabaseUrl.trim().toLowerCase() : '';
  if (!trimmed) return false;
  return trimmed.includes(`${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`);
}

/**
 * @param {string | undefined | null} supabaseUrl
 * @returns {{ message: string; exitCode: number } | null}
 */
export function getE2eProvisionSupabaseUrlRejection(supabaseUrl) {
  if (!isProductionSupabaseUrl(supabaseUrl)) return null;
  return {
    message:
      'Refusing e2e:provision against the production Supabase project. Point NEXT_PUBLIC_SUPABASE_URL at a dedicated test project.',
    exitCode: 1,
  };
}

const NON_PRODUCTION_SUPABASE_STARTUP_MESSAGE =
  'Refusing to start: non-production environment is pointed at the production Supabase project.';

/**
 * Fail closed when a non-production Vercel (or local) runtime would use the production Supabase project URL.
 * Uses `vercelEnv` only — never `NODE_ENV` (Vercel preview builds set `NODE_ENV === 'production'`).
 *
 * @param {{ vercelEnv?: string; supabaseUrl?: string | null | undefined }} options
 */
export function assertNonProductionSupabaseUrl({ vercelEnv, supabaseUrl }) {
  if (vercelEnv === 'production') return;

  const trimmed =
    typeof supabaseUrl === 'string'
      ? supabaseUrl.trim()
      : supabaseUrl == null
        ? ''
        : String(supabaseUrl).trim();
  if (!trimmed) return;

  if (isProductionSupabaseUrl(supabaseUrl)) {
    throw new Error(NON_PRODUCTION_SUPABASE_STARTUP_MESSAGE);
  }
}

/** @type {readonly Set<string>} */
const LOCAL_DB_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * @param {string} hostname
 */
function normalizedDbHostname(hostname) {
  const trimmed = hostname.trim().toLowerCase();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * @param {string | undefined | null} dbUrl
 * @param {number} [expectedPort=54322]
 */
export function assertLocalDatabaseUrl(dbUrl, expectedPort = 54322) {
  if (typeof dbUrl !== 'string' || dbUrl.trim() === '') {
    throw new Error(
      'Refusing database URL: expected a non-empty postgres:// or postgresql:// connection string for the local Supabase database.',
    );
  }

  let parsed;
  try {
    parsed = new URL(dbUrl.trim());
  } catch {
    throw new Error(
      'Refusing database URL: value is not a valid URL. Use postgres:// or postgresql:// with an explicit local port.',
    );
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error(
      `Refusing database URL: protocol must be postgres: or postgresql: (got ${parsed.protocol}).`,
    );
  }

  const hostLiteral = parsed.hostname;
  const host = normalizedDbHostname(hostLiteral);

  if (host.endsWith('.pooler.supabase.com')) {
    throw new Error(
      `Refusing database URL: Supabase pooler hosts are not allowed for local reset (got ${hostLiteral}).`,
    );
  }

  if (host.endsWith('.supabase.co')) {
    throw new Error(
      `Refusing database URL: remote Supabase database hosts are not allowed (got ${hostLiteral}).`,
    );
  }

  if (host.includes(PRODUCTION_SUPABASE_PROJECT_REF)) {
    throw new Error(
      `Refusing database URL: production project ref ${PRODUCTION_SUPABASE_PROJECT_REF} is not allowed.`,
    );
  }

  if (!LOCAL_DB_HOSTS.has(hostLiteral)) {
    throw new Error(
      `Refusing database URL: host must be 127.0.0.1, localhost, ::1, or [::1] (got ${hostLiteral}).`,
    );
  }

  if (!parsed.port) {
    throw new Error(
      'Refusing database URL: port must be present in the URL (default ports are not allowed).',
    );
  }

  const portText = String(expectedPort);
  if (parsed.port !== portText) {
    throw new Error(
      `Refusing database URL: port must be ${portText} from supabase/config.toml [db].port (got ${parsed.port}).`,
    );
  }
}
