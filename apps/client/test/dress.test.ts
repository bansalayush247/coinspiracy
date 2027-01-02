import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG } from '@byzantine-council/shared/economy';
import { EVERYDAY_COSTUMES } from '../src/game/costumes.js';
import { NO_WEAR, type Wear } from '../src/game/guardianArt.js';
import { robeColors } from '../src/game/wear.js';
import { numberOf } from '../src/drive/complexion.js';
import { dress, dyed, lookKey } from '../src/drive/dress.js';
import type { PersonLook } from '../src/drive/movers.js';

const SEATS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;
const lookOf = (wear: Partial<Wear> = {}, seat = 0, costume: PersonLook['costume'] = null): PersonLook => {
  const all = { ...NO_WEAR, ...wear };
  return { robe: robeColors(seat, all), wear: all, costume };
};
const itemsIn = (category: string): readonly string[] => CATALOG.filter((item) => item.category === category).map(({ id }) => id);
const modelsOf = (look: PersonLook): readonly string[] => dress(look).parts.map(({ model }) => model);
const MADE = new Set(readdirSync(join(import.meta.dirname, '../src/art/sculpts')).map((file) => file.replace(/\.bin$/, '')));
const bright = (color: number): number => Math.max((color >> 16) & 255, (color >> 8) & 255, color & 255) - Math.min((color >> 16) & 255, (color >> 8) & 255, color & 255);

describe('what people in the street are drawn with', () => {
  it('is the same for the same look, and told apart by its key', () => {
    const [a, b] = [lookOf({ outfit: 'outfit:coral' }), lookOf({ outfit: 'outfit:coral' })];
    expect(lookKey(a)).toBe(lookKey(b));
    expect(dress(a)).toMatchObject({ own: dress(b).own, tall: dress(b).tall, kit: dress(b).kit });
    expect(lookKey(a)).not.toBe(lookKey(lookOf({ outfit: 'outfit:palm' })));
    expect(lookKey(a)).not.toBe(lookKey(lookOf({ outfit: 'outfit:coral', skin: 4 })));
  });

  it('starts with a robe, its hood and a face', () => {
    for (const seat of SEATS) expect(modelsOf(lookOf({}, seat)).slice(0, 3)).toEqual([expect.stringMatching(/^body-[a-e]$/), expect.stringMatching(/^hood-[a-c]$/), expect.stringMatching(/^head-/)]);
  });

  it('puts the hood down for hair and hats that need it', () => {
    expect(modelsOf(lookOf({ hair: 'hair:long' }))[1]).toMatch(/^cowl-/);
    expect(modelsOf(lookOf({ hat: 'hat:cap' }))[1]).toMatch(/^cowl-/);
    expect(modelsOf(lookOf({}, 0, { head: ['beanie', 0xf2c14e] }))[1]).toMatch(/^cowl-/);
  });

  it('cuts robes in more than one way for people who only differ in colour', () => {
    expect(new Set(SEATS.map((seat) => modelsOf(lookOf({}, seat))[0])).size).toBeGreaterThan(2);
  });

  it('has a model for all that anybody in the street can wear', () => {
    const looks = [
      ...['hat', 'shades', 'outfit', 'hair', 'beard', 'board'].flatMap((slot) => itemsIn(slot).map((id) => lookOf({ [slot]: id }))),
      ...itemsIn('hair').flatMap((hair) => itemsIn('hat').map((hat) => lookOf({ hair, hat }))),
      ...EVERYDAY_COSTUMES.flatMap((costume) => SEATS.map((seat) => lookOf({}, seat, costume))),
    ];
    const missing = [...new Set(looks.flatMap(modelsOf))].filter((model) => !MADE.has(model));
    expect(missing).toEqual([]);
  });

  it('fills the hands of those who carry something', () => {
    expect(dress(lookOf({}, 0, { prop: ['basket', 0xc89b5a] })).left).toBe('basket');
    expect(dress(lookOf({}, 0, { prop: ['phone', 0x9fd8ff] })).right).toBe('phone');
    expect(dress(lookOf({}, 0, { prop: ['satchel', 0x8a5a2b] }))).toMatchObject({ left: null, right: null });
  });

  it('gives every surfboard its own model', () => {
    const boards = itemsIn('board').map((board) => modelsOf(lookOf({ board })).find((model) => model.startsWith('board-')));
    expect(new Set(boards).size).toBe(itemsIn('board').length);
  });

  it('dyes wool less bright than the game paints it', () => {
    expect(bright(dyed(0xff7f6a))).toBeLessThan(bright(0xff7f6a));
    expect(dyed(0)).toBe(0);
  });

  it('gives texts numbers spread evenly', () => {
    const odd = Array.from({ length: 400 }, (_, i) => numberOf(`look ${String(i)}`) & 1).reduce((a, b) => a + b, 0);
    expect(odd).toBeGreaterThan(150);
    expect(odd).toBeLessThan(250);
  });
});
