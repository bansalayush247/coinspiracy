// What sets one car's cabin apart from the next: its colours and materials, the instruments, the wheel, what hangs from
// the mirror and what stands on the dashboard. Each of the city's car colours has a cabin of its own.

/** A cabin's own colours. */
export interface Trim {
  /** What the dashboard, doors and wheel are covered in. */
  readonly cover: number;
  readonly coverLit: number;
  readonly coverDark: number;
  /** The roof lining, visors and pillars. */
  readonly lining: number;
  readonly liningLit: number;
  /** The strip across the dashboard and doors. */
  readonly panel: number;
  readonly panelLit: number;
  readonly panelDark: number;
  /** Rims, rails, knobs and spokes. */
  readonly metal: number;
  readonly metalLit: number;
  readonly metalDark: number;
  /** Seams, marks and the lines that light up. */
  readonly thread: number;
}

/** The colours of a dial, by day and after dark. */
export interface Face {
  readonly lit: number;
  readonly mid: number;
  readonly edge: number;
  readonly ink: number;
  readonly needle: number;
  /** What the figures glow in after dark, and the haze round them. */
  readonly glow: number;
  readonly haze: number;
}

/** How the steering wheel is built. */
export interface WheelLook {
  /** How thick the rim is, in drawing units on a wheel 190 across its radius. */
  readonly thick: number;
  /** How much of the radius is cut off the bottom; 0 for a round wheel. */
  readonly flat: number;
  /** 2 for a round rim; more for a squarer one. */
  readonly square: number;
  readonly rim: 'wood' | 'leather' | 'smooth' | 'beads' | 'grips' | 'enamel' | 'laced' | 'halves';
  readonly spoke: 'rods' | 'blades' | 'bar' | 'drilled';
  /** Where the spokes meet the rim, in radians clockwise from its top. */
  readonly spokes: readonly number[];
  readonly hub: 'seal' | 'flag' | 'ring' | 'checks' | 'bolts' | 'horn' | 'star' | 'flower';
}

/** Everything that makes a cabin its own. */
export interface CabinLook {
  readonly trim: Trim;
  readonly panel: 'walnut' | 'carbon' | 'cloth' | 'pleats' | 'tread' | 'birch' | 'steel' | 'stripes';
  /** Whether the covers are sewn, with a seam along their edges. */
  readonly sewn: boolean;
  readonly vents: 'louvres' | 'jets' | 'slots' | 'grilles';
  readonly radio: 'knobs' | 'touch' | 'keys' | 'grille';
  readonly dials: 'round' | 'race' | 'glass' | 'single' | 'square' | 'strip';
  readonly face: Face;
  readonly wheel: WheelLook;
  readonly charm: 'council' | 'dice' | 'crane' | 'marigolds' | 'whistle' | 'shells' | 'horseshoe' | 'mirrorBall';
  /** What stands on the dashboard beside the map, where there is room for it. */
  readonly shelf: 'letter' | 'gauges' | 'cactus' | 'meter' | 'level' | 'plant' | 'hat' | 'dog';
  /** Whether a string of little lamps hangs along the top of the windscreen. */
  readonly lamps: boolean;
  /** What works the side windows, or a bar to hold on to. */
  readonly door: 'switches' | 'crank' | 'grab';
  /** Whether there is a window behind the doors. */
  readonly rear: boolean;
}

const ROUND = { flat: 0, square: 2 } as const;
const THREE = [Math.PI * 0.54, Math.PI, Math.PI * 1.46] as const;

// The council's own car: aubergine leather, walnut, brass and its wax seal.
const COUNCIL: CabinLook = {
  trim: {
    cover: 0x3a2a49, coverLit: 0x6d5680, coverDark: 0x1f1529, lining: 0x57465f, liningLit: 0x7d6a7e,
    panel: 0x87492a, panelLit: 0xbd7443, panelDark: 0x4a2416, metal: 0xd9a548, metalLit: 0xffe6a6, metalDark: 0x7b5218, thread: 0xe9b95f,
  },
  panel: 'walnut', sewn: true, vents: 'louvres', radio: 'knobs', dials: 'round',
  face: { lit: 0xfffaf0, mid: 0xfaf0da, edge: 0xdcc9a0, ink: 0x2a1a33, needle: 0xe2492c, glow: 0xffc76b, haze: 0xff9a3c },
  wheel: { ...ROUND, thick: 21, rim: 'wood', spoke: 'rods', spokes: THREE, hub: 'seal' },
  charm: 'council', shelf: 'letter', lamps: false, door: 'switches', rear: true,
};

