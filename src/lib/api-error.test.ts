import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { captureException } = vi.hoisted(() => ({
  captureException: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
  captureException,
}));

import { apiErrorResponse, logApiError } from './api-error';

const SAMPLE_ERR = {
  name: 'PostgrestError',
  code: '23505',
  message: 'duplicate key value violates unique constraint',
  details: 'Key (email)=(alice@example.com) already exists.',
};

async function expectNoCapture(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  expect(captureException).not.toHaveBeenCalled();
}

describe('apiErrorResponse and logApiError', () => {
  beforeEach(() => {
    captureException.mockReset();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://example.ingest.sentry.io/1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('reports a handled 500 once to console and Sentry', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = apiErrorResponse('err', 500, 'POST /api/test', SAMPLE_ERR);

    expect(response.status).toBe(500);
    expect(consoleError).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(captureException).toHaveBeenCalledTimes(1);
    });
    const captured = captureException.mock.calls[0]?.[0] as Error;
    expect(captured.message).toBe('POST /api/test [23505]');
    const capturedDump = `${captured.name} ${captured.message} ${captured.stack ?? ''} ${JSON.stringify(captureException.mock.calls[0]?.[1])}`;
    expect(capturedDump).not.toContain('alice@example.com');
  });

  it('does not log or report a 2-arg 500', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = apiErrorResponse('err', 500);
    expect(response.status).toBe(500);
    expect(consoleError).not.toHaveBeenCalled();
    await expectNoCapture();
  });

  it('keeps 400 responses and logApiError console-only', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const bad = apiErrorResponse('bad', 400, 'POST /api/test', SAMPLE_ERR);
    expect(bad.status).toBe(400);
    expect(consoleError).toHaveBeenCalledTimes(1);

    logApiError('ctx', SAMPLE_ERR);
    expect(consoleError).toHaveBeenCalledTimes(2);
    await expectNoCapture();
  });
});
