import { describe, expect, it } from 'vitest';
import { ISLAND_JETTY, ISLAND_OBJECTIVES, ISLAND_WALLS, PREVIEW_ISLAND, atIslandFerry, behindBuilding, islandObjectiveProgress, nearbyObjectivePoint, onIslandJetty, onPreviewIsland, walkableOnIsland, type PreviewIslandId } from '../src/explore/islandObjectives.js';
import { ISLAND_FINDS } from '../src/explore/islandFinds.js';

describe('island objectives', () => {
  it('gives every preview island a completable objective with unique walkable points', () => {
    expect(Object.keys(ISLAND_OBJECTIVES)).toEqual(['mint', 'signing', 'council', 'watchtower', 'reef']);
    for (const objective of Object.values(ISLAND_OBJECTIVES)) {
      expect(objective.target).toBeGreaterThan(0);
      expect(objective.target).toBeLessThanOrEqual(objective.points.length);
      expect(new Set(objective.points.map((point) => point.id)).size).toBe(objective.points.length);
      for (const point of objective.points) expect(onPreviewIsland(point), point.id).toBe(true);
    }
  });

  it('selects the closest unfinished point in interaction range', () => {
    const objective = ISLAND_OBJECTIVES.reef;
    expect(nearbyObjectivePoint(objective, new Set(), { x: 20.4, y: 24.8 })?.id).toBe('middle-channel');
    expect(nearbyObjectivePoint(objective, new Set(['middle-channel']), { x: 20.4, y: 24.8 })).toBeNull();
    expect(nearbyObjectivePoint(objective, new Set(), { x: 0, y: 0 })).toBeNull();
  });

  it('completes signing at three guardians without requiring all four', () => {
    const objective = ISLAND_OBJECTIVES.signing;
    const progress = islandObjectiveProgress(objective, new Set(['key-1', 'key-2', 'key-3']), { x: 0, y: 0 });
    expect(progress).toMatchObject({ progress: 3, total: 3, complete: true, canInteract: false });
    expect(progress.prompt).toContain('Threshold reached');
  });

  it('reports the nearby action before completion', () => {
    const objective = ISLAND_OBJECTIVES.watchtower;
    const progress = islandObjectiveProgress(objective, new Set(), { x: 10.2, y: 21.4 });
    expect(progress).toMatchObject({ progress: 0, total: 2, complete: false, canInteract: true, action: 'Repair west relay' });
  });
});

describe('island ferry jetty', () => {
  it('joins the island, so a guardian can walk from the beach out to the ferry', () => {
    const { pier } = ISLAND_JETTY;
    const mid = pier.left + pier.width / 2;
    const steps = 80;
    for (let i = 0; i <= steps; i++) {
      const y = PREVIEW_ISLAND.spawn.y + ((ISLAND_JETTY.at.y - PREVIEW_ISLAND.spawn.y) * i) / steps;
      expect(walkableOnIsland({ x: mid, y }), `y ${y.toFixed(2)}`).toBe(true);
    }
  });

  it('lands arrivals on the boards, outside the boarding reach', () => {
    expect(onIslandJetty(ISLAND_JETTY.arrive)).toBe(true);
    expect(atIslandFerry(ISLAND_JETTY.arrive, 1)).toBe(false);
    expect(atIslandFerry(ISLAND_JETTY.at, 1)).toBe(true);
  });

  it('keeps the moored ferry and the open water off limits', () => {
    expect(walkableOnIsland(ISLAND_JETTY.ship)).toBe(false);
    expect(walkableOnIsland({ x: ISLAND_JETTY.pier.left - 0.3, y: ISLAND_JETTY.at.y })).toBe(false);
    expect(walkableOnIsland({ x: ISLAND_JETTY.at.x, y: ISLAND_JETTY.pier.top + ISLAND_JETTY.pier.height + 0.2 })).toBe(false);
  });

  it('keeps every objective point and the spawn on the island itself', () => {
    expect(onPreviewIsland(PREVIEW_ISLAND.spawn)).toBe(true);
    for (const objective of Object.values(ISLAND_OBJECTIVES)) for (const point of objective.points) expect(onIslandJetty(point)).toBe(false);
  });
});

describe('island walls', () => {
  const islands = Object.keys(ISLAND_OBJECTIVES) as PreviewIslandId[];

  it('keeps guardians out of every building', () => {
    for (const island of islands) for (const [x0, y0, x1, y1] of ISLAND_WALLS[island]) expect(walkableOnIsland({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, island), island).toBe(false);
  });

  it('leaves the arrival spots, every objective and every find in the open', () => {
    for (const island of islands) {
      const finds = ISLAND_FINDS.filter((f) => f.island === island).map((f) => f.at);
      for (const spot of [PREVIEW_ISLAND.spawn, ISLAND_JETTY.arrive, ...finds]) expect(walkableOnIsland(spot, island), island).toBe(true);
      for (const point of ISLAND_OBJECTIVES[island].points) {
        const reachable = [0, 0.6, 1.2].some((r) => [0, 1, 2, 3].some((q) => walkableOnIsland({ x: point.x + r * Math.cos((q * Math.PI) / 2), y: point.y + r * Math.sin((q * Math.PI) / 2) }, island)));
        expect(reachable, `${island}:${point.id}`).toBe(true);
      }
    }
  });

  it('only counts a guardian north or west of the building as behind it', () => {
    expect(behindBuilding('mint', { x: 20, y: 11.4 })).toBe(true);
    expect(behindBuilding('mint', { x: 20, y: 20 })).toBe(false);
    expect(behindBuilding('mint', { x: 27, y: 14 })).toBe(false);
    expect(behindBuilding('council', { x: 20, y: 11.4 })).toBe(false);
  });
});
