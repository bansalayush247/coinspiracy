// The containers stacked in the docks' open yards and the quarried rock heaped along the breakwater, for the street view. The
// models come from tools/blender/yardBoxes.py and tools/blender/breakwater.py; where they stand is what the city's own
// drawings say.
import { CONTAINER_STACKS } from '@byzantine-council/shared/city';
import { boxesOf } from '../city/containerArt.js';
import { rockyEdges, wallGearAt, type RockyEdge } from '../city/quayArt.js';
import type { DockPiece } from './dockside.js';
import { groundHeight } from './ground.js';

/** The line each livery of `LIVERIES` belongs to, as its models are named; two of them carry no name but their colour's. */
export const LINES = ['vance', 'gannet', 'halyard', 'tern', 'solan', 'heron', 'kelpie', 'rust', 'brine', 'ochre'] as const;
/** How many different heaps of rock there are. */
export const HEAPS = 5;

// How far the soft shade round a box reaches past its ends, how far across, and how deep it is.
const SHADE = { past: 0.16, across: 0.52, deep: 0.44 } as const;
// So many heaps further on than its neighbour's is the next one's shape, so that no two alike lie side by side.
const HEAP_STEP = 2;

function stackPieces(): readonly DockPiece[] {
  return CONTAINER_STACKS.flatMap((stack, place) => boxesOf(stack).map(({ at: [x, y, z], long, livery }, tier): DockPiece => ({
    model: `dock-yard-${LINES[livery] ?? LINES[0]}-${String(stack.box.c1 - stack.box.c0 + 1)}`,
    x, y,
    // Their doors look either way, as they were set down.
    heading: (place + tier) % 2 === 0 ? 0 : Math.PI,
    on: groundHeight(x, y) + z,
    ...(tier === 0 ? { shade: [long / 2 + SHADE.past, SHADE.across, SHADE.deep] as const } : {}),
  })));
}

/** The middle of an edge of the breakwater, moved `out` tiles to sea. */
export const beforeEdge = ({ c, r, dc, dr }: RockyEdge, out = 0): readonly [x: number, y: number] => [c + 0.5 + dc * (0.5 + out), r + 0.5 + dr * (0.5 + out)];

/** The edges with rock before them: all but where a ladder goes down to the water. */
export const heapedEdges = (): readonly RockyEdge[] => rockyEdges().filter(({ c, r, dr }) => !(dr === 1 && wallGearAt(c, r)?.kind === 'ladder'));

function rockPieces(): readonly DockPiece[] {
  const edges = rockyEdges();
  const wetSide = (of: RockyEdge, dc: number, dr: number): boolean => edges.some((e) => e.c === of.c && e.r === of.r && e.dc === dc && e.dr === dr);
  const heaps = heapedEdges().map((edge, i): DockPiece => {
    const [x, y] = beforeEdge(edge);
    // The model's far side looks out to sea.
    return { model: `dock-rocks-${String((i * HEAP_STEP) % HEAPS)}`, x, y, heading: Math.atan2(edge.dc, -edge.dr), on: 'sea' };
  });
  const corners = edges.filter((edge) => wetSide(edge, edge.dr, -edge.dc)).map(({ c, r, dc, dr }): DockPiece => ({
    model: 'dock-rocks-corner', x: c + 0.5 + (dc + dr) / 2, y: r + 0.5 + (dr - dc) / 2, heading: Math.atan2(dr, dc), on: 'sea',
  }));
  return [...heaps, ...corners];
}

/** What stands in the open yards and lies along the breakwater. */
export function yardPieces(): readonly DockPiece[] {
  return [...stackPieces(), ...rockPieces()];
}
