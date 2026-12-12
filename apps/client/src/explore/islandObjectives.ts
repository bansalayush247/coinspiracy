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
  ship: Object.freeze({ x: 21.25, y: 35.3, heading: 's' as const, seed: 7 }),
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

/** True when a guardian may stand at a world position on an explorer island: on the island or out on its jetty. */
export function walkableOnIsland(point: Readonly<{ x: number; y: number }>): boolean {
  return onPreviewIsland(point) || onIslandJetty(point);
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
      { id: 'pavilion', x: 10.2, y: 20.5, action: 'Verify blind signatures' },
      { id: 'vault', x: 20, y: 20.8, action: 'Authorize the mint batch' },
      { id: 'notes', x: 28.8, y: 20.6, action: 'Check note denominations' },
    ],
  },
  signing: {
    title: 'Reach the signing threshold',
    target: 3,
    complete: 'Threshold reached: the withdrawal can proceed.',
    points: [14.6, 18.2, 21.8, 25.4].map((x, index) => ({ id: `key-${String(index + 1)}`, x, y: 19.6, action: `Add guardian signature ${String(index + 1)}` })),
  },
  council: {
    title: 'Review evidence and cast a ballot',
    target: 3,
    complete: 'Ballot sealed: the council has recorded your decision.',
    points: [
      { id: 'honest-evidence', x: 9.6, y: 15.6, action: 'Review honest evidence' },
      { id: 'byzantine-evidence', x: 30.4, y: 15.6, action: 'Review Byzantine evidence' },
      { id: 'ballot', x: 20, y: 18, action: 'Seal your council ballot' },
    ],
  },
  watchtower: {
    title: 'Repair both network relays',
    target: 2,
    complete: 'Partition repaired: the federation can communicate again.',
    points: [
      { id: 'west-relay', x: 10.2, y: 21.4, action: 'Repair west relay' },
      { id: 'east-relay', x: 29.8, y: 21.4, action: 'Repair east relay' },
    ],
  },
  reef: {
    title: 'Open a Lightning route',
    target: 3,
    complete: 'Route open: the gateway has enough outbound liquidity.',
    points: [
      { id: 'entry-channel', x: 14.2, y: 22.8, action: 'Fund entry channel' },
      { id: 'middle-channel', x: 20.4, y: 24.8, action: 'Balance middle channel' },
      { id: 'exit-channel', x: 26.2, y: 23.0, action: 'Open exit channel' },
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
