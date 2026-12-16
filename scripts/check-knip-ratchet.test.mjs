import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  countKnipUnusedFromReport,
  diffKnipRatchet,
  formatKnipRatchetFailure,
  runKnipRatchetCheck,
} from './check-knip-ratchet.mjs';

describe('countKnipUnusedFromReport', () => {
  it('sums exports and types arrays on issue entries', () => {
    const measured = countKnipUnusedFromReport({
      issues: {
        0: { exports: [{ name: 'a' }, { name: 'b' }], types: [{ name: 'T' }] },
        1: { exports: [], types: [] },
      },
    });
    expect(measured).toEqual({ unusedExports: 2, unusedTypes: 1 });
  });
});

describe('diffKnipRatchet', () => {
  it('fails when counts rise', () => {
    const errors = diffKnipRatchet(
      { unusedExports: 2, unusedTypes: 1 },
      { unusedExports: 1, unusedTypes: 0 },
    );
    expect(errors).toHaveLength(2);
  });

  it('passes when counts are unchanged', () => {
    expect(
      diffKnipRatchet({ unusedExports: 0, unusedTypes: 0 }, { unusedExports: 0, unusedTypes: 0 }),
    ).toHaveLength(0);
  });

  it('passes when counts drop (baseline may be lowered separately)', () => {
    expect(
      diffKnipRatchet({ unusedExports: 0, unusedTypes: 0 }, { unusedExports: 5, unusedTypes: 3 }),
    ).toHaveLength(0);
  });
});

