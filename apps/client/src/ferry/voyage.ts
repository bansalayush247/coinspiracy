// How a crossing moves: out to sea from one berth, through a bank of sea mist, then in to the next berth. Everything is
// in tiles about the berth the leg belongs to, so it can be tested without drawing anything.
import type { Vec2 } from '@byzantine-council/shared';
import { FERRY_TUNING } from '@byzantine-council/shared/city';
import type { ShipHeading } from '../city/shipArt.js';
import { worldToScreen } from '../game/iso.js';
import type { FerryPort } from './routes.js';

/** The two halves of a crossing: leaving the port behind, and coming in to the one ahead. */
export type LegKind = 'out' | 'in';

/** One half of a crossing: the ship's heading and where it starts and ends, in tiles from the port's berth. */
export interface Leg {
  readonly kind: LegKind;
  readonly heading: ShipHeading;
  readonly from: Vec2;
  readonly to: Vec2;
}

/** Where a crossing stands: its leg, how far along it is, the ship's speed, and how thick the mist is (0 to 1). */
export interface VoyageMoment {
  readonly kind: LegKind;
  readonly along: number;
  readonly speed: number;
  readonly mist: number;
}

/** The unit vector each heading sails along, in tiles. */
export const HEADINGS: Readonly<Record<ShipHeading, Vec2>> = { n: { x: 0, y: -1 }, s: { x: 0, y: 1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 } };

// The share of a leg spent getting up to speed, or slowing down into the berth.
const RAMP = 0.6;
// How late the ship slides sideways into its berth: the higher, the later.
const DOCKING = 4;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (v: number): number => {
  const k = clamp01(v);
  return k * k * (3 - 2 * k);
};

// Distance covered, 0 to 1, by a ship that starts at rest, speeds up over the ramp and then holds its speed.
function covered(u: number): number {
  const x = Math.min(1, u / RAMP);
  const ramp = RAMP * (x ** 3 - x ** 4 / 2);
  return (ramp + Math.max(0, u - RAMP)) / (1 - RAMP / 2);
}

/** The speed a ferry holds once it is under way, in tiles a second. */
export function cruisePace(): number {
  return FERRY_TUNING.sail.legTiles / (FERRY_TUNING.tripMs / 2000) / (1 - RAMP / 2);
}

/** Where a crossing stands at `progress`, 0 at the first berth and 1 at the second. */
export function voyageAt(progress: number): VoyageMoment {
  const k = clamp01(progress);
  const kind: LegKind = k < 0.5 ? 'out' : 'in';
  const u = kind === 'out' ? k * 2 : (1 - k) * 2;
  const mist = smooth(1 - (Math.abs(k - 0.5) - 0.012) / FERRY_TUNING.sail.mistShare);
  return { kind, along: kind === 'out' ? covered(u) : 1 - covered(u), speed: smooth(u / RAMP), mist };
}

/** The leg a port's berth gives: straight out to sea, and back in, or along the seafront for Port Concord. */
export function legFor(port: FerryPort, kind: LegKind): Leg {
  const far = FERRY_TUNING.sail.legTiles;
  if (port === 'city') {
    return kind === 'out'
      ? { kind, heading: 's', from: { x: 0, y: 1.75 }, to: { x: 0, y: 1.75 + far } }
      : { kind, heading: 'e', from: { x: -far, y: 1.5 }, to: { x: 0, y: 0.35 } };
  }
  const berth = { x: 0.4, y: 0.9 };
  const open = { x: berth.x, y: berth.y + far };
  return kind === 'out' ? { kind, heading: 's', from: berth, to: open } : { kind, heading: 'n', from: open, to: berth };
}

/** The ship's place `along` a leg, 0 to 1: straight down its course, sliding sideways into the berth at the end. */
export function shipAt(leg: Leg, along: number): Vec2 {
  const k = clamp01(along);
  const slide = k ** DOCKING;
  const sideways = HEADINGS[leg.heading].x === 0;
  return {
    x: leg.from.x + (leg.to.x - leg.from.x) * (sideways ? slide : k),
    y: leg.from.y + (leg.to.y - leg.from.y) * (sideways ? k : slide),
  };
}

/** Where the camera looks, in tiles from the ship: back at the harbour as it leaves, at the shore as it comes in. */
export function lookFrom(leg: Leg, along: number): Vec2 {
  const k = smooth(along);
  if (leg.kind === 'out') return { x: 0, y: -2.4 + 3.2 * k };
  return leg.heading === 'e' ? { x: 1.4 - 1.6 * k, y: -1.6 - 0.8 * k } : { x: -0.3 * k, y: -2.2 - 0.8 * k };
}

/** An area in world pixels about a berth. */
export interface Sight {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

// How many places along a leg its sight is measured at; the camera drifts so gently that few are enough.
const LOOKOUTS = 24;

/** Everything a camera `width` by `height` world pixels wide sees on one leg. */
export function sightOf(leg: Leg, width: number, height: number): Sight {
  const eyes = Array.from({ length: LOOKOUTS + 1 }, (_, i) => {
    const at = shipAt(leg, i / LOOKOUTS);
    const look = lookFrom(leg, i / LOOKOUTS);
    return worldToScreen(at.x + look.x, at.y + look.y);
  });
  return {
    left: Math.min(...eyes.map(({ x }) => x)) - width / 2,
    top: Math.min(...eyes.map(({ y }) => y)) - height / 2,
    right: Math.max(...eyes.map(({ x }) => x)) + width / 2,
    bottom: Math.max(...eyes.map(({ y }) => y)) + height / 2,
  };
}
