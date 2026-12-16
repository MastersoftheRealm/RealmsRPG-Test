import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADMIN_FEAT_MODAL_SELECT_CLASS } from './admin-feat-edit-modal-fields';

const fields = readFileSync(
  path.join(import.meta.dirname, 'admin-feat-edit-modal-fields.tsx'),
  'utf8',
);
const modal = readFileSync(path.join(import.meta.dirname, 'admin-feat-edit-modal.tsx'), 'utf8');

describe('Admin feat edit modal selects (86e3jzu5u)', () => {
  it('uses Input-matching surface chrome instead of bg-background', () => {
    expect(ADMIN_FEAT_MODAL_SELECT_CLASS).toContain('bg-surface');
    expect(ADMIN_FEAT_MODAL_SELECT_CLASS).not.toContain('bg-background');
    expect(fields).not.toMatch(/select[\s\S]*bg-background/);
    expect(modal).toContain('ADMIN_FEAT_MODAL_SELECT_CLASS');
  });
});

describe('Admin codex area review source locks (1dfe8wf5dax PR-B)', () => {
  it('feat modal fields reject NaN parseInt and parts/properties traits edits', () => {
    const parts = readFileSync(path.join(import.meta.dirname, 'AdminPartsTab.tsx'), 'utf8');
    const properties = readFileSync(
      path.join(import.meta.dirname, 'AdminPropertiesTab.tsx'),
      'utf8',
    );
    const traits = readFileSync(path.join(import.meta.dirname, 'AdminTraitsTab.tsx'), 'utf8');
    const equipment = readFileSync(
      path.join(import.meta.dirname, 'admin-equipment-edit-modal.tsx'),
      'utf8',
    );

    expect(fields).not.toContain('parseInt(e.target.value, 10) ?? undefined');
    expect(fields).toContain('Number.isNaN(parseInt(e.target.value, 10))');
    expect(parts).toContain("{ key: 'Type', label: 'TYPE' }");
    expect(parts).not.toContain("label: 'CATEGORY'");
    expect(properties).toContain('return { value: t, label };');
    expect(traits).not.toContain('@/hooks/use-modal-list-state');
    expect(equipment).not.toContain('parseFloat(e.target.value) || 0');
  });
});
