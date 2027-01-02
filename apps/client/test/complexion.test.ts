import { describe, expect, it } from 'vitest';
import { TONES, complexionOf, numberOf } from '../src/drive/complexion.js';
import { dress } from '../src/drive/dress.js';
import type { PersonLook } from '../src/drive/movers.js';
import { NO_WEAR, type Wear } from '../src/game/guardianArt.js';
import { robeColors } from '../src/game/wear.js';

const NAMES = Array.from({ length: 1600 }, (_, i) => `Guardian ${String(i)}`);
const parts = (color: number): readonly [number, number, number] => [(color >> 16) & 255, (color >> 8) & 255, color & 255];
const light = (color: number): number => parts(color).reduce((sum, c) => sum + c, 0);
const lookOf = (wear: Partial<Wear> = {}, seat = 0): PersonLook => ({ robe: robeColors(seat, { ...NO_WEAR, ...wear }), wear: { ...NO_WEAR, ...wear }, costume: null });
const colorsOf = (look: PersonLook, self: string) => {
  const { parts: worn } = dress(look, self);
  const face = worn.find(({ model }) => model.startsWith('head-'));
  const robe = worn.find(({ model }) => model.startsWith('body-'));
  return { model: face?.model, skin: face?.looks()['skin']?.color, iris: face?.looks()['iris']?.color, hand: robe?.looks()['hand']?.color, robe: robe?.key };
};

describe('the colouring people are born with', () => {
  it('is always the same for the same name', () => {
    for (const name of NAMES.slice(0, 40)) expect(complexionOf(numberOf(name))).toEqual(complexionOf(numberOf(name)));
  });

  it('gives every skin tone to about as many people', () => {
    const count = new Map(TONES.map(({ skin }) => [skin, 0]));
    for (const name of NAMES) {
      const { skin } = complexionOf(numberOf(name));
      count.set(skin, (count.get(skin) ?? 0) + 1);
    }
    const fair = NAMES.length / TONES.length;
    for (const [, n] of count) expect(Math.abs(n - fair)).toBeLessThan(fair * 0.35);
  });

  it('has only the colours of real skin, from pale to deep', () => {
    TONES.forEach(({ skin }, i) => {
      const [r, g, b] = parts(skin);
      expect(r).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(b);
      if (i > 0) expect(light(skin)).toBeLessThan(light(TONES[i - 1]?.skin ?? 0));
    });
  });

  it('goes with eyes and hair that people of that skin have', () => {
    for (const name of NAMES) {
      const { skin, iris, hair, lips } = complexionOf(numberOf(name));
      const tone = TONES.find((one) => one.skin === skin);
      expect(tone?.eyes).toContain(iris);
      expect(tone?.hair).toContain(hair);
      const [r, g] = parts(lips);
      expect(r / g).toBeGreaterThan(parts(skin)[0] / parts(skin)[1]);
    }
  });
});

describe('somebody in the street', () => {
  it('keeps their face, eyes and skin whatever they put on', () => {
    for (const name of NAMES.slice(0, 20)) {
      const [before, after] = [colorsOf(lookOf(), name), colorsOf(lookOf({ outfit: 'outfit:coral', hat: 'hat:straw' }, 4), name)];
      expect(before.skin).toBeDefined();
      expect({ ...after, robe: '' }).toEqual({ ...before, robe: '' });
      expect(after.robe).not.toBe(before.robe);
    }
  });

  it('has hands of the same skin as their face', () => {
    for (const name of NAMES.slice(0, 40)) {
      const { skin, hand } = colorsOf(lookOf(), name);
      expect(hand).toBe(skin);
    }
  });

  it('has the skin they picked, on their face and hands alike, and is still themselves', () => {
    for (const name of NAMES.slice(0, 12)) {
      const born = colorsOf(lookOf(), name);
      TONES.forEach(({ skin, eyes }, i) => {
        const picked = colorsOf(lookOf({ skin: i + 1 }), name);
        expect(picked).toMatchObject({ model: born.model, skin, hand: skin });
        expect(eyes).toContain(picked.iris);
      });
    }
  });

  it('keeps the rest of what they wear when they pick a skin', () => {
    const [before, after] = [dress(lookOf({ outfit: 'outfit:coral' }), 'Rook'), dress(lookOf({ outfit: 'outfit:coral', skin: 7 }), 'Rook')];
    expect(after.parts.map(({ model }) => model)).toEqual(before.parts.map(({ model }) => model));
    expect(after).toMatchObject({ own: before.own, tall: before.tall, kit: before.kit });
  });

  it('is not given the hands of somebody else in the same clothes', () => {
    const seen = new Map<string, number>();
    for (const name of NAMES.slice(0, 60)) {
      const { robe = '', hand = 0 } = colorsOf(lookOf(), name);
      expect(seen.get(robe) ?? hand).toBe(hand);
      seen.set(robe, hand);
    }
    expect(seen.size).toBe(TONES.length);
  });

  it('looks out of eyes that do not glow', () => {
    const face = dress(lookOf(), 'Rook').parts.find(({ model }) => model.startsWith('head-'))?.looks() ?? {};
    for (const slot of ['skin', 'lips', 'eye', 'iris', 'pupil']) expect(face[slot]?.glow ?? 0, slot).toBe(0);
    expect(light(face['eye']?.color ?? 0)).toBeGreaterThan(light(face['iris']?.color ?? 0));
    expect(light(face['iris']?.color ?? 0)).toBeGreaterThan(light(face['pupil']?.color ?? 0));
  });
});
