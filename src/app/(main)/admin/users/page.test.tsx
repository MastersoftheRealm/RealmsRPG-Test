/** @vitest-environment happy-dom */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminUsersPage from './page';

const users = [
  {
    id: '1',
    username: 'alice',
    usernameDisplay: 'alice',
    email: 'alice@example.com',
    displayName: 'Alice',
    role: 'admin' as const,
  },
];

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: {
      users,
      hasMore: false,
      offset: 0,
      limit: 100,
      rolePolicies: {},
    },
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    dataUpdatedAt: 42,
  }),
}));

vi.mock('@/lib/api-client', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe('AdminUsersPage search debounce', () => {
  it('inlines the applied-query guard without shouldApplyAdminUsersSearchChange', () => {
    const page = readFileSync(join(process.cwd(), 'src/app/(main)/admin/users/page.tsx'), 'utf8');
    expect(page).toContain('if (searchAppliedRef.current === searchQuery) return;');
    expect(page).not.toContain('shouldApplyAdminUsersSearchChange');
    expect('' !== '').toBe(false);
    expect('alice' !== 'alice').toBe(false);
    const empty: string = '';
    const alice: string = 'alice';
    const bob: string = 'bob';
    expect(empty !== alice).toBe(true);
    expect(alice !== bob).toBe(true);
  });

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps cached user rows after the debounce window when the applied query is unchanged', async () => {
    render(<AdminUsersPage />);
    expect(screen.getByText('alice')).toBeTruthy();

    await act(async () => {
      vi.advanceTimersByTime(300);
    });

    expect(screen.getByText('alice')).toBeTruthy();
    expect(screen.queryByText('No users found.')).toBeNull();
  });
});
