/** @vitest-environment happy-dom */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GuidedCreatorPageShell } from '@/components/guided-creator/guided-creator-page-shell';
import { CHARACTER_SHEET_MOBILE_DOCK_SCOPE_CLASSNAME } from '@/components/character-sheet';
import { CreatorLayout } from './CreatorLayout';
import { CreatorPageShell } from './CreatorPageShell';
import { CreatorSummaryPanel } from './creator-summary-panel';

vi.mock('@/hooks/use-creator-unsaved-guard', () => ({
  useCreatorLeaveBlocker: () => ({
    request: null,
    confirm: () => undefined,
    dismiss: () => undefined,
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/characters/new/guided',
}));

describe('Creator mobile dock scope', () => {
  it('mounts the dock from CreatorPageShell on standalone creators', () => {
    render(
      <CreatorPageShell
        icon={<span>icon</span>}
        title="Power Creator"
        description="Build a power"
        user={null}
        auth={{ returnPath: '/power-creator' }}
        saveTarget="private"
        onSaveTargetChange={() => undefined}
        saving={false}
        onSave={() => undefined}
        onReset={() => undefined}
        onLoad={() => undefined}
        publish={{
          isOpen: false,
          onClose: () => undefined,
          onConfirm: () => undefined,
          title: 'Publish',
          description: 'Publish this power',
        }}
        sidebar={
          <CreatorSummaryPanel
            title="Power Summary"
            costStats={[
              { label: 'Energy Cost', value: 4, color: 'energy' },
              { label: 'Training Points', value: 2, color: 'tp' },
            ]}
          />
        }
      >
        <p>Editor</p>
      </CreatorPageShell>,
    );

    expect(document.querySelector('[data-creator-mobile-dock]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Summary' })).toBeTruthy();
    expect(screen.getAllByText('Energy Cost').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Training Points').length).toBeGreaterThan(0);
  });

  it('does not mount the dock on CreatorLayout-only pages such as crafting', () => {
    render(
      <CreatorLayout
        icon={<span>icon</span>}
        title="Crafted Blade"
        description="Session"
        actions={<span>Back to Crafting</span>}
        sidebar={<p>Crafting summary</p>}
      >
        <p>Crafting editor</p>
      </CreatorLayout>,
    );

    expect(document.querySelector('[data-creator-mobile-dock]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Summary' })).toBeNull();
    expect(screen.getByText('Back to Crafting')).toBeTruthy();
  });

  it('does not mount the dock on the guided character creator shell', () => {
    render(
      <GuidedCreatorPageShell>
        <p>Guided editor</p>
      </GuidedCreatorPageShell>,
    );

    expect(document.querySelector('[data-creator-mobile-dock]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Summary' })).toBeNull();
  });

  it('does not mount the dock on the character sheet dock scope', () => {
    render(
      <div className={CHARACTER_SHEET_MOBILE_DOCK_SCOPE_CLASSNAME} data-character-sheet-page>
        <p>Character sheet</p>
      </div>,
    );

    expect(document.querySelector('[data-creator-mobile-dock]')).toBeNull();
  });
});
