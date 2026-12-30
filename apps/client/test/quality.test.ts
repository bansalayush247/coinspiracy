import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadQuality } from '../src/game/quality.js';

const STRONG = { deviceMemory: 8, hardwareConcurrency: 10 };
const WEAK = { deviceMemory: 2, hardwareConcurrency: 2 };

const store = new Map<string, string>();
const on = (device: object): void => { vi.stubGlobal('navigator', device); };

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('loadQuality', () => {
  it('is high on a strong device and low on a weak one', () => {
    on(STRONG);
    expect(loadQuality()).toBe('high');
    on({ ...STRONG, deviceMemory: 4 });
    expect(loadQuality()).toBe('low');
    on({ ...STRONG, hardwareConcurrency: 4 });
    expect(loadQuality()).toBe('low');
  });

  it('is low for whoever asks to save data', () => {
    on({ ...STRONG, connection: { saveData: true } });
    expect(loadQuality()).toBe('low');
  });

  it('does not believe the numbers Brave makes up', () => {
    on({ ...WEAK, brave: {} });
    expect(loadQuality()).toBe('high');
    on({ ...WEAK, brave: {}, connection: { saveData: true } });
    expect(loadQuality()).toBe('low');
  });

  it('keeps what the player chose, whatever the device', () => {
    for (const [device, choice] of [[STRONG, 'low'], [WEAK, 'high']] as const) {
      on(device);
      store.set('bc.quality', choice);
      expect(loadQuality()).toBe(choice);
    }
  });
});
