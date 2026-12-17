/**
 * Server + edge instrumentation
 * =============================
 * Next.js calls `register()` once per runtime before app code loads, and `onRequestError`
 * for every uncaught error in a route handler, server component or middleware — the 500s
 * that previously only reached a `console.error` nobody tails.
 *
 * Both are inert without `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` (see lib/observability).
 */

import type { captureRequestError } from '@sentry/nextjs';
import { SENTRY_TRACES_SAMPLE_RATE, getSentryDsn, getSentryEnvironment } from '@/lib/observability';
import { assertNonProductionSupabaseUrl } from '../scripts/lib/supabase-production-url.mjs';

export async function register(): Promise<void> {
  if (process.env.NEXT_PHASE !== 'phase-production-build') {
    assertNonProductionSupabaseUrl({
      ...(process.env.VERCEL_ENV !== undefined ? { vercelEnv: process.env.VERCEL_ENV } : {}),
      ...(process.env.NEXT_PUBLIC_SUPABASE_URL !== undefined
        ? { supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL }
        : {}),
    });
  }

  const dsn = getSentryDsn();
  if (!dsn) return;

  const Sentry = await import('@sentry/nextjs');
  Sentry.init({
    dsn,
    environment: getSentryEnvironment(),
    tracesSampleRate: SENTRY_TRACES_SAMPLE_RATE,
    sendDefaultPii: false,
  });
}

export async function onRequestError(
  ...args: Parameters<typeof captureRequestError>
): Promise<void> {
  if (!getSentryDsn()) return;

  const Sentry = await import('@sentry/nextjs');
  Sentry.captureRequestError(...args);
}
