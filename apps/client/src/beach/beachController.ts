// Runs a visit to Beach Town: the hub room, the HUD, the shops and courier jobs.
import { Callbacks } from '@colyseus/sdk';
import { SHOPS, getShop, isBeachShop, type BeachShopId, type ShopId } from '@byzantine-council/shared/economy';
import { DeedLineSchema, atFerryStop } from '@byzantine-council/shared/city';
import { BEACH_MESSAGES, CourierDoneSchema, CourierJobSchema, CourierRefusedSchema, EMOTES, EmoteLineSchema, JumpLineSchema, atHome, shopAt, shopCounter, type CourierJob, type Emote, type HubPlayer } from '@byzantine-council/shared/hub';
import { audio } from '../audio/engine.js';
import { Achievements } from '../profile/achievements.js';
import { Coach } from '../ui/coach.js';
import { sealName } from '../profile/names.js';
import { type PlayerInput, isEditable } from '../game/input.js';
import type { Session } from '../net/session.js';
import type { ProfileApi, ProfileSummary } from '../profile/api.js';
import { mountEmoteBar } from '../ui/emoteBar.js';
import { shopPanel, type Sale } from '../ui/shopPanel.js';
import { captionOf } from '../deeds/captions.js';
import { Doings } from '../deeds/doings.js';
import { wearOf } from '../game/wear.js';
import type { Wear } from '../game/guardianArt.js';
import { el } from '../ui/dom.js';
import { RollingNumber } from '../ui/motion.js';
import { FerryButton } from '../ferry/ferryDock.js';
import type { FerryLook } from '../ferry/FerryScene.js';
import { findJournalOpen, islandFinds, openFindJournal } from '../explore/findJournal.js';
import { FIND_REACH } from '../explore/islandFinds.js';
import { t, type PlainKey } from '../i18n/index.js';
import type { BeachScene } from './BeachScene.js';

type BeachRoom = Awaited<ReturnType<Session['beach']>>;

const SHOP_NAMES = new Map(SHOPS.map((s) => [s.id, s.name]));
const name = (shop: ShopId): string => SHOP_NAMES.get(shop) ?? shop;

const REFUSALS: Readonly<Record<string, PlainKey>> = {
  notHere: 'beach.notHere',
  busy: 'beach.busy',
  noJob: 'beach.noJob',
  wrongShop: 'beach.wrongShop',
  tooFast: 'beach.tooFast',
};

