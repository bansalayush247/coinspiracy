// Shows the view from the driver's seat over the city view. Its code is only fetched the first time somebody drives, and
// the city stays on screen until the street ahead is ready to be seen.
import { el } from '../ui/dom.js';
import type { DriveSwitches } from '../drive/around.js';
import type { CabinSheets } from '../drive/cockpit.js';
import type { DriveView } from '../drive/driveView.js';
import { quality } from '../game/quality.js';
import type { CityScene } from './CityScene.js';

// How long everything made for the view is kept after getting out, in case the next drive follows soon.
const KEEP_MS = 45_000;
// The longest the city view waits for the street ahead before the view opens anyway.
const OPEN_WITHIN_MS = 4_000;
// How long the graphics card may be gone before the city view takes over.
const GONE_MS = 2_500;

/** The car view's place on the page: opens and closes it over the city scene. */
export class CarView {
  readonly #host = el('city-cockpit', HTMLDivElement);
  #city = el('city-driver-canvas', HTMLCanvasElement);
  readonly #cabin: CabinSheets = {
    room: el('city-cabin', HTMLDivElement),
    front: el('city-cabin-canvas', HTMLCanvasElement),
    left: el('city-cabin-left', HTMLCanvasElement),
    right: el('city-cabin-right', HTMLCanvasElement),
    names: el('city-names-canvas', HTMLCanvasElement),
  };
  #view: DriveView | null = null;
  #wanted = false;
  #shown = false;
  #loading = false;
  #since = 0;
  #letGo = 0;
  #goneAt: number | null = null;

  /** `onShown` is told when the view opens and closes; `onFailed` is called where the browser cannot draw it. */
  constructor(
    private readonly scene: CityScene,
    private readonly switches: () => DriveSwitches,
    private readonly onShown: (shown: boolean) => void,
    private readonly onFailed: () => void,
  ) {
    window.addEventListener('resize', this.#fit);
  }

  /** Whether the driver should be looking through the windscreen. */
  set wanted(on: boolean) {
    if (this.#wanted === on) return;
    this.#wanted = on;
    window.clearTimeout(this.#letGo);
    if (!on) {
      this.#hide();
      this.#letGo = window.setTimeout(() => {
        this.close();
      }, KEEP_MS);
      return;
    }
    this.#since = performance.now();
    this.scene.onFrame = this.#frame;
    if (this.#view === null) void this.#load();
    else this.#fit();
  }

  /** Puts the view away and lets go of everything it holds. */
  close(): void {
    window.clearTimeout(this.#letGo);
    this.#wanted = false;
    this.#hide();
    this.#view?.close();
    this.#view = null;
  }

  async #load(): Promise<void> {
    if (this.#loading) return;
    this.#loading = true;
    try {
      const { DriveView } = await import('../drive/driveView.js');
      if (!this.#wanted) return;
      this.#view = DriveView.open(this.#city, this.#cabin, quality.current === 'low');
    } catch (error) {
      reportError(error);
    } finally {
      this.#loading = false;
    }
    if (this.#view !== null) this.#fit();
    else if (this.#wanted) this.onFailed();
  }

  // A canvas whose graphics card has gone stays dead, so the next time gets a new one.
  #freshCanvas(): void {
    const fresh = this.#city.cloneNode() as HTMLCanvasElement;
    this.#city.replaceWith(fresh);
    this.#city = fresh;
    this.#goneAt = null;
  }

  #hide(): void {
    this.scene.onFrame = null;
    this.scene.hidden = false;
    this.#show(false);
  }

  #show(on: boolean): void {
    if (this.#shown === on) return;
    this.#shown = on;
    this.#host.hidden = !on;
    this.onShown(on);
  }

  readonly #fit = (): void => {
    if (this.#wanted) this.#view?.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  };

  readonly #frame = (): void => {
    const view = this.#view;
    const around = this.scene.driveScene();
    if (view === null || around === null) return;
    const now = performance.now();
    if (!view.lost) this.#goneAt = null;
    else if (now - (this.#goneAt ??= now) > GONE_MS) {
      this.close();
      this.#freshCanvas();
      this.onFailed();
      return;
    }
    if (!this.#shown) {
      if (!view.prepare(around) && now - this.#since < OPEN_WITHIN_MS) return;
      this.#show(true);
      this.scene.hidden = true;
    }
    view.draw(around, this.switches(), now / 1000);
  };
}
