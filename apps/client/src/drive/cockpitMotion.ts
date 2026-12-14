// What moves in the cabin from one frame to the next: the wheel following the driver, needles catching up with the
// engine, the indicators, the charm swinging from the mirror, and the road travelled.
import { CAR_TOP_SPEED } from '@byzantine-council/shared/city';

// The drive bar's own scale: a tile a second reads as 7 km/h.
const KMH = 7;
const IDLE = 0.8;
const GEARS = 3;
const WHEEL_TURN = 1.55;
const HAND_TURN = 0.46;
// From this speed, in tiles a second, the wheel follows the driver as quickly as it ever does.
const ROLLING = 0.8;
const SIGNAL_AFTER = 0.22;
const SIGNAL_HOLD = 0.7;
const SWAY = 7;

/** What the cabin needs to know about the car this frame. */
export interface Driving {
  readonly seconds: number;
  readonly heading: number;
  readonly speed: number;
  readonly steer: number;
  readonly throttle: number;
}

const toward = (from: number, to: number, rate: number, dt: number): number => from + (to - from) * (1 - Math.exp(-rate * dt));

/** Engine revs in thousands: climbing through three gears with the speed, and a little more with the pedal down. */
export function revsAt(speed: number, throttle: number): number {
  const pace = Math.min(1, Math.abs(speed) / CAR_TOP_SPEED);
  if (pace < 0.02) return IDLE + Math.abs(throttle) * 1.2;
  const through = pace * GEARS;
  const gear = Math.min(GEARS - 1, Math.floor(through));
  return 1.5 + (through - gear) * 2.5 + Math.abs(throttle) * 0.7;
}

/** The moving parts' positions, carried from frame to frame. */
export class CabinMotion {
  /** How far the wheel is turned, and how far the hands have gone round with it, in radians. */
  wheel = 0;
  grip = 0;
  /** What the speedometer's needle points at. */
  kmh = 0;
  revs = IDLE;
  /** How far the charm swings from straight down, in radians. */
  swing = 0;
  /** Tiles driven, forwards less backwards. */
  travelled = 0;
  /** Which way the indicators flash. */
  signal: -1 | 0 | 1 = 0;
  /** Seconds since the frame before. */
  dt = 0;
  #swinging = 0;
  #held = 0;
  #idle = 0;
  #last: Driving | null = null;

  /** Straightens the wheel at once, for a driver who has just got in. */
  straighten(): void {
    this.wheel = 0;
    this.grip = 0;
  }

  /** Moves everything on to this frame; `calm` keeps it all from swinging and shaking. */
  step(now: Driving, calm: boolean): void {
    const last = this.#last ?? now;
    this.#last = now;
    const dt = Math.max(0, Math.min(0.1, now.seconds - last.seconds));
    this.dt = dt;
    // It turns only as fast as the car rolls, so that on one standing still it stays just as it was left.
    const rolling = Math.min(1, Math.abs(now.speed) / ROLLING);
    this.wheel = toward(this.wheel, now.steer * WHEEL_TURN, 8 * rolling, dt);
    this.grip = toward(this.grip, now.steer * HAND_TURN, 8 * rolling, dt);
    this.kmh = toward(this.kmh, this.reading(now.speed), 7, dt);
    this.revs = toward(this.revs, revsAt(now.speed, now.throttle), 8, dt);
    this.travelled += now.speed * dt;
    this.#indicate(rolling > 0.05 || now.throttle !== 0 ? now.steer : 0, dt);
    if (dt === 0) return;
    if (calm) {
      this.swing = 0;
      this.#swinging = 0;
      return;
    }
    const turned = Math.atan2(Math.sin(now.heading - last.heading), Math.cos(now.heading - last.heading));
    const push = Math.max(-9, Math.min(9, (turned / dt) * now.speed));
    this.#swinging += (-SWAY * SWAY * (this.swing + push * 0.05) - 1.7 * this.#swinging) * dt;
    this.swing = Math.max(-0.8, Math.min(0.8, this.swing + this.#swinging * dt));
  }

  /** Speed in km/h as the drive bar shows it. */
  reading(speed: number): number {
    return Math.abs(speed) * KMH;
  }

  // Holding the wheel over starts the indicators, as a driver would; they stop a moment after it comes back.
  #indicate(steer: number, dt: number): void {
    const way = steer > 0.5 ? 1 : steer < -0.5 ? -1 : 0;
    this.#held = way === 0 ? 0 : this.#held + dt;
    this.#idle = way === 0 ? this.#idle + dt : 0;
    if (way !== 0 && this.#held >= SIGNAL_AFTER) this.signal = way;
    else if (way === 0 && this.#idle >= SIGNAL_HOLD) this.signal = 0;
  }
}
