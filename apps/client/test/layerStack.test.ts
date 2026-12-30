import { describe, expect, it } from 'vitest';
import { LayerStack, type StackPlan } from '../src/drive/layerStack.js';

const LAYERS = 3;

// A graphics card that only remembers which textures there are, which is bound, and what was put in them.
function card() {
  const [made, gone] = [[] as object[], [] as unknown[]];
  const put: { readonly texture: unknown; readonly layer: number; readonly what: unknown }[] = [];
  const held: { bound: unknown } = { bound: null };
  const gl = {
    createTexture: () => { const t = {}; made.push(t); return t; },
    bindTexture: (_: number, t: unknown) => { held.bound = t; },
    texStorage3D: () => undefined,
    texSubImage3D: (...args: unknown[]) => { put.push({ texture: held.bound, layer: args[4] as number, what: args.at(-1) }); },
    deleteTexture: (t: unknown) => { if (t !== null) gone.push(t); },
  } as unknown as WebGL2RenderingContext;
  return { gl, made, gone, put, held };
}

const pictures = () => Array.from({ length: LAYERS }, (_, i) => ({ i, closed: false, close() { this.closed = true; } }));

function planned(fetch: StackPlan['fetch']) {
  const finished: boolean[] = [];
  const plan: StackPlan = {
    layers: LAYERS, size: [8, 4], standInSize: [1, 1], standIn: (layer) => new Uint8Array([layer, 0, 0, 0]), fetch, finish: (_, standsIn) => { finished.push(standsIn); },
  };
  return { plan, finished };
}
const later = (): Promise<void> => new Promise((done) => { setTimeout(done, 0); });

describe('a stack of pictures', () => {
  it('shows what stands in for them until every picture is in', async () => {
    const { gl, made, gone, put, held } = card();
    const all = pictures();
    const { plan, finished } = planned(() => Promise.resolve(all as unknown as ImageBitmap[]));
    const stack = new LayerStack(gl, plan);
    expect(put.map(({ layer }) => layer)).toEqual([0, 1, 2]);
    expect(finished).toEqual([true]);
    stack.tend();
    await later();
    for (let turn = 1; turn <= LAYERS; turn++) {
      stack.tend();
      // One picture a turn, while the street goes on being drawn with what stands in.
      expect(put).toHaveLength(LAYERS + turn);
      expect(held.bound).toBe(made[0]);
      expect(stack.settled).toBe(false);
    }
    stack.tend();
    expect(stack.settled).toBe(true);
    expect(held.bound).toBe(made[1]);
    expect(gone).toEqual([made[0]]);
    expect(finished).toEqual([true, false]);
    expect(all.every(({ closed }) => closed)).toBe(true);
  });

  it('keeps what stands in for them when they cannot be had', async () => {
    const { gl, made, gone } = card();
    const stack = new LayerStack(gl, planned(() => Promise.reject(new Error('no network'))).plan);
    stack.tend();
    await later();
    stack.tend();
    expect(stack.settled).toBe(true);
    expect(made).toHaveLength(1);
    expect(gone).toEqual([]);
  });

  it('lets go of pictures that come after it was closed', async () => {
    const { gl, made, gone } = card();
    const all = pictures();
    const asked: AbortSignal[] = [];
    const stack = new LayerStack(gl, planned((signal) => { asked.push(signal); return later().then(() => all as unknown as ImageBitmap[]); }).plan);
    stack.tend();
    stack.delete();
    expect(asked[0]?.aborted).toBe(true);
    await later();
    await later();
    expect(all.every(({ closed }) => closed)).toBe(true);
    expect(gone).toEqual(made);
  });
});
