// The Harbour Exchange window: the replayed Bitcoin chart, paper or real-eSats mode, a stake to pick, long or short,
// and the open position's running result. The server decides every price and payout; this only shows them.
import { TRADING_TUNING, marketDate, tradePayout, type Candle, type MarketMessage, type Position, type TradeDir, type TradeMode, type TradePayload, type TradeResult } from '@byzantine-council/shared/city';
import { audio } from '../audio/engine.js';
import { formatNumber, intlTag, t, type PlainKey } from '../i18n/index.js';
import { el, h } from '../ui/dom.js';
import { RollingNumber, prefersCalm, replay } from '../ui/motion.js';

const UP = '#5fd3b0';
const DOWN = '#e0574b';
const GRID = 'rgba(255, 241, 222, 0.12)';
const INK = 'rgba(255, 241, 222, 0.7)';
const GOLD = '#e8b84a';
// How long a new day takes to glide in, a position's line to be drawn, and a payout to rise off the chart.
const DAY_MS = 420;
const LINE_MS = 520;
const POP_MS = 1_500;

// Reasons that come with no account in them: the numbers in such an answer mean nothing.
const NO_ACCOUNT: ReadonlySet<TradeResult['reason']> = new Set(['notHere', 'noProfile', 'busy', 'error']);

const REFUSED: Partial<Record<TradeResult['reason'], PlainKey>> = {
  notHere: 'trade.notHere',
  alreadyOpen: 'trade.alreadyOpen',
  noPosition: 'trade.noPosition',
  insufficientFunds: 'trade.insufficient',
  dailyLimit: 'trade.dailyLimit',
  badStake: 'trade.error',
  notLow: 'trade.notLow',
  noProfile: 'trade.noProfile',
  busy: 'trade.busy',
  error: 'trade.error',
};

/** Who opened the window: how to send a request, what to toast, when the account changed, and when it closed. */
export interface TradeHost {
  readonly send: (payload: TradePayload) => void;
  readonly onToast: (text: string) => void;
  readonly onAccount: (r: TradeResult) => void;
  readonly onClose: () => void;
}

