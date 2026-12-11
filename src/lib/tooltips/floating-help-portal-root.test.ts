import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('FloatingHelpPanel top layer', () => {
  it('promotes contextual help with popover=manual so header and cards cannot cover it', () => {
    const source = readFileSync(new URL('./floating-help.tsx', import.meta.url), 'utf8');
    expect(source).toContain('popover="manual"');
    expect(source).toContain('node.showPopover()');
    expect(source).toContain('floating-help-popover');
  });
});
