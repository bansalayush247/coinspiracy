// Runs a visit to Port Concord: the city room, the HUD, the minimap and district arrivals.
import { Callbacks } from '@colyseus/sdk';
import { cssColor, shade } from '../game/palette.js';
import { StreetView, type SeenFrom } from './streetView.js';
import { GlanceInput } from './glanceInput.js';
import { tipGroundColor } from './gullmoorGround.js';
import { CITY_DISTRICTS, CITY_HEIGHT, CITY_MAP, CITY_MESSAGES, CITY_WALKABLE, CITY_WIDTH, DOOR_TUNING, DeedLineSchema, DepositResultSchema, DoorResultSchema, ENTER_RANGE, MINT_ENTRANCE, MarketMessageSchema, PunchLineSchema, RestResultSchema, SavingsResultSchema, TradeResultSchema, VAULT_GATE, HOMES_TUNING, MY_HOME, atExit, atFerryStop, atVault, barberSeats, buildingName, districtAt, doorAt, doorColumn, doorBySeed, friendOf, isRough, lockedDoorAt, layoutFor, roughStreetWeight, scriptOf, shopIn, spotAt, toLocal, toWorld, type CityCar, type CityDrop, type CityPlayer, type DepositResult, type Deed, type Dish, type DistrictId, type DoorResult, type RestResult, type RoomKind, type SavingsOp, type SavingsResult, type RoomSpot, type SpotKind } from '@byzantine-council/shared/city';
import type { ShopId } from '@byzantine-council/shared/economy';
import { EMOTES, EmoteLineSchema, JumpLineSchema, type Emote } from '@byzantine-council/shared/hub';
import { audio } from '../audio/engine.js';
import { type PlayerInput, isEditable } from '../game/input.js';
import type { Session } from '../net/session.js';
import type { ProfileApi, ProfileSummary } from '../profile/api.js';
import { mountEmoteBar } from '../ui/emoteBar.js';
import { shopPanel, type Sale } from '../ui/shopPanel.js';
import { pickPanel, type TvChannel } from '../ui/pickPanel.js';
import { wearOf } from '../game/wear.js';
import type { Wear } from '../game/guardianArt.js';
import { el, h } from '../ui/dom.js';
import { RollingNumber } from '../ui/motion.js';
import { FerryButton, markFerryOnMinimap } from '../ferry/ferryDock.js';
import type { FerryLook } from '../ferry/FerryScene.js';
import { formatNumber, onLocaleChange, t, type PlainKey } from '../i18n/index.js';
import type { CityScene, GuideEnd } from './CityScene.js';
import { LeaveWarning, guardTab, pocketAdvice, rememberVaulted, vaultedToday } from './leaveWarning.js';
import { boardNotices, boardOf, shelfBooks } from './reading.js';
import { openFriendChat } from './friends.js';
import { MoneyHud, openKeyDesk, openMintSavings, savingsToast, type Money } from './savingsDesk.js';
import { tradingPanel } from './tradingPanel.js';
import { captionOf } from '../deeds/captions.js';
import { Doings, type Doing } from '../deeds/doings.js';

type CityRoom = Awaited<ReturnType<Session['city']>>;

// If the server's answer is lost, the door button comes back after this long.
const DOOR_RETRY_MS = 1_500;

// What can be done at each kind of spot, by its button label; the Mint Hall counter takes deposits through the vault button.
const SPOT_LABELS: Readonly<Record<Exclude<SpotKind, 'counter'>, PlainKey>> = {
  bed: 'city.useBed',
  reception: 'city.useReception',
  wardrobe: 'city.useWardrobe',
  tv: 'city.useTv',
  board: 'city.useBoard',
  books: 'city.useBooks',
  kitchen: 'city.useKitchen',
  arcade: 'city.useArcade',
  candles: 'city.useCandles',
  bell: 'city.useBell',
  cushion: 'city.useCushion',
  diya: 'city.useDiya',
  friend: 'city.useFriend',
  keys: 'city.useKeys',
  trade: 'city.useTrade',
};
// What the kitchen can make, each with the colour of its card.
const MENU: readonly { readonly dish: Dish; readonly name: PlainKey; readonly color: string }[] = [
  { dish: 'tea', name: 'cook.tea', color: '#c98a4e' },
  { dish: 'toast', name: 'cook.toast', color: '#e0a84a' },
  { dish: 'soup', name: 'cook.soup', color: '#d9603f' },
];
const TV_CHANNELS: readonly TvChannel[] = [
  { title: 'But how does bitcoin actually work?', channel: '3Blue1Brown · YouTube', videoId: 'bBC-nXj3Ng4', color: '#4f86c6' },
  { title: 'How secure is 256 bit security?', channel: '3Blue1Brown · YouTube', videoId: 'S9JGmA5_unY', color: '#6b5ca5' },
  { title: 'How Bitcoin Works Under the Hood', channel: 'CuriousInventor · YouTube', videoId: 'Lx9zgZCMqXE', color: '#d97a41' },
  { title: 'Lofi Hip Hop Radio — Beats to Relax/Study', channel: 'Lofi Girl · YouTube', videoId: 'jfKfPfyJRdk', color: '#5fa876' },
];
const WELCOME: Readonly<Record<Exclude<RoomKind, 'shop' | 'fishMarket' | 'friendHome'>, PlainKey>> = {
  mintHall: 'city.welcomeMint',
  electronics: 'city.welcomeElectronics',
  exchange: 'city.welcomeExchange',
  hospital: 'city.welcomeHospital',
  flat: 'city.welcomeFlat',
  cityHall: 'city.welcomeCityHall',
  chapel: 'city.welcomeChapel',
  arcade: 'city.welcomeArcade',
  office: 'city.welcomeOffice',
  temple: 'city.welcomeTemple',
  mandir: 'city.welcomeMandir',
};

type Zone = 'rough' | 'safe' | 'indoors';
const ZONE_LABELS: Readonly<Record<Zone, readonly [PlainKey, PlainKey | null]>> = {
  rough: ['city.rough', 'city.fightsAllowed'],
  safe: ['city.safe', null],
  indoors: ['city.indoors', 'city.indoorsMore'],
};

const MAP_COLORS: Readonly<Record<string, string>> = {
  '~': '#2b6a8a', '#': '#1d4a66', ':': '#5a5462', '=': '#b8845a', ',': '#8fb86a',
  B: '#e9d9c4', T: '#4f8a4e', L: '#d2c8bc', C: '#c0503a', '.': '#cfc4b6',
};

const RADIO = [
  { key: 'city.radio', mood: 'calm' },
  { key: 'city.radioBeach', mood: 'beach' },
  { key: 'city.radioStory', mood: 'story' },
  { key: 'city.radioOff', mood: 'silent' },
] as const satisfies readonly { key: PlainKey; mood: string }[];

const DRIVE_HELP_KEY = 'bc.driveHelp';

