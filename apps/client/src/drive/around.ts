// What the city tells the view from the driver's seat each frame: the car being driven and everything moving round it.
// Types only, so the city scene can fill them in without loading the view.
import type { ShipKind } from '@byzantine-council/shared/city';
import type { CarStyle } from '../city/carArt.js';
import type { Glance } from './look.js';
import type { Reach } from '../game/armArt.js';
import type { PersonLook } from './movers.js';
import type { Pop } from './streetMarks.js';
import type { FigurePose } from './types.js';

/** A car in the street: the middle of it in tiles, and its heading in radians, 0 facing east and turning south. */
export interface CarSeen {
  /** Stays the same for one car from frame to frame. */
  readonly who: object;
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  readonly color: number;
  readonly style: CarStyle;
  /** Whether someone is at the wheel, with the lights on. */
  readonly occupied: boolean;
  /** Whoever is at the wheel, dressed as on foot; somebody of its own for a driver nobody knows. */
  readonly driver?: Pick<PersonSeen, 'look' | 'self'>;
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
  /** Who they are, such as their name: whatever they wear, it always gives them the same face, skin and eyes. */
  readonly self?: string;
  /** How high off the ground they are, in tiles. */
  readonly hop: number;
  /** Knocked out, and lying down. */
  readonly down: boolean;
  /** The name shown over them, or null for passers-by, and its colour. */
  readonly name: string | null;
  readonly accent: string;
  /** How their figure is held while they dance, wave or lie on the ground; upright if left out. */
  readonly pose?: FigurePose;
  /** The arms they hold out of their robe. */
  readonly reaches?: readonly Reach[];
  /** Seen from behind as they stand still, as whoever the view follows is. */
  readonly away?: boolean;
  /** Acting something out, which they turn round for so it can be seen. */
  readonly showing?: boolean;
  /** 0 to 1, or null while they are unhurt. */
  readonly health?: number | null;
  readonly shielded?: boolean;
  readonly talking?: boolean;
}

/** A ship on the water, its middle in tiles. */
export interface ShipSeen {
  /** Stays the same for one ship from frame to frame, for ships that sail about. */
  readonly who?: object;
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

/** Everything that moves in the streets round someone. */
export interface Around {
  /** Where they are, in tiles. */
  readonly x: number;
  readonly y: number;
  readonly cars: readonly CarSeen[];
  readonly people: readonly PersonSeen[];
  readonly ships: readonly ShipSeen[];
  readonly drops: readonly DropSeen[];
}

/** Someone on foot and all that moves round them. */
export interface WalkScene extends Around {
  readonly me: PersonSeen;
  readonly pops: readonly Pop[];
}

/** The driven car and all that moves round it. */
export interface DriveScene extends Around {
  readonly heading: number;
  /** Tiles a second; negative in reverse. */
  readonly speed: number;
  /** The wheel, -1 hard left to 1 hard right, and the pedal, 1 gas to -1 brake. */
  readonly steer: number;
  readonly throttle: number;
  readonly color: number;
  /** The driver's robe, and who they are. */
  readonly robe: PersonLook['robe'];
  readonly self: string;
  /** The skin tone they picked, if they did. */
  readonly tone?: number | undefined;
}

/** What the driver has switched on, and what they asked to look at. */
export interface DriveSwitches {
  readonly headlights: boolean;
  readonly radio: boolean;
  readonly glance: Glance;
}
