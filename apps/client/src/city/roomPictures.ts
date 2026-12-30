// The rooms guardians walk into as pictures rendered in Blender (see tools/blender/rooms.py): one for the floor and back
// walls, one for the low walls in front, and one for each piece of furniture, all lit together. They are fetched when a
// room is entered and let go on leaving it. A drawing shows until its picture has arrived.
import Phaser from 'phaser';
import type { Furniture, RoomLayout } from '@byzantine-council/shared/city';
import places from '../art/rooms/places.json' with { type: 'json' };
import { withPicture, type Place } from '../game/pictures.js';
import { VESSELS, type PieceState, type Vessel } from './interiorArt.js';
import { nearestState, statesOf } from './pieceStates.js';

/** A picture and where it goes, in world pixels from the room's own corner. */
export interface RoomPicture {
  readonly key: string;
  readonly url: string;
  readonly place: Place;
}

const URLS = import.meta.glob<string>('../art/rooms/*/*.webp', { eager: true, query: '?url', import: 'default' });
const PLACES: Readonly<Record<string, Readonly<Record<string, Place>>>> = places;

function find(seed: number, name: string): RoomPicture | null {
  const url = URLS[`../art/rooms/${String(seed)}/${name}.webp`];
  const place = PLACES[String(seed)]?.[name];
  return url === undefined || place === undefined ? null : { key: `room-${String(seed)}-${name}`, url, place };
}

/** The picture of a room's floor and back walls, or of the low walls in front; null for a room that has none. */
export const shellPicture = (seed: number, part: 'shell' | 'front'): RoomPicture | null => find(seed, part);

/** The pictures of a piece of furniture in every state it is moved into. */
export const movedPictures = (seed: number, layout: RoomLayout, f: Furniture): readonly (RoomPicture | null)[] => statesOf(f.piece).map(({ state }) => piecePicture(seed, layout, f, state));

/** The picture of a piece of furniture nearest to a state, or null when there is none and it must be drawn: people, and a bell that swings. */
export function piecePicture(seed: number, layout: RoomLayout, f: Furniture, state: PieceState = {}): RoomPicture | null {
  const name = nearestState(f.piece, state);
  if (name === null) return null;
  const i = String(layout.furniture.indexOf(f));
  return find(seed, name === '' ? i : `${i}-${name}`);
}

/** What a kitchen's vessels are shown as on their own: the three off the hob, and the lid that lies on the pot. */
export type Lifted = Vessel | 'lid';

/** The pictures of what can be taken up off a piece of furniture, each exactly as it stands there; none for most pieces. */
export const liftedPictures = (seed: number, layout: RoomLayout, f: Furniture): readonly (RoomPicture | null)[] => (f.piece === 'kitchen' ? [...VESSELS, 'lid' as const].map((v) => liftedPicture(seed, layout, f, v)) : []);

/** The picture of one thing that can be taken up off a piece of furniture. */
export const liftedPicture = (seed: number, layout: RoomLayout, f: Furniture, what: Lifted): RoomPicture | null => find(seed, `${String(layout.furniture.indexOf(f))}-${what}`);

/** Something drawn that a picture takes the place of whenever there is one to show. */
export class Pictured {
  #image: Phaser.GameObjects.Image | null = null;
  #wanted: RoomPicture | null = null;
  #gone = false;
  readonly #used = new Set<string>();

  /** `under` is any other drawing that the picture covers too. */
  constructor(readonly g: Phaser.GameObjects.Graphics, private readonly layer: Phaser.GameObjects.Layer, private readonly under: Phaser.GameObjects.Graphics | null = null) {}

  /** Shows a picture in place of the drawing as soon as it has arrived, or with null the drawing again. */
  show(picture: RoomPicture | null): void {
    this.#wanted = picture;
    if (picture === null) {
      this.#image?.setVisible(false);
      this.g.setVisible(true);
      this.under?.setVisible(true);
      return;
    }
    this.#fetch(picture, () => {
      if (this.#wanted?.key !== picture.key) return;
      const { scene } = this.g;
      const { key, place } = picture;
      if (this.#image === null) {
        this.#image = new Phaser.GameObjects.Image(scene, 0, 0, key).setOrigin(0);
        // Right above the drawing, so that whatever was laid over that is laid over this too.
        this.layer.addAt(this.#image, this.layer.getIndex(this.g) + 1);
      }
      this.#image.setTexture(key).setPosition(this.g.x + place.x, this.g.y + place.y).setDisplaySize(place.w, place.h);
      this.#image.setDepth(this.g.depth).setAlpha(this.g.alpha).setVisible(true);
      this.g.setVisible(false);
      this.under?.setVisible(false);
    });
  }

  /** Fetches pictures that will be shown later, so that moving furniture never waits for them. */
  prepare(pictures: readonly (RoomPicture | null)[]): void {
    for (const p of pictures) if (p !== null) this.#fetch(p, () => undefined);
  }

  #fetch({ key, url }: RoomPicture, ready: () => void): void {
    withPicture(this.g.scene, key, url, () => !this.#gone, () => {
      this.#used.add(key);
      ready();
    });
  }

  /** Makes it see-through, whichever of the two shows. */
  setAlpha(alpha: number): void {
    this.g.setAlpha(alpha);
    this.#image?.setAlpha(alpha);
  }

  /** Takes it out of the scene and lets go of its pictures. */
  destroy(): void {
    this.#wanted = null;
    this.#gone = true;
    const { textures } = this.g.scene;
    this.#image?.destroy();
    this.g.destroy();
    for (const key of this.#used) if (textures.exists(key)) textures.remove(key);
  }
}