/** Where this guardian can ask to be walked: the vault's gate, or the Mint Hall's front door. */
export type TripTo = 'vault' | 'mint';
// A walk somewhere is given up after this many legs: out of a car, out of a building, along the street, with spares.
const TRIP_LEGS = 5;

const WALK_HELP_KEY = 'bc.walkHelp';
const VIEW_KEY = 'bc.walkView';

function streetViewWanted(): boolean {
  try {
    return localStorage.getItem(VIEW_KEY) !== 'above';
  } catch {
    return true;
  }
}

function keepStreetView(on: boolean): void {
  try {
    localStorage.setItem(VIEW_KEY, on ? 'street' : 'above');
  } catch {
    // Storage blocked: the choice lasts until reload.
  }
}

// True the first two times in this browser.
function helpWanted(key: string): boolean {
  try {
    const seen = Number(localStorage.getItem(key) ?? '0');
    if (seen >= 2) return false;
    localStorage.setItem(key, String(seen + 1));
  } catch {
    // Storage blocked: always help.
  }
  return true;
}

export class CityController {
  readonly #hud = el('city-hud', HTMLElement);
  readonly #district = el('city-district', HTMLElement);
  readonly #was = el('city-was', HTMLParagraphElement);
  readonly #pop = el('city-pop', HTMLElement);
  readonly #dots = el('city-dots', HTMLCanvasElement);
  readonly #zone = el('city-zone', HTMLParagraphElement);
  readonly #pocket = new RollingNumber(el('city-pocket', HTMLElement));
  readonly #punch = el('city-punch', HTMLButtonElement);
  readonly #down = el('city-down', HTMLParagraphElement);
  readonly #driveHud = el('city-drive', HTMLDivElement);
  readonly #driveGear = el('city-drive-gear', HTMLElement);
  readonly #driveSpeed = el('city-drive-speed', HTMLElement);
  readonly #driveWheel = el('city-drive-wheel', HTMLSpanElement);
  readonly #driveViewBtn = el('city-drive-view', HTMLButtonElement);
  readonly #driveHornBtn = el('city-drive-horn', HTMLButtonElement);
  readonly #driveLightsBtn = el('city-drive-lights', HTMLButtonElement);
  readonly #driveRadioBtn = el('city-drive-radio', HTMLButtonElement);
  readonly #streetView: StreetView;
  readonly #viewBtn = el('city-view', HTMLButtonElement);
  // Whether somebody on foot is seen over their shoulder rather than from above.
  #afoot: boolean = streetViewWanted();
  readonly #glance = new GlanceInput(el('city-cockpit', HTMLDivElement));
  #headlights = false;
  #radioIdx = 0;
  readonly #deposit = el('city-deposit', HTMLButtonElement);
  readonly #ride = el('city-ride', HTMLButtonElement);
  readonly #door = el('city-door', HTMLButtonElement);
  // The button for whatever the spot this guardian stands at offers: a shop's counter, a bed, the hospital desk and so on.
  readonly #use = el('city-shop', HTMLButtonElement);
  readonly #money = new MoneyHud();
  #wealth: Money | null = null;
  #savingsOpen: 'desk' | 'mint' | null = null;
  readonly #ferry = new FerryButton(el('city-ferry', HTMLButtonElement), (pos) => atFerryStop('city', pos), () => {
    this.onFerry();
  });
  #inCar = false;
  #atVault = false;
  #rough: boolean | null = null;
  #zoneShown: Zone | null = null;
  #coins = 0;
  #safeToastAt = 0;
  #room: CityRoom | null = null;
  #here: DistrictId | null = null;
  #poll = 0;
  // Whether a window opened from a spot is over the city.
  #held = false;
  // What the guardian is in the middle of doing: buying, sleeping, reading.
  readonly #doings: Doings;
  // What to say once the server answers that the guardian has rested.
  #restNews: readonly [healed: string, full: string] | null = null;
  // The building whose name the HUD shows while inside it; 0 on the street.
  #namedInside = 0;
  readonly #warning = new LeaveWarning();
  // A walk the player asked for, leg by leg; `walking` while one leg is under way.
  #trip: { readonly to: TripTo; legs: number; walking: boolean } | null = null;
  onLeft: () => void = () => undefined;
  onToast: (text: string) => void = () => undefined;
  onProfile: (p: ProfileSummary) => void = () => undefined;
  onFerry: () => void = () => undefined;
  /** Told how this guardian looked as they leave. */
  onLook: (look: FerryLook) => void = () => undefined;
  onWardrobe: () => void = () => undefined;
  /** Opens the Chronicle; false if there is no chapter to read yet. */
  onChronicle: () => boolean = () => false;
  onBoard: () => void = () => undefined;
  onArcade: () => void = () => undefined;

  constructor(
    private readonly session: Session,
    private readonly profiles: ProfileApi,
    private readonly scene: CityScene,
    private readonly input: PlayerInput,
  ) {
    this.#streetView = new StreetView(
      scene,
      input,
      this.#glance,
      () => ({ headlights: this.#headlights, radio: this.#radioIdx !== 0 }),
      (from) => {
        this.#seenFrom(from);
      },
      () => {
        // This device cannot draw it, so the view from above does for both.
        if (scene.driveView === 'driver') scene.toggleDriveView();
        this.#afoot = false;
        this.#chooseView();
      },
    );
    if (import.meta.env.VITE_E2E === '1') Object.assign(window, { __bcCityLook: () => this.#streetView.heading });
    scene.onOutside = (heading) => {
      this.#streetView.face(heading);
    };
    this.#viewBtn.addEventListener('click', () => {
      this.#toggleAfoot();
    });
    this.#doings = new Doings(
      scene,
      (deed) => {
        this.#room?.send('deed', deed);
      },
      () => {
        this.#freeHands();
      },
    );
    paintMinimap(el('city-minimap', HTMLCanvasElement));
    markFerryOnMinimap(el('city-minimap', HTMLCanvasElement));
    el('city-leave', HTMLButtonElement).addEventListener('click', () => {
      this.beforeLeaving(() => void this.leave());
    });
    mountEmoteBar(el('city-emotes', HTMLDivElement), (emote) => {
      this.#emote(emote);
    });
    this.#punch.addEventListener('click', () => {
      this.#swing();
    });
    this.#deposit.addEventListener('click', () => {
      this.#vault();
    });
    this.#door.addEventListener('click', () => {
      this.#useDoor();
    });
    this.#use.addEventListener('click', () => {
      this.#useSpot();
    });
    this.#ride.addEventListener('click', () => {
      this.#room?.send('ride');
    });
    onLocaleChange(() => {
      this.#driveLabels();
    });
    this.#driveLabels();
    this.#driveViewBtn.addEventListener('click', () => {
      this.#toggleDriveView();
    });
    this.#driveHornBtn.addEventListener('click', () => {
      if (this.#inCar) audio.play('horn');
    });
    this.#driveLightsBtn.addEventListener('click', () => {
      this.#toggleHeadlights();
    });
    this.#driveRadioBtn.addEventListener('click', () => {
      this.#cycleRadio();
    });
    window.addEventListener('keydown', (e) => {
      if (this.#room === null || this.#hud.hidden || this.#held || this.#doings.busy || shopPanel().isOpen) return;
      if (e.code === 'KeyV' && !e.repeat && !isEditable(e.target) && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (this.#inCar) this.#toggleDriveView();
        else this.#toggleAfoot();
        return;
      }
      if (e.code === 'KeyH' && !e.repeat && !isEditable(e.target) && this.#inCar) {
        e.preventDefault();
        audio.play('horn');
        return;
      }
      if (e.code === 'KeyL' && !e.repeat && !isEditable(e.target) && this.#inCar) {
        e.preventDefault();
        this.#toggleHeadlights();
        return;
      }
      if (e.code === 'KeyR' && !e.repeat && !isEditable(e.target) && this.#inCar) {
        e.preventDefault();
        this.#cycleRadio();
        return;
      }
      if (e.code === 'Space' && !e.repeat && !isEditable(e.target)) {
        // A focused HUD button would otherwise be clicked by Space as well.
        if (e.target instanceof HTMLButtonElement) e.target.blur();
        e.preventDefault();
        this.#jump();
        return;
      }
      if ((e.key === 'f' || e.key === 'F') && !e.repeat && !(e.target instanceof HTMLInputElement)) {
        this.#swing();
        return;
      }
      if ((e.key === 'e' || e.key === 'E') && !e.repeat && !(e.target instanceof HTMLInputElement)) {
        if (!this.#deposit.hidden) this.#vault();
        else if (!this.#ride.hidden) this.#room.send('ride');
        else if (!this.#use.hidden) this.#useSpot();
        else if (!this.#door.hidden) this.#useDoor();
        else if (this.#ferry.shown) this.onFerry();
        return;
      }
      const n = Number(e.key);
      const emote = Number.isInteger(n) ? EMOTES[n - 1] : undefined;
      if (emote !== undefined) this.#emote(emote);
    });
  }

  get active(): boolean {
    return this.#room !== null;
  }

  /** The colour seat this guardian has in this place; 0 before joining. */
  mySeat(): number {
    const room = this.#room;
    return room?.state.players.get(room.sessionId)?.seat ?? 0;
  }

  /** Shows a look on this guardian straight away, before the city has it; null goes back to what the city sees. */
  dressMe(wear: Wear | null): void {
    this.scene.dressMe(wear);
  }

  /** The wardrobe changed: let the city see the new look. */
  lookChanged(): void {
    this.#room?.send('refreshLook');
  }

  /** Keeps the guardian still while a window opened from a spot (wardrobe, Chronicle, notice board) is over the city. */
  holdStill(hold: boolean): void {
    this.#held = hold;
    if (!hold) this.#doings.letGo();
    this.#freeHands();
  }

  // The guardian walks on the player's keys unless a window is open, something is being done, or they are knocked out.
  #freeHands(): void {
    if (this.#room !== null) this.input.enabled = !this.#held && !this.#doings.busy && !shopPanel().isOpen && !this.scene.meDown;
  }

  /** The ferry has landed, so the street may be seen. */
  ashore(): void {
    this.#streetView.held = false;
  }

  /** How this guardian looks right now, for the ferry crossing; null when not in the city. */
  ferryLook(): FerryLook | null {
    const room = this.#room;
    const me = room?.state.players.get(room.sessionId);
    return me === undefined ? null : { seat: me.seat, wear: wearOf(me) };
  }

  async enter(nickname: string, byFerry = false): Promise<void> {
    const room = await this.session.city(nickname, byFerry);
    this.#streetView.held = byFerry;
    this.#room = room;
    this.scene.attach(room.sessionId, this.input, {
      get canSend() {
        return room.connection.isOpen;
      },
      send: (input) => {
        room.send('move', input);
      },
      drive: (input) => {
        room.send('drive', input);
      },
    });
    const callbacks = Callbacks.get(room);
    callbacks.onAdd('players', (player: CityPlayer, id: string) => {
      this.scene.addPlayer(id, player);
      if (id === room.sessionId) this.#mine(player);
      callbacks.onChange(player, () => {
        this.scene.updatePlayer(id, player);
        if (id === room.sessionId) this.#mine(player);
      });
    });
    callbacks.onAdd('drops', (drop: CityDrop, id: string) => {
      this.scene.addDrop(id, drop);
      callbacks.onChange(drop, () => {
        this.scene.updateDrop(id, drop);
      });
    });
    callbacks.onRemove('drops', (_d: CityDrop, id: string) => {
      this.scene.removeDrop(id);
    });
    callbacks.onAdd('cars', (car: CityCar, id: string) => {
      this.scene.addCar(id, car);
      callbacks.onChange(car, () => {
        this.scene.updateCar(id, car);
      });
    });
    callbacks.onRemove('cars', (_c: CityCar, id: string) => {
      this.scene.removeCar(id);
    });
    room.onMessage(CITY_MESSAGES.DOOR, (payload: unknown) => {
      const result = DoorResultSchema.safeParse(payload);
      if (result.success) this.#doorAnswered(result.data);
    });
    room.onMessage(CITY_MESSAGES.VAULT, (payload: unknown) => {
      const result = DepositResultSchema.safeParse(payload);
      if (result.success) this.#deposited(result.data);
    });
    room.onMessage(CITY_MESSAGES.MARKET, (payload: unknown) => {
      const result = MarketMessageSchema.safeParse(payload);
      if (result.success) tradingPanel().market(result.data);
    });
    room.onMessage(CITY_MESSAGES.TRADE, (payload: unknown) => {
      const result = TradeResultSchema.safeParse(payload);
      if (result.success) tradingPanel().result(result.data);
    });
    room.onMessage(CITY_MESSAGES.SAVINGS, (payload: unknown) => {
      const result = SavingsResultSchema.safeParse(payload);
      if (result.success) this.#savingsMoved(result.data);
    });
    void this.profiles.profile().then((p) => {
      if (p !== null) this.#gotProfile(p);
      else this.#money.show(null);
    });
    room.onMessage(CITY_MESSAGES.REST, (payload: unknown) => {
      const result = RestResultSchema.safeParse(payload);
      if (result.success) this.#rested(result.data);
    });
    room.onMessage(CITY_MESSAGES.PUNCH, (payload: unknown) => {
      const line = PunchLineSchema.safeParse(payload);
      if (line.success) this.scene.punch(line.data);
    });
    callbacks.onRemove('players', (_p: CityPlayer, id: string) => {
      this.scene.removePlayer(id);
    });
    room.onMessage(CITY_MESSAGES.DEED, (payload: unknown) => {
      const line = DeedLineSchema.safeParse(payload);
      if (line.success) this.scene.deed(line.data.from, line.data.what, {}, undefined, line.data.elapsedMs ?? 0);
    });
    room.onMessage(CITY_MESSAGES.JUMP, (payload: unknown) => {
      const line = JumpLineSchema.safeParse(payload);
      if (line.success) this.scene.jump(line.data.from);
    });
    room.onMessage(CITY_MESSAGES.EMOTE, (payload: unknown) => {
      const line = EmoteLineSchema.safeParse(payload);
      if (line.success) this.scene.emote(line.data.from, line.data.emote);
    });
    room.onLeave(() => {
      this.#exit();
    });
    this.#hud.hidden = false;
    this.input.enabled = true;
    this.#streetView.face(-Math.PI / 2);
    this.#chooseView();
    audio.setMood('beach');
    this.#poll = window.setInterval(() => {
      this.#render();
    }, 150);
    this.#render();
  }

  async leave(): Promise<void> {
    const room = this.#room;
    if (room === null) return;
    await room.leave().catch(() => undefined);
    this.#exit();
  }

  /**
   * Runs `go`, something that takes this guardian out of the city, at once when nothing would be lost by it; with coins
   * in the pocket it first warns that they are lost on the way out, and `go` runs only if the player leaves anyway.
   */
  beforeLeaving(go: () => void): void {
    const room = this.#room;
    const advice = pocketAdvice(this.#coins, this.#wealth !== null, vaultedToday());
    if (room === null || advice.kind === 'none' || this.scene.meDown) {
      go();
      return;
    }
    this.#endTrip();
    this.holdStill(true);
    this.#warning.open(advice, (choice) => {
      this.holdStill(false);
      if (this.#room !== room) return;
      if (choice === 'leave') go();
      else if (choice === 'vault') this.walkTo('vault');
    });
  }

  /** Walks this guardian to the vault's gate or the Mint Hall's door, out of any car or building on the way; moving takes over. */
  walkTo(to: TripTo): void {
    if (this.#room === null) return;
    this.#endTrip();
    this.#trip = { to, legs: 0, walking: false };
    this.onToast(t(to === 'vault' ? 'trip.toVault' : 'trip.toMint'));
    this.#tripStep();
  }

  // Starts the next leg of a walk the player asked for, once the last one is over.
  #tripStep(): void {
    const trip = this.#trip;
    const room = this.#room;
    if (trip === null || room === null || trip.walking || this.#doings.busy || this.scene.predictedPosition() === null) return;
    if (this.scene.meDown || trip.legs >= TRIP_LEGS) {
      this.#endTrip(!this.scene.meDown);
      return;
    }
    trip.legs += 1;
    if (this.#inCar) {
      room.send('ride');
      return;
    }
    const inside = this.scene.inside;
    const door = inside === 0 ? null : doorBySeed(inside);
    let target = trip.to === 'vault' ? VAULT_GATE : MINT_ENTRANCE;
    let reach = 0;
    let last = true;
    if (door !== null && door.room === 'mintHall') {
      if (trip.to === 'mint') {
        this.#endTrip();
        return;
      }
      const counter = layoutFor(door.room, inside).spots.find((s) => s.kind === 'counter');
      if (counter !== undefined) {
        target = toWorld({ x: counter.c + 0.5, y: counter.r + 0.5 });
        reach = DOOR_TUNING.counterReach * 0.8;
      }
    } else if (door !== null) {
      const layout = layoutFor(door.room, inside);
      target = toWorld({ x: doorColumn(layout) + 0.5, y: layout.d - 0.5 });
      last = false;
    }
    trip.walking = true;
    const started = this.scene.guide(target, (how: GuideEnd) => {
      if (this.#trip !== trip) return;
      trip.walking = false;
      if (how === 'door' || (how === 'there' && !last)) return;
      if (how === 'there' && trip.to === 'mint') this.onToast(t('trip.atMint'));
      this.#endTrip(how === 'short' && !this.scene.meDown);
    }, reach, roughStreetWeight);
    if (!started) {
      trip.walking = false;
      this.#endTrip(true);
    }
  }

  // Ends a walk the player asked for, saying so when it could not get there.
  #endTrip(lost = false): void {
    if (this.#trip === null) return;
    this.#trip = null;
    this.scene.stopGuide();
    if (lost && this.#room !== null) this.onToast(t('trip.lost'));
  }

  #exit(): void {
    if (this.#room === null) return;
    const look = this.ferryLook();
    if (look !== null) this.onLook(look);
    this.#endTrip();
    this.#warning.close();
    guardTab(false);
    this.#doings.stop();
    this.#room = null;
    window.clearInterval(this.#poll);
    this.#rough = null;
    this.#zoneShown = null;
    this.#coins = 0;
    this.#pocket.forget();
    this.#pocket.show(0, formatNumber);
    this.#down.hidden = true;
    this.#deposit.hidden = true;
    this.#deposit.disabled = false;
    this.#atVault = false;
    this.#setDriving(false);
    this.#streetView.close();
    this.#ride.hidden = true;
    this.#door.hidden = true;
    this.#use.hidden = true;
    this.#held = false;
    this.scene.markSpot(null);
    this.#ferry.hide();
    shopPanel().close();
    pickPanel().close();
    this.#hud.classList.remove('indoors');
    this.scene.detach();
    this.#here = null;
    this.#hud.hidden = true;
    this.input.enabled = false;
    audio.setMood('menu');
    this.onLeft();
  }

  #render(): void {
    const room = this.#room;
    const pos = this.scene.predictedPosition();
    if (room === null || pos === null) return;
    const driven = this.#inCar ? this.scene.driven : null;
    audio.setEngine(driven?.speed ?? null);
    if (driven !== null) {
      const { speed } = driven;
      this.#driveGear.textContent = speed > 0.15 ? 'D' : speed < -0.15 ? 'R' : 'P';
      this.#driveSpeed.textContent = `${String(Math.round(Math.abs(speed) * 7))} km/h`;
      // The little wheel goes with the car, so on one standing still it rests.
      const steer = (this.input.pedals()?.steer ?? 0) * Math.min(1, Math.abs(speed));
      this.#driveWheel.style.transform = `rotate(${String(Math.round(steer * 38))}deg)`;
    }
    const near = this.scene.others().filter((o) => !o.npc).length;
    const total = room.state.population;
    this.#pop.textContent = t('city.population', { total: String(total), near: String(near) });
    const d = districtAt(pos);
    if (d !== null && d.id !== this.#here) {
      const first = this.#here === null;
      this.#here = d.id;
      this.#district.textContent = d.name;
      this.#was.textContent = d.was === 'new' ? t('city.newPart') : t('city.once', { was: d.was });
      if (!first) {
        audio.play('chirp');
        this.onToast(t('city.entering', { name: d.name }));
      }
    }
    const indoors = this.scene.inside !== 0;
    this.#nameInside(this.scene.inside);
    const rough = !indoors && isRough(pos);
    const zone: Zone = indoors ? 'indoors' : rough ? 'rough' : 'safe';
    if (zone !== this.#zoneShown) {
      const announce = this.#zoneShown !== null && this.#zoneShown !== 'indoors' && zone !== 'indoors';
      this.#zoneShown = zone;
      this.#zone.dataset.rough = String(rough);
      this.#zone.replaceChildren(t(ZONE_LABELS[zone][0]), h('span', 'city-zone-more', ZONE_LABELS[zone][1] === null ? '' : t(ZONE_LABELS[zone][1])));
      if (announce) this.onToast(t(rough ? 'city.roughToast' : 'city.safeToast'));
    }
    this.#rough = rough;
    this.#punch.disabled = this.scene.meDown || this.#inCar;
    this.#renderDoor(pos);
    // These share a key, so only one is ever offered: the vault's gate, then a door, then a car.
    const atGate = atVault(pos) && !this.#inCar && !this.scene.meDown;
    this.#deposit.hidden = !atGate || this.#coins === 0 || this.#doings.busy;
    const canRide = this.#inCar || (!this.scene.meDown && this.scene.freeCarNear(pos, ENTER_RANGE));
    this.#ride.hidden = !canRide || !this.#door.hidden || !this.#deposit.hidden;
    this.#ride.firstChild?.replaceWith(document.createTextNode(t(this.#inCar ? 'city.getOut' : 'city.getIn')));
    this.#punch.classList.toggle('off', !rough);
    this.#punch.setAttribute('aria-disabled', String(!rough));
    const vaultHere = atGate || (this.#spotHere(pos)?.kind === 'counter' && doorBySeed(this.scene.inside)?.room === 'mintHall');
    if (vaultHere !== this.#atVault) {
      this.#atVault = vaultHere;
      if (vaultHere) this.onToast(t(this.#coins > 0 ? 'city.vaultSafe' : 'city.vaultEmpty'));
    }
    this.#ferry.update(pos, this.scene.inside === 0 && !this.scene.meDown && !this.#inCar);
    this.#tripStep();
    drawDots(this.#dots, pos, this.scene.others(), driven?.heading ?? this.#streetView.heading);
  }

  // Inside, the HUD names the building and its district; back out, it goes back to naming the district on the street.
  #nameInside(inside: number): void {
    if (inside === this.#namedInside) return;
    this.#namedInside = inside;
    // Whatever was being done where the guardian just was is over, even if they were still on their way to it.
    this.#doings.stop();
    const door = doorBySeed(inside);
    if (door === null) {
      this.#here = null;
      return;
    }
    this.#district.textContent = buildingName(inside);
    this.#was.textContent = CITY_DISTRICTS.find((d) => d.id === door.building.district)?.name ?? '';
  }

  // The door button: the way in when standing at a building's door, the way out when standing at it inside.
  #renderDoor(pos: { x: number; y: number }): void {
    const inside = this.scene.inside;
    this.#hud.classList.toggle('indoors', inside !== 0);
    let label: string | null = null;
    if (inside !== 0) {
      const door = doorBySeed(inside);
      if (door !== null && atExit(pos, layoutFor(door.room, inside))) label = t('city.leaveBuilding');
    } else if (!this.scene.meDown && !this.#inCar) {
      const door = doorAt(pos);
      const friend = door === null ? null : friendOf(door.building.seed);
      if (friend !== null) label = t('city.visitFriend', { name: HOMES_TUNING.friends[friend].name });
      else if (door !== null) label = t(door.room === 'flat' ? 'city.enterHome' : 'city.enterNamed', { name: buildingName(door.building.seed) });
      else if (lockedDoorAt(pos) !== null) label = t('city.privateHome');
    }
    if (this.#doings.busy) label = null;
    this.#door.hidden = label === null;
    if (label !== null) this.#door.firstChild?.replaceWith(document.createTextNode(label));
    const spot = this.#spotHere(pos);
    this.scene.markSpot(spot);
    const action = spot === null ? null : this.#spotLabel(spot);
    this.#use.hidden = action === null || shopPanel().isOpen || this.#held || this.#doings.busy;
    if (action !== null) this.#use.firstChild?.replaceWith(document.createTextNode(action));
  }

  // The spot inside this guardian stands close enough to use; null on the street, when down, or nowhere near one.
  #spotHere(pos: { x: number; y: number }): RoomSpot | null {
    const inside = this.scene.inside;
    const door = inside === 0 ? null : doorBySeed(inside);
    if (door === null || this.scene.meDown) return null;
    return spotAt(pos, layoutFor(door.room, inside));
  }

  // The use button's label at this spot: the Mint counter takes pockets and keeps savings, a shop counter sells its wares.
  #spotLabel(spot: RoomSpot): string | null {
    if (spot.kind !== 'counter') return t(SPOT_LABELS[spot.kind]);
    if (doorBySeed(this.scene.inside)?.room === 'mintHall') return t('city.useMintSavings');
    return this.#shopHere() === null ? null : t('city.browseShop', { name: buildingName(this.scene.inside) });
  }

  // What the shop this guardian is inside sells from its counter: a trade's wares, or the fish hall's; null elsewhere.
  #shopHere(): ShopId | null {
    const inside = this.scene.inside;
    const door = doorBySeed(inside);
    return door === null ? null : shopIn(door.room, inside);
  }

  #useSpot(): void {
    const pos = this.scene.predictedPosition();
    const spot = pos === null ? null : this.#spotHere(pos);
    if (spot === null || this.#use.hidden || this.#held || this.#doings.busy || shopPanel().isOpen) return;
    const inside = this.scene.inside;
    const room = doorBySeed(inside)?.room ?? 'flat';
    switch (spot.kind) {
      case 'counter':
        if (room === 'mintHall') void this.#openSavings('mint');
        else void this.#openShop();
        return;
      case 'keys':
        void this.#openSavings('desk');
        return;
      case 'trade':
        this.#openAfter({ deed: 'trade' }, () => {
          this.#openExchange();
        });
        return;
      case 'bed':
        this.#rest({ deed: 'nap' }, t('city.rested'), t('city.restFull'));
        return;
      case 'reception':
        this.#rest({ deed: 'patchUp' }, t('city.patchedUp'), t('city.patchedFull'));
        return;
      case 'candles':
        this.#rest({ deed: 'candle' }, t('city.candleLit'), t('city.candleCalm'));
        return;
      case 'diya':
        this.#rest({ deed: 'diya' }, t('city.diyaLit'), t('city.diyaCalm'));
        return;
      case 'cushion':
        this.#rest({ deed: 'breathe' }, t('city.meditated'), t('city.meditateCalm'));
        return;
      case 'bell':
        this.#do({ deed: { deed: 'bell' }, reveal: () => {
          this.onToast(t(room === 'mandir' ? 'city.mandirBell' : 'city.bellRung'));
        } });
        return;
      case 'friend': {
        const friend = friendOf(inside);
        if (friend !== null) this.#openAfter({ deed: 'chat' }, () => {
          this.#withPanel(() => {
            openFriendChat(friend);
          });
        });
        return;
      }
      case 'arcade':
        this.#openAfter({ deed: 'play' }, () => {
          this.onArcade();
        });
        return;
      case 'kitchen':
        this.#withPanel(() => {
          pickPanel().choose(
            t('cook.title'),
            t('cook.pick'),
            MENU.map(({ dish, name, color }) => ({
              label: t(name),
              color,
              pick: () => {
                pickPanel().close();
                const made = t(name).toLowerCase();
                this.#rest({ deed: 'cook', dish }, t('cook.made', { dish: made }), t('cook.enjoyed', { dish: made }));
              },
            })),
          );
        });
        return;
      case 'books':
        this.#openAfter({ deed: 'read' }, () => {
          this.#withPanel(() => {
            void pickPanel().openShelf(shelfBooks(room, inside));
          });
        });
        return;
      case 'wardrobe':
        this.#openAfter({ deed: 'dress' }, () => {
          this.onWardrobe();
        });
        return;
      case 'tv':
        this.#openAfter({ deed: 'watch' }, () => {
          this.#withPanel(() => {
            pickPanel().openTv(TV_CHANNELS, () => {
              // The Chronicle opens over the TV and hands the guardian back itself when it is closed.
              pickPanel().onClosed = () => undefined;
              if (this.onChronicle()) return true;
              pickPanel().onClosed = this.#panelClosed;
              this.onToast(t('city.tvNothing'));
              return false;
            });
          });
        });
        return;
      case 'board':
        this.#openAfter({ deed: 'notice' }, () => {
          const board = boardOf(room);
          if (board === null) {
            this.onBoard();
            return;
          }
          this.#withPanel(() => {
            void pickPanel().openBoard(buildingName(inside), boardNotices(board, inside), () => {
              pickPanel().onClosed = () => undefined;
              pickPanel().close();
              this.holdStill(true);
              this.onBoard();
            });
          });
        });
    }
  }

  // Does something at the spot the guardian stands at: they step onto it first, and the bar says what is going on.
  #do(doing: Doing): void {
    const pos = this.scene.predictedPosition();
    const spot = pos === null ? null : this.#spotHere(pos);
    const caption = doing.caption ?? captionOf(doing.deed);
    this.#doings.start({
      ...(spot === null ? {} : { at: toWorld({ x: spot.c + 0.5, y: spot.r + 0.5 }) }),
      ...doing,
      ...(caption === undefined ? {} : { caption }),
    });
  }

  // Starts something that has a window to it, and opens the window once the guardian has got that far.
  #openAfter(deed: Deed, open: () => void): void {
    this.#do({ deed, ready: () => {
      this.holdStill(true);
      open();
    } });
  }

  // Does something restful; the server heals the guardian as it takes effect, and what it answers is what they are told.
  #rest(deed: Deed, healed: string, full: string): void {
    this.#do({ deed, reveal: () => {
      this.#restNews = [healed, full];
      this.#room?.send('rest');
    } });
  }

  #openExchange(): void {
    const room = this.#room;
    if (room === null || tradingPanel().isOpen) return;
    tradingPanel().open({
      send: (payload) => {
        room.send('trade', payload);
      },
      onToast: (text) => {
        this.onToast(text);
      },
      onAccount: (r) => {
        const before = this.#wealth;
        if (before !== null) {
          this.#wealth = { ...before, balance: r.balance };
          this.#money.show(this.#wealth);
        }
        if (r.reason === 'closed' || r.reason === 'expired') {
          void this.profiles.profile().then((p) => {
            if (p !== null) this.#gotProfile(p);
          });
        }
      },
      onClose: () => {
        this.holdStill(false);
      },
    });
  }

  // Profiles come through here so the HUD's money stays in step with every purchase, deposit and payout.
  #gotProfile(p: ProfileSummary): void {
    this.#wealth = { balance: p.balance, savings: p.savings };
    this.#money.show(this.#wealth);
    this.onProfile(p);
  }

  #sendMove = (op: SavingsOp, amount?: number): void => {
    this.#room?.send('savings', amount === undefined ? { op } : { op, amount });
  };

  #showSavings(which: 'desk' | 'mint', money: Money): void {
    if (which === 'desk') openKeyDesk(money, this.#sendMove);
    else openMintSavings(money, this.#sendMove, { coins: this.#coins, vault: this.#emptyPocket });
  }

  // Fetches the profile first, so a payout or purchase made elsewhere since joining shows in the window.
  async #openSavings(which: 'desk' | 'mint'): Promise<void> {
    const fresh = await this.profiles.profile();
    if (fresh !== null) this.#gotProfile(fresh);
    const money = this.#wealth;
    if (money === null) {
      this.onToast(t('city.vaultNoProfile'));
      return;
    }
    if (pickPanel().isOpen || shopPanel().isOpen) return;
    this.#withPanel(() => {
      this.#savingsOpen = which;
      this.#showSavings(which, money);
    });
    pickPanel().onClosed = () => {
      this.#savingsOpen = null;
      this.holdStill(false);
    };
  }

  // Sats on the move are shown on the move: the window steps aside while they go, and the count follows them.
  #savingsMoved(r: SavingsResult): void {
    const before = this.#wealth;
    const news = savingsToast(r, before?.savings.cap ?? 0);
    const settle = (): void => {
      if (before !== null) {
        this.#wealth = { balance: r.balance, savings: { ...before.savings, cold: r.cold, held: r.held } };
        this.#money.show(this.#wealth);
      }
      this.onToast(news);
    };
    if (r.reason !== 'done') {
      settle();
      if (this.#savingsOpen !== null && pickPanel().isOpen && this.#wealth !== null) this.#showSavings(this.#savingsOpen, this.#wealth);
      return;
    }
    pickPanel().close();
    this.#do({ deed: { deed: r.op }, reveal: settle, over: () => {
      void this.profiles.profile().then((p) => {
        if (p !== null) this.#gotProfile(p);
      });
    } });
  }

  readonly #panelClosed = (): void => {
    this.holdStill(false);
  };

  // Opens the pick window over the room, keeping the guardian still until it closes.
  #withPanel(open: () => void): void {
    this.holdStill(true);
    pickPanel().onClosed = this.#panelClosed;
    open();
  }

  #rested(r: RestResult): void {
    const news = this.#restNews;
    this.#restNews = null;
    if (news === null) return;
    if (r.reason === 'healed') audio.play('chirp');
    if (r.reason === 'healed' || r.reason === 'full') this.onToast(news[r.reason === 'healed' ? 0 : 1]);
  }

  async #openShop(): Promise<void> {
    const shop = this.#shopHere();
    const inside = this.scene.inside;
    if (shop === null || shopPanel().isOpen) return;
    this.input.enabled = false;
    this.#use.hidden = true;
    const profile = await this.profiles.profile();
    if (this.#room === null) return;
    shopPanel().open(shop, profile, {
      profiles: this.profiles,
      title: buildingName(inside),
      onProfile: (p) => {
        this.#gotProfile(p);
      },
      onClose: () => {
        this.#freeHands();
      },
      onBought: (sale) => {
        this.#handOver(sale);
      },
      seat: this.#room.state.players.get(this.#room.sessionId)?.seat ?? 0,
      onTry: (wear) => {
        this.scene.dressMe(wear);
      },
    });
  }

  // Acts out a purchase: at the counter, and at the barber's on to a chair. Someone who left while paying is only told.
  #handOver(sale: Sale): void {
    if (this.#room === null) {
      this.onToast(sale.news);
      return;
    }
    const item = sale.item.id;
    const bought = { paid: sale.paid, change: sale.change };
    const reveal = (): void => {
      if (sale.wear !== null) {
        this.scene.dressMe(sale.wear);
        this.lookChanged();
      }
      this.onToast(sale.news);
    };
    const inside = this.scene.inside;
    const door = doorBySeed(inside);
    const seats = door === null ? [] : barberSeats(layoutFor(door.room, inside));
    if (scriptOf({ deed: 'buy', item }, seats.length > 0) !== 'order') {
      this.#do({ deed: { deed: 'buy', item }, bought, reveal });
      return;
    }
    this.#do({ deed: { deed: 'buy', item }, bought, over: (skipped) => {
      const me = this.scene.predictedPosition();
      const taken = this.scene.others().map((o) => toLocal(o));
      const free = seats.filter((seat) => !taken.some((o) => Math.hypot(o.x - seat.stand.x, o.y - seat.stand.y) < 0.8));
      const from = me === null ? null : toLocal(me);
      const [seat] = (free.length > 0 ? free : [...seats]).sort((a, b) => (from === null ? 0 : Math.hypot(a.stand.x - from.x, a.stand.y - from.y) - Math.hypot(b.stand.x - from.x, b.stand.y - from.y)));
      if (skipped || seat === undefined || this.#room === null) {
        reveal();
        return;
      }
      this.#do({ deed: { deed: 'haircut', item }, at: toWorld(seat.stand), reveal });
    } });
  }

  #useDoor(): void {
    if (this.#door.hidden || this.#door.disabled) return;
    this.#door.disabled = true;
    this.#room?.send(this.scene.inside === 0 ? 'enter' : 'exit');
    window.setTimeout(() => {
      this.#door.disabled = false;
    }, DOOR_RETRY_MS);
  }

  #doorAnswered(r: DoorResult): void {
    this.#door.disabled = false;
    if (r.ok) {
      audio.play('click');
      const door = r.inside === 0 ? null : doorBySeed(r.inside);
      const friend = friendOf(r.inside);
      if (door?.room === 'shop' || door?.room === 'fishMarket') this.onToast(t('city.welcomeShop', { name: buildingName(r.inside) }));
      else if (friend !== null) this.onToast(t('city.welcomeFriend', { name: HOMES_TUNING.friends[friend].name }));
      else if (door !== null && door.room !== 'friendHome') this.onToast(t(WELCOME[door.room]));
      return;
    }
    const why: Record<Exclude<DoorResult['reason'], 'in' | 'out' | 'locked'>, PlainKey> = {
      notAtDoor: 'city.doorNotHere',
      full: 'city.doorFull',
      tooSoon: 'city.doorTooSoon',
      inCar: 'city.doorInCar',
      down: 'city.doorDown',
      fighting: 'city.doorFighting',
    };
    if (r.reason === 'locked') this.onToast(t('city.doorLocked', { home: buildingName(MY_HOME.seed) }));
    else if (r.reason !== 'in' && r.reason !== 'out') this.onToast(t(why[r.reason]));
  }

  // Pocket, knockout and driving state for this client's own guardian.
  #mine(player: CityPlayer): void {
    this.#setDriving(player.car !== '');
    const coins = player.pocket ?? 0;
    if (coins !== this.#coins) {
      if (coins > this.#coins) audio.play('coin');
      this.#coins = coins;
      this.#pocket.show(coins, formatNumber);
      guardTab(coins > 0);
      if (coins === 0) this.#warning.close();
    }
    if (this.#down.hidden === player.down) {
      this.#down.hidden = !player.down;
      if (player.down) this.input.enabled = false;
      else this.#freeHands();
    }
  }

  #setDriving(on: boolean): void {
    if (on === this.#inCar) return;
    this.#inCar = on;
    this.#driveHud.hidden = !on;
    this.scene.driving = on;
    this.#chooseView();
    if (!on) {
      audio.setEngine(null);
      if (this.#radioIdx !== 0) {
        this.#radioIdx = 0;
        audio.setMood('calm');
        this.#driveLabels();
      }
      return;
    }
    audio.play('chirp');
    // The long how-to only for a player's first two drives; the drive bar keeps a short reminder.
    if (helpWanted(DRIVE_HELP_KEY)) this.onToast(t('city.driving'));
  }

  #toggleDriveView(): void {
    if (!this.#inCar) return;
    this.scene.toggleDriveView();
    this.#chooseView();
  }

  // Shows the city in 3D or from above, as chosen for driving and for walking.
  #chooseView(): void {
    this.#streetView.wanted = this.#room !== null && (this.#inCar ? this.scene.driveView === 'driver' : this.#afoot);
    this.#updateDriveViewLabel();
  }

  #toggleAfoot(): void {
    if (this.#inCar || this.scene.inside !== 0) return;
    this.#afoot = !this.#afoot;
    keepStreetView(this.#afoot);
    audio.play('click');
    this.#chooseView();
  }

  #seenFrom(from: SeenFrom): void {
    this.#hud.classList.toggle('at-wheel', from === 'car');
    this.#hud.classList.toggle('afoot', from === 'foot');
    this.input.atWheel = from === 'car';
    this.#glance.enabled = from !== null;
    if (from === 'foot' && helpWanted(WALK_HELP_KEY)) this.onToast(t(window.matchMedia('(pointer: coarse)').matches ? 'city.walkingTouch' : 'city.walking'));
  }

  #toggleHeadlights(): void {
    if (!this.#inCar) return;
    this.#headlights = !this.#headlights;
    audio.play('click');
    this.#driveLabels();
  }

  #cycleRadio(): void {
    if (!this.#inCar) return;
    this.#radioIdx = (this.#radioIdx + 1) % RADIO.length;
    const st = RADIO[this.#radioIdx] ?? RADIO[0];
    audio.play('click');
    audio.setMood(st.mood);
    this.#driveLabels();
  }

  #updateDriveViewLabel(): void {
    this.#driveLabels();
  }

  // Every label on the drive bar, in the player's language; the key letter after each stays as it is.
  #driveLabels(): void {
    const label = (b: HTMLButtonElement, key: PlainKey): void => {
      b.firstChild?.replaceWith(document.createTextNode(`${t(key)} `));
    };
    label(this.#driveViewBtn, this.scene.driveView === 'driver' ? 'city.viewDriver' : 'city.viewCity');
    label(this.#viewBtn, this.#afoot ? 'city.viewCity' : 'city.viewStreet');
    label(this.#driveHornBtn, 'city.horn');
    label(this.#driveLightsBtn, this.#headlights ? 'city.lightsOn' : 'city.lights');
    label(this.#driveRadioBtn, (RADIO[this.#radioIdx] ?? RADIO[0]).key);
  }

  #vault(): void {
    if (!this.#deposit.hidden && !this.#deposit.disabled && !this.#doings.busy) this.#emptyPocket();
  }

  // Hands in the pocket, at the gate outside or over the counter; what became of it comes back as an answer.
  readonly #emptyPocket = (): void => {
    this.#deposit.disabled = true;
    this.#room?.send('deposit');
  };

  #deposited(r: DepositResult): void {
    this.#deposit.disabled = false;
    if (r.reason === 'paid' || r.reason === 'dailyLimit') rememberVaulted(r.today);
    const left = t('city.moreToday', { n: String(r.limit - r.today) });
    if (r.reason === 'paid') {
      const news = r.held > 0
        ? t('city.vaultedHeld', { paid: String(r.paid), held: String(r.held) })
        : r.kept > 0
          ? t('city.vaultedLimit', { paid: String(r.paid), kept: String(r.kept) })
          : t('city.vaulted', { paid: String(r.paid), left });
      this.#do({ deed: { deed: 'vault' }, ...(this.scene.inside === 0 ? { at: VAULT_GATE } : {}), reveal: () => {
        this.onToast(news);
        void this.profiles.profile().then((p) => {
          if (p !== null) this.#gotProfile(p);
        });
      } });
      return;
    }
    const why: Record<Exclude<DepositResult['reason'], 'paid'>, PlainKey> = {
      empty: 'city.vaultNoCoins',
      notAtVault: 'city.vaultNotHere',
      dailyLimit: 'city.vaultDailyLimit',
      walletFull: 'city.vaultWalletFull',
      noProfile: 'city.vaultNoProfile',
      busy: 'city.vaultBusy',
      error: 'city.vaultError',
    };
    this.onToast(t(why[r.reason]));
  }

  #swing(): void {
    if (this.#punch.disabled) return;
    if (this.#rough !== true) {
      const now = Date.now();
      if (now - this.#safeToastAt > 2500) {
        this.#safeToastAt = now;
        this.onToast(t('city.noFighting'));
      }
      return;
    }
    this.#room?.send('punch');
  }

  // Jumps at once on this screen, then tells the room so everyone who can see you sees it too.
  #jump(): void {
    const room = this.#room;
    if (room === null || this.#inCar) return;
    this.scene.jump(room.sessionId);
    room.send('jump');
  }

  #emote(emote: Emote): void {
    this.#room?.send('emote', { emote });
  }
}

