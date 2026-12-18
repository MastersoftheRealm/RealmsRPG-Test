/** @vitest-environment happy-dom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  CLOUD_SYNC_SERVER_UNREACHABLE_BODY,
  CLOUD_SYNC_SERVER_UNREACHABLE_TITLE,
  CloudSyncOfflineBanner,
} from './cloud-sync-offline-banner';

describe('CloudSyncOfflineBanner (86e3jwurv)', () => {
  it('shows server-unreachable copy when sync is blocked', () => {
    render(<CloudSyncOfflineBanner enabled syncBlocked />);
    expect(screen.getByText(CLOUD_SYNC_SERVER_UNREACHABLE_TITLE)).toBeTruthy();
    expect(screen.getByText(CLOUD_SYNC_SERVER_UNREACHABLE_BODY)).toBeTruthy();
  });
});
