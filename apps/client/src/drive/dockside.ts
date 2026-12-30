// What stands, floats and works in the Reef Docks as models from Blender: every piece says which model it is, where it
// stands and how it moves; here they are put in the street. The pieces themselves are listed in quayside.ts, coopYard.ts,
// terminalWorks.ts and openYards.ts.
import { coopPieces } from './coopYard.js';
import { finishLooks } from './finishes.js';
import { groundHeight } from './ground.js';
import type { MeshWriter } from './mesh.js';
import { yardPieces } from './openYards.js';
import { quayPieces } from './quayside.js';
import { addShade } from './roundShapes.js';
import { bonesAtRest } from './sculpt.js';
import type { Sculpted } from './sculptPass.js';
import type { SculptShelf } from './shelf.js';
import { terminalPieces } from './terminalWorks.js';
import { SEA_LEVEL } from './types.js';

/** Where a piece that moves is at a moment, as far as that is not where it always stands. */
export interface Stand {
  readonly x?: number;
  readonly y?: number;
  /** Tiles above what it stands on. */
  readonly up?: number;
  readonly heading?: number;
}

/** One model standing, floating or working in the docks. */
export interface DockPiece {
  /** The name of its file, without `.bin`. */
  readonly model: string;
  readonly x: number;
  readonly y: number;
  /** Radians, 0 facing east and turning south. */
  readonly heading: number;
  /** What it stands on: the ground there, the sea, or a height in tiles. */
  readonly on: 'ground' | 'sea' | number;
  /** The soft shade at its foot: how far it reaches along and across, in tiles, and how deep it is. */
  readonly shade?: readonly [along: number, across: number, deep: number];
  /** For what moves: where it is `seconds` into the docks' day, setting its `bones`, which are at rest and named as in its file. */
  readonly moves?: (seconds: number, bones: Float32Array, names: readonly string[]) => Stand;
}

/** The moment the docks stand still at for those who ask for less motion. */
export const STILL_AT = 9;
// A model that has just come fades in over this many seconds.
const COME_S = 0.35;
// What is smaller on the page than one part in this many of how far off it is, is left out.
const SMALLEST = 190;
// From how many tiles off a model is fetched, by how its name begins: at once what stands out over the roofs, the stacks in
// the yards from further off than the rest, and all else once somebody is near enough to make it out.
const FETCHED_FROM = [['dock-ship', Infinity], ['dock-crane', Infinity], ['dock-box-', Infinity], ['dock-floodlight', Infinity], ['dock-yacht-', Infinity], ['dock-light-', Infinity], ['dock-davit', Infinity], ['dock-buoys', Infinity], ['dock-yard-', 55]] as const;
const FETCHED_NEAR = 30;

let all: readonly DockPiece[] | undefined;

/** Every piece of the docks. */
export function dockPiecesInStreet(): readonly DockPiece[] {
  all ??= [...quayPieces(), ...coopPieces(), ...terminalPieces(), ...yardPieces()];
  return all;
}

/** From how many tiles off a model is worth fetching. */
export const fetchedFrom = (model: string): number => FETCHED_FROM.find(([start]) => model.startsWith(start))?.[1] ?? FETCHED_NEAR;

const floorOf = ({ on, x, y }: DockPiece): number => (on === 'ground' ? groundHeight(x, y) : on === 'sea' ? SEA_LEVEL : on);

/** Adds the soft shade at the feet of the pieces standing in one block of the city. */
export function addDockShade(out: MeshWriter, here: (x: number, y: number) => boolean): void {
  for (const piece of dockPiecesInStreet()) {
    if (piece.shade === undefined || !here(piece.x, piece.y)) continue;
    const [along, across, deep] = piece.shade;
    const [c, s] = [Math.abs(Math.cos(piece.heading)), Math.abs(Math.sin(piece.heading))];
    addShade(out, piece.x, piece.y, floorOf(piece) + 0.007, along * c + across * s, along * s + across * c, deep);
  }
}

interface Placed {
  readonly piece: DockPiece;
  readonly floor: number;
  readonly bones: Float32Array | null;
}

/** Puts the docks' models in the street, each once it is here. */
export class Dockside {
  readonly #shelf: Pick<SculptShelf, 'get' | 'looks'>;
  readonly #placed: readonly Placed[];
  // The models somebody has come near enough to; from then on they are drawn as far off as they can be seen.
  readonly #wanted = new Set<string>();

  constructor(shelf: Pick<SculptShelf, 'get' | 'looks'>, pieces: readonly DockPiece[] = dockPiecesInStreet()) {
    this.#shelf = shelf;
    this.#placed = pieces.map((piece) => ({ piece, floor: floorOf(piece), bones: piece.moves === undefined ? null : bonesAtRest() }));
  }

  /** Adds the models that can be seen from a place to `out`; `far` is how many tiles off any of them is still looked for. */
  add(out: Sculpted[], eye: { readonly x: number; readonly y: number }, seconds: number, { calm, dark, far }: { readonly calm: boolean; readonly dark: boolean; readonly far: number }): void {
    for (const { piece, floor, bones } of this.#placed) {
      const away = Math.hypot(piece.x - eye.x, piece.y - eye.y);
      if (away > far) continue;
      if (!this.#wanted.has(piece.model)) {
        if (away > fetchedFrom(piece.model)) continue;
        this.#wanted.add(piece.model);
      }
      const model = this.#shelf.get(piece.model);
      if (model === null) continue;
      const { x0, y0, x1, y1, top } = model.sculpt.box;
      if (away > SMALLEST * Math.max(top, x1 - x0, y1 - y0)) continue;
      const stand = bones === null ? undefined : piece.moves?.(calm ? STILL_AT : seconds, bones, model.bones);
      out.push({
        sculpt: model.sculpt,
        x: stand?.x ?? piece.x, y: stand?.y ?? piece.y, z: floor + (stand?.up ?? 0), heading: stand?.heading ?? piece.heading,
        scale: 1, alpha: Math.max(0, Math.min(1, (seconds - model.since) / COME_S)),
        looks: this.#shelf.looks(model, `dock ${piece.model} ${String(dark)}`, () => finishLooks(model.slots, dark)),
        ...(bones === null ? {} : { bones }),
      });
    }
  }
}
