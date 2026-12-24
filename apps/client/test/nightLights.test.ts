import { describe, expect, it, vi } from 'vitest';
import { CITY_HEIGHT, CITY_MAP, CITY_WIDTH, JETTIES, MOLES } from '@byzantine-council/shared/city';
import { dockOwns } from '../src/city/docksArt.js';
import { tipOwns } from '../src/city/gullmoorArt.js';
import { cityNightLamps, NightLights } from '../src/city/nightLights.js';
import { isCityBridgeRailExcluded, isSeafrontDeck, seafrontColumn } from '../src/city/citySeafront.js';
import { bridgeLanterns } from '../src/game/bridgeArt.js';
import { ART_SCALE, worldToScreen } from '../src/game/iso.js';

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 } } }));

describe('story-night lamps across Port Concord', () => {
  it('collects street lamps, jetty harbour lamps, mole beacons, bridge/pier lanterns and vault lanterns', () => {
    const lamps = cityNightLamps();
    const byKind = new Map<string, number>();
    for (const l of lamps) byKind.set(l.kind, (byKind.get(l.kind) ?? 0) + 1);

    expect(byKind.get('street')).toBeGreaterThan(20);
    expect(byKind.get('jetty')).toBe(JETTIES.length * 2);
    expect(byKind.get('mole')).toBe(MOLES.length);
    expect(byKind.get('bridge')).toBeGreaterThan(0);
    expect(byKind.get('pier')).toBeGreaterThan(0);
    expect(byKind.get('vault')).toBe(2);

    for (const lamp of lamps) {
      expect(Number.isFinite(lamp.foot.x) && Number.isFinite(lamp.foot.y)).toBe(true);
      expect(Number.isFinite(lamp.head.x) && Number.isFinite(lamp.head.y)).toBe(true);
      expect(lamp.head.y).toBeLessThan(lamp.foot.y);
      expect(lamp.poolTiles).toBeGreaterThan(0);
      expect(lamp.bulbScale).toBeGreaterThan(0);
    }
  });

  it('lights every jetty lamp and mole beacon over the entity layer so the deck does not hide its pool', () => {
    const lamps = cityNightLamps();
    const dockLamps = lamps.filter((l) => l.kind === 'jetty' || l.kind === 'mole');
    expect(dockLamps).toHaveLength(JETTIES.length * 2 + MOLES.length);
    for (const lamp of dockLamps) expect(lamp.overEntity).toBe(true);

    // Every jetty has a lamp near its inshore and seaward ends, and moles keep their green/red harbour colours.
    for (const j of JETTIES) {
      const near = dockLamps.filter((l) => {
        const minX = worldToScreen(j.c0, j.r1 + 1).x - 200;
        const maxX = worldToScreen(j.c1 + 1, j.r0).x + 200;
        const minY = worldToScreen(j.c0, j.r0).y - 200;
        const maxY = worldToScreen(j.c1 + 1, j.r1 + 1).y + 200;
        return l.kind === 'jetty' && l.foot.x >= minX && l.foot.x <= maxX && l.foot.y >= minY && l.foot.y <= maxY;
      });
      expect(near.length).toBeGreaterThanOrEqual(2);
    }
    const moleColors = lamps.filter((l) => l.kind === 'mole').map((l) => l.poolColor);
    expect(moleColors).toEqual([0x3f9f6a, 0xd0483c]);
  });

  it('matches bridge and pier lantern coordinates from bridgeArt', () => {
    let expected = 0;
    for (let r = 0; r < CITY_HEIGHT; r++) {
      for (let c = 0; c < CITY_WIDTH; c++) {
        if (tipOwns(c, r) || dockOwns(c, r)) continue;
        if (CITY_MAP.rows[r]?.[c] === '=' && (!isSeafrontDeck(c, r) || seafrontColumn(c)?.bridge === true)) {
          expected += bridgeLanterns(CITY_MAP, c, r, isCityBridgeRailExcluded).length;
        }
      }
    }
    const actual = cityNightLamps().filter((l) => l.kind === 'bridge' || l.kind === 'pier').length;
    expect(actual).toBe(expected);
  });

  it('places entity-deck lamp pools above the night tint and street pools on the ground depth', () => {
    interface FakeImage {
      x: number;
      y: number;
      tint: number;
      scale: number;
      depth: number;
      alpha: number;
      visible: boolean;
      setPosition(x: number, y: number): FakeImage;
      setTint(t: number): FakeImage;
      setBlendMode(): FakeImage;
      setScale(s: number): FakeImage;
      setDepth(d: number): FakeImage;
      setAlpha(a: number): FakeImage;
      setVisible(v: boolean): FakeImage;
      destroy(): void;
    }
    const images: FakeImage[] = [];
    const makeImage = (): FakeImage => {
      const img: FakeImage = {
        x: 0, y: 0, tint: 0, scale: 1, depth: 0, alpha: 1, visible: true,
        setPosition(x, y) { img.x = x; img.y = y; return img; },
        setTint(t) { img.tint = t; return img; },
        setBlendMode() { return img; },
        setScale(s) { img.scale = s; return img; },
        setDepth(d) { img.depth = d; return img; },
        setAlpha(a) { img.alpha = a; return img; },
        setVisible(v) { img.visible = v; return img; },
        destroy() { /* noop */ },
      };
      images.push(img);
      return img;
    };
    const fakeRect = {
      setOrigin: () => fakeRect,
      setDepth: () => fakeRect,
      setFillStyle: () => fakeRect,
      setPosition: () => fakeRect,
      setSize: () => fakeRect,
      destroy: () => undefined,
    };
    const firstJetty = JETTIES[0];
    if (firstJetty === undefined) throw new Error('no jetty');
    const center = worldToScreen(firstJetty.c0 + 4, firstJetty.r0 + 1);
    const scene = {
      cameras: { main: { worldView: { x: center.x - 1000, y: center.y - 1000, right: center.x + 1000, bottom: center.y + 1000, width: 2000, height: 2000 } } },
      add: {
        rectangle: () => fakeRect,
        image: makeImage,
      },
    } as unknown as ConstructorParameters<typeof NightLights>[0];

    const lights = new NightLights(scene, 5, 15);
    lights.update({ x: firstJetty.c0 + 4, y: firstJetty.r0 + 1 });

    // `images[0]` is the soft player aura; pairs after it are (pool, bulb) for each visible lamp.
    const visiblePools = images.slice(1).filter((img, idx) => idx % 2 === 0 && img.visible);
    const visibleBulbs = images.slice(1).filter((img, idx) => idx % 2 === 1 && img.visible);
    expect(visiblePools.length).toBeGreaterThan(0);
    expect(visiblePools.some((p) => p.depth > 15 && p.alpha > 0.3 && p.alpha < 0.4)).toBe(true);
    expect(visibleBulbs.every((b) => b.depth === 15.5 && b.scale >= 1 * ART_SCALE)).toBe(true);
    lights.destroy();
  });
});
