export type PreviewIslandId = 'mint' | 'signing' | 'council' | 'watchtower' | 'reef';

export interface IslandProgress {
  readonly objective: string;
  readonly progress: number;
  readonly total: number;
  readonly complete: boolean;
  readonly prompt: string;
  readonly action: string | null;
  readonly canInteract: boolean;
}

export interface InteractionPoint {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly action: string;
  /** Half the width of the ring on the ground around it, in screen pixels. */
  readonly ring?: number;
  /** How high its arrow floats, in art units, clear of what stands there. */
  readonly lift?: number;
  /** True where furniture stands on part of its ring, which then shows faintly through it. */
  readonly through?: boolean;
}

export interface IslandObjective {
  readonly title: string;
  readonly target: number;
  readonly complete: string;
  readonly points: readonly InteractionPoint[];
}

export const PREVIEW_ISLAND = Object.freeze({
  center: Object.freeze({ x: 20, y: 20 }),
  drawRadius: Object.freeze({ x: 16.4, y: 13 }),
  walkRadius: Object.freeze({ x: 15.2, y: 12 }),
  spawn: Object.freeze({ x: 20, y: 27.5 }),
});

/** The ferry jetty on every explorer island's south shore: its boards, the boarding spot, where arrivals step off, the
 * moored ferry and the departures board. */
export const ISLAND_JETTY = Object.freeze({
  pier: Object.freeze({ left: 19.35, top: 31.4, width: 1.3, height: 4.9 }),
  at: Object.freeze({ x: 20, y: 35.4 }),
  arrive: Object.freeze({ x: 20, y: 33.2 }),
  ship: Object.freeze({ x: 21.25, y: 35.3, heading: 's' as const }),
  sign: Object.freeze({ x: 18.7, y: 31.9 }),
});

/** True when a world position lies inside the walkable bounds of an Explore preview island. */
export function onPreviewIsland(point: Readonly<{ x: number; y: number }>, margin = 0): boolean {
  const rx = PREVIEW_ISLAND.walkRadius.x - margin;
  const ry = PREVIEW_ISLAND.walkRadius.y - margin;
  const dx = (point.x - PREVIEW_ISLAND.center.x) / rx;
  const dy = (point.y - PREVIEW_ISLAND.center.y) / ry;
  return dx * dx + dy * dy <= 1;
}

/** True when a world position stands on the boards of the island's ferry jetty. */
export function onIslandJetty(point: Readonly<{ x: number; y: number }>): boolean {
  const { left, top, width, height } = ISLAND_JETTY.pier;
  return point.x >= left + 0.16 && point.x <= left + width - 0.16 && point.y >= top && point.y <= top + height - 0.22;
}

/** A solid footprint in world tiles: west, north, east and south edges. */
export type Footprint = readonly [number, number, number, number];

/** Each island's walls and other things a guardian walks around; the first is its main building, where it has one. */
export const ISLAND_WALLS: Readonly<Record<PreviewIslandId, readonly Footprint[]>> = {
  mint: [[15.9, 11.9, 24.1, 17.1], [14.6, 15.3, 16.6, 17.3], [23.4, 15.3, 25.4, 17.3]],
  signing: [[13.2, 12.3, 26.8, 17.5], [17.1, 17.4, 22.9, 20.1]],
  council: [],
  watchtower: [[17.9, 13.3, 22.1, 17.5]],
  reef: [],
};

/** True when a guardian may stand at a world position: on the island or its jetty, and outside `island`'s walls if given. */
export function walkableOnIsland(point: Readonly<{ x: number; y: number }>, island?: PreviewIslandId): boolean {
  if (!onPreviewIsland(point) && !onIslandJetty(point)) return false;
  if (island === undefined) return true;
  return !ISLAND_WALLS[island].some(([x0, y0, x1, y1]) => point.x > x0 && point.x < x1 && point.y > y0 && point.y < y1);
}

/** True when a guardian is close behind the island's main building, where its walls would hide them. */
export function behindBuilding(island: PreviewIslandId, point: Readonly<{ x: number; y: number }>): boolean {
  const [main] = ISLAND_WALLS[island];
  return main !== undefined && point.x < main[2] && point.y < main[3] && (point.x <= main[0] || point.y <= main[1]) && point.x > main[0] - 4 && point.y > main[1] - 4;
}

