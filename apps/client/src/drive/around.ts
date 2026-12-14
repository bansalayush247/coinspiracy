// What the city tells the view from the driver's seat each frame: the car being driven and everything moving round it.
// Types only, so the city scene can fill them in without loading the view.
import type { ShipKind } from '@byzantine-council/shared/city';
import type { CarStyle } from '../city/carArt.js';
import type { Glance } from './look.js';
import type { PersonLook } from './movers.js';

/** A car in the street: the middle of it in tiles, and its heading in radians, 0 facing east and turning south. */
export interface CarSeen {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  readonly color: number;
  readonly style: CarStyle;
  /** Whether someone is at the wheel, which darkens its glass. */
  readonly occupied: boolean;
  /** 0 to 1: cars fade in and out where the roads meet the sea. */
  readonly alpha: number;
}

/** Someone on foot. */
export interface PersonSeen {
  /** Stays the same for one person from frame to frame. */
  readonly who: object;
  readonly x: number;
  readonly y: number;
  readonly look: PersonLook;
  /** How high off the ground they are, in tiles. */
  readonly hop: number;
  /** Knocked out, and lying down. */
  readonly down: boolean;
  /** The name shown over them, or null for passers-by, and its colour. */
  readonly name: string | null;
  readonly accent: string;
}

/** A ship on the water, its middle in tiles. */
export interface ShipSeen {
  readonly kind: ShipKind;
  readonly seed: number;
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  /** How much larger than the ships out at sea she is drawn; as large if left out. */
  readonly scale?: number;
  /** The name painted on her bow, in capitals. */
  readonly name?: string;
}

/** Coins somebody dropped in the street. */
export interface DropSeen {
  readonly x: number;
  readonly y: number;
  readonly amount: number;
}

/** The driven car and all that moves round it. */
export interface DriveScene {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  /** Tiles a second; negative in reverse. */
  readonly speed: number;
  /** The wheel, -1 hard left to 1 hard right, and the pedal, 1 gas to -1 brake. */
  readonly steer: number;
  readonly throttle: number;
  readonly color: number;
  /** The driver's robe. */
  readonly robe: PersonLook['robe'];
  readonly cars: readonly CarSeen[];
  readonly people: readonly PersonSeen[];
  readonly ships: readonly ShipSeen[];
  readonly drops: readonly DropSeen[];
}

/** What the driver has switched on, and what they asked to look at. */
export interface DriveSwitches {
  readonly headlights: boolean;
  readonly radio: boolean;
  readonly glance: Glance;
}
