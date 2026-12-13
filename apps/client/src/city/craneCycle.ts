// The breaker's yard crane's working day, without any drawing: it lifts a flattened car off the pile, swings it over to the
// baler's hopper, has a rest, and brings it back.

/** The two places the crane works between: the pile and the hopper. */
export type CraneSpot = 'pile' | 'hopper';

/** The crane at one moment: its boom's heading, how far the magnet hangs, and where the car is when it isn't holding it. */
export interface CraneMoment {
  readonly yaw: number;
  readonly drop: number;
  readonly resting: CraneSpot | null;
}

/** Where each spot lies from the turntable, and how far the cable pays out to set a car down there. */
export const CRANE_SPOTS: Readonly<Record<CraneSpot, { readonly yaw: number; readonly drop: number }>> = {
  pile: { yaw: 2.5, drop: 1.54 },
  hopper: { yaw: 0.73, drop: 1.28 },
};
/** How far the cable hangs while the boom swings: high enough to clear everyone and everything below. */
export const CRANE_CARRY = 0.9;
/** One full round, there and back, in seconds. */
export const CRANE_ROUND = 44;

// One way across, in seconds from its start: lower, grab, raise, swing, lower, let go, raise, rest.
const LEG = { down: 2, grab: 2.5, up: 5, swung: 13, set: 15, free: 15.5, clear: 17.5 } as const;

const smooth = (from: number, to: number, t: number): number => {
  const k = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

/** The crane `seconds` into its day. */
export function craneAt(seconds: number): CraneMoment {
  const half = CRANE_ROUND / 2;
  const t = ((seconds % CRANE_ROUND) + CRANE_ROUND) % CRANE_ROUND;
  const [from, to]: readonly [CraneSpot, CraneSpot] = t < half ? ['pile', 'hopper'] : ['hopper', 'pile'];
  const s = t % half;
  const [a, b] = [CRANE_SPOTS[from], CRANE_SPOTS[to]];
  const reach = s < LEG.swung ? a.drop : b.drop;
  const lowered = s < LEG.swung ? smooth(0, LEG.down, s) - smooth(LEG.grab, LEG.up, s) : smooth(LEG.swung, LEG.set, s) - smooth(LEG.free, LEG.clear, s);
  return {
    yaw: a.yaw + (b.yaw - a.yaw) * smooth(LEG.up, LEG.swung, s),
    drop: CRANE_CARRY + (reach - CRANE_CARRY) * lowered,
    resting: s < LEG.grab ? from : s < LEG.free ? null : to,
  };
}
