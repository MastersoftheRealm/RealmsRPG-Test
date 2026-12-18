/**
 * reportError — structured server and client error logging with optional Sentry forward
 * ====================================================================================
 * Works in server routes, server components and client components. Always logs locally, and
 * additionally forwards to Sentry when a DSN is configured. Sentry is loaded lazily so an
 * unconfigured environment never pays for the SDK.
 *
 * Usage:
 *   reportError(error, { scope: 'POST /api/characters', extra: { characterId } });
 *
 * Pass identifiers, status codes and counts in `extra` — never request bodies, tokens,
 * emails or anything else that would put user data in a third-party service.
 *
 * Handled API 5xxs must go through `reportServerError`, which strips PII from the error
 * before calling `reportError`.
 */

import { isErrorReportingEnabled } from './config';

export type ReportErrorExtra = Record<string, string | number | boolean | null | undefined>;

export interface ReportErrorContext {
  /** Where the failure happened, e.g. a route path or component name. */
  scope: string;
  /** Non-sensitive breadcrumbs to attach to the issue. */
  extra?: ReportErrorExtra | undefined;
}

const SAFE_ERROR_CODE = /^[A-Za-z0-9_-]{1,64}$/;
const SAFE_ERROR_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

function isNonNullObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/**
 * Build a Sentry-safe Error from an unknown failure. Copies only a safe `code` and `name`.
 * Never copies `message`, `stack`, `details`, `hint`, or request/auth material.
 */
export function sanitizeServerError(scope: string, err: unknown): { error: Error; code?: string } {
  const record = isNonNullObject(err) ? err : undefined;
  const rawCode = record?.code;
  const code = typeof rawCode === 'string' && SAFE_ERROR_CODE.test(rawCode) ? rawCode : undefined;
  const rawName = record?.name;
  const name = typeof rawName === 'string' && SAFE_ERROR_NAME.test(rawName) ? rawName : 'Error';
  const safeError = new Error(code ? `${scope} [${code}]` : scope);
  safeError.name = name;
  return code === undefined ? { error: safeError } : { error: safeError, code };
}

export function reportError(error: unknown, context: ReportErrorContext): void {
  const label = `[${context.scope}]`;
  if (context.extra) {
    console.error(label, error, context.extra);
  } else {
    console.error(label, error);
  }

  if (!isErrorReportingEnabled()) return;

  void import('@sentry/nextjs')
    .then((Sentry) => {
      Sentry.captureException(error, {
        tags: { scope: context.scope },
        ...(context.extra ? { extra: context.extra } : {}),
      });
    })
    .catch(() => {
      // A reporting failure must never replace or mask the error being reported.
    });
}

/**
 * Report a handled server failure with a PII-safe error object.
 * Delegates to `reportError`, so console and Sentry each see the event once.
 */
export function reportServerError(scope: string, err: unknown, extra?: ReportErrorExtra): void {
  const { error: safeError, code } = sanitizeServerError(scope, err);
  const mergedExtra = code ? { ...extra, errorCode: code } : extra;
  reportError(safeError, { scope, extra: mergedExtra });
}
