// Ships and boats as rendered pictures (see tools/blender/ships.py): a sheet for each holds it on every heading the game
// shows, lying in the water with its shadow, reflection and foam. Until a sheet arrives, or on a heading it does not have,
// the drawn ship stands in.
import Phaser from 'phaser';
import { FERRY_TUNING, type ShipKind } from '@byzantine-council/shared/city';
import sheets from '../art/ships/ships.json' with { type: 'json' };
import { withPicture } from '../game/pictures.js';
import { drawBoatName, drawShip, type ShipHeading } from './shipArt.js';

/** A ship's picture on one heading: its corner and size on the sheet, and how far from the ship's middle its corner goes. */
export type ShipFrame = readonly number[];

/** A ship's sheet: `scale` sheet pixels to a world pixel, and its headings. */
export interface ShipSheet {
  readonly scale: number;
  readonly frames: Readonly<Partial<Record<ShipHeading, ShipFrame>>>;
}

/** How near the camera comes: ships in the city and at a dock, or the ferry filling the view on a crossing. */
export type ShipView = 'far' | 'near';

const SHEETS: Readonly<Partial<Record<string, ShipSheet>>> = sheets;
// Every ship is a design of its own, so only the very ships the game launches have one: a kind and the seed of its paint.
const NAMES: Readonly<Partial<Record<string, string>>> = {
  [`ferry-${String(FERRY_TUNING.paint)}`]: 'island-ferry',
  'ferry-1': 'steamer',
  'cargo-0': 'freighter',
  'cruise-6': 'liner',
  'sailboat-2': 'sloop',
  'sailboat-3': 'junk',
  'sailboat-5': 'cutter',
  'sailboat-7': 'dayboat',
  'sailboat-9': 'ketch',
  'fishing-1': 'gillnetter',
  'fishing-3': 'squid-boat',
  'fishing-4': 'scalloper',
  'fishing-6': 'crabber',
  'fishing-9': 'longliner',
  'fishing-12': 'lobster-boat',
  'fishing-14': 'seiner',
  'fishing-26': 'trawler',
};

// Asked for only when needed, since the tools that read the drawings run where there is no Vite.
const urls = (): Readonly<Record<string, string>> => import.meta.glob<string>('../art/ships/*.webp', { eager: true, query: '?url', import: 'default' });

/** The name of the sheet for a ship; null for one that is only drawn. */
export function shipSheetName(kind: ShipKind, seed: number, view: ShipView = 'far'): string | null {
  const name = NAMES[`${kind}-${String(seed)}`];
  if (name === undefined) return null;
  const near = `${name}-near`;
  return view === 'near' && near in SHEETS ? near : name;
}

/** A sheet by its name. */
export const shipSheet = (name: string): ShipSheet | null => SHEETS[name] ?? null;

/** A ship seen from above. */
export interface ShipPicture {
  /** What stands in the scene; move, sort, turn and destroy it like any other object. */
  readonly g: Phaser.GameObjects.Container;
  /** Points the ship along another heading. */
  readonly steer: (heading: ShipHeading) => void;
}

/** Makes a ship without a wake, its middle at the waterline at the container's origin; a fishing boat may have a `name` on her bow. */
export function makeShip(scene: Phaser.Scene, kind: ShipKind, seed: number, heading: ShipHeading, view: ShipView = 'far', boatName = ''): ShipPicture {
  const drawing = new Phaser.GameObjects.Graphics(scene);
  const g = new Phaser.GameObjects.Container(scene, 0, 0, [drawing]);
  const name = shipSheetName(kind, seed, view);
  const sheet = name === null ? null : shipSheet(name);
  const url = name === null ? undefined : urls()[`../art/ships/${name}.webp`];
  let image: Phaser.GameObjects.Image | null = null;
  let now = heading;
  const show = (): void => {
    const frame = image === null ? undefined : sheet?.frames[now];
    image?.setVisible(frame !== undefined);
    if (frame === undefined || sheet === null) {
      drawShip(drawing, kind, now, seed, false, boatName);
      return;
    }
    drawBoatName(drawing, now, boatName);
    image?.setFrame(now).setPosition((frame[4] ?? 0) / sheet.scale, (frame[5] ?? 0) / sheet.scale).setScale(1 / sheet.scale).setOrigin(0);
  };
  show();
  if (name !== null && sheet !== null && url !== undefined) {
    let gone = false;
    g.once(Phaser.GameObjects.Events.DESTROY, () => {
      gone = true;
    });
    const key = `ship-${name}`;
    withPicture(scene, key, url, () => !gone, () => {
      const texture = scene.textures.get(key);
      for (const [way, [x = 0, y = 0, w = 1, h = 1]] of Object.entries(sheet.frames)) if (!texture.has(way)) texture.add(way, 0, x, y, w, h);
      image = new Phaser.GameObjects.Image(scene, 0, 0, key);
      g.addAt(image, 0);
      show();
    });
  }
  return {
    g,
    steer: (to) => {
      if (to === now) return;
      now = to;
      show();
    },
  };
}
