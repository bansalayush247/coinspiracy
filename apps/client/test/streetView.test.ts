// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import page from '../index.html?raw';
import type { CityScene } from '../src/city/CityScene.js';
import type { GlanceInput } from '../src/city/glanceInput.js';
import { StreetView } from '../src/city/streetView.js';
import type { PlayerInput } from '../src/game/input.js';

const open = vi.hoisted(() => vi.fn());
vi.mock('../src/drive/driveView.js', () => ({ DriveView: { open } }));

const drawn = { lost: false, prepare: vi.fn(() => true), stroll: vi.fn(), resize: vi.fn(), close: vi.fn() };
const city = { hidden: false, onFrame: null as (() => void) | null, driveScene: () => null, walkScene: () => ({}) };
const input = { ahead: null, turning: 0 };
const glance = { dragged: () => ({ x: 0, y: 0 }), now: 0 };

const street = (): StreetView =>
  new StreetView(city as unknown as CityScene, input as unknown as PlayerInput, glance as unknown as GlanceInput, vi.fn(), vi.fn(), vi.fn());

const cockpitHidden = (): boolean => document.getElementById('city-cockpit')?.hidden ?? true;

const frames = async (count: number): Promise<void> => {
  for (let i = 0; i < count; i++) {
    city.onFrame?.();
    await Promise.resolve();
  }
};

beforeEach(() => {
  const doc = new DOMParser().parseFromString(page, 'text/html');
  for (const script of doc.querySelectorAll('script')) script.remove();
  document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
  open.mockReturnValue(drawn);
  Object.assign(city, { hidden: false, onFrame: null });
  drawn.prepare.mockClear();
});
afterEach(() => {
  document.body.replaceChildren();
});

describe('the street view of Port Concord', () => {
  it('opens over the city as soon as the street is ready', async () => {
    const view = street();
    view.wanted = true;
    await vi.waitFor(async () => {
      await frames(1);
      expect(cockpitHidden()).toBe(false);
    });
    expect(city.hidden).toBe(true);
    view.close();
    expect(cockpitHidden()).toBe(true);
  });

  it('gets ready behind the ferry crossing and opens when it lands', async () => {
    const view = street();
    view.held = true;
    view.wanted = true;
    await vi.waitFor(async () => {
      await frames(1);
      expect(drawn.prepare).toHaveBeenCalled();
    });
    await frames(5);
    expect(cockpitHidden()).toBe(true);
    expect(city.hidden).toBe(false);
    view.held = false;
    await frames(1);
    expect(cockpitHidden()).toBe(false);
    view.close();
  });
});
