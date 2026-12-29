// Cars as rendered pictures, for the view from above: a sheet for each body holds it turned to every heading, its paint
// apart in white so that any colour can be laid over it. Until a sheet arrives the drawn car stands in for it.
import Phaser from 'phaser';
import bus from '../art/cars/bus.webp';
import hatch from '../art/cars/hatch.webp';
import pickup from '../art/cars/pickup.webp';
import places from '../art/cars/cars.json';
import sedan from '../art/cars/sedan.webp';
import suv from '../art/cars/suv.webp';
import taxi from '../art/cars/taxi.webp';
import van from '../art/cars/van.webp';
import { withPicture } from '../game/pictures.js';
import { drawModernCar, styleForColor, TAXI_YELLOW, type CarStyle } from './carArt.js';

const SHEETS: Readonly<Record<CarStyle, string>> = { sedan, hatch, suv, van, pickup, taxi, bus };

/** The pictures laid over each other to make a car, the lowest first. */
export const CAR_LAYERS = ['shadow', 'paint', 'shine', 'body', 'driver'] as const;
/** One of them: the car's shadow, its paint, the sky and sun on the paint, everything else, or whoever is at the wheel. */
export type CarLayer = (typeof CAR_LAYERS)[number];

/** A picture on the sheet: its corner and size there, and how far from the car's middle its corner goes. */
export interface CarFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly dx: number;
  readonly dy: number;
}

interface Listed {
  readonly scale: number;
  readonly coarse: { readonly shadow: number; readonly shine: number };
  readonly shadow: readonly (readonly number[])[];
  readonly paint: readonly (readonly number[])[];
  readonly body: readonly (readonly number[])[];
  readonly shine: readonly (readonly number[])[];
  readonly driver?: readonly (readonly number[])[];
}

const LISTED: Readonly<Record<CarStyle, Listed>> = places;

/** Sheet pixels to one world pixel for a layer of a body; places are in those of the body itself. */
export const carSheetScale = (style: CarStyle, layer: CarLayer = 'body'): number => LISTED[style].scale / (layer === 'shine' || layer === 'shadow' ? LISTED[style].coarse[layer] : 1);

/** The pictures of one layer of a body, one for each heading, turning from east toward south; none if it has no such layer. */
export function carFrames(style: CarStyle, layer: CarLayer): readonly CarFrame[] {
  return (LISTED[style][layer] ?? []).map(([x = 0, y = 0, w = 1, h = 1, dx = 0, dy = 0]) => ({ x, y, w, h, dx, dy }));
}

/** Which of `count` evenly spaced headings lies nearest to `heading` in radians. */
export function nearestHeading(heading: number, count: number): number {
  const at = Math.round((heading / (Math.PI * 2)) * count) % count;
  return at < 0 ? at + count : at + 0;
}

/** The colour a car's paint is given: its own, but a taxi is always yellow. */
export const paintOf = (style: CarStyle, color: number): number => (style === 'taxi' ? TAXI_YELLOW : color);

/** A car seen from above. */
export interface CarPicture {
  /** What stands in the scene; move, sort, fade and destroy it like any other object. */
  readonly g: Phaser.GameObjects.Container;
  /** Turns the car, and shows or empties the driver's seat. */
  readonly turn: (heading: number, occupied: boolean) => void;
}

const keyOf = (style: CarStyle): string => `car-${style}`;
const frameOf = (layer: CarLayer, at: number): string => `${layer}-${at}`;

// Tells the texture where every picture on its sheet is.
function cutUp(scene: Phaser.Scene, style: CarStyle): void {
  const texture = scene.textures.get(keyOf(style));
  if (texture.has(frameOf('paint', 0))) return;
  for (const layer of CAR_LAYERS) {
    carFrames(style, layer).forEach(({ x, y, w, h }, i) => {
      texture.add(frameOf(layer, i), 0, x, y, w, h);
    });
  }
}

/** Makes a car of a colour and a body; left out, the colour decides the body, as for the server's parked cars. */
export function makeCar(scene: Phaser.Scene, color: number, heading: number, occupied: boolean, style: CarStyle = styleForColor(color)): CarPicture {
  const drawing = new Phaser.GameObjects.Graphics(scene);
  const g = new Phaser.GameObjects.Container(scene, 0, 0, [drawing]);
  let layers: readonly { readonly image: Phaser.GameObjects.Image; readonly layer: CarLayer; readonly frames: readonly CarFrame[] }[] | null = null;
  let now = { heading, occupied };
  const show = (): void => {
    if (layers === null) {
      drawModernCar(drawing, now.heading, color, now.occupied, style);
      return;
    }
    for (const { image, layer, frames } of layers) {
      const at = nearestHeading(now.heading, frames.length);
      const frame = frames[at];
      if (frame === undefined) continue;
      const scale = carSheetScale(style);
      image.setFrame(frameOf(layer, at)).setOrigin(0).setPosition(frame.dx / scale, frame.dy / scale).setVisible(layer !== 'driver' || now.occupied);
    }
  };
  let gone = false;
  g.once(Phaser.GameObjects.Events.DESTROY, () => {
    gone = true;
  });
  withPicture(scene, keyOf(style), SHEETS[style], () => !gone, () => {
    cutUp(scene, style);
    layers = CAR_LAYERS.map((layer) => ({ layer, frames: carFrames(style, layer) }))
      .filter(({ frames }) => frames.length > 0)
      .map(({ layer, frames }) => {
        const image = new Phaser.GameObjects.Image(scene, 0, 0, keyOf(style), frameOf(layer, 0)).setScale(1 / carSheetScale(style, layer));
        if (layer === 'paint') image.setTint(paintOf(style, color));
        if (layer === 'shine') image.setBlendMode(Phaser.BlendModes.ADD);
        return { image, layer, frames };
      });
    g.add(layers.map(({ image }) => image));
    drawing.destroy();
    show();
  });
  show();
  return {
    g,
    turn: (to, seated) => {
      now = { heading: to, occupied: seated };
      show();
    },
  };
}
