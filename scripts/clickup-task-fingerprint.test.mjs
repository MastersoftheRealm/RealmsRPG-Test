import { describe, expect, it } from 'vitest';
import {
  buildClickUpFingerprintRecord,
  sha256HexFromFingerprintInput,
  stableJsonStringify,
} from './clickup-task-fingerprint.mjs';

const base = {
  name: 'Fix widget',
  markdown_description: '## Plan\n\nDo the thing.',
  assignees: [95261690, 123],
  custom_fields: [
    ['abc-2', 'high'],
    ['abc-1', null],
  ],
};

/** Pinned canonical fingerprint — change only when canonicalization intentionally changes. */
const PINNED_BASE_SHA256 =
  '519a78163d7625bb3d2c86c85daf50b1d73acb113e87db1624d63fc1eb6b8b54';

describe('clickup-task-fingerprint', () => {
  it('matches the pinned canonical fingerprint fixture', () => {
    expect(sha256HexFromFingerprintInput(base)).toBe(PINNED_BASE_SHA256);
  });

  it('is stable for the same logical input', () => {
    const a = sha256HexFromFingerprintInput(base);
    const b = sha256HexFromFingerprintInput({ ...base });
    expect(a).toBe(b);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
  });

  it('ignores object key order, assignee order, and custom-field order', () => {
    const ordered = sha256HexFromFingerprintInput(base);
    const permuted = sha256HexFromFingerprintInput({
      markdown_description: base.markdown_description,
      custom_fields: [
        ['abc-1', null],
        ['abc-2', 'high'],
      ],
      name: base.name,
      assignees: [123, 95261690],
    });
    expect(permuted).toBe(ordered);
    expect(buildClickUpFingerprintRecord({ assignees: [3, 1, 2] }).assignees).toEqual([1, 2, 3]);
  });

  it('changes when markdown_description changes by one character', () => {
    const before = sha256HexFromFingerprintInput(base);
    const after = sha256HexFromFingerprintInput({
      ...base,
      markdown_description: `${base.markdown_description}.`,
    });
    expect(after).not.toBe(before);
  });

  it('sorts object keys in canonical JSON', () => {
    const text = stableJsonStringify({ z: 1, a: 2 });
    expect(text).toBe('{"a":2,"z":1}');
  });
});