describe('runKnipRatchetCheck', () => {
  it('fails when ratchet snapshot file is missing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-ratchet-'));
    const baselinePath = path.join(dir, 'missing-baseline.json');
    const result = runKnipRatchetCheck({
      baselinePath,
      update: false,
      root: dir,
      measure: () => ({ unusedExports: 0, unusedTypes: 0 }),
    });
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toMatch(/Missing knip ratchet baseline/);
  });

  it('fails on an integer rise and passes when counts match baseline', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-ratchet-'));
    const baselinePath = path.join(dir, 'baseline.json');
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({ unusedExports: 1, unusedTypes: 0, production: [] }),
    );

    const regressed = runKnipRatchetCheck({
      baselinePath,
      update: false,
      root: dir,
      measure: () => ({ unusedExports: 2, unusedTypes: 0, production: [] }),
    });
    expect(regressed.ok).toBe(false);
    expect(regressed.errors.join('\n')).toMatch(/unusedExports 2 > baseline 1/);
    expect(formatKnipRatchetFailure(regressed.errors)).toMatch(/tasks:knip-ratchet:update/);
    expect(formatKnipRatchetFailure(regressed.errors)).toMatch(/src\/test-helpers\//);
    expect(formatKnipRatchetFailure(regressed.errors)).toMatch(/scripts\/README\.md/);

    const ok = runKnipRatchetCheck({
      baselinePath,
      update: false,
      root: dir,
      measure: () => ({ unusedExports: 1, unusedTypes: 0, production: [] }),
    });
    expect(ok.ok).toBe(true);

    const improved = runKnipRatchetCheck({
      baselinePath,
      update: false,
      root: dir,
      measure: () => ({ unusedExports: 0, unusedTypes: 0, production: [] }),
    });
    expect(improved.ok).toBe(true);
    expect(improved.belowBaseline).toBe(true);
  });

  it('fails when the baseline is missing the production key', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-ratchet-'));
    const baselinePath = path.join(dir, 'baseline.json');
    fs.writeFileSync(baselinePath, JSON.stringify({ unusedExports: 0, unusedTypes: 0 }));
    const result = runKnipRatchetCheck({
      baselinePath,
      update: false,
      root: dir,
      measure: () => ({ unusedExports: 0, unusedTypes: 0, production: [] }),
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/missing the production key/);
  });

  it('fails when a symbol is added and names file, name, and kind', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-ratchet-'));
    const baselinePath = path.join(dir, 'baseline.json');
    const production = [{ file: 'src/keep.ts', name: 'Keep', kind: 'export' }];
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({ unusedExports: 0, unusedTypes: 0, production }),
    );
    const result = runKnipRatchetCheck({
      baselinePath,
      update: false,
      root: dir,
      measure: () => ({
        unusedExports: 0,
        unusedTypes: 0,
        production: [
          ...production,
          { file: 'src/lib/codex/feat-list.ts', name: 'ZZ', kind: 'export' },
        ],
      }),
    });
    expect(result.ok).toBe(false);
    const text = result.errors.join('\n');
    expect(text).toMatch(/src\/lib\/codex\/feat-list\.ts/);
    expect(text).toMatch(/name ZZ/);
    expect(text).toMatch(/kind export/);
  });

  it('fails when a baselined symbol is removed', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-ratchet-'));
    const baselinePath = path.join(dir, 'baseline.json');
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({
        unusedExports: 0,
        unusedTypes: 0,
        production: [{ file: 'src/keep.ts', name: 'Gone', kind: 'export' }],
      }),
    );
    const result = runKnipRatchetCheck({
      baselinePath,
      update: false,
      root: dir,
      measure: () => ({ unusedExports: 0, unusedTypes: 0, production: [] }),
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/name Gone/);
    expect(result.errors.join('\n')).toMatch(/kind export/);
  });

  it('fails when an unused file is added', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-ratchet-'));
    const baselinePath = path.join(dir, 'baseline.json');
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({ unusedExports: 0, unusedTypes: 0, production: [] }),
    );
    const result = runKnipRatchetCheck({
      baselinePath,
      update: false,
      root: dir,
      measure: () => ({
        unusedExports: 0,
        unusedTypes: 0,
        production: [{ file: 'src/lib/new-unused.ts', kind: 'file' }],
      }),
    });
    expect(result.ok).toBe(false);
    const text = result.errors.join('\n');
    expect(text).toMatch(/src\/lib\/new-unused\.ts/);
    expect(text).toMatch(/kind file/);
  });

  it('fails when a baselined file is no longer reported', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-ratchet-'));
    const baselinePath = path.join(dir, 'baseline.json');
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({
        unusedExports: 0,
        unusedTypes: 0,
        production: [{ file: 'src/lib/codex/fake-supabase.ts', kind: 'file' }],
      }),
    );
    const result = runKnipRatchetCheck({
      baselinePath,
      update: false,
      root: dir,
      measure: () => ({ unusedExports: 0, unusedTypes: 0, production: [] }),
    });
    expect(result.ok).toBe(false);
    const text = result.errors.join('\n');
    expect(text).toMatch(/src\/lib\/codex\/fake-supabase\.ts/);
    expect(text).toMatch(/kind file/);
  });

  it('passes on an exact production set regardless of input order', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-ratchet-'));
    const baselinePath = path.join(dir, 'baseline.json');
    const production = [
      { file: 'src/a.ts', name: 'A', kind: 'export' },
      { file: 'src/b.ts', kind: 'file' },
    ];
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({ unusedExports: 0, unusedTypes: 0, production }),
    );
    const result = runKnipRatchetCheck({
      baselinePath,
      update: false,
      root: dir,
      measure: () => ({
        unusedExports: 0,
        unusedTypes: 0,
        production: [production[1], production[0]],
      }),
    });
    expect(result.ok).toBe(true);
  });

  it('writes shuffled production rows in file, kind, name code-unit order', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-ratchet-'));
    const baselinePath = path.join(dir, 'baseline.json');
    const shuffled = [
      { file: 'b.ts', name: 'A', kind: 'export' },
      { file: 'a.ts', name: 'a', kind: 'export' },
      { file: 'a.ts', kind: 'file' },
      { file: 'a.ts', name: 'A', kind: 'export' },
      { file: 'a.ts', name: 'Z', kind: 'type' },
    ];
    const result = runKnipRatchetCheck({
      baselinePath,
      update: true,
      root: dir,
      measure: () => ({ unusedExports: 0, unusedTypes: 0, production: shuffled }),
    });
    expect(result.ok).toBe(true);
    const written = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    expect(written.production).toEqual([
      { file: 'a.ts', name: 'A', kind: 'export' },
      { file: 'a.ts', name: 'a', kind: 'export' },
      { file: 'a.ts', kind: 'file' },
      { file: 'a.ts', name: 'Z', kind: 'type' },
      { file: 'b.ts', name: 'A', kind: 'export' },
    ]);
  });
});
