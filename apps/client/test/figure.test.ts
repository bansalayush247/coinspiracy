import { describe, expect, it } from 'vitest';
import type { PersonSeen } from '../src/drive/around.js';
import { Figures, PERSON, STEPS, handAt, strideFrame, type Watch } from '../src/drive/figure.js';
import { NO_WEAR } from '../src/game/guardianArt.js';
import { robeColors } from '../src/game/wear.js';
import type { GpuSculpt, Sculpted } from '../src/drive/sculptPass.js';
import type { SculptShelf } from '../src/drive/shelf.js';

const FRAME_S = 1 / 60;
const EYE = { x: 0, y: 0, heading: 0 };

// A shelf that has every model but those named, each telling its name.
const shelfWithout = (...missing: readonly string[]): SculptShelf => {
  const names = new Map<string, GpuSculpt>();
  return {
    get: (name: string) => {
      if (missing.some((one) => name.startsWith(one))) return null;
      const sculpt = names.get(name) ?? ({ name } as unknown as GpuSculpt);
      names.set(name, sculpt);
      return { sculpt, slots: [], bones: [], frames: name.startsWith('body') ? STEPS + 1 : 1, since: 0 };
    },
    looks: () => new Float32Array(),
  } as unknown as SculptShelf;
};
const nameOf = ({ sculpt }: Sculpted): string => (sculpt as unknown as { name: string }).name;

const someone = (more: Partial<PersonSeen> = {}): PersonSeen => ({ who: {}, x: 10, y: 0, look: { robe: robeColors(0, NO_WEAR), wear: NO_WEAR, costume: null }, hop: 0, down: false, name: null, accent: '', ...more });
const watch = (seconds: number, more: Partial<Watch> = {}): Watch => ({ eye: EYE, seconds, floor: 0, solid: 1, calm: false, ...more });

// Draws somebody for so many seconds, moving each frame as `at` says, and gives the last frame.
function lived(figures: Figures, person: PersonSeen, seconds: number, at: (t: number) => Partial<PersonSeen> = () => ({}), more: Partial<Watch> = {}): readonly Sculpted[] {
  let out: Sculpted[] = [];
  for (let i = 0; i <= Math.round(seconds / FRAME_S); i++) {
    out = [];
    expect(figures.add(out, { ...person, ...at(i * FRAME_S) }, watch(100 + i * FRAME_S, more))).toBe(true);
  }
  return out;
}
const bodyOf = (out: readonly Sculpted[]): Sculpted => {
  const body = out.find((one) => nameOf(one).startsWith('body'));
  if (body === undefined) throw new Error('no body');
  return body;
};
const bonesOf = (one: Sculpted): Float32Array => {
  if (one.bones === undefined) throw new Error('no bones');
  return one.bones;
};
const wrapped = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

describe('people in the street', () => {
  it('leave their place to something simpler until robe, hood and face are here', () => {
    for (const part of ['body', 'hood', 'head']) expect(new Figures(shelfWithout(part)).add([], someone(), watch(1))).toBe(false);
    const out: Sculpted[] = [];
    const hatted = someone({ look: { robe: robeColors(0, NO_WEAR), wear: { ...NO_WEAR, hat: 'hat:straw' }, costume: null } });
    expect(new Figures(shelfWithout('hat')).add(out, hatted, watch(1))).toBe(true);
    expect(out.some((one) => nameOf(one).startsWith('hat'))).toBe(false);
  });

  it('stand in the first frame of their robe and walk through the others', () => {
    expect(strideFrame(0.4, 0)).toEqual([0, 0, 0]);
    expect(strideFrame(0, 1)).toEqual([1, 2, 0]);
    expect(strideFrame(0.95, 1)[0]).toBe(STEPS);
    expect(strideFrame(0.95, 1)[1]).toBe(1);
    const [from, to, share] = strideFrame(0.2, 0.5);
    expect([from, to]).toEqual([0, 3]);
    expect(share).toBeCloseTo(0.5);
    const figures = new Figures(shelfWithout());
    const person = someone();
    expect(bodyOf(lived(figures, person, 0.5)).frame).toEqual([0, 0, 0]);
    expect(bodyOf(lived(new Figures(shelfWithout()), person, 1, (t) => ({ x: 10 - t }))).frame?.[0]).toBeGreaterThan(0);
  });

  it('turn to where they walk', () => {
    const walked = bodyOf(lived(new Figures(shelfWithout()), someone(), 1.5, (t) => ({ y: t })));
    expect(wrapped(walked.heading - Math.PI / 2)).toBeCloseTo(0, 1);
  });

  it('turn to whoever looks on to act something out', () => {
    const acting = bodyOf(lived(new Figures(shelfWithout()), someone({ showing: true }), 1.5));
    expect(Math.abs(wrapped(acting.heading - Math.PI))).toBeLessThan(0.1);
  });

  it('hold up the hand an emote asks for, and let it go again', () => {
    const figures = new Figures(shelfWithout());
    const person = someone({ showing: true });
    const reaches = [{ shoulder: { x: 10.5, y: -29 }, wrist: { x: 22, y: -46 }, side: 1, sign: 'open', wobble: 0 }] as const;
    const out = lived(figures, person, 0.6, () => ({ reaches }));
    expect(out.some((one) => nameOf(one) === 'hand-open')).toBe(true);
    // The picture's right is the left of somebody who faces it.
    const [left, right] = ([-1, 1] as const).map((side) => handAt(bonesOf(bodyOf(lived(figures, person, 0.6, () => ({ reaches })))), side)[2]);
    expect(left).toBeLessThan(0.01);
    expect(right).toBeGreaterThan(0.2 * PERSON);
    const later = Array.from({ length: 60 }, (_, i) => {
      const now: Sculpted[] = [];
      figures.add(now, person, watch(102 + i * FRAME_S));
      return now;
    }).at(-1);
    expect(later?.some((one) => nameOf(one).startsWith('hand'))).toBe(false);
  });

  it('lie down when they are knocked out', () => {
    const head = (out: readonly Sculpted[]): number => bonesOf(bodyOf(out))[2 * 12 + 10] ?? NaN;
    const figures = new Figures(shelfWithout());
    const person = someone();
    expect(head(lived(figures, person, 0.2))).toBeCloseTo(1, 1);
    expect(Math.abs(head(lived(new Figures(shelfWithout()), { ...person, who: {} }, 1.5, () => ({ down: true }))))).toBeLessThan(0.15);
  });

  it('do not walk to where they were put', () => {
    const put = bodyOf(lived(new Figures(shelfWithout()), someone(), 1, (t) => ({ x: t > 0.95 ? 30 : 10 })));
    expect(put.frame).toEqual([0, 0, 0]);
  });

  it('keep still between steps for those who asked for less movement', () => {
    const calm = { calm: true };
    const figures = new Figures(shelfWithout());
    const person = someone();
    const first = [...bonesOf(bodyOf(lived(figures, person, 1, undefined, calm)))];
    const out: Sculpted[] = [];
    figures.add(out, person, watch(103, calm));
    bonesOf(bodyOf(out)).forEach((v, i) => { expect(v).toBeCloseTo(first[i] ?? NaN, 2); });
  });

  it('fade with whoever comes too close, and are left out once clear', () => {
    const out: Sculpted[] = [];
    const figures = new Figures(shelfWithout());
    expect(figures.add(out, someone(), watch(1, { solid: 0 }))).toBe(true);
    expect(out).toEqual([]);
    figures.add(out, someone(), watch(1, { solid: 0.4 }));
    expect(out.every(({ alpha }) => alpha === 0.4)).toBe(true);
  });
});
