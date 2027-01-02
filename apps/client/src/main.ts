// Must stay the first import: zod reads its config when shared's schemas are built.
import './zod-jitless.js';
import './style.css';
import Phaser from 'phaser';
import { Callbacks } from '@colyseus/sdk';
import { ArenaRefusedSchema, BotsRefusedSchema, SERVER_MESSAGES, TierIdSchema, TierRefusedSchema, arenaById, type ArenaRefused, type BotsRefused } from '@byzantine-council/shared';
import { tierRefusal } from './ui/tierText.js';
import type { CouncilState, PlayerState, ProposalState } from '@byzantine-council/shared/state';
import { CitadelScene, SCENE_KEY } from './game/CitadelScene.js';
import { REG_DPR, hiDpiScaleConfig, installHiDpi } from './game/hidpi.js';
import { PlayerInput, isEditable } from './game/input.js';
import { closeMessage, joinErrorMessage, tokenIsDead } from './net/errors.js';
import { codeFromHash } from './net/invite.js';
import { Session, tokenStore, type GameRoom } from './net/session.js';
import { ProfileApi, type ProfileSummary } from './profile/api.js';
import { ProgressPage } from './profile/progressPage.js';
import { WorldMap, islandPreviewEnabled } from './profile/worldMap.js';
import { AcademyPanel } from './profile/academy.js';
import { CarryOn } from './city/carryOn.js';
import { Casebook } from './city/casebook.js';
import { SeasonBanner } from './profile/season.js';
import { WelcomeBack, awayFrom, awayLongEnough, keepNotingVisits, lastVisit, welcomeNews, type WelcomeAction } from './profile/welcomeBack.js';
import type { VisitReply } from '@byzantine-council/shared/progression';
import { StoryBook } from './story/storyBook.js';
import { BEACH_SCENE_KEY, BeachScene } from './beach/BeachScene.js';
import { BeachController } from './beach/beachController.js';
import { CITY_SCENE_KEY, CityScene } from './city/CityScene.js';
import { CityController } from './city/cityController.js';
import { MissionController } from './city/missionController.js';
import type { MissionStart } from './net/session.js';
import { nextSpeed } from './city/readingPace.js';
import { storyPrefs } from './city/storyPrefs.js';
import { STORY_ACTS, type ActId } from '@byzantine-council/shared/city';
import { FERRY_SCENE_KEY, FerryScene, type FerryLook } from './ferry/FerryScene.js';
import { PORT_NAMES, departures, isTown, type FerryPort } from './ferry/routes.js';
import { FerryTerminal, type TerminalVisit } from './ferry/terminal.js';
import { ISLAND_SCENE_KEY, IslandScene, type PreviewIslandId } from './explore/IslandScene.js';
import { findJournalOpen, openFindJournal } from './explore/findJournal.js';
import { Wardrobe } from './profile/wardrobe.js';
import { startPlatform, type Platform } from './platform/index.js';
import { registerServiceWorker } from './pwa/register.js';
import { resolveServerEndpoint } from './serverUrl.js';
import { el, h } from './ui/dom.js';
import { NATURE_NOTES, type NatureNote } from './game/atmosphere.js';
import { AUDIO_CONFIG, audio, isMusicChoice, isMusicStyle, type MusicChoice, type MusicStyle } from './audio/engine.js';
import { quality, saveQuality } from './game/quality.js';
import { MatchView } from './matchView.js';
import { Hud, type LobbyInfo, type RosterEntry } from './ui/hud.js';
import { Menu, nextStoryAct, type MenuAction } from './ui/menu.js';
import { bindLanguagePicker, getLocale, initLocale, onLocaleChange, t, tn, type PlainKey } from './i18n/index.js';
import { loadStory, preloadStory } from './i18n/story.js';
import { NO_WEAR } from './game/guardianArt.js';
import { lookWear } from './game/wear.js';
import { feedbackWhere } from '@byzantine-council/shared';
import { FeedbackForm } from './ui/feedback.js';
import { SaveCodePanel } from './profile/saveCodePanel.js';

const PING_EVERY_MS = 4000;
const PING_TIMEOUT_MS = 3000;

function hasWebGL(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl') !== null;
  } catch {
    return false;
  }
}

function showFatal(message: string): void {
  const fatal = el('fatal', HTMLDivElement);
  fatal.textContent = message;
  fatal.hidden = false;
}

function startGame(parent: HTMLElement): Promise<CitadelScene> {
  const setup = hiDpiScaleConfig(parent);
  return new Promise((resolve, reject) => {
    // Phaser input is off: the DOM handles keys, touch and wheel (see game/input.ts).
    new Phaser.Game({
      type: Phaser.WEBGL,
      transparent: true,
      antialias: true,
      antialiasGL: true,
      pixelArt: false,
      roundPixels: false,
      powerPreference: 'high-performance',
      banner: false,
      disableContextMenu: true,
      input: { keyboard: false, mouse: false, touch: false, gamepad: false },
      loader: { imageLoadType: 'HTMLImageElement' },
      scale: setup.scale,
      scene: [CitadelScene, BeachScene, IslandScene, CityScene, FerryScene],
      callbacks: {
        preBoot: (game) => {
          game.registry.set(REG_DPR, setup.dpr);
        },
        // The scene has no preload, so its create() has already run here.
        postBoot: (game) => {
          installHiDpi(game, parent);
          const scene = game.scene.getScene(SCENE_KEY);
          if (scene instanceof CitadelScene) resolve(scene);
          else reject(new Error('citadel scene missing'));
        },
      },
    });
  });
}

const BOT_REFUSAL_TEXT: Readonly<Record<BotsRefused['reason'], PlainKey>> = {
  disabled: 'bots.disabled',
  notHost: 'bots.notHost',
  notLobby: 'bots.notLobby',
  roomFull: 'bots.roomFull',
  busy: 'bots.busy',
  limit: 'bots.limit',
  failed: 'bots.failed',
  notABot: 'bots.notABot',
};

const ARENA_REFUSAL_TEXT: Readonly<Record<ArenaRefused['reason'], PlainKey>> = {
  notHost: 'arena.notHost',
  notLobby: 'arena.notLobby',
  notPrivate: 'arena.notPrivate',
  locked: 'arena.locked',
};

const ISLAND_PREVIEWS: Readonly<Record<PreviewIslandId, { name: string; concept: PlainKey; mood: 'menu' | 'calm' | 'proposals' | 'council' | 'final' }>> = {
  mint: { name: 'Mint Island', concept: 'island.concept.mint', mood: 'menu' },
  signing: { name: 'Signing Isle', concept: 'island.concept.signing', mood: 'proposals' },
  council: { name: 'Council Isle', concept: 'island.concept.council', mood: 'council' },
  watchtower: { name: 'Watchtower Peaks', concept: 'island.concept.watchtower', mood: 'final' },
  reef: { name: 'Lightning Reef', concept: 'island.concept.reef', mood: 'calm' },
};

function isPreviewIsland(id: string): id is PreviewIslandId {
  return Object.hasOwn(ISLAND_PREVIEWS, id);
}

