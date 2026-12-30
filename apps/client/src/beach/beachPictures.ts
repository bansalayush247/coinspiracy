// Beach Town as pictures rendered in Blender (see tools/blender/beach.py): its stalls, landmarks and hut, its palms, rocks,
// umbrellas and torches, and the small things lying on the sand, each standing exactly where its drawing does. The drawing
// shows until the picture has arrived.
import Phaser from 'phaser';
import { tileAt } from '@byzantine-council/shared';
import { BEACH_HEIGHT, BEACH_MAP, BEACH_WIDTH } from '@byzantine-council/shared/hub';
import places from '../art/beach/places.json' with { type: 'json' };
import greens from '../art/greens/places.json' with { type: 'json' };
import { rng } from '../game/groundPaint.js';
import { withPicture, type Place } from '../game/pictures.js';

type Names = readonly [string, ...string[]];

/** A picture and where it goes, in world pixels from the foot of what it shows, or from the north-west corner of a building. */
export interface BeachPicture {
  readonly key: string;
  readonly url: string;
  readonly place: Place;
  /** Its corner and size on the sheet it shares with others, in that sheet's pixels; none if it has a file to itself. */
  readonly frame?: readonly [x: number, y: number, w: number, h: number];
}

/** Something small lying about, by the name of its picture and where, in tiles; a flat thing is walked over, not round.
 * `turned` is its size against the picture's, below nought when it lies the other way round. */
export interface Strewn {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly flat: boolean;
  readonly turned: number;
}

/** Who is showing Beach Town: the town itself, or the ferry sailing past it. */
export type BeachViewer = 'town' | 'ferry';

// Asked for only when needed, since the tools that read the drawings run where there is no Vite.
const urls = (): Readonly<Record<string, string>> => import.meta.glob<string>(['../art/beach/*.webp', '../art/greens/{palm,rock,umbrella}-*.webp'], { eager: true, query: '?url', import: 'default' });
const SHEETS: Readonly<Record<string, Readonly<Partial<Record<string, readonly number[]>>>>> = places.sheets;
const GREENS: Readonly<Partial<Record<string, Place>>> = greens;
const KEY = 'seaside-';

/** The designs there are of each kind of scenery, by its letter on the map. */
export const BEACH_DESIGNS: Readonly<Record<'T' | 'U' | 'R' | 'L', Names>> = {
  T: ['palm-0', 'palm-tall', 'palm-2', 'palm-pair', 'palm-1', 'palm-low', 'palm-3'],
  U: ['umbrella-market', 'umbrella-navy', 'umbrella-palapa', 'umbrella-coral', 'umbrella-tent', 'umbrella-fringe', 'umbrella-teal'],
  R: ['rock-pool', 'rock-0', 'rock-stack', 'rock-split', 'rock-1'],
  L: ['torch-cane', 'torch-copper', 'torch-drift', 'torch-iron'],
};

// What the tide leaves behind; driftwood lies on one tile of shore in so many, never on two side by side.
const TIDE: Names = ['weed', 'shells', 'star'];
/** The designs of driftwood there are. */
export const DRIFTWOOD: Names = ['driftwood-trunk', 'driftwood-tangle', 'driftwood-root', 'driftwood-hollow', 'driftwood-fork'];
const LOG_EVERY = 7;
const TUFTS: Names = ['tussock-0', 'tussock-1'];
const FLAT: ReadonlySet<string> = new Set(['weed', 'shells', 'star', 'towel']);
// How often the tide has left something on a tile of shore, a shell lies further up, and grass grows by a palm.
const LEFT = { shore: 0.42, sand: 0.045, tuft: 0.64 };
// Where grass can stand on a palm's own tile, from its middle, clear of anyone walking past.
const BY_TRUNK = [[-0.32, 0.24], [0.34, -0.22], [0.26, 0.32], [-0.3, -0.26]] as const;
// What people have put down, by the umbrellas they sit under.
const LAID: readonly Strewn[] = ([
  ['toys', 11.84, 13.16], ['ball', 20.84, 10.1], ['towel', 16.7, 11.7], ['towel', 7.3, 9.5], ['ball', 38.86, 7.14], ['toys', 35.14, 25.16], ['towel', 40.7, 15.1], ['ball', 42.14, 23.86], ['toys', 31.86, 7.12],
] as const).map(([name, x, y], i) => ({ name, x, y, flat: FLAT.has(name), turned: FLAT.has(name) && i % 2 === 1 ? -1 : 1 }));

/** A picture by its name; null for one there is not. */
export function beachPicture(name: string): BeachPicture | null {
  const known = urls();
  for (const [sheet, pieces] of Object.entries(SHEETS)) {
    const url = known[`../art/beach/${sheet}.webp`];
    const piece = pieces[name];
    if (url === undefined || piece === undefined) continue;
    const [x = 0, y = 0, w = 0, h = 0, dx = 0, dy = 0] = piece;
    const by = 1 / places.scale;
    return { key: `${KEY}${sheet}`, url, frame: [x, y, w, h], place: { x: dx * by, y: dy * by, w: w * by, h: h * by } };
  }
  const url = known[`../art/greens/${name}.webp`];
  const place = GREENS[name];
  return url === undefined || place === undefined ? null : { key: `${KEY}${name}`, url, place };
}

