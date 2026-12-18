/** @vitest-environment happy-dom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LoginPromptModal } from './login-prompt-modal';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe('LoginPromptModal load copy (86e3jwurr)', () => {
  it('guest load prompt says load a power from your library', () => {
    render(
      <LoginPromptModal
        isOpen
        onClose={() => {}}
        returnPath="/power-creator"
        reason="load"
        contentType="power"
      />,
    );

    expect(screen.getByText(/load a power from your library/i)).toBeTruthy();
  });
});