class Controller {
  readonly #menu = new Menu();
  readonly #hud = new Hud();
  readonly #input = new PlayerInput(el('stick', HTMLDivElement), el('stick-knob', HTMLDivElement));
  #room: GameRoom | null = null;
  #pingTimer = 0;
  #busy = false;
  #refreshQueued = false;
  // Turned off when the server says practice bots are disabled.
  #botsAvailable = true;
  readonly #match: MatchView;
  // The guest session; joining waits for it so the socket carries the cookie.
  #profileReady: Promise<ProfileSummary | null> = Promise.resolve(null);
  readonly #progressPage = new ProgressPage();
  readonly #world = new WorldMap();
  readonly #season = new SeasonBanner();
  readonly #story = new StoryBook();
  readonly #wardrobe = new Wardrobe();
  #beach: BeachController | null = null;
  #city: CityController | null = null;
  #mission: MissionController | null = null;
  #lastProfile: ProfileSummary | null = null;
  // The streak reward the server last reported as paid today, so each one is acted out once.
  #streakPaidSeen: string | null = null;
  #recovering = false;
  // True from boarding the ferry until it lands: the island left behind closes without going back to the map.
  #sailing = false;
  readonly #terminal = new FerryTerminal();
  // The explorer island being walked, if any, and how this guardian looked when last in town, for the ferry's deck.
  #islandId: PreviewIslandId | null = null;
  #lastLook: FerryLook | null = null;
  #seasonColors: readonly [string, string] | null = null;
  readonly #academy = new AcademyPanel();
  readonly #casebook = new Casebook();
  readonly #carryOn = new CarryOn();
  readonly #progressChip = el('open-progress', HTMLButtonElement);
  readonly #welcome = new WelcomeBack();

