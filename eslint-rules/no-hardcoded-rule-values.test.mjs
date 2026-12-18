import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';
import { buildRuleValueRegistry } from './no-hardcoded-rule-values.mjs';

const repoRoot = path.resolve(import.meta.dirname, '..');
const filename = path.join(repoRoot, 'src/components/example-rule-fixture.ts');
const tsxFilename = path.join(repoRoot, 'src/components/example-rule-fixture.tsx');
const rulesFilename = path.join(repoRoot, 'src/rules/calculations.ts');

const eslint = new ESLint({ cwd: repoRoot });

async function lintHits(code, filePath = filename) {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'realms/no-hardcoded-rule-values');
}

describe('realms/no-hardcoded-rule-values', () => {
  it('registry includes UNARMED_PROWESS_BASE_TP and DIE_SIZES', () => {
    const registry = buildRuleValueRegistry(repoRoot);
    expect(registry.constants.get('UNARMED_PROWESS_BASE_TP')?.has(10)).toBe(true);
    expect(
      registry.tables.some((t) => t.name === 'DIE_SIZES' && t.values.join(',') === '4,6,8,10,12'),
    ).toBe(true);
  });

  it('accepts valid cases and negatives', async () => {
    const validCases = [
      ['const UNARMED_PROWESS_BASE_TP = UNARMED_FROM_RULES;', filename],
      ['const bulk = rulesData.bulkCraftCount ?? CRAFTING_FALLBACK_BULK_COUNT;', filename],
      ['const bulk = rulesData.bulkCraftCount ?? 1;', filename],
      ['const x = (en - 1) * 50;', filename],
      ['const level = Math.max(0, damageTotal / 2);', filename],
      ['const twice = count * 2;', filename],
      ['const splits = Math.ceil(total / 10);', filename],
      ['const quarter = Math.ceil(width / 4);', filename],
      ['const score = 10 + skill;', filename],
      ['const half = skillRows.length / 2;', filename],
      ['const mid = width / 2;', filename],
      ['const fall = Math.ceil(height / 200);', filename],
      ['const pts = 0.5 * count;', filename],
      ['const halfQ = Math.floor(total / 2);', filename],
      ['const sizes = [4, 6, 8];', filename],
      ['const rows = [{ name: "a" }, { name: "b" }, { name: "c" }];', filename],
      ['const maxHealth = derivedMax;', filename],
      ['const speed = species.speed;', filename],
      ['const tip = "10 + Defense Bonus";', filename],
      ['const status = 500;', filename],
      ['const pageSize = 25;', filename],
      ['const idx = items.length - 1;', filename],
      ['const pi = Math.PI * 2;', filename],
      ['const bar = ratio * 100;', filename],
      ['const next = index + 2;', filename],
      ['const gap = length - 4;', filename],
      ['const lvl = character.level ?? 1;', filename],
      ['const level = level ?? 1;', filename],
      ['const n = (rulesData.bulkCraftCount as number) ?? CRAFTING_FALLBACK;', filename],
      ['const n = (rulesData.bulkCraftCount satisfies number) ?? CRAFTING_FALLBACK;', filename],
      ['const view = <input max={10} min={0} step={1} size={4} />;', tsxFilename],
      ['const UNARMED_PROWESS_BASE_TP = 10; const evasion = 10 + agility;', rulesFilename],
    ];
    for (const [code, filePath] of validCases) {
      expect(await lintHits(code, filePath), code).toEqual([]);
    }
  }, 60000);

  it('flags one invalid case per check C1-C6 and unwraps type assertions', async () => {
    const invalidCases = [
      'const UNARMED_PROWESS_BASE_TP = 10;',
      'const bulk = rulesData.bulkCraftCount ?? 4;',
      'const bulk = (rulesData.bulkCraftCount as number) ?? 4;',
      'const bulk = (rulesData.bulkCraftCount satisfies number) ?? 4;',
      'const UNARMED_PROWESS_BASE_TP = <number>10;',
      'const pct = (en - 1) * 100;',
      'const lvl = Math.max(0, (amount * size - 4) / 2);',
      'const defaultReq = newLvl * 2;',
      'const minDice = Math.ceil(total / 12);',
      'const terminal = Math.ceil(maxHealth / 4);',
      'const evasion = 10 + agility;',
      'const jumpVertical = Math.max(strength, agility) / 2;',
      'const fall = Math.ceil(weight / 200);',
      'const pts = 0.5 * lvl;',
      'const halfQuarters = Math.floor(totalQuarters / 2);',
      'const validSizes = [4, 6, 8, 10, 12];',
      'const RARITY = [{ baseCost: 25 }, { baseCost: 100 }, { baseCost: 500 }];',
      'const maxHealth = 20;',
      'const evasion = data.evasion ?? 10;',
      'const hp = data.health?.max ?? 20;',
      'const hp = currentHealth ?? data.health?.current ?? data.health?.max ?? 20;',
      'const en = data.energy?.max ?? 10;',
      'const en = currentEnergy ?? data.energy?.current ?? data.energy?.max ?? 10;',
      'const shown = Number.isFinite(evasion) ? evasion : 10;',
      'function f(maxAbility = 3) { return maxAbility; }',
    ];
    for (const code of invalidCases) {
      const hits = await lintHits(code);
      expect(hits.length, code).toBeGreaterThan(0);
    }
  }, 60000);

  it('reports 0 errors on the real src tree after call-site fixes', async () => {
    const results = await eslint.lintFiles(['src/**/*.{ts,tsx}']);
    const hits = results.flatMap((result) =>
      result.messages
        .filter((m) => m.ruleId === 'realms/no-hardcoded-rule-values')
        .map((m) => `${path.relative(repoRoot, result.filePath)}:${m.line} ${m.message}`),
    );
    expect(hits).toEqual([]);
  }, 120000);
});
