import { describe, expect, it } from 'vitest';

import { findNonLinuxSnapshots } from './check-visual-baselines-linux-only.mjs';

describe('findNonLinuxSnapshots', () => {
  it('accepts chromium Linux snapshot basenames', () => {
    const paths = [
      'tests/visual/screenshots.pw.ts-snapshots/styleguide-desktop-dark-chromium-linux.png',
      'tests/visual/auth-screenshots.pw.ts-snapshots/sheet-chromium-linux.png',
    ];
    expect(findNonLinuxSnapshots(paths)).toEqual([]);
  });

  it('rejects win32 and darwin snapshot basenames', () => {
    const paths = [
      'tests/visual/screenshots.pw.ts-snapshots/home-mobile-light-chromium-linux.png',
      'tests/visual/screenshots.pw.ts-snapshots/home-mobile-light-chromium-win32.png',
      'tests/visual/auth-screenshots.pw.ts-snapshots/sheet-chromium-darwin.png',
    ];
    expect(findNonLinuxSnapshots(paths)).toEqual([
      'tests/visual/auth-screenshots.pw.ts-snapshots/sheet-chromium-darwin.png',
      'tests/visual/screenshots.pw.ts-snapshots/home-mobile-light-chromium-win32.png',
    ]);
  });
});
