import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ABILITY_ORDER } from '@/types';

describe('ABILITY_RULES.json abilities array', () => {
  it('matches ABILITY_ORDER', () => {
    const raw = JSON.parse(
      readFileSync(path.join(process.cwd(), 'data/core-rules/ABILITY_RULES.json'), 'utf8'),
    ) as { abilities: string[] };
    expect(raw.abilities).toEqual([...ABILITY_ORDER]);
  });
});
