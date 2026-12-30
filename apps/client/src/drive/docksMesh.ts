// What is painted on the air and the water of the Reef Docks for the car view: the glow round the lights on the moles, and the
// foam where the sea meets the breakwater. All that stands there is models: along the quays in quayside.ts, the co-op's and
// the boatyard's gear in coopYard.ts, the terminal in terminalWorks.ts, the open yards and the breakwater in openYards.ts.
import { drawMoleGlow, quayFixtures } from '../city/quayArt.js';
import type { G } from '../city/scrapShapes.js';
import type { MeshWriter } from './mesh.js';
import { beforeEdge, heapedEdges } from './openYards.js';
import { addShade } from './roundShapes.js';
import { SEA_LEVEL } from './types.js';

/** Replays a drawing with its ground at height `z`. */
type Solid = (draw: (g: G) => void, x: number, y: number, z: number) => void;

// From the street the lights on the moles glow in rings one over the other, each this many times as wide as drawn.
const GLOWS = [1, 1.5, 2.2] as const;
// The foam before each tile of the breakwater: how far out its middle lies, how far it reaches along and out, how white it is.
const FOAM = { out: 0.68, along: 0.78, wide: 0.5, white: 0.5, color: 0xe9f6f4, over: 0.004 } as const;

/**
 * Adds whatever is painted of the docks in one block of the city, a piece at a time. `here` tells whether a tile lies in the
 * block and `ground` how high a place is.
 */
export function* addDocks(out: MeshWriter, here: (c: number, r: number) => boolean, solid: Solid, ground: (x: number, y: number) => number): Generator<undefined, void> {
  const at = (x: number, y: number): boolean => here(Math.floor(x), Math.floor(y));
  for (const { kind, x, y, color } of quayFixtures(false)) if (kind === 'beacon' && color !== undefined && at(x, y)) solid((g) => { for (const wide of GLOWS) drawMoleGlow(g, x, y, color, wide); }, 0, 0, ground(x, y));
  yield;
  for (const edge of heapedEdges()) {
    if (!here(edge.c, edge.r)) continue;
    const [x, y] = beforeEdge(edge, FOAM.out);
    const [rx, ry] = edge.dr === 0 ? [FOAM.wide, FOAM.along] : [FOAM.along, FOAM.wide];
    addShade(out, x, y, SEA_LEVEL + FOAM.over, rx, ry, FOAM.white, FOAM.color);
  }
}
