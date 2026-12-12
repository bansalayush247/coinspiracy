import { describe, expect, it } from 'vitest';
import { ISLAND_JETTY, ISLAND_OBJECTIVES, PREVIEW_ISLAND, atIslandFerry, islandObjectiveProgress, nearbyObjectivePoint, onIslandJetty, onPreviewIsland, walkableOnIsland } from '../src/explore/islandObjectives.js';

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
