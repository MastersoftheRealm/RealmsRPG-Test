// @vitest-environment happy-dom

import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RollEntry } from './roll-context';
import { RollLog, RollEntryCard } from './roll-log';
import { RollProvider } from './roll-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('next/image', () => ({
  default: (props: { alt?: string }) => <span data-testid="next-image">{props.alt ?? ''}</span>,
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/characters/c1',
}));

vi.mock('@/hooks/use-campaign-rolls', () => ({
  useCampaignRolls: () => ({
    rolls: [],
    refetch: vi.fn(),
    dataUpdatedAt: 0,
    loading: false,
    isError: false,
    error: null,
  }),
}));

vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/ui')>();
  return {
    ...actual,
    useToast: () => ({ showToast: vi.fn() }),
  };
});

function renderRollLog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RollProvider canRoll>
        <RollLog />
      </RollProvider>
    </QueryClientProvider>,
  );
}

describe('roll log narrow layout (86e3jwawd)', () => {
  it('keeps dock header and entry rows min-w-0 for narrow widths', () => {
    renderRollLog();
    fireEvent.click(screen.getByRole('button', { name: 'Open roll log' }));

    const panel = document.querySelector('.roll-log-panel');
    expect(panel?.className).toContain('min-w-0');
    expect(panel?.className).toContain('w-[min(22.5rem,calc(100svw-2*var(--dock-gap)))]');

    const header = panel?.querySelector('.bg-primary-button');
    expect(header?.className).toContain('min-w-0');
    expect(header?.className).toContain('flex-wrap');
  });

  it('renders roll entry header and dice row with narrow-friendly flex classes', () => {
    const roll: RollEntry = {
      id: 'entry-1',
      type: 'damage',
      title: 'Long sword strike against the armored foe',
      outcomeKind: 'damage-sum',
      dice: [{ type: 'd8', value: 5, isMax: false, isMin: false }],
      modifier: 2,
      total: 7,
      isCrit: false,
      isCritFail: false,
      timestamp: new Date('2026-01-01T12:00:00Z'),
    };

    const { container } = render(<RollEntryCard roll={roll} characterName="Ada" />);
    const headerRow = container.querySelector(
      '[class*="mb-2"][class*="min-w-0"][class*="flex-col"]',
    );
    expect(headerRow?.className).toContain('sm:flex-row');
    const diceRow = container.querySelector(
      '[class*="min-w-0"][class*="flex-wrap"][class*="gap-1.5"]',
    );
    expect(diceRow).toBeTruthy();
  });

  it('does not show a dice row when the roll has no dice (86e3jwaw8 / 86e3jwaw5)', () => {
    const roll: RollEntry = {
      id: 'unarmed',
      type: 'damage',
      title: 'Unarmed Prowess damage',
      outcomeKind: 'damage-sum',
      dice: [],
      modifier: 0,
      total: 0,
      isCrit: false,
      isCritFail: false,
      timestamp: new Date('2026-01-01T12:00:00Z'),
    };

    const { container } = render(<RollEntryCard roll={roll} />);
    expect(container.textContent).toContain('=');
    expect(container.textContent).toContain('0');
    expect(screen.queryByText(/^\d+d\d+$/)).toBeNull();
    expect(container.querySelectorAll('[data-testid="next-image"]')).toHaveLength(0);
  });
});

describe('roll log builder keyboard (86e3jw5qb)', () => {
  it('removes a die from the builder on Delete or Backspace', () => {
    renderRollLog();
    fireEvent.click(screen.getByRole('button', { name: 'Open roll log' }));

    const d4Button = screen.getByTitle(/Left-click: add d4/);
    fireEvent.click(d4Button);
    expect(within(d4Button).getByText('1')).toBeTruthy();

    d4Button.focus();
    fireEvent.keyDown(d4Button, { key: 'Backspace' });
    expect(within(d4Button).queryByText('1')).toBeNull();

    fireEvent.click(d4Button);
    expect(within(d4Button).getByText('1')).toBeTruthy();
    fireEvent.keyDown(d4Button, { key: 'Delete' });
    expect(within(d4Button).queryByText('1')).toBeNull();
  });
});