// The minimap in the same diamond view as the game: each tile is a 2 x 1 pixel diamond.
const mapX = (c: number, r: number): number => c - r + CITY_HEIGHT;
const mapY = (c: number, r: number): number => (c + r) / 2;

export function paintMinimap(canvas: HTMLCanvasElement): void {
  canvas.width = CITY_WIDTH + CITY_HEIGHT;
  canvas.height = (CITY_WIDTH + CITY_HEIGHT) / 2;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  for (let r = 0; r < CITY_HEIGHT; r++) {
    const row = CITY_MAP.rows[r] ?? '';
    for (let c = 0; c < CITY_WIDTH; c++) {
      const tip = row[c] === '~' || row[c] === 'B' ? null : tipGroundColor(c, r);
      ctx.fillStyle = tip === null ? (MAP_COLORS[row[c] ?? '#'] ?? '#cfc4b6') : cssColor('MSC'.includes(row[c] ?? '') ? shade(tip, 0.3) : tip);
      ctx.fillRect(mapX(c, r) - 1, mapY(c, r), 2, 1);
      if (CITY_WALKABLE.includes(row[c] ?? '#') && isRough({ x: c + 0.5, y: r + 0.5 })) {
        ctx.fillStyle = 'rgba(255, 90, 60, 0.35)';
        ctx.fillRect(mapX(c, r) - 1, mapY(c, r), 2, 1);
      }
    }
  }
  ctx.fillStyle = '#2a1a33';
  ctx.beginPath();
  ctx.arc(mapX(VAULT_GATE.x, VAULT_GATE.y), mapY(VAULT_GATE.x, VAULT_GATE.y), 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd27a';
  ctx.fillRect(mapX(VAULT_GATE.x, VAULT_GATE.y) - 3.5, mapY(VAULT_GATE.x, VAULT_GATE.y) - 3.5, 7, 7);
}

// A ringed dot on the minimap at a world position.
export function drawMapDot(ctx: CanvasRenderingContext2D, p: { x: number; y: number }, color: string, r: number): void {
  ctx.fillStyle = '#2a1a33';
  ctx.beginPath();
  ctx.arc(mapX(p.x, p.y), mapY(p.x, p.y), r + 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(mapX(p.x, p.y), mapY(p.x, p.y), r, 0, Math.PI * 2);
  ctx.fill();
}

function drawDots(canvas: HTMLCanvasElement, me: { x: number; y: number }, others: readonly { x: number; y: number; npc?: boolean }[], heading: number | null = null): void {
  canvas.width = CITY_WIDTH + CITY_HEIGHT;
  canvas.height = (CITY_WIDTH + CITY_HEIGHT) / 2;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  for (const o of others) {
    ctx.fillStyle = o.npc === true ? '#ff6b4a' : '#fff1de';
    ctx.fillRect(mapX(o.x, o.y) - 1.5, mapY(o.x, o.y) - 1.5, 3, 3);
  }
  const mx = mapX(me.x, me.y);
  const my = mapY(me.x, me.y);
  if (heading !== null) {
    // Project world heading into the 2:1 isometric minimap plane.
    const dx = Math.cos(heading) - Math.sin(heading);
    const dy = (Math.cos(heading) + Math.sin(heading)) * 0.5;
    const mapAngle = Math.atan2(dy, dx);
    ctx.fillStyle = 'rgba(255, 210, 122, 0.32)';
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.arc(mx, my, 16, mapAngle - 0.45, mapAngle + 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ffd27a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(mx + Math.cos(mapAngle) * 10, my + Math.sin(mapAngle) * 10);
    ctx.stroke();
  }
  ctx.fillStyle = '#2a1a33';
  ctx.beginPath();
  ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd27a';
  ctx.beginPath();
  ctx.arc(mx, my, 3, 0, Math.PI * 2);
  ctx.fill();
}
