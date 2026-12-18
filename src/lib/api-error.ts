/**
 * Server-side API error responses (Route Handlers).
 * Log raw Supabase/Postgres failures server-side; return generic `{ error: string }` to clients.
 * See ARCHITECTURE_CONSTITUTION.md § API error responses.
 *
 * `logApiError` stays console-only so expected denials, 4xx validation, and best-effort
 * work never reach Sentry. Handled 5xxs that pass `context` or `err` go through
 * `reportServerError`.
 */

import { NextResponse } from 'next/server';
import { reportServerError, sanitizeServerError } from '@/lib/observability/report-error';

/** Log the underlying failure for server diagnostics. Console only — never Sentry. */
export function logApiError(context: string, err: unknown): void {
  console.error(`[API Error] ${context}:`, err);
}

/** Standard JSON error body for Route Handlers. */
export function apiErrorResponse(
  clientMessage: string,
  status: number,
  context?: string,
  err?: unknown,
): NextResponse<{ error: string }> {
  if (context !== undefined || err !== undefined) {
    if (status >= 500) {
      const scope = context ?? clientMessage;
      const raw = err ?? context;
      const { code } = sanitizeServerError(scope, raw);
      reportServerError(scope, raw, code ? { status, errorCode: code } : { status });
    } else {
      logApiError(context ?? clientMessage, err ?? context);
    }
  }
  return NextResponse.json({ error: clientMessage }, { status });
}
