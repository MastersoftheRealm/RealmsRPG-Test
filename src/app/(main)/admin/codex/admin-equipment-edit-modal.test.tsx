/** @vitest-environment happy-dom */

import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  AdminEquipmentEditModal,
  EMPTY_EQUIPMENT_FORM,
  type EquipmentFormState,
} from './admin-equipment-edit-modal';

vi.mock('@/components/patterns', () => ({
  RealmsImageField: () => <div data-testid="image-field" />,
}));

vi.mock('./admin-codex-unsaved-leave-guard', () => ({
  useCodexEditorDraftDirty: () => false,
  useCodexEditorLeaveGuard: (onClose: () => void) => ({
    requestClose: onClose,
    prompt: null,
  }),
}));

vi.mock('./admin-codex-source-field', () => ({
  AdminCodexSourceField: () => null,
}));

vi.mock('./admin-codex-copy-source-banner', () => ({
  AdminCodexCopySourceBanner: () => null,
}));

vi.mock('./admin-codex-edit-modal-footer', () => ({
  AdminCodexEditModalFooter: () => null,
}));

function EquipmentModalHarness({ initial }: { initial: EquipmentFormState }) {
  const [form, setForm] = useState(initial);
  return (
    <>
      <AdminEquipmentEditModal
        isOpen
        onClose={() => {}}
        title="Edit equipment"
        copySourceName={null}
        editingId="eq-1"
        form={form}
        setForm={setForm}
        categoryIsNew={false}
        setCategoryIsNew={() => {}}
        categories={[]}
        saving={false}
        onSave={() => {}}
      />
      <span data-testid="saved-currency">{String(form.currency ?? 0)}</span>
    </>
  );
}

describe('AdminEquipmentEditModal currency input (1dfe8wf5dax)', () => {
  it('shows empty string when currency is cleared, not 0', async () => {
    const user = userEvent.setup();
    render(
      <EquipmentModalHarness
        initial={{
          ...EMPTY_EQUIPMENT_FORM,
          name: 'Test blade',
          currency: 4,
        }}
      />,
    );

    const currencyInput = screen.getAllByRole('spinbutton')[0] as HTMLInputElement;
    expect(currencyInput.value).toBe('4');

    await user.clear(currencyInput);

    expect(currencyInput.value).toBe('');
    expect(screen.getByTestId('saved-currency').textContent).toBe('0');
  });

  it('shows 0 when stored currency is zero', () => {
    render(
      <EquipmentModalHarness
        initial={{
          ...EMPTY_EQUIPMENT_FORM,
          name: 'Test blade',
          currency: 0,
        }}
      />,
    );
    const currencyInput = screen.getAllByRole('spinbutton')[0] as HTMLInputElement;
    expect(currencyInput.value).toBe('0');
  });
});
