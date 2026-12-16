import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RESOURCES_COPY } from './resources-copy';

describe('RESOURCES_COPY.characterSheet', () => {
  it('uses a URL-safe PDF href and the file exists under public/', () => {
    const { href } = RESOURCES_COPY.characterSheet;
    expect(href).toBe('/realms-character-sheet-alpha.pdf');
    expect(href).not.toMatch(/\s/);
    const filePath = path.join(process.cwd(), 'public', 'realms-character-sheet-alpha.pdf');
    expect(existsSync(filePath)).toBe(true);
  });
});
