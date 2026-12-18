import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { captureException } = vi.hoisted(() => ({
  captureException: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
  captureException,
}));

import { reportServerError, sanitizeServerError } from './report-error';

const PII_ERROR = {
  name: 'PostgrestError',
  code: '23505',
  message: 'duplicate key value violates unique constraint',
  details: 'Key (email)=(alice@example.com) already exists.',
  hint: 'secret hint',
  stack: 'fake stack with secret',
};

function serializeUnknown(value: unknown): string {
  if (value instanceof Error) {
    return `${value.name} ${value.message} ${value.stack ?? ''}`;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function serializedCapture(): string {
  return captureException.mock.calls.map((call) => call.map(serializeUnknown).join(' ')).join(' ');
}

async function expectCapturedOnce(): Promise<void> {
  await vi.waitFor(() => {
    expect(captureException).toHaveBeenCalledTimes(1);
  });
}

describe('sanitizeServerError', () => {
  it('keeps a safe code and name and builds a scoped message', () => {
    const { error, code } = sanitizeServerError('POST /api/test', PII_ERROR);
    expect(code).toBe('23505');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('PostgrestError');
    expect(error.message).toBe('POST /api/test [23505]');
    expect(error.message).not.toContain('duplicate key');
    expect(error.stack ?? '').not.toContain('fake stack');
  });

  it('falls back to Error when name is missing or unsafe', () => {
    expect(sanitizeServerError('scope', { name: 'bad-name', code: '23505' }).error.name).toBe(
      'Error',
    );
    expect(sanitizeServerError('scope', { name: '1StartsWithDigit' }).error.name).toBe('Error');
    expect(sanitizeServerError('scope', 'plain string').error.name).toBe('Error');
    expect(sanitizeServerError('scope', null).error.name).toBe('Error');
  });

  it('drops codes that fail the safe pattern', () => {
    expect(sanitizeServerError('scope', { code: 'bad code' }).code).toBeUndefined();
    expect(sanitizeServerError('scope', { code: 'x'.repeat(65) }).code).toBeUndefined();
    expect(sanitizeServerError('scope', { code: 23505 }).code).toBeUndefined();
    expect(sanitizeServerError('scope', { code: 'PGRST116' }).error.message).toBe(
      'scope [PGRST116]',
    );
  });
});

describe('reportServerError', () => {
  beforeEach(() => {
    captureException.mockReset();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://example.ingest.sentry.io/1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('redacts PII and forwards only a fresh Error plus primitive extra', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    reportServerError('POST /api/test', PII_ERROR, { status: 500, characterId: 'char-1' });

    expect(consoleError).toHaveBeenCalledTimes(1);
    await expectCapturedOnce();

    const [captured, context] = captureException.mock.calls[0] as [
      Error,
      { tags: { scope: string }; extra: Record<string, unknown> },
    ];
    expect(captured).toBeInstanceOf(Error);
    expect(captured).not.toBe(PII_ERROR);
    expect(captured.name).toBe('PostgrestError');
    expect(captured.message).toBe('POST /api/test [23505]');
    expect(context.tags.scope).toBe('POST /api/test');
    expect(context.extra).toEqual({
      status: 500,
      characterId: 'char-1',
      errorCode: '23505',
    });
    for (const value of Object.values(context.extra)) {
      expect(value === null || ['string', 'number', 'boolean'].includes(typeof value)).toBe(true);
    }

    const dumped = `${serializedCapture()} ${consoleError.mock.calls
      .flat()
      .map(serializeUnknown)
      .join(' ')}`;
    expect(dumped).not.toContain('alice@example.com');
    expect(dumped).not.toContain('secret hint');
    expect(dumped).not.toContain('duplicate key');
    expect(dumped).not.toContain('fake stack');
    expect(dumped).not.toContain('details');
    expect(dumped).not.toContain('hint');
  });

  it('logs to console exactly once and captures once', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    reportServerError('GET /api/encounters', new Error('boom'), { status: 500 });
    expect(consoleError).toHaveBeenCalledTimes(1);
    await expectCapturedOnce();
  });
});