// Deals designs out over the map: every tile takes the one of its choices whose nearest twin stands farthest away.
function deal(choices: (c: number, r: number) => Names | null): ReadonlyMap<number, string> {
  const dealt = new Map<number, string>();
  const away = (name: string, i: number): number =>
    Math.min(...[...dealt].filter(([, other]) => other === name).map(([k]) => Math.hypot((k % BEACH_WIDTH) - (i % BEACH_WIDTH), Math.floor(k / BEACH_WIDTH) - Math.floor(i / BEACH_WIDTH))));
  for (let i = 0; i < BEACH_WIDTH * BEACH_HEIGHT; i++) {
    const names = choices(i % BEACH_WIDTH, Math.floor(i / BEACH_WIDTH));
    if (names !== null) dealt.set(i, names.reduce((best, other) => (away(other, i) > away(best, i) ? other : best)));
  }
  return dealt;
}

const isKind = (t: string): t is keyof typeof BEACH_DESIGNS => t in BEACH_DESIGNS;
const STANDING = deal((c, r) => {
  const t = tileAt(BEACH_MAP, c, r);
  return isKind(t) ? BEACH_DESIGNS[t] : null;
});

/** The name of the picture of the palm, umbrella, rock or torch on a tile; null where none stands. */
export const standingAt = (c: number, r: number): string | null => STANDING.get(r * BEACH_WIDTH + c) ?? null;

const beside = (c: number, r: number, what: string): boolean => [-1, 0, 1].some((dr) => [-1, 0, 1].some((dc) => tileAt(BEACH_MAP, c + dc, r + dr) === what));

function strew(): readonly Strewn[] {
  const found: Strewn[] = [...LAID];
  const isLeft = (c: number, r: number): boolean => tileAt(BEACH_MAP, c, r) === '.' && beside(c, r, '~') && !beside(c, r, '=') && rng(c * 193 + r * 389)() < LEFT.shore;
  const isLog = (c: number, r: number): boolean => (c + r * 3) % LOG_EVERY === 0;
  const washed = deal((c, r) => (isLeft(c, r) ? (isLog(c, r) ? DRIFTWOOD : TIDE) : null));
  for (let r = 0; r < BEACH_HEIGHT; r++) {
    for (let c = 0; c < BEACH_WIDTH; c++) {
      const rand = rng(c * 577 + r * 131);
      const t = tileAt(BEACH_MAP, c, r);
      const put = (name: string, x: number, y: number): void => {
        // Only what lies flat is turned round: the shadow of anything that stands has to fall the way all others do.
        const [size, back] = [0.8 + rand() * 0.4, rand() < 0.5];
        found.push({ name, x, y, flat: FLAT.has(name), turned: back && FLAT.has(name) ? -size : size });
      };
      const tide = washed.get(r * BEACH_WIDTH + c);
      if (tide !== undefined) put(tide, c + 0.35 + rand() * 0.3, r + 0.35 + rand() * 0.3);
      else if (t === '.' && !beside(c, r, '~') && rand() < LEFT.sand) put(rand() < 0.6 ? 'shells' : 'star', c + 0.2 + rand() * 0.6, r + 0.2 + rand() * 0.6);
      else if (t === 'T' && rand() < LEFT.tuft) {
        const [x, y] = BY_TRUNK[Math.floor(rand() * BY_TRUNK.length)] ?? BY_TRUNK[0];
        put(TUFTS[found.length % TUFTS.length] ?? TUFTS[0], c + 0.5 + x, r + 0.5 + y);
      }
    }
  }
  return found;
}

/** Everything small that lies about in Beach Town. */
export const STREWN: readonly Strewn[] = strew();

/** One picture about its foot, once its texture is there. */
function imageOf(scene: Phaser.Scene, name: string, { key, frame, place }: BeachPicture): Phaser.GameObjects.Image {
  if (frame !== undefined && !scene.textures.get(key).has(name)) scene.textures.get(key).add(name, 0, ...frame);
  return new Phaser.GameObjects.Image(scene, place.x, place.y, key, frame === undefined ? undefined : name).setOrigin(0).setDisplaySize(place.w, place.h);
}

/** Shows a picture about its foot, or a building's from its north-west corner: the drawing first, if it has one, then the picture. */
export function showBeachPiece(scene: Phaser.Scene, name: string, draw?: (g: Phaser.GameObjects.Graphics) => void): Phaser.GameObjects.Container {
  const root = new Phaser.GameObjects.Container(scene);
  const picture = beachPicture(name);
  if (draw !== undefined && (picture === null || !scene.textures.exists(picture.key))) {
    const g = new Phaser.GameObjects.Graphics(scene);
    draw(g);
    root.add(g);
  }
  if (picture === null) return root;
  let gone = false;
  root.once(Phaser.GameObjects.Events.DESTROY, () => {
    gone = true;
  });
  withPicture(scene, picture.key, picture.url, () => !gone, () => {
    root.removeAll(true);
    root.add(imageOf(scene, name, picture));
  });
  return root;
}

const viewers = new Set<BeachViewer>();

/** Keeps Beach Town's pictures until whoever shows it lets go of them. */
export function holdBeachPictures(by: BeachViewer): void {
  viewers.add(by);
}

/** Ends one hold, and drops the pictures once nobody shows Beach Town. */
export function releaseBeachPictures(scene: Phaser.Scene, by: BeachViewer): void {
  viewers.delete(by);
  if (viewers.size > 0) return;
  for (const key of scene.textures.getTextureKeys()) if (key.startsWith(KEY)) scene.textures.remove(key);
}
