import { describe, expect, it } from 'vitest';
import {
  PATCH_COUNT_SINCE,
  areaForPath,
  areasForFiles,
  countPatchPrsByArea,
  evaluatePatchGate,
  lastRootCauseRefactorMergedAt,
  parseLinkNextUrl,
  prHasLabel,
} from './check-patch-count-by-area.mjs';

const since = PATCH_COUNT_SINCE;

describe('areaForPath', () => {
  it('maps database and ci-tooling buckets', () => {
    expect(areaForPath('supabase/migrations/001.sql')).toBe('database');
    expect(areaForPath('sql/foo.sql')).toBe('database');
    expect(areaForPath('src/types/database.types.ts')).toBe('database');
    expect(areaForPath('.github/workflows/x.yml')).toBe('ci-tooling');
    expect(areaForPath('package.json')).toBe('ci-tooling');
    expect(areaForPath('vitest.config.ts')).toBe('ci-tooling');
  });

  it('maps character-sheet including src/components/character/**', () => {
    expect(areaForPath('src/components/character-sheet/Sheet.tsx')).toBe('character-sheet');
    expect(areaForPath('src/components/character/Portrait.tsx')).toBe('character-sheet');
    expect(areaForPath('src/lib/character/foo.ts')).toBe('character-sheet');
  });

  it('maps co-located src tests to the code area beside them', () => {
    expect(areaForPath('src/lib/game/foo.test.ts')).toBe('rules');
    expect(areaForPath('src/components/character/bar.spec.tsx')).toBe('character-sheet');
  });

  it('maps tests/** by covered domain', () => {
    expect(areaForPath('tests/visual/auth-login.spec.ts')).toBe('auth-account');
    expect(areaForPath('tests/e2e/character-save.spec.ts')).toBe('character-sheet');
    expect(areaForPath('tests/e2e/power-creator.spec.ts')).toBe('creators');
    expect(areaForPath('tests/e2e/codex-admin.spec.ts')).toBe('admin-codex');
    expect(areaForPath('tests/e2e/library-browse.spec.ts')).toBe('library');
    expect(areaForPath('tests/e2e/crafting-flow.spec.ts')).toBe('crafting');
    expect(areaForPath('tests/e2e/campaign-rolls.spec.ts')).toBe('campaigns-play');
    expect(areaForPath('tests/e2e/rules-index.spec.ts')).toBe('rules');
    expect(areaForPath('tests/helpers/ci-setup.ts')).toBe('ci-tooling');
    expect(areaForPath('tests/visual/home-shell.spec.ts')).toBe('shared-ui-site');
  });

  it('maps docs paths', () => {
    expect(areaForPath('README.md')).toBe('docs');
    expect(areaForPath('src/docs/ai/foo.md')).toBe('docs');
  });

  it('falls back to shared-ui-site', () => {
    expect(areaForPath('src/components/ui/Button.tsx')).toBe('shared-ui-site');
    expect(areaForPath('public/icon.png')).toBe('shared-ui-site');
  });
});

describe('areasForFiles docs-only vs mixed', () => {
  it('docs-only PR yields only docs', () => {
    expect([...areasForFiles(['AGENTS.md', 'src/docs/ai/x.md'])]).toEqual(['docs']);
  });

  it('mixed docs and code excludes docs from counting areas', () => {
    const areas = areasForFiles(['AGENTS.md', 'src/lib/game/x.ts']);
    expect(areas.has('docs')).toBe(false);
    expect(areas.has('rules')).toBe(true);
  });
});

describe('countPatchPrsByArea', () => {
  const t1 = '2026-12-17T12:00:00Z';
  const t2 = '2026-12-18T10:00:00Z';
  const t3 = '2026-12-19T08:00:00Z';
  const beforeWindow = '2026-12-15T12:00:00Z';

  it('increments every area a multi-area PATCH touches', () => {
    const mergedPrs = [
      {
        number: 10,
        merged_at: t1,
        labels: ['PATCH'],
        files: ['src/lib/game/a.ts', 'src/components/character/b.tsx'],
      },
    ];
    const counts = countPatchPrsByArea(mergedPrs, { since });
    expect(counts.rules?.count).toBe(1);
    expect(counts['character-sheet']?.count).toBe(1);
  });

  it('ignores PRs merged before Dec 16 and unmerged closed PRs', () => {
    const mergedPrs = [
      {
        number: 1,
        merged_at: beforeWindow,
        labels: ['PATCH'],
        files: ['src/lib/game/old.ts'],
      },
      {
        number: 2,
        merged_at: null,
        labels: ['PATCH'],
        files: ['src/lib/game/closed.ts'],
      },
      {
        number: 3,
        merged_at: t1,
        labels: ['PATCH'],
        files: ['src/lib/game/new.ts'],
      },
    ];
    const counts = countPatchPrsByArea(mergedPrs, { since });
    expect(counts.rules?.count).toBe(1);
    expect(counts.rules?.prNumbers).toEqual([3]);
  });

  it('does not reset on merged REAL FIX; resets on root-cause-refactor for touched areas only', () => {
    const mergedPrs = [
      {
        number: 1,
        merged_at: t1,
        labels: ['PATCH'],
        files: ['src/lib/game/p1.ts'],
      },
      {
        number: 2,
        merged_at: t2,
        labels: ['PATCH'],
        files: ['src/lib/game/p2.ts'],
      },
      {
        number: 3,
        merged_at: '2026-12-18T11:00:00Z',
        labels: ['REAL FIX'],
        files: ['src/lib/game/fix.ts'],
      },
      {
        number: 4,
        merged_at: '2026-12-18T12:00:00Z',
        labels: ['root-cause-refactor'],
        files: ['src/components/character/refactor.ts'],
      },
      {
        number: 5,
        merged_at: t3,
        labels: ['PATCH'],
        files: ['src/lib/game/p3.ts'],
      },
      {
        number: 6,
        merged_at: t3,
        labels: ['PATCH'],
        files: ['src/components/character/patch.ts'],
      },
    ];
    const counts = countPatchPrsByArea(mergedPrs, { since });
    expect(counts.rules?.count).toBe(3);
    expect(counts['character-sheet']?.count).toBe(1);
    expect(lastRootCauseRefactorMergedAt(mergedPrs, 'character-sheet', since)).toBe(
      '2026-12-18T12:00:00Z',
    );
    expect(lastRootCauseRefactorMergedAt(mergedPrs, 'rules', since)).toBe(null);
  });

  it('skips docs-only PATCH PRs', () => {
    const mergedPrs = [
      {
        number: 9,
        merged_at: t1,
        labels: ['PATCH'],
        files: ['README.md'],
      },
    ];
    const counts = countPatchPrsByArea(mergedPrs, { since });
    expect(Object.keys(counts)).toHaveLength(0);
  });
});

