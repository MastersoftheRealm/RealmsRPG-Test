import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHARACTER_SAVE_FAILED_MESSAGE,
  characterRelationalValidationResponse,
  parseCharacterRelationalValidationError,
} from './character-relational-save-errors';

const { captureException } = vi.hoisted(() => ({
  captureException: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
  captureException,
}));

describe('parseCharacterRelationalValidationError', () => {
  it('maps a top-level unmapped document key on SQLSTATE 22023', () => {
    const parsed = parseCharacterRelationalValidationError({
      code: '22023',
      message: 'Unmapped character key: ancestryTraits',
    });
    expect(parsed).toEqual({
      error: CHARACTER_SAVE_FAILED_MESSAGE,
      details: ['Rejected field: ancestryTraits.'],
    });
  });

  it('maps nested collection entry keys with dots in the echoed path', () => {
    const parsed = parseCharacterRelationalValidationError({
      code: '22023',
      message: 'Unmapped character powers entry key cost',
    });
    expect(parsed?.details[0]).toBe('Rejected field: powers.cost.');
  });

  it('maps inventory property failures', () => {
    const parsed = parseCharacterRelationalValidationError({
      code: '22023',
      message: 'Non-empty inventory properties need a typed destination',
    });
    expect(parsed?.details[0]).toBe('Rejected field: equipment.properties.');
  });

  it('maps ownership violations on SQLSTATE 23514', () => {
    const parsed = parseCharacterRelationalValidationError({
      code: '23514',
      message: 'Power belongs to another user',
    });
    expect(parsed?.error).toBe(CHARACTER_SAVE_FAILED_MESSAGE);
    expect(parsed?.details[0]).toMatch(/another user/i);
  });

  it('caps very long echoed field paths', () => {
    const longKey = 'x'.repeat(200);
    const parsed = parseCharacterRelationalValidationError({
      code: '22023',
      message: `Unmapped character key: ${longKey}`,
    });
    const detail = parsed?.details[0] ?? '';
    expect(detail.length).toBeLessThan(180);
    expect(detail.endsWith('….')).toBe(true);
  });

  it('falls back without echoing raw Postgres text for unknown 22023', () => {
    expect(
      parseCharacterRelationalValidationError({
        code: '22023',
        message: 'Owner id is required',
      }),
    ).toEqual({
      error: CHARACTER_SAVE_FAILED_MESSAGE,
      details: ['Character data failed relational validation.'],
    });
  });

  it('maps patch shape validation on SQLSTATE 22023', () => {
    expect(
      parseCharacterRelationalValidationError({
        code: '22023',
        message: 'Character patch must be an object',
      })?.details[0],
    ).toBe('Rejected field: patch.');
  });

  it('ignores non-validation SQL codes', () => {
    expect(
      parseCharacterRelationalValidationError({
        code: '42501',
        message: 'Authentication required',
      }),
    ).toBeNull();
  });
});

describe('characterRelationalValidationResponse', () => {
  beforeEach(() => {
    captureException.mockReset();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://example.ingest.sentry.io/1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns 400 for save validation without reporting to Sentry', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = characterRelationalValidationResponse('POST /api/characters', {
      code: '22023',
      message: 'Unmapped character key: ancestryTraits',
    });

    expect(response?.status).toBe(400);
    expect(consoleError).toHaveBeenCalled();
    await Promise.resolve();
    await Promise.resolve();
    expect(captureException).not.toHaveBeenCalled();
  });
});
