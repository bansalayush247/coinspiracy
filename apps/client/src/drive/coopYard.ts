// The fishermen's co-op and the boatyard in the street view: nets, pots, boxes of fish, boats ashore and all else that stands
// about there. The models come from tools/blender/coopYard.py. What stirs in the wind stirs on bones of its own.
import { DOCK_GEAR, type DockGearKind } from '@byzantine-council/shared/city';
import type { DockPiece } from './dockside.js';
import { setBone } from './sculptPass.js';

/** One of the shapes a kind of gear comes in, and how it stands and stirs. */
interface Design extends Pick<DockPiece, 'model' | 'moves'> {
  readonly shade: NonNullable<DockPiece['shade']>;
  /** Radians it is turned from facing east. */
  readonly heading?: number;
}

type Place = readonly [ahead: number, side: number];
type Stir = (seconds: number, bones: Float32Array, bone: number) => void;

const UP = [0, 0, 1] as const;

// ---------- What the wind moves ----------

// How high what hangs is hung, as in coopYard.py.
const HUNG = { nets: 1.56, hook: 2.115, hem: 1.115 } as const;
// Tiles that what hangs leans over for every tile it hangs down.
const NET_LEANS = 0.02;
const HOOK_SWINGS = { ahead: 0.022, side: 0.013, pace: 1.9 } as const;
const HEM_LIFTS = { most: 0.13, pace: 2.6 } as const;
// The nets on the rack take the wind one after another.
const NET_LAG = 0.8;
// The middles of the masts' slack lines and of the pennant's mast, as in coopYard.py.
const SLOOP_LINE: Place = [0.2075, -0.0275];
const CUTTER_LINE: Place = [0.2025, 0.0275];
const CUTTER_MAST: Place = [0.16, 0];
// How much of its bow a slack line keeps on the average, and how much that changes as it beats.
const BEATS = { bow: 0.45, by: 0.55, pace: 6.4 } as const;
const PENNANT = { swings: 0.34, flutters: 0.1, pace: 5.2 } as const;

/** The light wind over the docks, from -1 to 1. */
const breeze = (seconds: number, lag = 0): number => (Math.sin(seconds * 0.61 - lag) + Math.sin(seconds * 0.97 - lag * 1.7)) / 2;

/** Leans what hangs from a height, so many tiles ahead and to the side for every tile it hangs down. */
function hang(bones: Float32Array, bone: number, from: number, ahead: number, side: number): void {
  setBone(bones, bone, [1, 0, 0], [0, 1, 0], [-ahead, -side, 1], [ahead * from, side * from, 0]);
}

const net = (i: number): Stir => (seconds, bones, bone) => { hang(bones, bone, HUNG.nets, 0, NET_LEANS * breeze(seconds, i * NET_LAG)); };

const hook: Stir = (seconds, bones, bone) => {
  const { ahead, side, pace } = HOOK_SWINGS;
  const wide = 0.7 + 0.3 * breeze(seconds);
  hang(bones, bone, HUNG.hook, ahead * wide * Math.sin(seconds * pace), side * wide * Math.cos(seconds * pace));
};

const hem: Stir = (seconds, bones, bone) => {
  const blown = (1 + breeze(seconds)) / 2;
  hang(bones, bone, HUNG.hem, 0, HEM_LIFTS.most * blown * (0.6 + 0.4 * Math.sin(seconds * HEM_LIFTS.pace)));
};

/** A slack line beating beside its mast: it is drawn in to the line between its two ends and out again. */
const line = ([x, y]: Place, lag: number): Stir => (seconds, bones, bone) => {
  const out = BEATS.bow + BEATS.by * Math.sin(seconds * BEATS.pace + lag) * (0.6 + 0.4 * breeze(seconds, lag));
  setBone(bones, bone, [out, 0, 0], [0, out, 0], UP, [x * (1 - out), y * (1 - out), 0]);
};

const pennant = ([x, y]: Place): Stir => (seconds, bones, bone) => {
  const way = PENNANT.swings * breeze(seconds) + PENNANT.flutters * Math.sin(seconds * PENNANT.pace);
  const [c, s] = [Math.cos(way), Math.sin(way)];
  setBone(bones, bone, [c, s, 0], [-s, c, 0], UP, [x - x * c + y * s, y - x * s - y * c, 0]);
};

const stirring = (parts: Readonly<Record<string, Stir>>): NonNullable<DockPiece['moves']> => (seconds, bones, names) => {
  for (const [name, stir] of Object.entries(parts)) stir(seconds, bones, names.indexOf(name));
  return {};
};

// ---------- What stands where ----------

/** The shapes of each kind; the first piece of a kind on the map has the first shape, the second the next. */
const DESIGNS: Readonly<Record<Exclude<DockGearKind, 'forklift'>, readonly [Design, ...Design[]]>> = {
  // The rack is built lying east and stands along the yard.
  nets: [{ model: 'dock-net-rack', heading: Math.PI / 2, shade: [1.5, 0.5, 0.3], moves: stirring({ net0: net(0), net1: net(1), net2: net(2) }) }],
  pots: [{ model: 'dock-creels', shade: [1, 0.55, 0.42] }, { model: 'dock-frame-pots', shade: [1, 0.55, 0.36] }],
  fish: [{ model: 'dock-fish-boxes', shade: [1.05, 0.52, 0.42] }],
  dinghy: [{ model: 'dock-dinghy-clinker', shade: [1, 0.5, 0.4] }, { model: 'dock-dinghy-trolley', shade: [1, 0.52, 0.4] }],
  davit: [{ model: 'dock-davit', shade: [0.36, 0.34, 0.4], moves: stirring({ fall: hook }) }],
  tubs: [{ model: 'dock-ice-tubs', shade: [1.08, 0.52, 0.42] }],
  floats: [{ model: 'dock-floats', shade: [0.56, 0.52, 0.42] }],
  buoys: [{ model: 'dock-buoys', shade: [1, 0.52, 0.42] }],
  anchor: [{ model: 'dock-anchor', shade: [0.54, 0.46, 0.36] }],
  yacht: [
    { model: 'dock-yacht-sloop', shade: [1.4, 0.8, 0.42], moves: stirring({ slap: line(SLOOP_LINE, 0) }) },
    { model: 'dock-yacht-cutter', shade: [1.4, 0.85, 0.42], moves: stirring({ slap: line(CUTTER_LINE, 2), flap: hem, flag: pennant(CUTTER_MAST) }) },
  ],
};

/** What stands in the co-op's yard, along the quays beside it and on the shore road; the forklift is the terminal's. */
export function coopPieces(): readonly DockPiece[] {
  const met = new Map<DockGearKind, number>();
  return DOCK_GEAR.flatMap(({ kind, box: { c0, r0, c1, r1 } }): DockPiece[] => {
    if (kind === 'forklift') return [];
    const nth = met.get(kind) ?? 0;
    met.set(kind, nth + 1);
    const designs = DESIGNS[kind];
    const { heading = 0, ...design } = designs[nth % designs.length] ?? designs[0];
    return [{ ...design, x: (c0 + c1 + 1) / 2, y: (r0 + r1 + 1) / 2, heading, on: 'ground' }];
  });
}
