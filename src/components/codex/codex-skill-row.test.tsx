/** @vitest-environment happy-dom */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CodexSkillRow } from './codex-skill-row';

describe('CodexSkillRow', () => {
  it('indents a parent-0 skill and says Sub-skill of: Any', () => {
    render(
      <CodexSkillRow
        skill={{
          id: '19',
          name: 'Harvest',
          description: 'Gather resources.',
          base_skill_id: 0,
          ability: 'wisdom',
        }}
        skillIdToName={new Map()}
        variant="codex"
      />,
    );
    expect(screen.getByText('↳ Harvest')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /↳ Harvest/i }));
    expect(screen.getByText(/Sub-skill of: Any/)).toBeTruthy();
  });
});
