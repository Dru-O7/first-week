import { expect, test } from 'vitest';
import { SPRITE_ROWS } from '../../src/ui/sprites';

test('every sprite is 16 by 16', () => {
  for (const [name, text] of Object.entries(SPRITE_ROWS)) {
    const rows = text.trim().split('\n');
    expect(rows.length, name).toBe(16);
    expect(rows.every((row) => /^[.#]{16}$/.test(row)), name).toBe(true);
  }
});
