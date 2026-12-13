import { describe, expect, it } from 'vitest';
import { ISLAND_JETTY, ISLAND_OBJECTIVES, ISLAND_WALLS, PREVIEW_ISLAND, atIslandFerry, behindBuilding, islandObjectiveProgress, nearbyObjectivePoint, onIslandJetty, onPreviewIsland, walkableOnIsland, type PreviewIslandId } from '../src/explore/islandObjectives.js';
import { FIND_REACH, ISLAND_FINDS } from '../src/explore/islandFinds.js';
import { beyondBuilding, clearOnIsland, gatePiers, islandProps, inDeepLagoon, islandSolids, lagoonStones, stepOnIsland, type Spot } from '../src/explore/islandLayout.js';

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

describe('solid things on the islands', () => {
  const islands = Object.keys(ISLAND_OBJECTIVES) as PreviewIslandId[];
  const STEP = 0.2;

  const reachableFrom = (start: Spot, island: PreviewIslandId): Spot[] => {
    const seen = new Set<string>(['0,0']);
    const queue: (readonly [number, number])[] = [[0, 0]];
    const spots: Spot[] = [];
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      const [i, j] = next;
      spots.push({ x: start.x + i * STEP, y: start.y + j * STEP });
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const key = `${String(i + di)},${String(j + dj)}`;
        if (seen.has(key) || !clearOnIsland({ x: start.x + (i + di) * STEP, y: start.y + (j + dj) * STEP }, island)) continue;
        seen.add(key);
        queue.push([i + di, j + dj]);
      }
    }
    return spots;
  };

  const walk = (from: Spot, step: Spot, steps: number, island: PreviewIslandId): Spot[] => {
    const path = [from];
    for (let i = 0; i < steps; i++) path.push(stepOnIsland(path.at(-1) ?? from, step, island));
    return path;
  };

  it('stops a guardian walking into any tree, lamp, rock or pier, from every side', () => {
    for (const island of islands) {
      for (const solid of islandSolids(island)) {
        for (let q = 0; q < 8; q++) {
          const a = (q / 8) * Math.PI * 2;
          const start = { x: solid.x + Math.cos(a) * (solid.r + 0.4), y: solid.y + Math.sin(a) * (solid.r + 0.4) };
          if (!clearOnIsland(start, island)) continue;
          for (const at of walk(start, { x: -Math.cos(a) * 0.08, y: -Math.sin(a) * 0.08 }, 30, island)) expect(clearOnIsland(at, island), `${island} ${solid.x.toFixed(1)},${solid.y.toFixed(1)}`).toBe(true);
        }
      }
    }
  });

  it('makes every standing tree, lamp and gate solid', () => {
    for (const island of islands) {
      const standing = islandProps(island).filter((prop) => ['tree', 'pine', 'palm', 'cypress', 'lamp', 'rock', 'relay'].includes(prop.kind));
      for (const prop of standing) expect(clearOnIsland(prop, island), `${island} ${prop.kind}`).toBe(false);
      for (const gate of islandProps(island).filter((prop) => prop.kind === 'gate')) {
        for (const pier of gatePiers(gate)) expect(clearOnIsland(pier, island), `${island} pier`).toBe(false);
        expect(clearOnIsland(gate, island), `${island} gateway`).toBe(true);
      }
    }
  });

  it('slides a guardian around a trunk they brush against instead of holding them', () => {
    const tree = islandSolids('mint')[0];
    if (tree === undefined) throw new Error('Mint Island has no trees');
    const path = walk({ x: tree.x - 1.2, y: tree.y + 0.15 }, { x: 0.08, y: 0 }, 40, 'mint');
    expect(path.at(-1)?.x).toBeGreaterThan(tree.x + 1);
  });

  it('walks straight up the avenue from the jetty, through the gate, to the court', () => {
    for (const island of islands) expect(walk(ISLAND_JETTY.arrive, { x: 0, y: -0.08 }, 160, island).some((at) => at.y < 22), island).toBe(true);
  });

  it('leaves a way from the spawn to the ferry, every objective and every find', () => {
    for (const island of islands) {
      const spots = reachableFrom(PREVIEW_ISLAND.spawn, island);
      const near = (to: Spot, reach: number): boolean => spots.some((s) => Math.hypot(s.x - to.x, s.y - to.y) <= reach);
      expect(near(ISLAND_JETTY.at, 0.5), `${island} ferry`).toBe(true);
      for (const point of ISLAND_OBJECTIVES[island].points) expect(near(point, 1.2), `${island} ${point.id}`).toBe(true);
      for (const find of ISLAND_FINDS.filter((f) => f.island === island)) expect(near(find.at, FIND_REACH - 0.3), `${island} ${find.id}`).toBe(true);
    }
  });

  it('keeps guardians out of the reef lagoon, except across its stepping stones', () => {
    const lagoon = { x: 22.5, y: 18.2 };
    expect(inDeepLagoon(lagoon)).toBe(true);
    expect(clearOnIsland(lagoon, 'reef')).toBe(false);
    expect(clearOnIsland(lagoon, 'council')).toBe(true);
    for (const stone of lagoonStones()) expect(clearOnIsland(stone, 'reef'), `stone ${stone.y.toFixed(1)}`).toBe(true);
    expect(walk({ x: 20, y: 25 }, { x: 0, y: -0.08 }, 170, 'reef').at(-1)?.y).toBeLessThan(13);
    const strayed = walk({ x: 20, y: 18.2 }, { x: 0.08, y: 0 }, 40, 'reef');
    for (const [i, at] of strayed.entries()) {
      expect(inDeepLagoon(at)).toBe(false);
      expect(Math.hypot(at.x - (strayed[i - 1] ?? at).x, at.y - (strayed[i - 1] ?? at).y)).toBeLessThan(0.2);
    }
  });

  it('counts only what stands north or west of a building as beyond it', () => {
    expect(beyondBuilding('mint', { x: 24.8, y: 10.6 })).toBe(true);
    expect(beyondBuilding('mint', { x: 12, y: 14 })).toBe(true);
    expect(beyondBuilding('mint', { x: 20, y: 20.8 })).toBe(false);
    expect(beyondBuilding('council', { x: 20, y: 10 })).toBe(false);
  });
});
