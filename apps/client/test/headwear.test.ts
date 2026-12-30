import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { itemsInCategory, type ItemCategory } from '@byzantine-council/shared/economy';
import type { Costume } from '../src/game/costumes.js';
import { NO_WEAR, type Wear } from '../src/game/guardianArt.js';
import { robeColors } from '../src/game/wear.js';
import { EYE_PIECES, FACES, HAIR, HATS, HEAD_PIECES, SHADES, headParts, hoodDown, type HeadPart } from '../src/drive/headwear.js';
import type { PersonLook } from '../src/drive/movers.js';
import { readSculpt } from '../src/drive/sculpt.js';
import { BONES } from '../src/drive/skeleton.js';

const PEOPLE = Array.from({ length: 40 }, (_, who) => who);
const COLOR = 0x6b4f2f;
const lookOf = (wear: Partial<Wear> = {}, costume: Costume | null = null): PersonLook => {
  const all = { ...NO_WEAR, ...wear };
  return { robe: robeColors(0, all), wear: all, costume };
};
const idsIn = (category: ItemCategory): readonly string[] => itemsInCategory(category).map(({ id }) => id);
const namesIn = (category: ItemCategory): readonly string[] => itemsInCategory(category).map(({ value }) => value);
const modelsOf = (parts: readonly HeadPart[]): readonly string[] => parts.map(({ model }) => model);
const pieces = <T extends string>(from: Readonly<Record<T, unknown>>): readonly T[] => Object.keys(from) as T[];

const slots = new Map<string, readonly string[]>();
const slotsOf = (model: string): readonly string[] => {
  const known = slots.get(model);
  if (known !== undefined) return known;
  const { buffer, byteOffset, byteLength } = gunzipSync(readFileSync(join(import.meta.dirname, `../src/art/sculpts/${model}.bin`)));
  const read = readSculpt(buffer.slice(byteOffset, byteOffset + byteLength));
  expect(read.bones).toEqual(BONES.slice(0, read.bones.length));
  expect(read.bones).toContain('head');
  slots.set(model, read.slots);
  return read.slots;
};

const CATALOGUE = (['hat', 'shades', 'hair', 'beard'] as const).flatMap((slot) => idsIn(slot).map((id) => lookOf({ [slot]: id })));
const COSTUMES = [
  ...pieces(HEAD_PIECES).map((piece) => lookOf({}, { head: [piece, COLOR] })),
  ...pieces(EYE_PIECES).map((piece) => lookOf({}, { eyes: [piece, COLOR] })),
  lookOf({}, { head: ['bun', COLOR] }),
];

describe('what people in the street have on their heads', () => {
  it('has a colour for every part of every model it asks for', () => {
    const plain = new Set<string>();
    for (const look of [...CATALOGUE, ...COSTUMES]) {
      for (const who of PEOPLE) {
        for (const { model, looks } of headParts(look, who)) {
          const named = looks();
          for (const slot of slotsOf(model)) if (named[slot] === undefined) plain.add(`${model}: ${slot}`);
        }
      }
    }
    expect([...plain]).toEqual([]);
  });

  it('knows everything the shops and rewards have for a head', () => {
    expect(namesIn('hat').filter((name) => !(name in HATS))).toEqual([]);
    expect(namesIn('shades').filter((name) => !(name in SHADES))).toEqual([]);
  });

  it('has a model for every hair style, the raised hood being none', () => {
    expect(namesIn('hair').filter((name) => !(name in HAIR))).toEqual(['hood']);
    expect(hoodDown(lookOf({ hair: 'hair:hood' }))).toBe(false);
  });

  it('has a model of its own for each hat and each pair of shades', () => {
    for (const all of [[...Object.values(HATS), ...Object.values(HEAD_PIECES)], [...Object.values(SHADES), ...Object.values(EYE_PIECES)]]) {
      expect(new Set(all.map(({ model }) => model)).size).toBe(all.length);
    }
  });

  it('shows a face and some plain hair in a raised hood', () => {
    for (const who of PEOPLE) expect(modelsOf(headParts(lookOf(), who))).toEqual([expect.stringMatching(/^head-/), expect.stringMatching(/^hair-(?!.*under)/)]);
    expect(new Set(PEOPLE.flatMap((who) => modelsOf(headParts(lookOf(), who)))).size).toBeGreaterThan(FACES.length + 1);
  });

  it('gives someone who chose only a hat some plain hair under it', () => {
    for (const who of PEOPLE) expect(modelsOf(headParts(lookOf({ hat: 'hat:straw' }), who))).toEqual([expect.stringMatching(/^head-/), expect.stringMatching(/^hair-(buzz|.*-under)$/), 'hat-straw']);
  });

  it('lifts a headset on bulky hair, and sets every other hat straight on the head', () => {
    const fitOf = (hair: string, costume: Costume | null, hat = ''): HeadPart['fit'] => headParts(lookOf({ hair, hat }, costume), 1).at(-1)?.fit;
    expect(fitOf('hair:curls', { head: ['headset', COLOR] })?.scale).toBeGreaterThan(1);
    expect(fitOf('hair:short', { head: ['headset', COLOR] })).toBeUndefined();
    expect(fitOf('hair:curls', null, 'hat:straw')).toBeUndefined();
  });

  it('presses hair flat under a hat, but not under a headset', () => {
    const hair = 'hair:long';
    expect(modelsOf(headParts(lookOf({ hair }), 1))).toContain('hair-long');
    expect(modelsOf(headParts(lookOf({ hair, hat: 'hat:cap' }), 1))).toContain('hair-long-under');
    expect(modelsOf(headParts(lookOf({ hair }, { head: ['headset', COLOR] }), 1))).toContain('hair-long');
    expect(modelsOf(headParts(lookOf({ hair }, { head: ['headscarf', COLOR] }), 1)).filter((model) => model.startsWith('hair-'))).toEqual([]);
  });

  it('puts the hood down for hair, a hat, and costumes with something on the head', () => {
    expect(hoodDown(lookOf())).toBe(false);
    expect(hoodDown(lookOf({ hat: 'hat:straw' }))).toBe(true);
    expect(hoodDown(lookOf({ hair: 'hair:short' }))).toBe(true);
    expect(hoodDown(lookOf({}, { head: ['bun', COLOR] }))).toBe(true);
    expect(hoodDown(lookOf({}, { eyes: ['glasses', COLOR] }))).toBe(false);
  });

  it('keeps one person the same and makes many differ', () => {
    const look = lookOf({}, { head: ['flatcap', COLOR] });
    const keys = (who: number): string => headParts(look, who).map(({ key }) => key).join();
    expect(keys(5)).toBe(keys(5));
    expect(new Set(PEOPLE.map(keys)).size).toBeGreaterThan(PEOPLE.length / 2);
    const worn = new Set(PEOPLE.flatMap((who) => modelsOf(headParts(look, who))));
    for (const model of [...FACES, 'hat-flatcap', 'hat-newsboy', 'hair-beard']) expect(worn).toContain(model);
  });

  it('tells the same hat in two colours apart', () => {
    const key = (color: number): string | undefined => headParts(lookOf({}, { head: ['beanie', color] }), 1).at(-1)?.key;
    expect(key(COLOR)).not.toBe(key(COLOR + 1));
  });
});