// A quick little hatchback: black, carbon and red.
const SPORT: CabinLook = {
  trim: {
    cover: 0x25252b, coverLit: 0x4b4b55, coverDark: 0x1c1c22, lining: 0x2b2b31, liningLit: 0x4a4a53,
    panel: 0x24262c, panelLit: 0x4d525d, panelDark: 0x0f1013, metal: 0xb3b8c2, metalLit: 0xf3f6fa, metalDark: 0x555a66, thread: 0xf03c38,
  },
  panel: 'carbon', sewn: true, vents: 'jets', radio: 'touch', dials: 'race',
  face: { lit: 0x2e3038, mid: 0x1b1c22, edge: 0x0c0c10, ink: 0xf4f4f6, needle: 0xff3a34, glow: 0xff6a5c, haze: 0xff2a20 },
  wheel: { thick: 25, flat: 0.2, square: 2, rim: 'leather', spoke: 'blades', spokes: THREE, hub: 'flag' },
  charm: 'dice', shelf: 'gauges', lamps: false, door: 'switches', rear: true,
};

// An electric saloon: pale cloth, glass and a line of light, with nothing more than it needs.
const ELECTRIC: CabinLook = {
  trim: {
    cover: 0xc3ccd6, coverLit: 0xeaf0f5, coverDark: 0x7f8b9a, lining: 0xc9d0d8, liningLit: 0xeef2f6,
    panel: 0x9fb0c1, panelLit: 0xd2dde7, panelDark: 0x66788c, metal: 0xc4cfda, metalLit: 0xffffff, metalDark: 0x77869a, thread: 0x4fc3ff,
  },
  panel: 'cloth', sewn: false, vents: 'slots', radio: 'touch', dials: 'glass',
  face: { lit: 0x1c2c3d, mid: 0x101c29, edge: 0x0a121b, ink: 0xeaf7ff, needle: 0x4fc3ff, glow: 0x8fdcff, haze: 0x2a9be0 },
  wheel: { thick: 22, flat: 0, square: 2.8, rim: 'smooth', spoke: 'bar', spokes: [Math.PI * 0.5, Math.PI * 1.5], hub: 'ring' },
  charm: 'crane', shelf: 'cactus', lamps: false, door: 'switches', rear: true,
};

// The city's taxi: pleated red vinyl, a beaded wheel and a fare to pay.
const CAB: CabinLook = {
  trim: {
    cover: 0x7c2a32, coverLit: 0xb4555a, coverDark: 0x42141b, lining: 0xd8c39a, liningLit: 0xf3e4c2,
    panel: 0x97383f, panelLit: 0xd37a78, panelDark: 0x561a22, metal: 0xc9ccd2, metalLit: 0xffffff, metalDark: 0x6a6e78, thread: 0xffd25a,
  },
  panel: 'pleats', sewn: true, vents: 'grilles', radio: 'keys', dials: 'round',
  face: { lit: 0x33373f, mid: 0x23262d, edge: 0x14161b, ink: 0xffe9a8, needle: 0xffc42e, glow: 0xb6f08a, haze: 0x5fc04a },
  wheel: { ...ROUND, thick: 20, rim: 'beads', spoke: 'bar', spokes: [Math.PI * 0.58, Math.PI * 1.42], hub: 'checks' },
  charm: 'marigolds', shelf: 'meter', lamps: false, door: 'crank', rear: true,
};

// A car for bad roads: rubber, canvas and bolts, with orange where a hand should go.
const RUGGED: CabinLook = {
  trim: {
    cover: 0x4f5848, coverLit: 0x808b73, coverDark: 0x2a3027, lining: 0x7b7d6a, liningLit: 0xa3a58e,
    panel: 0x3b3f3e, panelLit: 0x666c69, panelDark: 0x1f2221, metal: 0x8d9391, metalLit: 0xd5dad7, metalDark: 0x454a49, thread: 0xff8a2a,
  },
  panel: 'tread', sewn: true, vents: 'louvres', radio: 'grille', dials: 'square',
  face: { lit: 0x2d352c, mid: 0x1e241e, edge: 0x111511, ink: 0xf1f4e4, needle: 0xff8a2a, glow: 0xa8f0a0, haze: 0x49b04a },
  wheel: { ...ROUND, thick: 28, rim: 'grips', spoke: 'blades', spokes: [Math.PI * 0.42, Math.PI * 0.78, Math.PI * 1.22, Math.PI * 1.58], hub: 'bolts' },
  charm: 'whistle', shelf: 'level', lamps: false, door: 'grab', rear: true,
};