describe('evaluatePatchGate', () => {
  const t1 = '2026-12-17T12:00:00Z';
  const t2 = '2026-12-18T10:00:00Z';
  const t3 = '2026-12-19T08:00:00Z';

  function threePatchesInRules() {
    return [
      { number: 1, merged_at: t1, labels: ['PATCH'], files: ['src/lib/game/a.ts'] },
      { number: 2, merged_at: t2, labels: ['PATCH'], files: ['src/lib/game/b.ts'] },
      { number: 3, merged_at: t3, labels: ['PATCH'], files: ['src/lib/game/c.ts'] },
    ];
  }

  it('with 2 merged PATCH: REAL FIX and unlabeled pass; PATCH fails', () => {
    const mergedPrs = threePatchesInRules().slice(0, 2);
    const files = ['src/lib/game/next.ts'];

    expect(
      evaluatePatchGate({ currentPr: { labels: ['REAL FIX'], files }, mergedPrs, since }).ok,
    ).toBe(true);
    expect(evaluatePatchGate({ currentPr: { labels: [], files }, mergedPrs, since }).ok).toBe(true);
    expect(
      evaluatePatchGate({ currentPr: { labels: ['PATCH'], files }, mergedPrs, since }).ok,
    ).toBe(false);
  });

  it('with 3 merged PATCH: PATCH and unlabeled fail; REAL FIX and root-cause-refactor pass', () => {
    const mergedPrs = threePatchesInRules();
    const files = ['src/lib/game/next.ts'];

    expect(
      evaluatePatchGate({ currentPr: { labels: ['PATCH'], files }, mergedPrs, since }).ok,
    ).toBe(false);
    expect(evaluatePatchGate({ currentPr: { labels: [], files }, mergedPrs, since }).ok).toBe(
      false,
    );
    expect(
      evaluatePatchGate({ currentPr: { labels: ['REAL FIX'], files }, mergedPrs, since }).ok,
    ).toBe(true);
    expect(
      evaluatePatchGate({
        currentPr: { labels: ['root-cause-refactor'], files },
        mergedPrs,
        since,
      }).ok,
    ).toBe(true);
  });

  it('failure message names area and PR numbers', () => {
    const mergedPrs = threePatchesInRules();
    const result = evaluatePatchGate({
      currentPr: { labels: ['PATCH'], files: ['src/lib/game/x.ts'] },
      mergedPrs,
      since,
    });
    expect(result.ok).toBe(false);
    expect(result.failures[0]).toMatch(/rules/i);
    expect(result.failures[0]).toMatch(/#1/);
    expect(result.failures[0]).toMatch(/ClickUp AI Dev Pipeline/);
  });

  it('docs-only current PR passes', () => {
    const result = evaluatePatchGate({
      currentPr: { labels: ['PATCH'], files: ['README.md'] },
      mergedPrs: threePatchesInRules(),
      since,
    });
    expect(result.ok).toBe(true);
  });

  it('PATCH plus REAL FIX or root-cause-refactor still counts as PATCH (count 2 and 3 fail)', () => {
    const files = ['src/lib/game/next.ts'];
    const twoPatches = threePatchesInRules().slice(0, 2);
    const threePatches = threePatchesInRules();

    for (const mergedPrs of [twoPatches, threePatches]) {
      for (const labels of [
        ['PATCH', 'REAL FIX'],
        ['PATCH', 'root-cause-refactor'],
      ]) {
        expect(
          evaluatePatchGate({ currentPr: { labels, files }, mergedPrs, since }).ok,
        ).toBe(false);
      }
    }
  });
});

describe('prHasLabel', () => {
  it('matches case-insensitively', () => {
    expect(prHasLabel({ labels: ['real fix'] }, 'REAL FIX')).toBe(true);
    expect(prHasLabel({ labels: ['Root-Cause-Refactor'] }, 'root-cause-refactor')).toBe(true);
  });
});

describe('parseLinkNextUrl', () => {
  it('extracts rel=next URL', () => {
    const link =
      '<https://api.github.com/repos/a/b/pulls?page=2>; rel="next", <https://api.github.com/repos/a/b/pulls?page=5>; rel="last"';
    expect(parseLinkNextUrl(link)).toBe('https://api.github.com/repos/a/b/pulls?page=2');
  });
});
