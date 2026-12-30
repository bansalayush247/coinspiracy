import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { CITY_MAP, DISTRICT_IDS } from '@byzantine-council/shared/city';
import { dockOwns } from '../src/city/docksArt.js';
import { tipOwns } from '../src/city/gullmoorArt.js';
import { quayFixtures } from '../src/city/quayArt.js';
import { groundHeight } from '../src/drive/ground.js';
import { LAMPS, addLampLight, jettyLamps, lampKey, lampLooks, streetLamps } from '../src/drive/lamps.js';
import { MeshWriter } from '../src/drive/mesh.js';
import { readSculpt } from '../src/drive/sculpt.js';

vi.mock('phaser', () => ({ default: {} }));

const HOURS = ['day', 'sunset', 'dusk'] as const;
const modelOf = (name: string) => {
  const file = gunzipSync(readFileSync(join(import.meta.dirname, `../src/art/sculpts/${name}.bin`)));
  return readSculpt(new Uint8Array(file).buffer);
};

const onPosts = streetLamps().filter(({ foot }) => foot > 0);
const onFoot = streetLamps().filter(({ x, y }) => CITY_MAP.rows[Math.floor(y)]?.[Math.floor(x)] === 'L');

describe('street lamps', () => {
  it('leave the docks and the tip, which draw their own posts, alone but for the jetties', () => {
    const jetties = jettyLamps();
    for (const { x, y } of streetLamps()) {
      const [c, r] = [Math.floor(x), Math.floor(y)];
      if (dockOwns(c, r) || tipOwns(c, r)) expect(jetties).toContainEqual(expect.objectContaining({ x, y }));
    }
  });

  it('stand on the jetties where the docks draw theirs from above, over the boards', () => {
    const drawn = quayFixtures().length - quayFixtures(false).length;
    expect(drawn).toBeGreaterThan(0);
    expect(jettyLamps()).toHaveLength(drawn);
    for (const { x, y } of jettyLamps()) {
      expect(streetLamps()).toContainEqual(expect.objectContaining({ x, y, design: 'swan' }));
      expect(dockOwns(Math.floor(x + 0.42), Math.floor(y))).toBe(true);
      expect(groundHeight(x, y)).toBeGreaterThan(-0.2);
    }
  });

  it('stand on every lamp tile of the map, turned to a road', () => {
    const tiles = CITY_MAP.rows.reduce((n, row) => n + (row.match(/L/g)?.length ?? 0), 0);
    expect(onFoot).toHaveLength(tiles);
    for (const { x, y, way } of onFoot) {
      const [c, r] = [Math.floor(x + Math.cos(way) * 1.42), Math.floor(y + Math.sin(way) * 1.42)];
      expect(CITY_MAP.rows[r]?.[c]).toBe(':');
    }
  });

  it('are of more than one design, the same all over a district', () => {
    const designs = new Map(DISTRICT_IDS.map((id) => [id, new Set(onFoot.filter(({ district }) => district === id).map(({ design }) => design))]));
    for (const used of designs.values()) expect(used.size).toBeLessThanOrEqual(1);
    expect(new Set(streetLamps().map(({ design }) => design)).size).toBe(Object.keys(LAMPS).length);
  });

  it('stand on the posts of every bridge and pier, level with the boards', () => {
    expect(new Set(onPosts.map(({ design }) => design))).toEqual(new Set(['bridge', 'pier']));
    for (const { x, y, foot } of onPosts) {
      expect(CITY_MAP.rows[Math.floor(y)]?.[Math.floor(x)]).toBe('=');
      expect(foot).toBeLessThan(0.8);
      expect(groundHeight(x, y)).toBe(0);
    }
  });

  it.each(Object.values(LAMPS))('$model has its lights where the game lets them glow, and a colour for every part', ({ model, lights }) => {
    const { box, slots } = modelOf(model);
    for (const [ahead, side, up] of lights) {
      expect(ahead).toBeLessThan(box.x1);
      expect(Math.abs(side)).toBeLessThan(box.y1);
      expect(up).toBeLessThan(box.top);
      expect(up).toBeGreaterThan(box.top * 0.4);
    }
    const lamp = streetLamps().find(({ design }) => LAMPS[design].model === model);
    if (lamp === undefined) throw new Error(`no ${model} in the street`);
    for (const hour of HOURS) expect(Object.keys(lampLooks(lamp, hour))).toEqual(expect.arrayContaining([...slots]));
  });

  it('shine more the darker it gets', () => {
    for (const lamp of streetLamps()) {
      const [day, sunset, dusk] = HOURS.map((hour) => Math.max(...Object.values(lampLooks(lamp, hour)).map(({ glow = 0 }) => glow)));
      expect(day).toBeLessThan(sunset ?? 0);
      expect(sunset).toBeLessThan(dusk ?? 0);
      expect(new Set(HOURS.map((hour) => lampKey(lamp, hour))).size).toBe(HOURS.length);
    }
  });

  it('light the ground under them', () => {
    for (const lamp of [...onFoot.slice(0, 1), ...onPosts.slice(0, 1)]) {
      const out = new MeshWriter();
      addLampLight(out, lamp, 0);
      expect(out.finish()).not.toBeNull();
    }
  });
});