const usd = (n: number): string => `$${n >= 100 ? formatNumber(Math.round(n)) : n.toFixed(2)}`;
const dateOf = (day: number): string => marketDate(day).toLocaleDateString(intlTag(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** The exchange's one window on the page. */
export class TradingPanel {
  readonly #root = el('trade', HTMLElement);
  readonly #plot = el('trade-plot', HTMLDivElement);
  readonly #chart = el('trade-chart', HTMLCanvasElement);
  readonly #dot = el('trade-dot', HTMLSpanElement);
  readonly #date = el('trade-date', HTMLParagraphElement);
  readonly #price = el('trade-price', HTMLParagraphElement);
  readonly #paperBtn = el('trade-paper', HTMLButtonElement);
  readonly #esatsBtn = el('trade-esats', HTMLButtonElement);
  readonly #account = el('trade-account', HTMLParagraphElement);
  readonly #worth = new RollingNumber(this.#account);
  readonly #stakes = el('trade-stakes', HTMLDivElement);
  readonly #long = el('trade-long', HTMLButtonElement);
  readonly #short = el('trade-short', HTMLButtonElement);
  readonly #exit = el('trade-exit', HTMLButtonElement);
  readonly #reset = el('trade-reset', HTMLButtonElement);
  readonly #position = el('trade-position', HTMLParagraphElement);
  readonly #note = el('trade-note', HTMLParagraphElement);
  #host: TradeHost | null = null;
  #candles: Candle[] = [];
  #day = 0;
  #mode: TradeMode = 'paper';
  #stake: Record<TradeMode, number> = { paper: TRADING_TUNING.paperChoices[0] ?? 1_000, esats: TRADING_TUNING.stakeChoices[0] ?? 25 };
  #result: TradeResult | null = null;
  // When the last day came in and the position's line was begun; what the price scale was before that day; the frame that moves them.
  #dayAt = -Infinity;
  #lineAt = -Infinity;
  #scale: { lo: number; hi: number } | null = null;
  #before: { lo: number; hi: number } | null = null;
  #frame: number | null = null;

  constructor() {
    el('trade-close', HTMLButtonElement).addEventListener('click', () => {
      this.close();
    });
    this.#paperBtn.addEventListener('click', () => {
      this.#setMode('paper');
    });
    this.#esatsBtn.addEventListener('click', () => {
      this.#setMode('esats');
    });
    this.#long.addEventListener('click', () => {
      this.#open('long');
    });
    this.#short.addEventListener('click', () => {
      this.#open('short');
    });
    this.#exit.addEventListener('click', () => {
      this.#host?.send({ op: 'close', mode: this.#mode });
    });
    this.#reset.addEventListener('click', () => {
      this.#host?.send({ op: 'reset' });
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });
    window.addEventListener('resize', () => {
      if (this.isOpen) this.#draw();
    });
  }

  /** Whether the window is showing. */
  get isOpen(): boolean {
    return !this.#root.hidden;
  }

  /** Opens the window and starts watching the market. */
  open(host: TradeHost): void {
    this.#host = host;
    this.#root.hidden = false;
    this.#root.focus();
    this.#note.textContent = t('trade.note', { seconds: String(TRADING_TUNING.candleMs / 1000), max: String(TRADING_TUNING.maxPayoutMultiple) });
    this.#render();
    host.send({ op: 'watch' });
  }

  /** Closes the window and stops watching; open positions stay open until the guardian leaves the exchange. */
  close(): void {
    if (this.#root.hidden) return;
    this.#root.hidden = true;
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
    this.#scale = null;
    this.#worth.forget();
    const host = this.#host;
    this.#host = null;
    host?.send({ op: 'unwatch' });
    host?.onClose();
  }

  /** A market message: the recent days on watching, then one day at a time. */
  market(m: MarketMessage): void {
    if (m.candles.length > 1) {
      this.#candles = [...m.candles];
      this.#scale = null;
    } else {
      this.#candles = [...this.#candles, ...m.candles].slice(-TRADING_TUNING.window);
      this.#dayAt = performance.now();
    }
    this.#before = this.#scale;
    this.#day = m.day;
    if (this.isOpen) this.#render();
  }

  /** A trading answer: the account after it, and a word on what happened. */
  result(r: TradeResult): void {
    const was = r.mode === null ? null : (this.#result?.open[r.mode] ?? null);
    if (!NO_ACCOUNT.has(r.reason)) {
      this.#result = r;
      this.#host?.onAccount(r);
    }
    const toast = this.#toast(r);
    if (toast !== null) this.#host?.onToast(toast);
    const paid = r.reason === 'closed' || r.reason === 'expired';
    if (r.reason === 'opened') {
      audio.play('beep');
      this.#lineAt = performance.now();
      replay(this.#dot, 'opened');
    }
    if (paid) audio.play(r.payout === 0 ? 'thud' : r.payout > (was?.stake ?? 0) ? 'till' : 'coins');
    if (!this.isOpen) return;
    this.#render();
    if (paid && was !== null && r.mode === this.#mode) this.#pop(r.payout - was.stake);
  }

  // What a position made or lost rises off the last price.
  #pop(made: number): void {
    const chip = h('span', `trade-pop ${made >= 0 ? 'made' : 'lost'}`, `${made >= 0 ? '+' : '−'}${formatNumber(Math.abs(made))}`);
    chip.setAttribute('aria-hidden', 'true');
    chip.style.left = this.#dot.style.left;
    chip.style.top = this.#dot.style.top;
    this.#plot.append(chip);
    window.setTimeout(() => {
      chip.remove();
    }, POP_MS);
  }

  #toast(r: TradeResult): string | null {
    const unit = t(r.mode === 'esats' ? 'trade.unitEsats' : 'trade.unitPaper');
    if (r.reason === 'opened') return t('trade.opened', { unit });
    if (r.reason === 'closed' || r.reason === 'expired') return t(r.reason === 'expired' ? 'trade.expired' : 'trade.closed', { payout: formatNumber(r.payout), unit });
    if (r.reason === 'reset') return t('trade.wasReset');
    if (r.op === 'watch' && r.reason === 'ok') return null;
    const key = REFUSED[r.reason];
    if (key === 'trade.dailyLimit') return t('trade.dailyLimitLeft', { left: formatNumber(Math.max(0, TRADING_TUNING.dailyStakeLimit - (this.#result?.staked ?? 0))) });
    return key === undefined ? null : t(key);
  }

  #setMode(mode: TradeMode): void {
    if (mode !== this.#mode) this.#worth.forget();
    this.#mode = mode;
    audio.play('click');
    this.#render();
  }

  #open(dir: TradeDir): void {
    this.#host?.send({ op: 'open', mode: this.#mode, dir, stake: this.#stake[this.#mode] });
  }

  #held(): Position | null {
    return this.#result?.open[this.#mode] ?? null;
  }

  #render(): void {
    const last = this.#candles[this.#candles.length - 1];
    const prev = this.#candles[this.#candles.length - 2];
    this.#date.textContent = this.#candles.length === 0 ? t('trade.loading') : dateOf(this.#day);
    this.#price.textContent = last === undefined ? '' : usd(last[3]);
    this.#price.dataset.up = String(last !== undefined && prev !== undefined && last[3] >= prev[3]);
    this.#paperBtn.setAttribute('aria-pressed', String(this.#mode === 'paper'));
    this.#esatsBtn.setAttribute('aria-pressed', String(this.#mode === 'esats'));
    const r = this.#result;
    if (r === null) {
      this.#worth.forget();
      this.#account.textContent = '';
    } else if (this.#mode === 'paper') this.#worth.show(r.paper, (n) => t('trade.paperBalance', { n: formatNumber(n) }));
    else this.#worth.show(r.balance, (n) => t('trade.esatsBalance', { n: formatNumber(n), left: formatNumber(Math.max(0, TRADING_TUNING.dailyStakeLimit - r.staked)) }));
    const choices = this.#mode === 'paper' ? TRADING_TUNING.paperChoices : TRADING_TUNING.stakeChoices;
    this.#stakes.replaceChildren(
      h('span', 'eyebrow', t('trade.stake')),
      ...choices.map((n) => {
        const b = h('button', 'trade-stake', formatNumber(n));
        b.type = 'button';
        b.setAttribute('aria-pressed', String(this.#stake[this.#mode] === n));
        b.addEventListener('click', () => {
          this.#stake[this.#mode] = n;
          audio.play('click');
          this.#render();
        });
        return b;
      }),
    );
    const pos = this.#held();
    this.#long.hidden = pos !== null;
    this.#short.hidden = pos !== null;
    this.#stakes.hidden = pos !== null;
    this.#exit.hidden = pos === null;
    this.#reset.hidden = !(this.#mode === 'paper' && pos === null && r !== null && r.paper < TRADING_TUNING.paperStart);
    if (pos === null || last === undefined) this.#position.textContent = r === null ? t('trade.noProfileHint') : t('trade.pickHint');
    else {
      const pays = tradePayout(pos.stake, pos.dir, pos.entry, last[3]);
      const move = ((last[3] - pos.entry) / pos.entry) * 100;
      this.#position.textContent = t(pos.dir === 'long' ? 'trade.holdingLong' : 'trade.holdingShort', {
        stake: formatNumber(pos.stake),
        entry: usd(pos.entry),
        move: `${move >= 0 ? '+' : ''}${move.toFixed(1)}%`,
        pays: formatNumber(pays),
        left: String(Math.max(0, TRADING_TUNING.maxOpenCandles - (this.#day - pos.day))),
      });
    }
    this.#animate();
  }

  // Draws the chart, and goes on drawing it for as long as a new day is gliding in or a position's line is being drawn.
  #animate(): void {
    if (this.#frame !== null) return;
    const step = (): void => {
      this.#frame = null;
      const now = performance.now();
      const calm = prefersCalm();
      const day = calm ? 1 : Math.min(1, (now - this.#dayAt) / DAY_MS);
      const line = calm ? 1 : Math.min(1, (now - this.#lineAt) / LINE_MS);
      this.#draw(1 - (1 - day) ** 3, 1 - (1 - line) ** 3);
      if (this.isOpen && (day < 1 || line < 1)) this.#frame = requestAnimationFrame(step);
    };
    step();
  }

  // Candles, a few price lines with labels, the opening price of a position, and the first of each month along the foot.
  // `day` is how far the newest day has glided in and `line` how much of the position's line has been drawn, each from 0 to 1.
  #draw(day = 1, line = 1): void {
    const canvas = this.#chart;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const hgt = canvas.clientHeight;
    if (w === 0 || hgt === 0) return;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hgt * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hgt);
    const list = this.#candles;
    this.#dot.hidden = list.length === 0;
    if (list.length === 0) return;
    const pos = this.#held();
    let lo = Math.min(...list.map((c) => c[2]));
    let hi = Math.max(...list.map((c) => c[1]));
    if (pos !== null) {
      lo = Math.min(lo, pos.entry);
      hi = Math.max(hi, pos.entry);
    }
    const pad = (hi - lo) * 0.08 || hi * 0.01;
    lo -= pad;
    hi += pad;
    this.#scale = { lo, hi };
    if (this.#before !== null) {
      lo = this.#before.lo + (lo - this.#before.lo) * day;
      hi = this.#before.hi + (hi - this.#before.hi) * day;
    }
    const left = 8;
    const right = 64;
    const top = 10;
    const foot = 20;
    const plotW = w - left - right;
    const plotH = hgt - top - foot;
    const y = (p: number): number => top + ((hi - p) / (hi - lo)) * plotH;
    const step = plotW / TRADING_TUNING.window;
    const x0 = left + (TRADING_TUNING.window - list.length + 1 - day) * step;
    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const p = lo + ((hi - lo) * i) / 4;
      ctx.strokeStyle = GRID;
      ctx.beginPath();
      ctx.moveTo(left, y(p));
      ctx.lineTo(left + plotW, y(p));
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.fillText(usd(p), left + plotW + 6, y(p));
    }
    const firstDay = this.#day - list.length + 1;
    ctx.textBaseline = 'alphabetic';
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 0, plotW, hgt);
    ctx.clip();
    list.forEach(([o, top1, low1, end], i) => {
      const cx = x0 + i * step + step / 2;
      // The newest day's candle grows from its opening price as it comes in.
      const grown = i === list.length - 1 ? day : 1;
      const [high, low, c] = [o + (top1 - o) * grown, o + (low1 - o) * grown, o + (end - o) * grown];
      const color = c >= o ? UP : DOWN;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(cx, y(high));
      ctx.lineTo(cx, y(low));
      ctx.stroke();
      const bodyTop = y(Math.max(o, c));
      ctx.fillRect(cx - Math.max(1, step * 0.35), bodyTop, Math.max(2, step * 0.7), Math.max(1, y(Math.min(o, c)) - bodyTop));
      const date = marketDate(firstDay + i);
      if (date.getUTCDate() === 1) {
        ctx.fillStyle = INK;
        ctx.fillText(date.toLocaleDateString(intlTag(), { month: 'short', year: '2-digit', timeZone: 'UTC' }), cx - 12, hgt - 5);
      }
    });
    ctx.restore();
    if (pos !== null) {
      ctx.strokeStyle = GOLD;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(left + plotW, y(pos.entry));
      ctx.lineTo(left + plotW * (1 - line), y(pos.entry));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const last = list[list.length - 1];
    if (last === undefined) return;
    this.#dot.style.left = `${String(Math.min(left + plotW, x0 + (list.length - 1) * step + step / 2))}px`;
    this.#dot.style.top = `${String(y(last[0] + (last[3] - last[0]) * day))}px`;
    this.#dot.dataset['up'] = String(last[3] >= last[0]);
  }
}

let panel: TradingPanel | null = null;

/** The page's exchange window, made on first use. */
export function tradingPanel(): TradingPanel {
  panel ??= new TradingPanel();
  return panel;
}
