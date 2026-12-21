import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { CITY_BUILDINGS, CITY_PROPS, propBounds, propsFile, shopTradeOf } from '@byzantine-council/shared/city';
import { standingProps } from '../src/drive/standingProps.js';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(function phaser() {}, { get: (_t, k) => (k === 'prototype' ? {} : stub), construct: () => ({ contains: () => false }), apply: () => stub });
  return { default: stub };
});

const FILE = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/shared/src/city/data/props.json');
const ABOUT = 'Made from the street view\u2019s drawings by apps/client/test/cityProps.test.ts; after changing what stands in the city, refresh it with UPDATE_PROPS=1 npx vitest run test/cityProps.test.ts in apps/client.';

describe('what stands in the city', () => {
  const found = standingProps();

  it('is what the shared package holds, so the server stops walkers where the street view draws things', () => {
    if (process.env['UPDATE_PROPS'] === '1') writeFileSync(FILE, `${JSON.stringify(propsFile(found, ABOUT))}\n`);
    expect(JSON.parse(readFileSync(FILE, 'utf8'))).toEqual(JSON.parse(JSON.stringify(propsFile(found, ABOUT))));
    expect(CITY_PROPS.length).toBe(found.length);
  });

  it('finds the café tables, porch posts and plant pots in front of buildings, and the quayside', () => {
    const kinds = new Set(found.map((p) => p.kind));
    for (const kind of ['building', 'quay', 'pier'] as const) expect(kinds.has(kind), kind).toBe(true);
    const cafes = CITY_BUILDINGS.filter((b) => b.kind === 'shop' && b.district === 'saltmarket' && shopTradeOf(b.seed) === 'cafe');
    for (const b of cafes) {
      const front = found.filter((p) => p.kind === 'building' && propBounds(p)[1] >= b.box.r1 + 1 && propBounds(p)[0] >= b.box.c0 - 0.5 && propBounds(p)[2] <= b.box.c1 + 1.5);
      expect(front.length, String(b.seed)).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps every footprint small', () => {
    for (const p of found) {
      const [x0, y0, x1, y1] = propBounds(p);
      expect(Math.max(x1 - x0, y1 - y0)).toBeLessThan(4);
    }
  });
});
