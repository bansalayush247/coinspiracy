import { NicknameSchema } from '@byzantine-council/shared';
import { describe, expect, it } from 'vitest';
import { STARTER_NAMES, starterNickname } from '../src/ui/starterName.js';

describe('starterNickname', () => {
  it('always gives a nickname the server accepts', () => {
    const edges = [0, 0.5, 0.999_999];
    for (const a of edges) {
      for (const b of edges) {
        const draws = [a, b];
        const name = starterNickname(() => draws.shift() ?? 0);
        expect(NicknameSchema.safeParse(name).success).toBe(true);
      }
    }
  });

  it('pairs a call sign with a two-digit number', () => {
    const draws = [0, 0];
    expect(starterNickname(() => draws.shift() ?? 0)).toBe(`${STARTER_NAMES[0]} 10`);
    const high = [0.999_999, 0.999_999];
    expect(starterNickname(() => high.shift() ?? 0)).toBe(`${STARTER_NAMES[STARTER_NAMES.length - 1]} 99`);
  });

  it('accepts every call sign on its own', () => {
    for (const name of STARTER_NAMES) expect(NicknameSchema.safeParse(`${name} 55`).success).toBe(true);
  });
});
