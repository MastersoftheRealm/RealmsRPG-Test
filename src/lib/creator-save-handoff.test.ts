import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigateThenResetCreator } from './creator-save-handoff';

describe('creator-save-handoff', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('navigates before resetCreator runs', () => {
    const order: string[] = [];
    navigateThenResetCreator(
      () => {
        order.push('nav');
      },
      () => {
        order.push('reset');
      },
    );
    expect(order).toEqual(['nav']);
    vi.runAllTimers();
    expect(order).toEqual(['nav', 'reset']);
  });
});