/** True when a guardian stands close enough to the jetty's ferry to board it. */
export function atIslandFerry(point: Readonly<{ x: number; y: number }>, reach: number): boolean {
  return Math.hypot(point.x - ISLAND_JETTY.at.x, point.y - ISLAND_JETTY.at.y) <= reach;
}

export const ISLAND_OBJECTIVES: Readonly<Record<PreviewIslandId, IslandObjective>> = {
  mint: {
    title: 'Prepare an ecash issuance batch',
    target: 3,
    complete: 'Batch ready: blinded notes verified and denominated.',
    points: [
      { id: 'pavilion', x: 10.2, y: 20.5, action: 'Verify blind signatures', lift: 100 },
      { id: 'vault', x: 20, y: 20.8, action: 'Authorize the mint batch', ring: 122 },
      { id: 'notes', x: 28.8, y: 20.6, action: 'Check note denominations', ring: 112 },
    ],
  },
  signing: {
    title: 'Reach the signing threshold',
    target: 3,
    complete: 'Threshold reached: the withdrawal can proceed.',
    points: [14.6, 18.2, 21.8, 25.4].map((x, index) => ({ id: `key-${String(index + 1)}`, x, y: 19.6, action: `Add guardian signature ${String(index + 1)}`, lift: 92, through: index === 1 || index === 2 })),
  },
  council: {
    title: 'Review evidence and cast a ballot',
    target: 3,
    complete: 'Ballot sealed: the council has recorded your decision.',
    points: [
      { id: 'honest-evidence', x: 9.6, y: 15.6, action: 'Review honest evidence', lift: 124 },
      { id: 'byzantine-evidence', x: 30.4, y: 15.6, action: 'Review Byzantine evidence', lift: 124 },
      { id: 'ballot', x: 20, y: 18, action: 'Seal your council ballot', ring: 156 },
    ],
  },
  watchtower: {
    title: 'Repair both network relays',
    target: 2,
    complete: 'Partition repaired: the federation can communicate again.',
    points: [
      { id: 'west-relay', x: 10.2, y: 21.4, action: 'Repair west relay', ring: 92, lift: 96 },
      { id: 'east-relay', x: 29.8, y: 21.4, action: 'Repair east relay', ring: 92, lift: 96 },
    ],
  },
  reef: {
    title: 'Open a Lightning route',
    target: 3,
    complete: 'Route open: the gateway has enough outbound liquidity.',
    points: [
      { id: 'entry-channel', x: 14.2, y: 22.8, action: 'Fund entry channel', lift: 72 },
      { id: 'middle-channel', x: 20.4, y: 24.8, action: 'Balance middle channel', lift: 72 },
      { id: 'exit-channel', x: 26.2, y: 23.0, action: 'Open exit channel', lift: 72 },
    ],
  },
};

export function nearbyObjectivePoint(
  objective: IslandObjective,
  completed: ReadonlySet<string>,
  position: Readonly<{ x: number; y: number }>,
  range = 1.55,
): InteractionPoint | null {
  if (completed.size >= objective.target) return null;
  let nearest: { point: InteractionPoint; distance: number } | null = null;
  for (const point of objective.points) {
    if (completed.has(point.id)) continue;
    const distance = Math.hypot(point.x - position.x, point.y - position.y);
    if (distance <= range && (nearest === null || distance < nearest.distance)) nearest = { point, distance };
  }
  return nearest?.point ?? null;
}

export function islandObjectiveProgress(
  objective: IslandObjective,
  completed: ReadonlySet<string>,
  position: Readonly<{ x: number; y: number }>,
): IslandProgress {
  const progress = Math.min(completed.size, objective.target);
  const complete = progress >= objective.target;
  const point = complete ? null : nearbyObjectivePoint(objective, completed, position);
  return {
    objective: objective.title,
    progress,
    total: objective.target,
    complete,
    prompt: complete ? objective.complete : point === null ? 'Follow a glowing marker, then interact.' : point.action,
    action: point?.action ?? null,
    canInteract: point !== null,
  };
}