  constructor(
    private readonly session: Session,
    private readonly scene: CitadelScene,
    private readonly profiles: ProfileApi,
    private readonly feedback: FeedbackForm,
    private readonly saveCodes: SaveCodePanel,
  ) {
    this.#match = new MatchView(scene, this.#input);
    this.#match.onRewards = () => {
      void this.profiles.profile().then((p) => {
        if (p !== null) this.#setProfile(p);
      });
      void this.#visit();
    };
    this.#match.onToast = (message) => {
      this.#hud.toast(message);
    };
  }

  #setProfile(p: ProfileSummary): void {
    this.#progressPage.setProfile(p);
    this.#world.setProfile(p);
    this.#academy.setProfile(p);
    this.#casebook.setProfile(p);
    this.#wardrobe.setProfile(p);
    this.#beach?.setProfile(p);
    this.saveCodes.setProfile(p);
    this.#lastProfile = p;
    el('open-wardrobe', HTMLButtonElement).hidden = false;
    el('open-savecode', HTMLButtonElement).hidden = false;
    el('open-savecode-settings', HTMLButtonElement).hidden = false;
    const v = p.progress;
    this.#menu.setCompletedActs(v.stories, v.checkpoint?.act ?? null);
    this.#progressChip.hidden = false;
    this.#progressChip.textContent = t('menu.chip', { rank: String(v.rank), sats: p.balance, seals: String(v.seals.filter((s) => s.done).length) });
  }

  #applyProfile(next: Promise<ProfileSummary | null>): void {
    void next.then((p) => {
      if (p === null) this.#hud.toast(t('common.failedRetry'));
      else this.#setProfile(p);
    });
  }

  start(): void {
    this.#progressChip.addEventListener('click', () => {
      this.#progressPage.open();
    });
    this.#academy.connect = async () => {
      await this.#profileReady;
      return this.session.academy();
    };
    this.#academy.onFinished = () => {
      void this.profiles.profile().then((p) => {
        if (p !== null) this.#setProfile(p);
      });
      void this.#visit();
    };
    el('open-academy', HTMLButtonElement).addEventListener('click', () => {
      this.#academy.open();
    });
    this.#progressPage.onTitle = (title) => {
      this.#applyProfile(this.profiles.chooseTitle(title));
    };
    this.#progressPage.onFrame = (frame) => {
      this.#applyProfile(this.profiles.chooseFrame(frame));
    };
    this.#progressPage.onReroll = (quest) => {
      this.#applyProfile(this.profiles.reroll(quest));
    };
    this.#world.setStory(this.#story);
    // Closing the Chronicle also frees a guardian who opened it at their beach hut.
    const storyClosed = this.#story.onClosed;
    this.#story.onClosed = () => {
      storyClosed();
      this.#beach?.holdStill(false);
      this.#city?.holdStill(false);
    };
    this.#progressPage.onClosed = () => {
      this.#city?.holdStill(false);
    };
    // Drills played at an arcade cabinet hand the guardian back to the city, with its music.
    this.#academy.onClosed = () => {
      if (this.#city?.active !== true) return;
      this.#city.holdStill(false);
      audio.setMood('beach');
    };
    this.#world.onNewChapter = (chapter) => {
      audio.play('rankUp');
      this.#hud.toast(t('world.newChapter', { title: chapter.title }));
    };
    this.#world.onVisit = (islandId) => {
      if (islandId === 'beach') void this.#visitBeach();
      else if (isPreviewIsland(islandId)) this.#visitIsland(islandId);
    };
    this.#wardrobe.onClosed = () => {
      this.#beach?.holdStill(false);
      this.#city?.holdStill(false);
    };
    this.#wardrobe.name = () => this.#menu.nickname;
    this.#wardrobe.onWear = async (look) => {
      this.#beach?.dressMe(lookWear(look));
      this.#city?.dressMe(lookWear(look));
      const p = await this.profiles.wear(look);
      if (p === null) {
        this.#hud.toast(t('common.failedRetry'));
        this.#beach?.dressMe(null);
        this.#city?.dressMe(null);
        return false;
      }
      this.#setProfile(p);
      this.#beach?.lookChanged();
      this.#city?.lookChanged();
      return true;
    };
    el('open-wardrobe', HTMLButtonElement).addEventListener('click', () => {
      this.#wardrobe.seat = 0;
      this.#wardrobe.open();
    });
    el('open-city', HTMLButtonElement).addEventListener('click', () => {
      void this.#visitCity();
    });
    el('open-story', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'dump' });
    });
    el('open-ransom', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'ransom' });
    });
    el('open-insider', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'insider' });
    });
    el('open-founder', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'founder' });
    });
    el('open-overflow', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'overflow' });
    });
    el('open-split', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'split' });
    });
    el('open-receipt', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'receipt' });
    });
    el('open-alert', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'alert' });
    });
    el('open-dust', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'dust' });
    });
    el('open-envelope', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'envelope' });
    });
    el('open-clock', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'clock' });
    });
    el('open-book', HTMLButtonElement).addEventListener('click', () => {
      void this.#playStory({ act: 'book' });
    });
    el('open-cases', HTMLButtonElement).addEventListener('click', () => {
      this.#casebook.open();
    });
    el('open-feedback', HTMLButtonElement).addEventListener('click', () => {
      this.feedback.open('menu');
    });
    for (const id of ['open-savecode', 'open-savecode-settings']) {
      el(id, HTMLButtonElement).addEventListener('click', () => {
        const drawer = document.querySelector<HTMLDetailsElement>('.corner-settings');
        if (drawer !== null) drawer.open = false;
        this.saveCodes.open();
      });
    }
    el('story-feedback', HTMLButtonElement).addEventListener('click', () => {
      this.feedback.open(feedbackWhere('story', this.#mission?.actId));
    });
    el('result-feedback', HTMLButtonElement).addEventListener('click', () => {
      this.feedback.open('match');
    });
    this.#casebook.onPlay = (act) => {
      void this.#playStory({ act });
    };
    el('island-back', HTMLButtonElement).addEventListener('click', () => {
      this.#leaveIsland();
    });
    const interactIsland = (): void => {
      if (findJournalOpen()) return;
      const preview = this.scene.scene.get(ISLAND_SCENE_KEY);
      if (preview instanceof IslandScene && preview.scene.isActive()) preview.interact();
    };
    el('island-action', HTMLButtonElement).addEventListener('click', interactIsland);
    el('island-search', HTMLButtonElement).addEventListener('click', interactIsland);
    window.addEventListener('keydown', (e) => {
      if (el('island-hud', HTMLElement).hidden || findJournalOpen() || isEditable(e.target)) return;
      if (e.code === 'Space' && !e.repeat) {
        if (e.target instanceof HTMLButtonElement) e.target.blur();
        e.preventDefault();
        const preview = this.scene.scene.get(ISLAND_SCENE_KEY);
        if (preview instanceof IslandScene && preview.scene.isActive()) preview.jump();
        return;
      }
      if (e.code !== 'KeyE' || e.repeat) return;
      e.preventDefault();
      if (!el('island-ferry', HTMLButtonElement).hidden && this.#islandId !== null) this.#openTerminal(this.#islandId);
      else interactIsland();
    });
    el('island-ferry', HTMLButtonElement).addEventListener('click', () => {
      if (this.#islandId !== null) this.#openTerminal(this.#islandId);
    });
    // When the player was last here is read before this visit is noted over it, here and on the server.
    const lastSeen = lastVisit();
    keepNotingVisits(undefined, undefined, () => {
      void this.#visit();
    });
    this.#welcome.onAction = (action) => {
      this.#welcomeAction(action);
    };
    this.profiles.onSignedOut = () => {
      this.#recoverSignedOut();
    };
    this.#profileReady = this.profiles.start().then(({ profile: p, signedOut }) => {
      if (p !== null) this.#setProfile(p);
      // A player signed out by a newer save code is told why and asked for the code before anything else.
      if (signedOut) {
        this.saveCodes.open(true);
        return p;
      }
      const arrived = p === null ? Promise.resolve(null) : this.#visit(true);
      // A first visit opens the prologue; later visits show new chapters as badges on the map.
      const first = this.#world.firstUnread();
      if (first?.id === 'prologue' && this.#room === null && !this.#story.isOpen && import.meta.env.VITE_E2E !== '1') this.#story.open(first);
      else if (p !== null) void this.#welcomeBack(p, lastSeen, arrived);
      return p;
    });
    // Each sky phenomenon explains itself once per visit.
    const noted = new Set<NatureNote>();
    const noteBox = el('nature-note', HTMLParagraphElement);
    let noteTimer = 0;
    const showNote = (note: NatureNote): void => {
      // Shown once only, so one that comes up behind the ferry waits for another time.
      if (this.#sailing || noted.has(note)) return;
      noted.add(note);
      const text = NATURE_NOTES[note];
      const colon = text.indexOf(':');
      noteBox.replaceChildren(h('b', '', text.slice(0, colon + 1)), ` ${text.slice(colon + 1).trim()}`);
      noteBox.classList.add('show');
      window.clearTimeout(noteTimer);
      noteTimer = window.setTimeout(() => {
        noteBox.classList.remove('show');
      }, 9000);
    };
    this.scene.onNatureNote = showNote;
    const beachScene = this.#beachScene();
    if (beachScene !== null) beachScene.onNatureNote = showNote;
    void this.profiles.season().then((reply) => {
      this.#season.show(reply);
      this.#world.setSeason(reply);
      this.scene.setSeason(reply?.featured?.colors ?? null);
      this.#seasonColors = reply?.featured?.colors ?? null;
    });
    this.#menu.onAction = (action) => {
      void this.#join(action);
    };
    // Close the corner settings drawer when clicking outside or pressing Escape.
    const settings = document.querySelector<HTMLDetailsElement>('.corner-settings');
    if (settings !== null) {
      document.addEventListener('pointerdown', (e) => {
        if (settings.open && e.target instanceof Node && !settings.contains(e.target)) settings.open = false;
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && settings.open) settings.open = false;
      });
    }
    this.#hud.onLeave = () => {
      void this.#room?.leave();
    };
    this.#hud.onStart = () => {
      this.#room?.send('startMatch');
    };
    // Streamer mode: remembered per browser; masks room codes everywhere they show.
    const streamer = el('streamer', HTMLButtonElement);
    const applyStreamer = (on: boolean): void => {
      document.documentElement.dataset['streamer'] = on ? 'on' : 'off';
      streamer.textContent = t(on ? 'settings.streamerOn' : 'settings.streamerOff');
      streamer.setAttribute('aria-pressed', String(on));
      this.#hud.refreshStreamerMode();
      try {
        localStorage.setItem('bc.streamer', on ? 'on' : 'off');
      } catch {
        // Storage blocked: the setting lasts for this visit.
      }
    };
    let streamerOn = false;
    try {
      streamerOn = localStorage.getItem('bc.streamer') === 'on';
    } catch {
      // Storage blocked: off.
    }
    applyStreamer(streamerOn);
    streamer.addEventListener('click', () => {
      applyStreamer(document.documentElement.dataset['streamer'] !== 'on');
    });
    onLocaleChange(() => {
      applyStreamer(document.documentElement.dataset['streamer'] === 'on');
      if (this.#lastProfile !== null) this.#setProfile(this.#lastProfile);
      if (this.#room !== null) this.#scheduleRefresh(this.#room);
    });
    this.#hud.onAddBot = () => {
      this.#room?.send('addBot');
    };
    this.#hud.onRemoveBot = (targetId) => {
      this.#room?.send('removeBot', { targetId });
    };
    this.#hud.onArena = (arena) => {
      this.#room?.send('setArena', { arena });
    };
    this.#hud.onTier = (tier) => {
      this.#room?.send('setTier', { tier });
    };
    el('game', HTMLDivElement).addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.9 : 1.1;
        if (this.#beach?.active === true) this.#beachScene()?.zoomBy(factor);
        else if (this.#city?.active === true || this.#mission?.active === true) this.#cityScene()?.zoomBy(factor);
        else this.scene.zoomBy(factor);
      },
      { passive: false },
    );
    const code = codeFromHash(window.location.hash);
    if (code !== null) this.#menu.prefillCode(code);
    this.#menu.show();
    const token = tokenStore.load();
    if (token !== null) void this.#resume(token);
  }

  // Mid-visit, another device made a new save code: carry on as a fresh guest (or, in Discord, the player's own profile) and say why.
  #recoverSignedOut(): void {
    if (this.#recovering) return;
    this.#recovering = true;
    this.#profileReady = this.profiles
      .start(true)
      .then(({ profile: p, signedOut }) => {
        if (p !== null) this.#setProfile(p);
        if (signedOut) this.saveCodes.open(true);
        return p;
      })
      .finally(() => {
        this.#recovering = false;
      });
  }

  // Once per return after a few days away on any device, on the menu with nothing else open: what is waiting for the player.
  async #welcomeBack(p: ProfileSummary, lastSeen: number | null, arrived: Promise<VisitReply | null>): Promise<void> {
    const reply = await arrived;
    const away = awayLongEnough(awayFrom(reply, lastSeen, Date.now()));
    if (away === null) return;
    await loadStory();
    const busy = this.#busy || this.#room !== null || this.#city?.active === true || this.#beach?.active === true || this.#mission?.active === true || this.#islandId !== null;
    if (busy || !this.#menu.shown || this.#story.isOpen || this.#world.isOpen) return;
    this.#welcome.open(away, welcomeNews(p, nextStoryAct(p.progress.stories), reply?.streak ?? null));
  }

  // Tells the server the player is here and shows the streak it reports; a reward paid since arriving is acted out once.
  async #visit(arrival = false): Promise<VisitReply | null> {
    const reply = await this.profiles.visit();
    if (reply === null) return null;
    const paid = reply.streak.paid;
    const key = paid === undefined ? null : `${String(paid.day)}:${String(paid.days)}`;
    if (paid !== undefined && !arrival && key !== this.#streakPaidSeen) this.#match.streakPaid(tn('streak.reward', paid.days, { sats: paid.sats, xp: paid.xp }));
    this.#streakPaidSeen = key;
    this.#progressPage.setStreak(reply.streak);
    return reply;
  }

  #welcomeAction(action: WelcomeAction): void {
    if (action.kind === 'story') void this.#playStory({ act: action.act });
    else if (action.kind === 'quests') this.#progressPage.open('quests');
    else {
      void this.#visitCity().then((entered) => {
        if (entered) this.#city?.walkTo('mint');
      });
    }
  }

  // An explorer island: from the island map, or off the ferry at its jetty when `byFerry`.
  #visitIsland(islandId: PreviewIslandId, byFerry = false): boolean {
    if (this.#busy || this.#room !== null || this.#beach?.active === true || this.#city?.active === true || this.#mission?.active === true) return false;
    const island = ISLAND_PREVIEWS[islandId];
    const preview = this.scene.scene.get(ISLAND_SCENE_KEY);
    if (!(preview instanceof IslandScene)) return false;
    this.#islandId = islandId;
    this.#world.close();
    this.#menu.hide();
    document.documentElement.dataset['phase'] = 'exploring';
    this.#input.enabled = true;
    el('island-hud-title', HTMLElement).textContent = island.name;
    el('island-hud-concept', HTMLElement).textContent = t(island.concept);
    el('island-hud', HTMLElement).hidden = false;
    const action = el('island-action', HTMLButtonElement);
    const search = el('island-search', HTMLButtonElement);
    const objective = el('island-objective', HTMLElement);
    let findNear = false;
    let canAct = false;
    const rank = this.#lastProfile?.progress.rank ?? 1;
    el('island-finds', HTMLButtonElement).onclick = () => {
      this.#input.enabled = false;
      openFindJournal(islandId, rank, () => { this.#input.enabled = preview.scene.isActive(); });
    };
    preview.onProgress = (progress) => {
      objective.textContent = progress.objective;
      objective.parentElement?.style.setProperty('--p', String(progress.total > 0 ? progress.progress / progress.total : 0));
      el('island-objective-progress', HTMLElement).textContent = `${String(progress.progress)}/${String(progress.total)}`;
      el('island-status', HTMLElement).textContent = progress.prompt;
      canAct = progress.canInteract || progress.complete;
      action.disabled = !progress.canInteract;
      action.hidden = findNear || !canAct;
      action.textContent = t(progress.complete ? 'island.complete' : 'island.interact');
    };
    preview.onActivated = (complete) => {
      if (complete) audio.play('rankUp');
    };
    preview.onFindNearby = (nearby) => {
      findNear = nearby;
      action.hidden = nearby || !canAct;
      search.hidden = !nearby;
    };
    preview.onFerryNearby = (near) => {
      this.#showIslandFerry(near);
    };
    preview.onFind = (find) => {
      audio.play('coin');
      this.#hud.toast(t('finds.collected', { name: find.name }));
    };
    preview.events.once(Phaser.Scenes.Events.CREATE, () => {
      preview.attach(this.#input);
    });
    this.scene.scene.launch(ISLAND_SCENE_KEY, { island: islandId, rank, byFerry, look: this.#myLook() });
    this.scene.scene.sleep();
    audio.setMood(island.mood);
    audio.setSurf(true);
    return true;
  }

  // The guardian's colours from their last town, wearing what their profile has now.
  #myLook(): FerryLook {
    const worn = this.#lastProfile?.look;
    return { seat: this.#lastLook?.seat ?? 0, wear: worn === undefined ? (this.#lastLook?.wear ?? NO_WEAR) : lookWear(worn) };
  }

  // The jetty's "Ferry terminal" button, shown while the guardian stands at the island's ferry.
  #showIslandFerry(near: boolean): void {
    const button = el('island-ferry', HTMLButtonElement);
    button.hidden = !near;
    if (!near) return;
    button.firstChild?.replaceWith(document.createTextNode(t('ferry.terminal')));
    const small = button.querySelector('small');
    if (small !== null) small.textContent = t('ferry.departuresKey');
  }

  #leaveIsland(): void {
    const preview = this.scene.scene.get(ISLAND_SCENE_KEY);
    if (preview.scene.isActive()) preview.scene.stop();
    this.#islandId = null;
    this.#terminal.close();
    this.scene.scene.wake();
    this.#input.enabled = false;
    audio.setSurf(false);
    el('island-ferry', HTMLButtonElement).hidden = true;
    el('island-hud', HTMLElement).hidden = true;
    this.#menu.show();
    this.#world.open();
    document.documentElement.dataset['phase'] = 'menu';
    audio.setMood('menu');
  }

  #cityScene(): CityScene | null {
    const s = this.scene.scene.get(CITY_SCENE_KEY);
    return s instanceof CityScene ? s : null;
  }

  #beachScene(): BeachScene | null {
    const s = this.scene.scene.get(BEACH_SCENE_KEY);
    return s instanceof BeachScene ? s : null;
  }

  // Launches a world scene over the sleeping Citadel once nothing else is running and the nickname is valid; on
  // success the caller owns `#busy` and must clear it.
  async #openWorld<S extends Phaser.Scene>(key: string, find: () => S | null, data?: object): Promise<{ scene: S; nickname: string } | null> {
    if (this.#busy || this.#room !== null || this.#beach?.active === true || this.#city?.active === true || this.#mission?.active === true) return null;
    const nickname = this.#menu.validNickname();
    if (nickname === null) return null;
    this.#busy = true;
    await this.#profileReady;
    const scene = find();
    if (scene === null) {
      this.#busy = false;
      return null;
    }
    const created = new Promise<void>((resolve) => {
      scene.events.once(Phaser.Scenes.Events.CREATE, () => {
        resolve();
      });
    });
    this.scene.scene.launch(key, data);
    this.scene.scene.sleep();
    await created;
    return { scene, nickname };
  }

  #closeWorld(key: string): void {
    this.scene.scene.stop(key);
    this.scene.scene.wake();
    document.documentElement.dataset['phase'] = 'menu';
    this.#menu.show();
  }

  #wireWorld(controller: { onToast: (text: string) => void; onProfile: (p: ProfileSummary) => void; onLeft: () => void }, key: string): void {
    controller.onToast = (text) => {
      this.#hud.toast(text);
    };
    controller.onProfile = (p) => {
      this.#setProfile(p);
    };
    controller.onLeft = () => {
      if (this.#sailing) this.scene.scene.stop(key);
      else this.#closeWorld(key);
    };
  }

  // Port Concord: switch scenes, join the city room, and come back to the menu on leaving.
  async #visitCity(byFerry = false): Promise<boolean> {
    const opened = await this.#openWorld(CITY_SCENE_KEY, () => this.#cityScene());
    if (opened === null) return false;
    if (this.#city === null) {
      const controller = new CityController(this.session, this.profiles, opened.scene, this.#input);
      this.#wireWorld(controller, CITY_SCENE_KEY);
      controller.onFerry = () => {
        this.#openTerminal('city');
      };
      controller.onLook = (look) => {
        this.#lastLook = look;
      };
      controller.onWardrobe = () => {
        this.#wardrobe.seat = controller.mySeat();
        this.#wardrobe.open();
      };
      controller.onChronicle = () => {
        const chapter = this.#world.firstUnread() ?? this.#world.latestOpen();
        if (chapter === null) return false;
        this.#story.open(chapter);
        return true;
      };
      controller.onBoard = () => {
        this.#progressPage.open('quests');
      };
      controller.onArcade = () => {
        this.#academy.open();
      };
      this.#city = controller;
    }
    this.#menu.hide();
    document.documentElement.dataset['phase'] = 'city';
    try {
      await this.#city.enter(opened.nickname, byFerry);
      return true;
    } catch (error) {
      this.#closeWorld(CITY_SCENE_KEY);
      this.#menu.showError(joinErrorMessage(error));
      return false;
    } finally {
      this.#busy = false;
    }
  }

  // A story mission: Port Concord at night, launched in mission mode, in a private room for the crew; a room id joins
  // a friend's crew instead of starting a new night.
  async #playStory(asked: { readonly act?: ActId; readonly roomId?: string }): Promise<void> {
    let start: MissionStart = asked;
    if (asked.act !== undefined && asked.roomId === undefined) {
      if (this.#busy || this.#menu.validNickname() === null) return;
      const choice = await this.#carryOnChoice(asked.act);
      if (choice === null) return;
      if (choice !== 'none') start = { act: asked.act, resume: choice === 'resume' };
    }
    const opened = await this.#openWorld(CITY_SCENE_KEY, () => this.#cityScene(), { mission: true });
    if (opened === null) return;
    if (this.#mission === null) {
      const controller = new MissionController(this.session, this.profiles, opened.scene, this.#input);
      this.#wireWorld(controller, CITY_SCENE_KEY);
      controller.onFinale = () => {
        const name = this.#menu.validNickname();
        if (name !== null) void this.#join({ kind: 'create', nickname: name, ceremony: true });
      };
      const left = controller.onLeft;
      controller.onLeft = () => {
        left();
        void this.profiles.profile().then((p) => {
          if (p !== null) this.#setProfile(p);
        });
      };
      this.#mission = controller;
    }
    this.#menu.hide();
    document.documentElement.dataset['phase'] = 'city';
    try {
      await this.#mission.enter(opened.nickname, start);
      if (window.location.hash !== '') window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch (error) {
      this.#closeWorld(CITY_SCENE_KEY);
      this.#menu.showError(joinErrorMessage(error));
    } finally {
      this.#busy = false;
    }
  }

  // An act this profile left partway through asks first: carry on from where they left off, or start again. The
  // profile is read again, since the checkpoint was saved by the server while the night was being played.
  async #carryOnChoice(act: ActId): Promise<'resume' | 'fresh' | 'none' | null> {
    await this.#profileReady;
    const latest = await this.profiles.profile().catch(() => null);
    if (latest !== null) this.#setProfile(latest);
    const checkpoint = (latest ?? this.#lastProfile)?.progress.checkpoint;
    if (checkpoint?.act !== act) return 'none';
    return this.#carryOn.ask(STORY_ACTS[act], checkpoint.step);
  }

  // Beach Town: switch scenes, join the hub room, and come back to the map on leaving.
  async #visitBeach(byFerry = false): Promise<boolean> {
    const opened = await this.#openWorld(BEACH_SCENE_KEY, () => this.#beachScene());
    if (opened === null) return false;
    opened.scene.setSeason(this.#seasonColors);
    if (this.#beach === null) {
      const controller = new BeachController(this.session, this.profiles, opened.scene, this.#input);
      this.#wireWorld(controller, BEACH_SCENE_KEY);
      controller.onWardrobe = () => {
        controller.holdStill(true);
        this.#wardrobe.seat = controller.mySeat();
        this.#wardrobe.open();
      };
      controller.onChronicle = () => {
        const chapter = this.#world.firstUnread() ?? this.#world.latestOpen();
        if (chapter === null) return;
        controller.holdStill(true);
        this.#story.open(chapter);
      };
      controller.onFerry = () => {
        this.#openTerminal('beach');
      };
      controller.onLook = (look) => {
        this.#lastLook = look;
      };
      this.#beach = controller;
    }
    this.#beach.setProfile(this.#lastProfile);
    this.#menu.hide();
    try {
      await this.#beach.enter(opened.nickname, byFerry);
      return true;
    } catch (error) {
      this.#closeWorld(BEACH_SCENE_KEY);
      this.#menu.showError(joinErrorMessage(error));
      return false;
    } finally {
      this.#busy = false;
    }
  }

  // The departures board at a ferry stop; the guardian stands still while it is open.
  #openTerminal(from: FerryPort): void {
    if (this.#sailing || this.#busy || this.#terminal.isOpen || !this.#portActive(from)) return;
    const visit = (profile: ProfileSummary | null): TerminalVisit => {
      const v = profile?.progress;
      const rank = v?.rank ?? 1;
      const stars = v?.academy.reduce((sum, l) => sum + l.stars, 0) ?? 0;
      return { from, departures: departures(from, rank, stars, islandPreviewEnabled()), rank, stars };
    };
    this.#holdAt(from, true);
    this.#terminal.onClosed = () => {
      this.#holdAt(from, false);
    };
    this.#terminal.onSail = (to) => {
      const sail = (): void => void this.#sail(from, to);
      if (from === 'city' && this.#city !== null) this.#city.beforeLeaving(sail);
      else sail();
    };
    audio.play('click');
    this.#terminal.open(visit(this.#lastProfile));
    void this.profiles
      .profile()
      .then((fresh) => {
        if (fresh === null) return;
        this.#setProfile(fresh);
        this.#terminal.refresh(visit(fresh));
      })
      .catch(() => undefined);
  }

  #holdAt(port: FerryPort, hold: boolean): void {
    if (port === 'city') this.#city?.holdStill(hold);
    else if (port === 'beach') this.#beach?.holdStill(hold);
    else this.#input.enabled = !hold && this.#portActive(port);
  }

  #portActive(port: FerryPort): boolean {
    if (port === 'city') return this.#city?.active === true;
    if (port === 'beach') return this.#beach?.active === true;
    return this.#islandId === port && this.scene.scene.isActive(ISLAND_SCENE_KEY);
  }

  // Leaves the port the ferry is sailing from, without going back to the map.
  async #leavePort(port: FerryPort): Promise<void> {
    if (port === 'city' || port === 'beach') {
      await (port === 'city' ? this.#city : this.#beach)?.leave();
      return;
    }
    this.scene.scene.stop(ISLAND_SCENE_KEY);
    this.#islandId = null;
    el('island-hud', HTMLElement).hidden = true;
    el('island-ferry', HTMLButtonElement).hidden = true;
  }

  // The ferry: the crossing plays while the port left behind closes and the one ahead opens at its dock.
  async #sail(from: FerryPort, to: FerryPort): Promise<void> {
    const ferry = this.scene.scene.get(FERRY_SCENE_KEY);
    if (this.#sailing || this.#busy || !this.#portActive(from) || !(ferry instanceof FerryScene)) return;
    this.#sailing = true;
    document.documentElement.dataset['ferry'] = 'sailing';
    const key = to === 'city' ? CITY_SCENE_KEY : to === 'beach' ? BEACH_SCENE_KEY : ISLAND_SCENE_KEY;
    const look = (isTown(from) ? (from === 'city' ? this.#city : this.#beach)?.ferryLook() : null) ?? this.#myLook();
    const done = (): void => {
      this.scene.scene.stop(FERRY_SCENE_KEY);
      delete document.documentElement.dataset['ferry'];
      this.#sailing = false;
      this.#city?.ashore();
    };
    const stranded = (): void => {
      if (!this.scene.scene.isSleeping() || this.#city?.active === true || this.#beach?.active === true || this.#islandId !== null) return;
      if (key === ISLAND_SCENE_KEY) this.#leaveIsland();
      else this.#closeWorld(key);
    };
    try {
      const created = new Promise<void>((resolve) => {
        ferry.events.once(Phaser.Scenes.Events.CREATE, () => {
          resolve();
        });
      });
      this.scene.scene.launch(FERRY_SCENE_KEY, { from, to, look });
      await created;
      audio.play('click');
      await this.#leavePort(from);
      this.#input.enabled = false;
      audio.setMood('beach');
      audio.setSurf(true);
      this.scene.scene.get(key).events.once(Phaser.Scenes.Events.CREATE, () => {
        this.scene.scene.bringToTop(FERRY_SCENE_KEY);
      });
      const joined = to === 'beach' ? await this.#visitBeach(true) : to === 'city' ? await this.#visitCity(true) : this.#visitIsland(to, true);
      this.#input.enabled = false;
      if (!joined) {
        audio.setSurf(false);
        done();
        stranded();
        return;
      }
      await ferry.arrived;
      await ferry.land();
      done();
      this.#input.enabled = this.#portActive(to);
      if (to === 'city') audio.setSurf(false);
      this.#hud.toast(t('ferry.arrived', { name: PORT_NAMES[to] }));
    } catch {
      done();
      stranded();
    }
  }

  async #resume(token: string): Promise<void> {
    this.#setBusy(true, t('menu.rejoining'));
    try {
      this.#enter(await this.session.resume(token));
    } catch (error) {
      if (tokenIsDead(error)) tokenStore.clear();
      else this.#menu.showError(joinErrorMessage(error));
    } finally {
      this.#setBusy(false);
    }
  }

  async #join(action: MenuAction): Promise<void> {
    if (this.#busy || this.#room !== null) return;
    const label = t(action.kind === 'quick' ? 'menu.finding' : action.kind === 'create' ? 'menu.creating' : 'menu.joining');
    this.#setBusy(true, label);
    try {
      await this.#profileReady;
      let room: GameRoom;
      if (action.kind === 'quick') room = await this.session.quickMatch(action.nickname);
      else if (action.kind === 'create') room = await this.session.createPrivate(action.nickname, action.ceremony === true);
      else {
        const found = await this.session.lookup(action.code);
        if (found.kind === 'story') {
          this.#setBusy(false);
          await this.#playStory({ roomId: found.roomId });
          return;
        }
        room = await this.session.joinCouncil(found.roomId, action.nickname);
      }
      this.#enter(room);
    } catch (error) {
      this.#menu.showError(joinErrorMessage(error));
    } finally {
      this.#setBusy(false);
    }
  }

  #setBusy(busy: boolean, status = ''): void {
    this.#busy = busy;
    this.#menu.setBusy(busy, status);
  }

  #enter(room: GameRoom): void {
    this.#room = room;
    // The server holds a dropped seat from the first second, so retry from the first second too.
    room.reconnection.minUptime = 0;
    tokenStore.save(room.reconnectionToken);
    // The invite fragment has done its job; a reload should rejoin, not re-prompt.
    if (window.location.hash !== '') window.history.replaceState(null, '', window.location.pathname + window.location.search);
    this.#menu.hide();
    this.#hud.show();
    this.#hud.setConnection('connected');
    this.#input.enabled = true;
    this.#attachScene(room);

    this.#match.attach(room);
    this.#botsAvailable = true;
    room.onMessage(SERVER_MESSAGES.ARENA_REFUSED, (payload: unknown) => {
      const parsed = ArenaRefusedSchema.safeParse(payload);
      if (parsed.success) this.#hud.toast(t(ARENA_REFUSAL_TEXT[parsed.data.reason]));
    });
    room.onMessage(SERVER_MESSAGES.TIER_REFUSED, (payload: unknown) => {
      const parsed = TierRefusedSchema.safeParse(payload);
      if (parsed.success) this.#hud.toast(tierRefusal(parsed.data.reason));
    });
    room.onMessage(SERVER_MESSAGES.BOTS_REFUSED, (payload: unknown) => {
      const parsed = BotsRefusedSchema.safeParse(payload);
      if (!parsed.success) return;
      if (parsed.data.reason === 'disabled') {
        this.#botsAvailable = false;
        this.#scheduleRefresh(room);
      }
      this.#hud.toast(t(BOT_REFUSAL_TEXT[parsed.data.reason]));
    });

    // One Callbacks instance per room: several instances double-fire nested listeners.
    const callbacks = Callbacks.get(room);
    let synced = false;
    const refresh = (): void => {
      this.#scheduleRefresh(room);
    };
    callbacks.onAdd('players', (player: PlayerState, id: string) => {
      this.scene.addPlayer(id, player);
      callbacks.onChange(player, () => {
        this.scene.updatePlayer(id, player);
      });
      for (const field of ['status', 'name', 'role', 'tasks', 'tasksDone', 'out', 'frozen'] as const) callbacks.listen(player, field, refresh);
      refresh();
      if (synced && id !== room.sessionId) this.#hud.toast(t('hud.joined', { name: player.name }));
    });
    callbacks.onRemove('players', (player: PlayerState, id: string) => {
      this.scene.removePlayer(id);
      refresh();
      if (id !== room.sessionId) this.#hud.toast(t('hud.left', { name: player.name }));
    });
    for (const field of ['hostId', 'phase', 'consensus', 'byzantines', 'winner', 'winReason', 'blockHeight', 'chainLive', 'signaturesNeeded', 'livenessStrikes', 'partition', 'repair', 'relays', 'outages', 'act', 'blocksLeft', 'reefOpen', 'peaksOpen', 'isPrivate', 'tier', 'ceremony'] as const) {
      callbacks.listen(field, refresh);
    }
    callbacks.listen('arena', () => {
      this.#syncArena(room);
      refresh();
    });
    callbacks.onAdd('proposals', (proposal: ProposalState) => {
      for (const field of ['status', 'secondsLeft', 'verdict'] as const) callbacks.listen(proposal, field, refresh);
      callbacks.onAdd(proposal, 'signers', refresh);
      callbacks.onAdd(proposal, 'refusers', refresh);
      refresh();
    });
    callbacks.onRemove('proposals', refresh);
    // Not immediate: the local default council has no decoder reference yet, so nested listeners would throw.
    callbacks.listen('council', (council: CouncilState | undefined) => {
      if (council === undefined) return;
      for (const field of ['stage', 'number', 'calledBy', 'secondsLeft', 'ejected'] as const) callbacks.listen(council, field, refresh);
      callbacks.onAdd(council, 'voted', refresh);
      callbacks.onAdd(council, 'ballots', refresh);
      refresh();
    }, false);
    callbacks.onAdd('recap', refresh);
    callbacks.onRemove('recap', refresh);
    callbacks.listen('code', () => {
      this.#hud.setRoom(room.state.code, room.state.isPrivate);
    });
    callbacks.listen('isPrivate', () => {
      this.#hud.setRoom(room.state.code, room.state.isPrivate);
    });
    callbacks.listen('ceremony', (ceremony: boolean) => {
      if (!ceremony) return;
      this.#hud.toast(t('ceremony.start'));
      this.#hud.toast(t('ceremony.saved'));
    });
    room.onStateChange.once(() => {
      synced = true;
    });

    room.onDrop(() => {
      this.#hud.setConnection('reconnecting');
    });
    room.onReconnect(() => {
      this.#hud.setConnection('connected');
      // The token rotates on reconnect and is only readable after this handler returns.
      queueMicrotask(() => {
        tokenStore.save(room.reconnectionToken);
      });
      const me = room.state.players.get(room.sessionId);
      if (me !== undefined) this.scene.resetPrediction(me);
    });
    room.onLeave((code) => {
      this.#exit(code);
    });
    this.#startPing(room);
    this.#exposeForSmokeTest(room);
  }

  // Coalesces the many field callbacks of one patch into a single re-render.
  #scheduleRefresh(room: GameRoom): void {
    if (this.#refreshQueued) return;
    this.#refreshQueued = true;
    queueMicrotask(() => {
      this.#refreshQueued = false;
      if (this.#room !== room) return;
      this.#hud.renderRoster(this.#roster(room), this.#lobbyInfo(room));
      this.#match.refresh();
    });
  }

  #lobbyInfo(room: GameRoom): LobbyInfo {
    return {
      phase: room.state.phase,
      amHost: room.state.hostId === room.sessionId,
      hostName: room.state.players.get(room.state.hostId)?.name ?? t('hud.theHost'),
      botsAvailable: this.#botsAvailable,
      isPrivate: room.state.isPrivate,
      arena: arenaById(room.state.arena).id,
      reefOpen: room.state.reefOpen,
      peaksOpen: room.state.peaksOpen,
      tier: TierIdSchema.catch('full').parse(room.state.tier),
      ceremony: room.state.ceremony,
    };
  }

  // Hands the scene this room's players and input.
  #attachScene(room: GameRoom): void {
    this.scene.attach(room.sessionId, this.#input, {
      get canSend() {
        return room.connection.isOpen;
      },
      send: (input) => {
        room.send('move', input);
      },
    });
  }

  // A room on another arena redraws the scene, then puts everyone back into it.
  #syncArena(room: GameRoom): void {
    const arena = arenaById(room.state.arena).id;
    if (this.scene.arenaId === arena) return;
    this.scene.events.once(Phaser.Scenes.Events.CREATE, () => {
      this.scene.setSeason(this.#seasonColors);
      if (this.#room !== room) return;
      this.#attachScene(room);
      for (const [id, p] of room.state.players) this.scene.addPlayer(id, p);
      this.#match.refresh();
    });
    this.scene.useArena(arena);
  }

  #exit(code: number): void {
    window.clearInterval(this.#pingTimer);
    this.#match.detach();
    this.scene.detach();
    // The menu's backdrop is always the Citadel.
    if (this.scene.arenaId !== 'citadel') {
      this.scene.events.once(Phaser.Scenes.Events.CREATE, () => {
        this.scene.setSeason(this.#seasonColors);
      });
      this.scene.useArena('citadel');
    }
    this.#input.enabled = false;
    this.#hud.hide();
    this.#room = null;
    tokenStore.clear();
    this.#menu.show();
    const message = closeMessage(code);
    if (message !== null) this.#menu.showError(message);
  }

  #roster(room: GameRoom): RosterEntry[] {
    return Array.from(room.state.players.entries(), ([id, p]) => ({
      id,
      name: p.name,
      seat: p.seat,
      active: p.status === 'active',
      isHost: room.state.hostId === id,
      isMe: id === room.sessionId,
      bot: p.bot,
      role: p.role,
    }));
  }

  // room.ping keeps one pending callback, so overlapping pings are skipped, not stacked.
  #startPing(room: GameRoom): void {
    let pending = false;
    const ping = (): void => {
      if (pending || !room.connection.isOpen) return;
      pending = true;
      const timeout = window.setTimeout(() => {
        pending = false;
      }, PING_TIMEOUT_MS);
      room.ping((ms) => {
        window.clearTimeout(timeout);
        pending = false;
        this.#hud.setPing(ms);
      });
    };
    ping();
    this.#pingTimer = window.setInterval(ping, PING_EVERY_MS);
  }

  // Smoke-test builds only: read-only positions, so the test can check what each player sees.
  #exposeForSmokeTest(room: GameRoom): void {
    if (import.meta.env.VITE_E2E !== '1') return;
    Object.assign(window, {
      __bcSmoke: {
        me: () => room.sessionId,
        server: () =>
          Array.from(room.state.players.entries(), ([id, p]) => ({ id, name: p.name, x: p.x, y: p.y, status: p.status })),
        rendered: (id: string) => this.scene.positionOf(id),
        predicted: () => this.scene.predictedPosition(),
        phase: () => room.state.phase,
        consensus: () => room.state.consensus,
        // Roles as this client decoded them: proves what the server did and did not send.
        roles: () => Array.from(room.state.players.entries(), ([id, p]) => ({ id, role: p.role ?? null })),
      },
    });
  }
}

