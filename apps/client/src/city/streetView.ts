// Shows the city in 3D over the view from above: from the driver's seat, or over the shoulder of somebody on foot. Its code
// is only fetched once it is wanted, and the view from above stays on screen until the street ahead is ready to be seen.
import { el } from '../ui/dom.js';
import type { DriveSwitches } from '../drive/around.js';
import type { CabinSheets } from '../drive/cockpit.js';
import type { DriveView } from '../drive/driveView.js';
import { WalkCamera } from '../drive/walkCamera.js';
import type { PlayerInput } from '../game/input.js';
import { quality } from '../game/quality.js';
import type { CityScene } from './CityScene.js';
import type { GlanceInput } from './glanceInput.js';

// How long everything made for the view is kept after getting out, in case the next drive follows soon.
const KEEP_MS = 45_000;
// The longest the city view waits for the street ahead before the view opens anyway.
const OPEN_WITHIN_MS = 4_000;
// How long the graphics card may be gone before the city view takes over.
const GONE_MS = 2_500;

/** Which of its two ways the street is seen in right now; null while the view from above is on screen. */
export type SeenFrom = 'car' | 'foot' | null;

/** The street view's place on the page: opens and closes it over the city scene. */
export class StreetView {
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
  #held = false;
  #shown: SeenFrom = null;
  #closing = 0;
  #last = 0;
  readonly #camera = new WalkCamera();
  #loading = false;
  #since = 0;
  #goneAt: number | null = null;

  /** `onShown` is told whenever it is seen another way; `onFailed` is called where the browser cannot draw it. */
  constructor(
    private readonly scene: CityScene,
    private readonly input: PlayerInput,
    private readonly glance: GlanceInput,
    private readonly switches: () => Omit<DriveSwitches, 'glance'>,
    private readonly onShown: (from: SeenFrom) => void,
    private readonly onFailed: () => void,
  ) {
    window.addEventListener('resize', this.#fit);
  }

  /** Whether the street is to be seen in 3D wherever it can be; indoors and during an act in the street it waits. */
  set wanted(on: boolean) {
    if (this.#wanted === on) return;
    this.#wanted = on;
    if (!on) {
      this.scene.onFrame = null;
      this.#hide();
      return;
    }
    this.#since = performance.now();
    this.scene.onFrame = this.#frame;
    if (this.#view === null) void this.#load();
    else this.#fit();
  }

  /** Keeps the view closed, though it gets ready, while something else fills the screen, such as the ferry's crossing. */
  set held(on: boolean) {
    if (this.#held && !on) this.#since = performance.now();
    this.#held = on;
  }

  /** The way somebody on foot looks while they are seen over their shoulder, in world radians; null otherwise. */
  get heading(): number | null {
    return this.#shown === 'foot' ? this.#camera.heading : null;
  }

  /** Turns whoever is on foot to look this way at once, as when they step out of a door. */
  face(heading: number): void {
    this.#camera.face(heading);
  }

  /** Puts the view away and lets go of everything it holds. */
  close(): void {
    this.#wanted = false;
    this.scene.onFrame = null;
    this.#hide();
    window.clearTimeout(this.#closing);
    this.#view?.close();
    this.#view = null;
  }

  async #load(): Promise<void> {
    if (this.#loading || this.#view !== null) return;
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
    this.#since = performance.now();
  }

  // A canvas whose graphics card has gone stays dead, so the next time gets a new one.
  #freshCanvas(): void {
    const fresh = this.#city.cloneNode() as HTMLCanvasElement;
    this.#city.replaceWith(fresh);
    this.#city = fresh;
    this.#goneAt = null;
  }

  // Back to the view from above. What was made is kept for a while, in case the street is soon seen again.
  #hide(): void {
    this.scene.hidden = false;
    if (this.#shown === null) return;
    this.#show(null);
    this.#closing = window.setTimeout(() => {
      this.#view?.close();
      this.#view = null;
    }, KEEP_MS);
  }

  #show(from: SeenFrom): void {
    if (this.#shown === from) return;
    this.#shown = from;
    window.clearTimeout(this.#closing);
    this.#host.hidden = from === null;
    this.#cabin.room.hidden = from !== 'car';
    this.input.ahead = from === 'foot' ? this.#camera.heading : null;
    this.onShown(from);
  }

  readonly #fit = (): void => {
    if (this.#wanted) this.#view?.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  };

  readonly #frame = (): void => {
    const driving = this.scene.driveScene();
    const walking = driving === null ? this.scene.walkScene() : null;
    const around = driving ?? walking;
    const now = performance.now();
    if (around === null) {
      this.#hide();
      this.#since = now;
      return;
    }
    const view = this.#view;
    if (view === null) {
      void this.#load();
      return;
    }
    if (!view.lost) this.#goneAt = null;
    else if (now - (this.#goneAt ??= now) > GONE_MS) {
      this.close();
      this.#freshCanvas();
      this.onFailed();
      return;
    }
    const heading = driving?.heading ?? this.#camera.heading;
    if (this.#shown === null) {
      const ready = view.prepare({ ...around, heading });
      if (this.#held || (!ready && now - this.#since < OPEN_WITHIN_MS)) return;
      this.scene.hidden = true;
    }
    this.#show(driving === null ? 'foot' : 'car');
    const dt = Math.max(0, Math.min(0.1, (now - this.#last) / 1000));
    this.#last = now;
    if (driving !== null) {
      // Getting out, they look the way the car did.
      this.#camera.face(driving.heading);
      view.draw(driving, { ...this.switches(), glance: this.glance.now }, now / 1000);
    } else if (walking !== null) {
      this.#camera.turn(this.input.turning, dt);
      this.#camera.drag(this.glance.dragged());
      this.input.ahead = this.#camera.heading;
      view.stroll(walking, this.#camera, now / 1000);
    }
  };
}
