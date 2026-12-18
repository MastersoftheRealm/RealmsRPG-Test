/** @vitest-environment happy-dom */

import type { ComponentProps } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SkillRow } from './skill-row';

function renderSkillRow(
  props: Partial<ComponentProps<typeof SkillRow>> & {
    editControlsPlacement?: 'column' | 'inline';
  } = {},
) {
  const onValueChange = props.onValueChange ?? vi.fn();
  render(
    <table>
      <tbody>
        <SkillRow
          id="athletics"
          name="Athletics"
          value={2}
          bonus={5}
          proficient
          isEditing
          onValueChange={onValueChange}
          {...props}
        />
      </tbody>
    </table>,
  );
  return { onValueChange };
}

describe('SkillRow creator stepper player-read value', () => {
  it('wraps the player-read bonus in creator column placement and keeps stored rank quiet', () => {
    const { onValueChange } = renderSkillRow({ editControlsPlacement: 'column' });

    expect(screen.getByText('+5')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getByText('2').className).toContain('text-text-muted');

    fireEvent.click(screen.getByRole('button', { name: 'Increase Athletics' }));
    expect(onValueChange).toHaveBeenCalledWith(1);
  });

  it('keeps the Character Sheet inline stepper on stored rank with a bonus caption', () => {
    renderSkillRow({ editControlsPlacement: 'inline' });

    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getByLabelText('Bonus +5')).toBeTruthy();
    expect(screen.queryByText('+5')?.className).not.toContain('text-text-muted');
  });
});
