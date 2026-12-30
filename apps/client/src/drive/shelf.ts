// Keeps the models from Blender that the street needs: each is fetched once, when it is first asked for, and whoever asked
// draws something simpler until it is here.
import { fetchSculpt, looksOf, type Sculpt, type SlotLook } from './sculpt.js';
import type { GpuSculpt } from './sculptPass.js';

/** What holds models for the shelf; the street's renderer does. */
export interface ShelfHost {
  sculpt(data: Sculpt): GpuSculpt;
}

/** A model that is ready to be drawn. */
export interface Shelved {
  readonly sculpt: GpuSculpt;
  readonly slots: readonly string[];
  readonly bones: readonly string[];
  readonly frames: number;
  /** When it came, in the seconds of `performance.now`, for fading it in. */
  readonly since: number;
}

/** How long to wait before asking again for a model that did not come, in seconds. */
export const ASK_AGAIN_S = 20;
// How many colourings are remembered before they are all let go of.
const MOST_LOOKS = 600;

const now = (): number => performance.now() / 1000;

/** The models by name, each on the graphics card once. */
export class SculptShelf {
  readonly #host: ShelfHost;
  readonly #fetch: (name: string) => Promise<Sculpt>;
  readonly #models = new Map<string, Shelved | { readonly askAt: number }>();
  readonly #looks = new Map<string, Float32Array>();
  #closed = false;

  constructor(host: ShelfHost, fetchOne: (name: string) => Promise<Sculpt> = fetchSculpt) {
    this.#host = host;
    this.#fetch = fetchOne;
  }

  /** A model by the name of its file, or null while it is on its way or cannot be had. */
  get(name: string): Shelved | null {
    const held = this.#models.get(name);
    if (held !== undefined && 'sculpt' in held) return held;
    if (held === undefined || now() >= held.askAt) this.#ask(name);
    return null;
  }

  /** A model's colours as the graphics card takes them, made once for each `key`. */
  looks(model: Shelved, key: string, make: () => Readonly<Record<string, SlotLook>>): Float32Array {
    const known = this.#looks.get(key);
    if (known !== undefined) return known;
    if (this.#looks.size >= MOST_LOOKS) this.#looks.clear();
    const made = looksOf(model.slots, make());
    this.#looks.set(key, made);
    return made;
  }

  /** Takes in nothing more, once the graphics card it was filled for is gone. */
  close(): void {
    this.#closed = true;
    this.#models.clear();
    this.#looks.clear();
  }

  #ask(name: string): void {
    this.#models.set(name, { askAt: Infinity });
    this.#fetch(name).then(
      (data) => {
        if (this.#closed) return;
        this.#models.set(name, { sculpt: this.#host.sculpt(data), slots: data.slots, bones: data.bones, frames: data.frames, since: now() });
      },
      () => { if (!this.#closed) this.#models.set(name, { askAt: now() + ASK_AGAIN_S }); },
    );
  }
}
