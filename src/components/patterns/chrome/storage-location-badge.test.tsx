/** @vitest-environment happy-dom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StorageLocationBadge } from './storage-location-badge';

describe('StorageLocationBadge (1dfe8wf68eq)', () => {
  it('shows Saved locally for device persistence', () => {
    render(<StorageLocationBadge location="device" />);
    expect(screen.getByText('Saved locally')).toBeTruthy();
  });

  it('shows Saved to cloud for account persistence', () => {
    render(<StorageLocationBadge location="account" />);
    expect(screen.getByText('Saved to cloud')).toBeTruthy();
  });
});
