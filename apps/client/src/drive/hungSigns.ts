// The pictures of the city's signs: a small one kept for each sign once seen, and a sharp one for those close by.
import type { StreetSign } from './signs.js';
import type { Board, GpuPicture } from './types.js';

/** What holds the pictures on the graphics card: the car view's renderer. */
export interface SignHost {
  picture(canvas: HTMLCanvasElement): GpuPicture;
  free(x: GpuPicture): void;
}

/** How far off signs are seen and how near they are sharp, in tiles; the most sharp pictures kept; and how finely each is painted. */
export interface SignLimits {
  readonly far: number;
  readonly near: number;
  readonly kept: number;
  readonly small: number;
  readonly sharp: number;
}

interface HeldSign {
  small: GpuPicture | null;
  sharp: GpuPicture | null;
  nearAt: number;
}

/** The signs in sight of somebody, each with the best picture there is of it. */
export class HungSigns {
  readonly #host: SignHost;
  readonly #signs: readonly StreetSign[];
  readonly #limits: SignLimits;
  readonly #paint: (sign: StreetSign, sharpness: number) => HTMLCanvasElement;
  readonly #held = new Map<string, HeldSign>();
  readonly #shown: Board[] = [];

  constructor(host: SignHost, signs: readonly StreetSign[], limits: SignLimits, paint: (sign: StreetSign, sharpness: number) => HTMLCanvasElement) {
    this.#host = host;
    this.#signs = signs;
    this.#limits = limits;
    this.#paint = paint;
  }

  /** The signs seen from `x`, `y`, nearest first, painting at most one picture a call. The list is the same one every time. */
  inSight(x: number, y: number, seconds: number): readonly Board[] {
    const { far, near, small, sharp } = this.#limits;
    const seen = this.#signs.flatMap((sign) => {
      const [a, b] = sign.corners;
      const away = Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - y);
      return away < far ? [{ sign, away, held: this.#holding(sign.key) }] : [];
    }).sort((p, q) => p.away - q.away);
    let painted = false;
    const paint = (sign: StreetSign, sharpness: number): GpuPicture | null => {
      if (painted) return null;
      painted = true;
      return this.#host.picture(this.#paint(sign, sharpness));
    };
    for (const { sign, away, held } of seen) {
      held.small ??= paint(sign, small);
      if (away >= near) continue;
      held.nearAt = seconds;
      held.sharp ??= paint(sign, sharp);
    }
    // Before the list is made, or a sign farther off would be drawn once more from a picture that is gone.
    this.#letGo(seconds);
    this.#shown.length = 0;
    for (const { sign, held } of seen) {
      const picture = held.sharp ?? held.small;
      if (picture !== null) this.#shown.push({ picture, corners: sign.corners });
    }
    return this.#shown;
  }

  #holding(key: string): HeldSign {
    const held = this.#held.get(key) ?? { small: null, sharp: null, nearAt: -Infinity };
    this.#held.set(key, held);
    return held;
  }

  // Lets go of the sharp picture not needed for longest, once there are more than enough.
  #letGo(seconds: number): void {
    const sharp = [...this.#held.values()].filter((held) => held.sharp !== null);
    if (sharp.length <= this.#limits.kept) return;
    const oldest = sharp.reduce((p, q) => (q.nearAt < p.nearAt ? q : p));
    if (oldest.sharp === null || oldest.nearAt === seconds) return;
    this.#host.free(oldest.sharp);
    oldest.sharp = null;
  }
}