export class BeachController {
  readonly #hud = el('beach-hud', HTMLElement);
  readonly #wallet = el('beach-wallet', HTMLElement);
  readonly #sats = new RollingNumber(this.#wallet);
  readonly #jobLine = el('beach-job', HTMLParagraphElement);
  readonly #prompt = el('beach-prompt', HTMLDivElement);
  readonly #promptText = el('beach-prompt-text', HTMLSpanElement);
  readonly #browse = el('beach-shop', HTMLButtonElement);
  readonly #jobAction = el('beach-job-action', HTMLButtonElement);
  readonly #search = el('beach-search', HTMLButtonElement);
  readonly #ferry = new FerryButton(el('beach-ferry', HTMLButtonElement), (pos) => atFerryStop('beach', pos), () => {
    this.onFerry();
  });
  readonly #achievements = new Achievements();
  readonly #coach = new Coach();
  #room: BeachRoom | null = null;
  #profile: ProfileSummary | null = null;
  #here: BeachShopId | null = null;
  #job: CourierJob | null = null;
  #poll = 0;
  onLeft: () => void = () => undefined;
  onProfile: (p: ProfileSummary) => void = () => undefined;
  onToast: (text: string) => void = () => undefined;
  onWardrobe: () => void = () => undefined;
  onChronicle: () => void = () => undefined;
  onFerry: () => void = () => undefined;
  /** Told how this guardian looked as they leave. */
  onLook: (look: FerryLook) => void = () => undefined;
  // True while the guardian stands on their own hut's porch (and at no shop).
  #home = false;
  // What the guardian is in the middle of: being handed something they bought.
  readonly #doings: Doings;

  // While a panel from the menu (the wardrobe) is open over the town, the guardian stands still.
  holdStill(hold: boolean): void {
    if (this.#room !== null) this.input.enabled = !hold && !this.#doings.busy && !shopPanel().isOpen;
  }

  /** The colour seat this guardian has in this place; 0 before joining. */
  mySeat(): number {
    const room = this.#room;
    return room?.state.players.get(room.sessionId)?.seat ?? 0;
  }

  /** Shows a look on this guardian straight away, before the town has it; null goes back to what the town sees. */
  dressMe(wear: Wear | null): void {
    this.scene.dressMe(wear);
  }

  // The wardrobe changed: let the town see the new look.
  lookChanged(): void {
    this.#room?.send('refreshLook');
  }

  constructor(
    private readonly session: Session,
    private readonly profiles: ProfileApi,
    private readonly scene: BeachScene,
    private readonly input: PlayerInput,
  ) {
    this.#doings = new Doings(
      scene,
      (deed) => {
        this.#room?.send('deed', deed);
      },
      () => {
        this.holdStill(false);
        this.#render();
      },
    );
    el('beach-wardrobe', HTMLButtonElement).addEventListener('click', () => {
      if (!this.#doings.busy) this.onWardrobe();
    });
    el('beach-finds', HTMLButtonElement).addEventListener('click', () => {
      if (!this.input.enabled || shopPanel().isOpen) return;
      this.holdStill(true);
      openFindJournal('beach', this.#profile?.progress.rank ?? 1, () => { this.holdStill(false); });
    });
    this.#search.addEventListener('click', () => { this.#searchHere(); });
    el('beach-leave', HTMLButtonElement).addEventListener('click', () => {
      void this.leave();
    });
    this.#browse.addEventListener('click', () => {
      this.#use();
    });
    this.#jobAction.addEventListener('click', () => {
      if (this.#home) this.onChronicle();
      else this.#jobStep();
    });
    // Emote buttons, also on keys 1 to 6.
    mountEmoteBar(el('beach-emotes', HTMLDivElement), (emote) => {
      this.#emote(emote);
    });
    window.addEventListener('keydown', (e) => {
      if (this.#room === null || this.#hud.hidden || this.#doings.busy || findJournalOpen() || !el('wardrobe', HTMLElement).hidden || !el('story', HTMLElement).hidden) return;
      if (e.code === 'Space' && !e.repeat && !isEditable(e.target) && !shopPanel().isOpen) {
        // A focused HUD button would otherwise be clicked by Space as well.
        if (e.target instanceof HTMLButtonElement) e.target.blur();
        e.preventDefault();
        this.scene.jump(this.#room.sessionId);
        this.#room.send('jump');
        return;
      }
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= EMOTES.length && !shopPanel().isOpen) {
        const emote = EMOTES[n - 1];
        if (emote !== undefined) this.#emote(emote);
        return;
      }
      if ((e.key === 'e' || e.key === 'E') && !shopPanel().isOpen) this.#use();
    });
  }

  // The prompt's main action: browse the shop here, or open the wardrobe at home.
  #use(): void {
    if (this.#here !== null) this.#openShop(this.#here);
    else if (this.#home) this.onWardrobe();
    else if (this.#ferry.shown) this.onFerry();
    else if (!this.#search.hidden) this.#searchHere();
  }

  #searchHere(): void {
    if (!this.input.enabled || shopPanel().isOpen) return;
    const found = islandFinds.search('beach', this.scene.predictedPosition(), this.#profile?.progress.rank ?? 1);
    if (found === null) return;
    audio.play('coin');
    this.onToast(t('finds.collected', { name: found.name }));
    this.#render();
  }

  setProfile(p: ProfileSummary | null): void {
    this.#profile = p;
    if (p === null) {
      this.#sats.forget();
      this.#wallet.textContent = t('beach.noWallet');
    } else this.#sats.show(p.balance, (n) => t('beach.wallet', { sats: n }));
    this.scene.setHutDecor(p?.owned ?? []);
  }

  get active(): boolean {
    return this.#room !== null;
  }

  /** How this guardian looks right now, for the ferry crossing; null when not in town. */
  ferryLook(): FerryLook | null {
    const room = this.#room;
    const me = room?.state.players.get(room.sessionId);
    return me === undefined ? null : { seat: me.seat, wear: wearOf(me) };
  }

  async enter(nickname: string, byFerry = false): Promise<void> {
    const room = await this.session.beach(nickname, byFerry);
    this.#room = room;
    this.scene.attach(room.sessionId, this.input, {
      get canSend() {
        return room.connection.isOpen;
      },
      send: (input) => {
        room.send('move', input);
      },
    });
    const callbacks = Callbacks.get(room);
    callbacks.onAdd('players', (player: HubPlayer, id: string) => {
      this.scene.addPlayer(id, player);
      callbacks.onChange(player, () => {
        this.scene.updatePlayer(id, player);
      });
    });
    callbacks.onRemove('players', (_p: HubPlayer, id: string) => {
      this.scene.removePlayer(id);
    });
    room.onMessage(BEACH_MESSAGES.JOB, (payload: unknown) => {
      const job = CourierJobSchema.safeParse(payload);
      if (!job.success) return;
      this.#job = job.data;
      this.scene.setTarget(job.data.to);
      audio.play('click');
      this.onToast(t('beach.jobTaken', { shop: name(job.data.to), sats: String(job.data.reward) }));
      this.#render();
    });
    room.onMessage(BEACH_MESSAGES.DONE, (payload: unknown) => {
      const done = CourierDoneSchema.safeParse(payload);
      if (!done.success) return;
      if (done.data.reason === 'error') {
        this.onToast(t('beach.payError'));
        return;
      }
      const to = this.#job?.to;
      this.#job = null;
      this.scene.setTarget(null);
      if (to !== undefined) this.scene.delivered(to, done.data.paid);
      for (const seal of done.data.seals) this.#achievements.announce('seal', sealName(seal));
      if (done.data.paid > 0) {
        audio.play('coin');
        this.onToast(t('beach.delivered', { paid: String(done.data.paid), today: String(done.data.deliveredToday) }));
      } else {
        this.onToast(t(done.data.reason === 'dailyLimit' ? 'beach.deliveredLimit' : 'beach.deliveredThanks'));
      }
      void this.profiles.profile().then((p) => {
        if (p !== null) this.onProfile(p);
      });
      this.#render();
    });
    room.onMessage(BEACH_MESSAGES.REFUSED, (payload: unknown) => {
      const r = CourierRefusedSchema.safeParse(payload);
      if (r.success) this.onToast(t(REFUSALS[r.data.reason] ?? 'beach.failed'));
    });
    room.onMessage(BEACH_MESSAGES.JUMP, (payload: unknown) => {
      const line = JumpLineSchema.safeParse(payload);
      if (line.success) this.scene.jump(line.data.from);
    });
    room.onMessage(BEACH_MESSAGES.DEED, (payload: unknown) => {
      const line = DeedLineSchema.safeParse(payload);
      if (line.success) this.scene.deed(line.data.from, line.data.what, {}, undefined, line.data.elapsedMs ?? 0);
    });
    room.onMessage(BEACH_MESSAGES.EMOTE, (payload: unknown) => {
      const line = EmoteLineSchema.safeParse(payload);
      if (line.success) this.scene.emote(line.data.from, line.data.emote);
    });
    room.onLeave(() => {
      this.#exit();
    });
    this.#hud.hidden = false;
    this.input.enabled = true;
    audio.setMood('beach');
    audio.setSurf(true);
    this.#coach.tip('beach');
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

  #exit(): void {
    if (this.#room === null) return;
    const look = this.ferryLook();
    if (look !== null) this.onLook(look);
    this.#doings.stop();
    this.#room = null;
    window.clearInterval(this.#poll);
    this.#job = null;
    this.#ferry.hide();
    shopPanel().close();
    this.scene.detach();
    this.#here = null;
    this.#home = false;
    this.#hud.hidden = true;
    this.#coach.hide();
    this.input.enabled = false;
    audio.setSurf(false);
    audio.setMood('menu');
    this.onLeft();
  }

  // Which counter the guardian stands at, and what the prompt offers there.
  #render(): void {
    const pos = this.scene.predictedPosition();
    this.#ferry.update(pos, !shopPanel().isOpen && !this.#doings.busy);
    const here = pos === null ? null : shopAt(pos);
    if (here !== this.#here) {
      this.#here = here;
      this.scene.setFocusShop(here);
    }
    const job = this.#job;
    this.#jobLine.textContent = job === null ? t('beach.jobsHint') : t('beach.carrying', { shop: name(job.to), sats: String(job.reward) });
    const home = here === null && pos !== null && atHome(pos);
    if (home !== this.#home) {
      this.#home = home;
      this.scene.setFocusHome(home);
      // A small welcome chime on stepping onto your own porch.
      if (home) audio.play('chirp');
    }
    this.#prompt.hidden = (here === null && !home) || shopPanel().isOpen || this.#doings.busy;
    const found = islandFinds.nearby('beach', pos, this.#profile?.progress.rank ?? 1, 1.85);
    this.scene.showFind(found);
    this.#search.hidden = found === null || pos === null || Math.hypot(found.at.x - pos.x, found.at.y - pos.y) > FIND_REACH ||
      !this.#prompt.hidden || this.#ferry.shown || shopPanel().isOpen || this.#doings.busy;
    if (home) {
      this.#promptText.textContent = t('beach.hut');
      this.#browse.textContent = t('beach.wardrobeKey');
      this.#jobAction.textContent = t('beach.readChronicle');
      this.#jobAction.hidden = false;
      return;
    }
    if (here === null) return;
    this.#browse.textContent = t('beach.browse');
    this.#promptText.textContent = `${name(here)} · ${getShop(here)?.sells ?? ''}`;
    if (job === null) {
      this.#jobAction.textContent = t('beach.takeJob');
      this.#jobAction.hidden = false;
    } else if (job.to === here) {
      this.#jobAction.textContent = t('beach.deliver', { sats: String(job.reward) });
      this.#jobAction.hidden = false;
    } else {
      this.#jobAction.hidden = true;
    }
  }

  #emote(emote: Emote): void {
    this.#room?.send('emote', { emote });
  }

  #jobStep(): void {
    const room = this.#room;
    const here = this.#here;
    if (room === null || here === null) return;
    if (this.#job === null) room.send('takeJob', { shop: here });
    else if (this.#job.to === here) room.send('deliver');
  }

  #openShop(shop: ShopId): void {
    shopPanel().open(shop, this.#profile, {
      profiles: this.profiles,
      onProfile: (p) => {
        this.onProfile(p);
      },
      onBought: (sale) => {
        this.#handOver(shop, sale);
      },
      onClose: () => {
        if (this.#room !== null) this.input.enabled = true;
        this.#render();
      },
      seat: this.#room?.state.players.get(this.#room.sessionId)?.seat ?? 0,
      onTry: (wear) => {
        this.scene.dressMe(wear);
      },
    });
    this.input.enabled = false;
    this.#render();
  }

  // Acts out a purchase at the stall it was made at; someone who left while paying is only told.
  #handOver(shop: ShopId, sale: Sale): void {
    if (this.#room === null) {
      this.onToast(sale.news);
      return;
    }
    const deed = { deed: 'buy', item: sale.item.id } as const;
    const caption = captionOf(deed);
    this.#doings.start({
      deed,
      ...(isBeachShop(shop) ? { at: shopCounter(shop) } : {}),
      ...(caption === undefined ? {} : { caption }),
      bought: { paid: sale.paid, change: sale.change },
      reveal: () => {
        if (sale.wear !== null) {
          this.scene.dressMe(sale.wear);
          this.lookChanged();
        }
        this.onToast(sale.news);
      },
    });
  }
}