// A van somebody half lives in: birch, mint green, a plant and a string of lamps.
const CAMPER: CabinLook = {
  trim: {
    cover: 0x7fb3a2, coverLit: 0xb9dccf, coverDark: 0x47756a, lining: 0xe6dcc6, liningLit: 0xfbf4e4,
    panel: 0xd9b27c, panelLit: 0xf3d8ab, panelDark: 0xa47a45, metal: 0xd5d9dd, metalLit: 0xffffff, metalDark: 0x7b8289, thread: 0xfff4dc,
  },
  panel: 'birch', sewn: false, vents: 'louvres', radio: 'knobs', dials: 'single',
  face: { lit: 0xfffdf4, mid: 0xf6f1df, edge: 0xd8d2b8, ink: 0x2f5a50, needle: 0xe8684a, glow: 0xffdf9a, haze: 0xffb45c },
  wheel: { ...ROUND, thick: 14, rim: 'enamel', spoke: 'rods', spokes: [Math.PI * 0.62, Math.PI * 1.38], hub: 'horn' },
  charm: 'shells', shelf: 'plant', lamps: true, door: 'crank', rear: false,
};

// A working pickup: saddle leather over bare painted steel.
const RANCH: CabinLook = {
  trim: {
    cover: 0x8f5429, coverLit: 0xc98550, coverDark: 0x4d2b13, lining: 0x8d7a66, liningLit: 0xb5a28b,
    panel: 0x3b3f4a, panelLit: 0x7b8292, panelDark: 0x1c1f26, metal: 0xc3c8cf, metalLit: 0xffffff, metalDark: 0x646a75, thread: 0xf4dcae,
  },
  panel: 'steel', sewn: true, vents: 'grilles', radio: 'grille', dials: 'square',
  face: { lit: 0xfff6e2, mid: 0xf2e4c6, edge: 0xc9b48a, ink: 0x3a2417, needle: 0xc23a1c, glow: 0xffb070, haze: 0xff7a30 },
  wheel: { ...ROUND, thick: 24, rim: 'laced', spoke: 'drilled', spokes: [Math.PI * 0.4, Math.PI * 0.72, Math.PI * 1.28, Math.PI * 1.6], hub: 'star' },
  charm: 'horseshoe', shelf: 'hat', lamps: false, door: 'crank', rear: false,
};

// A hatchback that never left the seventies.
const RETRO: CabinLook = {
  trim: {
    cover: 0xd8c297, coverLit: 0xf8edcf, coverDark: 0x8d7145, lining: 0xeadbb9, liningLit: 0xfff6dd,
    panel: 0x6b3a22, panelLit: 0xa86437, panelDark: 0x3c2012, metal: 0xd3d6da, metalLit: 0xffffff, metalDark: 0x767b84, thread: 0xf58a1f,
  },
  panel: 'stripes', sewn: false, vents: 'jets', radio: 'keys', dials: 'strip',
  face: { lit: 0xfff8e4, mid: 0xf7e9c8, edge: 0xdcc592, ink: 0x4a2413, needle: 0xf2641d, glow: 0xffb45a, haze: 0xff8420 },
  wheel: { ...ROUND, thick: 15, rim: 'halves', spoke: 'drilled', spokes: THREE, hub: 'flower' },
  charm: 'mirrorBall', shelf: 'dog', lamps: false, door: 'crank', rear: true,
};

const BY_COLOR: ReadonlyMap<number, CabinLook> = new Map([
  [0xd9534f, SPORT], [0x4f8fd9, ELECTRIC], [0xf0c05a, CAB], [0x5fb87a, RUGGED],
  [0xe9e2d6, CAMPER], [0x8a5fd9, COUNCIL], [0x3b3f4a, RANCH], [0xf08a4b, RETRO],
]);

/** The cabin of the car painted in `color`; the council's for a colour no car in the city wears. */
export function lookFor(color: number): CabinLook {
  return BY_COLOR.get(color) ?? COUNCIL;
}
