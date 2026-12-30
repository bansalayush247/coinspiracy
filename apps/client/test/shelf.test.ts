import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sculpt } from '../src/drive/sculpt.js';
import type { GpuSculpt } from '../src/drive/sculptPass.js';
import { ASK_AGAIN_S, SculptShelf, type Shelved } from '../src/drive/shelf.js';

const DATA = { slots: ['robe', 'trim'], bones: ['root'], step: 0.001, frames: 1, box: { x0: 0, y0: 0, x1: 1, y1: 1, top: 1 }, levels: [] } as unknown as Sculpt;
const ON_CARD = {} as GpuSculpt;

const settled = async (): Promise<void> => { await vi.advanceTimersByTimeAsync(0); };
const shelfOf = (fetchOne: (name: string) => Promise<Sculpt>) => {
  const host = { sculpt: vi.fn(() => ON_CARD) };
  return { host, shelf: new SculptShelf(host, fetchOne) };
};
const got = (model: Shelved | null): Shelved => {
  if (model === null) throw new Error('not there yet');
  return model;
};

describe('the shelf of models', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] }); });
  afterEach(() => { vi.useRealTimers(); });

  it('fetches a model once, however often it is asked for', async () => {
    const fetchOne = vi.fn(() => Promise.resolve(DATA));
    const { host, shelf } = shelfOf(fetchOne);
    expect(shelf.get('hat')).toBeNull();
    expect(shelf.get('hat')).toBeNull();
    await settled();
    expect(shelf.get('hat')).toMatchObject({ sculpt: ON_CARD, slots: DATA.slots, frames: 1 });
    expect(shelf.get('hat')).toBe(shelf.get('hat'));
    expect(fetchOne).toHaveBeenCalledTimes(1);
    expect(host.sculpt).toHaveBeenCalledTimes(1);
  });

  it('asks again after a while for one that did not come', async () => {
    const fetchOne = vi.fn<(name: string) => Promise<Sculpt>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(DATA);
    const { shelf } = shelfOf(fetchOne);
    shelf.get('hat');
    await settled();
    expect(shelf.get('hat')).toBeNull();
    expect(fetchOne).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_S * 1000 + 1);
    expect(shelf.get('hat')).toBeNull();
    await settled();
    expect(shelf.get('hat')).not.toBeNull();
  });

  it('makes the colours for each key once', async () => {
    const { shelf } = shelfOf(() => Promise.resolve(DATA));
    shelf.get('hat');
    await settled();
    const model = got(shelf.get('hat'));
    const red = vi.fn(() => ({ robe: { color: 0xff0000 } }));
    expect(shelf.looks(model, 'red', red)).toBe(shelf.looks(model, 'red', red));
    expect(red).toHaveBeenCalledTimes(1);
    expect(shelf.looks(model, 'blue', () => ({ robe: { color: 0x0000ff } }))).not.toBe(shelf.looks(model, 'red', red));
  });

  it('puts nothing more on a graphics card that is gone', async () => {
    const { host, shelf } = shelfOf(() => Promise.resolve(DATA));
    shelf.get('hat');
    shelf.close();
    await settled();
    expect(host.sculpt).not.toHaveBeenCalled();
  });
});
