// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, SKIN_TONES, type Look } from '@byzantine-council/shared/economy';
import { newProgress, toProgressView } from '@byzantine-council/shared/progression';
import page from '../index.html?raw';
import { framed } from '../src/drive/likeness.js';
import type { ProfileSummary } from '../src/profile/api.js';
import { Wardrobe, sitterOf, withSkin } from '../src/profile/wardrobe.js';

const NOW = Date.UTC(2026, 11, 31, 12);
const summary = (look: Look = DEFAULT_LOOK): ProfileSummary => ({
  balance: 500, notes: [500], look, owned: ['hat:straw', 'outfit:coral'], progress: toProgressView(newProgress(NOW), NOW), savings: { cold: 0, held: 0, cap: 5_000, hardware: false },
});

const tones = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('#wardrobe .wardrobe-skin button')];
const picked = (): (string | undefined)[] => tones().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset['pick']);
const settled = (): Promise<void> => new Promise((done) => { setTimeout(done, 0); });

function open(look?: Look): Wardrobe {
  const wardrobe = new Wardrobe();
  wardrobe.name = () => 'Rook';
  wardrobe.setProfile(summary(look));
  wardrobe.open();
  return wardrobe;
}

beforeEach(() => {
  const doc = new DOMParser().parseFromString(page, 'text/html');
  for (const script of doc.querySelectorAll('script')) script.remove();
  document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('picking a skin tone', () => {
  it('offers the tone that goes with the name, and every other, each named for those who cannot see it', () => {
    open();
    expect(tones()).toHaveLength(SKIN_TONES + 1);
    expect(picked()).toEqual(['skin null']);
    const names = tones().map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(new Set(names).size).toBe(SKIN_TONES + 1);
    expect(names.every((name) => name !== '')).toBe(true);
  });

  it('shows a picked tone at once and saves it with the rest of the look', async () => {
    const worn = { ...DEFAULT_LOOK, hat: 'hat:straw' } as const;
    const wardrobe = open(worn);
    const save = vi.fn((look: Look) => {
      wardrobe.setProfile(summary(look));
      return Promise.resolve(true);
    });
    wardrobe.onWear = save;
    tones()[3]?.click();
    expect(picked()).toEqual(['skin 3']);
    expect(save).toHaveBeenCalledExactlyOnceWith({ ...worn, skin: 3 });
    await settled();
    expect(picked()).toEqual(['skin 3']);
    tones()[3]?.click();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('goes back to the saved tone when the new one could not be saved', async () => {
    const wardrobe = open({ ...DEFAULT_LOOK, skin: 2 });
    wardrobe.onWear = () => Promise.resolve(false);
    tones()[7]?.click();
    expect(picked()).toEqual(['skin 7']);
    await settled();
    expect(picked()).toEqual(['skin 2']);
  });

  it('keeps the button that was pressed in reach of the keyboard', () => {
    open();
    tones()[5]?.focus();
    tones()[5]?.click();
    expect(document.activeElement).toBe(tones()[5]);
    expect(document.activeElement).not.toBe(document.body);
  });

  it('leaves no trace in the look once the name decides again', () => {
    const picky = withSkin(DEFAULT_LOOK, 6);
    expect(picky).toEqual({ ...DEFAULT_LOOK, skin: 6 });
    expect(Object.keys(withSkin(picky, null))).toEqual(Object.keys(DEFAULT_LOOK));
  });
});

describe('the wardrobe’s picture', () => {
  it('is the drawing where the street’s models cannot be drawn', async () => {
    open();
    await vi.waitFor(() => { expect(document.querySelector('#wardrobe .wardrobe-preview canvas')).toBeNull(); });
    await settled();
    expect(document.querySelector('#wardrobe .wardrobe-preview .portrait')).not.toBeNull();
    expect(document.querySelector('#wardrobe .wardrobe-preview.live')).toBeNull();
  });

  it('shows the guardian in their own skin and robe, with the face of their name', () => {
    const { look, self } = sitterOf({ ...DEFAULT_LOOK, outfit: 'outfit:coral', skin: 4 }, 3, 'Rook');
    expect(self).toBe('Rook');
    expect(look.wear).toMatchObject({ outfit: 'outfit:coral', skin: 4 });
    expect(look.robe).not.toEqual(sitterOf(DEFAULT_LOOK, 3, 'Rook').look.robe);
  });

  it('draws back from a face that is turned away', () => {
    const front = framed('face', 0);
    expect(framed('face', Math.PI / 2).tall).toBeGreaterThan(front.tall * 1.5);
    expect(framed('face', Math.PI)).toEqual(framed('bust', 0));
    expect(framed('face', 2 * Math.PI).tall).toBeCloseTo(front.tall);
    expect(framed('whole', 1)).toEqual(framed('whole', 0));
  });
});