const MUSIC_LABELS: Readonly<Record<MusicChoice, PlainKey>> = {
  dynamic: 'music.dynamic',
  menu: 'music.menu',
  calm: 'music.calm',
  proposals: 'music.proposals',
  final: 'music.final',
  council: 'music.council',
  beach: 'music.beach',
  academy: 'music.academy',
  story: 'music.story',
};

const MUSIC_STYLE_LABELS: Readonly<Record<MusicStyle, PlainKey>> = {
  auto: 'musicStyle.auto',
  western: 'musicStyle.western',
  indian: 'musicStyle.indian',
  hindi: 'musicStyle.hindi',
  latin: 'musicStyle.latin',
};

// Sound starts on the first tap or key press, as browsers require. Players can keep the
// scene-aware score or pin one of its themes, switch soundtrack styles, or mute.
function setupSound(): void {
  const button = el('sound', HTMLButtonElement);
  const style = el('music-style', HTMLSelectElement);
  const music = el('music', HTMLSelectElement);
  const defaultMusic = audio.settings.music || AUDIO_CONFIG.defaultSettings.music;
  const render = (): void => {
    const s = audio.settings;
    const label = t(s.muted ? 'settings.soundOff' : s.music === 0 ? 'settings.musicOff' : 'settings.soundOn');
    button.textContent = label;
    button.setAttribute('aria-label', t('settings.soundAria', { label }));
    style.value = s.musicStyle;
    style.setAttribute('aria-label', t('settings.soundtrackAria', { style: t(MUSIC_STYLE_LABELS[s.musicStyle]) }));
    music.value = s.music === 0 ? 'off' : s.musicChoice;
    const choice = t(s.music === 0 ? 'music.off' : MUSIC_LABELS[s.musicChoice]);
    music.setAttribute('aria-label', t('settings.musicAria', { choice }));
  };
  onLocaleChange(() => {
    audio.setLocale(getLocale());
    render();
  });
  button.addEventListener('click', () => {
    const s = audio.settings;
    if (s.muted) audio.update({ muted: false, music: defaultMusic });
    else if (s.music > 0) audio.update({ music: 0 });
    else audio.update({ muted: true });
  });
  style.addEventListener('change', () => {
    if (isMusicStyle(style.value)) {
      audio.update({ musicStyle: style.value, music: audio.settings.music || defaultMusic, muted: false });
    }
    audio.play('click');
  });
  music.addEventListener('change', () => {
    if (music.value === 'off') audio.update({ music: 0 });
    else if (isMusicChoice(music.value)) {
      audio.update({ musicChoice: music.value, music: audio.settings.music || defaultMusic, muted: false });
    }
    audio.play('click');
  });
  audio.setLocale(getLocale());
  audio.onChange(render);
  render();
  const unlock = (): void => {
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
  // A soft click for every button press in the interface.
  el('ui', HTMLDivElement).addEventListener('click', (e) => {
    if (e.target instanceof HTMLElement && e.target.closest('button') !== null) audio.play('click');
  });
  audio.setMood('menu');
}

// Graphics quality applies on reload, since the painted world is drawn once at start.
const SPEED_LABELS = { slow: 'dialogue.speedSlow', normal: 'dialogue.speedNormal', fast: 'dialogue.speedFast', instant: 'dialogue.speedInstant' } as const;

// How story scenes read, set once here rather than in every scene: text speed and the characters' talking beeps.
function setupStoryPrefs(): void {
  const speed = el('text-speed', HTMLButtonElement);
  const beeps = el('beeps', HTMLButtonElement);
  const render = (): void => {
    const p = storyPrefs.value;
    speed.textContent = t('dialogue.speed', { speed: t(SPEED_LABELS[p.speed]) });
    beeps.textContent = t(p.voice ? 'dialogue.voiceOn' : 'dialogue.voiceOff');
    beeps.setAttribute('aria-pressed', String(p.voice));
  };
  speed.addEventListener('click', () => {
    storyPrefs.update({ speed: nextSpeed(storyPrefs.value.speed) });
  });
  beeps.addEventListener('click', () => {
    storyPrefs.update({ voice: !storyPrefs.value.voice });
  });
  storyPrefs.onChange(render);
  onLocaleChange(render);
  render();
}

function setupQuality(): void {
  const button = el('quality', HTMLButtonElement);
  const render = (): void => {
    button.textContent = t(quality.current === 'high' ? 'settings.graphicsHigh' : 'settings.graphicsLow');
    button.setAttribute('aria-label', t('settings.graphicsAria', { label: button.textContent }));
  };
  render();
  onLocaleChange(render);
  button.addEventListener('click', () => {
    saveQuality(quality.current === 'high' ? 'low' : 'high');
    window.location.reload();
  });
}

function boot(): void {
  initLocale();
  preloadStory();
  bindLanguagePicker(el('language', HTMLSelectElement));
  setupSound();
  setupStoryPrefs();
  setupQuality();
  let session: Session;
  let profiles: ProfileApi;
  let feedback: FeedbackForm;
  let saveCodes: SaveCodePanel;
  let platform: Platform;
  try {
    platform = startPlatform(resolveServerEndpoint(import.meta.env.VITE_SERVER_URL, import.meta.env.DEV), (held) => {
      audio.setHeld(held);
    });
    session = new Session(platform.server, platform.network);
    profiles = new ProfileApi(platform.server.httpBase, platform.network);
    feedback = new FeedbackForm(platform.server.httpBase);
    // Cookie hosts switch the browser's profile; in Discord a code links the player's sign-in to its profile instead.
    saveCodes = new SaveCodePanel(profiles, {
      canSwitch: (platform.network === null && platform.allows.cookies) || platform.kind === 'discord',
      discord: platform.kind === 'discord',
      reload: () => {
        window.location.reload();
      },
    });
  } catch {
    showFatal(t('fatal.noServer'));
    return;
  }
  if (!hasWebGL()) {
    showFatal(t('fatal.noWebgl'));
    return;
  }
  startGame(el('game', HTMLDivElement))
    .then((scene) => {
      // Development only (stripped from builds): lets art checks switch the light.
      if (import.meta.env.DEV) Object.assign(window, { __bcScene: scene });
      new Controller(session, scene, profiles, feedback, saveCodes).start();
      platform.loaded();
      if (platform.allows.pwa) void registerServiceWorker();
    })
    .catch(() => {
      showFatal(t('fatal.renderer'));
    });
}

boot();
