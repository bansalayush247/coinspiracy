// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK } from '@byzantine-council/shared/economy';
import { newProgress, toProgressView } from '@byzantine-council/shared/progression';
import page from '../index.html?raw';
import type { Credential, PlatformNetwork } from '../src/platform/types.js';
import { ProfileApi, type ProfileSummary, type SaveCodeMade, type SaveCodeUsed } from '../src/profile/api.js';
import { SaveCodePanel, hasProgress, type SaveCodeApi } from '../src/profile/saveCodePanel.js';
import { setLocale } from '../src/i18n/index.js';
import { en } from '../src/i18n/en.js';

const T0 = Date.UTC(2026, 10, 23, 12);
const CODE = 'K7QX-9MPR-W4TZ-2HNB-CDEF';

function loadPage(): void {
  const doc = new DOMParser().parseFromString(page, 'text/html');
  for (const script of doc.querySelectorAll('script')) script.remove();
  document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
}

function fresh(): ProfileSummary {
  return { balance: 500, notes: [500], look: DEFAULT_LOOK, owned: [], progress: toProgressView(newProgress(T0), T0), savings: { cold: 0, held: 0, cap: 5_000, hardware: false } };
}

function played(): ProfileSummary {
  const p = fresh();
  return { ...p, owned: ['hat:straw'], progress: { ...p.progress, xp: 120 } };
}

function fakeApi(status: number | null, made: SaveCodeMade, used: SaveCodeUsed, linked = false, leaves = true) {
  const calls = { status: 0, make: 0, use: [] as string[], leave: 0 };
  const api: SaveCodeApi = {
    saveCodeStatus: () => {
      calls.status += 1;
      return Promise.resolve(linked ? { createdAt: status, linked: true } : { createdAt: status });
    },
    leaveLinkedProfile: () => {
      calls.leave += 1;
      return Promise.resolve(leaves);
    },
    makeSaveCode: () => {
      calls.make += 1;
      return Promise.resolve(made);
    },
    useSaveCode: (code) => {
      calls.use.push(code);
      return Promise.resolve(used);
    },
  };
  return { api, calls };
}

function root(): HTMLElement {
  const node = document.getElementById('savecode');
  if (node === null) throw new Error('no dialog');
  return node;
}

function click(label: string): void {
  const b = [...root().querySelectorAll('button')].find((x) => x.textContent === label);
  if (b === undefined) throw new Error(`no button ${label}`);
  b.click();
}

function typeCode(text: string): void {
  const input = document.getElementById('savecode-input');
  if (!(input instanceof HTMLInputElement)) throw new Error('no input');
  input.value = text;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const SWITCHED: SaveCodeUsed = { kind: 'switched', profile: fresh() };

beforeEach(() => {
  loadPage();
  setLocale('en');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('progress worth warning about', () => {
  it('is none on a brand new profile and any earned or chosen thing after', () => {
    expect(hasProgress(fresh())).toBe(false);
    expect(hasProgress(played())).toBe(true);
    expect(hasProgress({ ...fresh(), savings: { cold: 10, held: 0, cap: 5_000, hardware: true } })).toBe(true);
    expect(hasProgress({ ...fresh(), progress: { ...fresh().progress, stories: ['dump'] } })).toBe(true);
  });
});

describe('save code window', () => {
  it('makes a code, shows it once with the warnings, then only when it was made', async () => {
    const { api, calls } = fakeApi(null, { kind: 'made', issued: { code: CODE, createdAt: T0 } }, SWITCHED);
    const copied: string[] = [];
    const panel = new SaveCodePanel(api, { canSwitch: true, reload: () => undefined, copy: (text) => {
        copied.push(text);
        return Promise.resolve();
      },
    });
    panel.open();
    await settle();
    expect(root().textContent).toContain(en['saveCode.none']);
    click(en['saveCode.make']);
    await settle();
    expect(calls.make).toBe(1);
    expect(root().querySelector('.savecode-code')?.textContent).toBe(CODE);
    expect(document.getElementById('savecode-use')?.hidden).toBe(true);
    for (const key of ['saveCode.warnAnyone', 'saveCode.warnSafe', 'saveCode.warnNobody'] as const) expect(root().textContent).toContain(en[key]);
    click(en['saveCode.copy']);
    await settle();
    expect(copied).toEqual([CODE]);
    expect(root().textContent).toContain(en['saveCode.copied']);
    click(en['saveCode.writtenDown']);
    expect(root().textContent).not.toContain(CODE);
    expect(document.getElementById('savecode-use')?.hidden).toBe(false);
    expect(root().textContent).toContain('2026');
  });

  it('forgets a shown code when closed', async () => {
    const { api } = fakeApi(null, { kind: 'made', issued: { code: CODE, createdAt: T0 } }, SWITCHED);
    const panel = new SaveCodePanel(api, { canSwitch: true, reload: () => undefined });
    panel.open();
    await settle();
    click(en['saveCode.make']);
    await settle();
    panel.close();
    expect(root().hidden).toBe(true);
    expect(root().textContent).not.toContain(CODE);
  });

  it('asks before replacing a code, and keeps it on no', async () => {
    const { api, calls } = fakeApi(T0, { kind: 'made', issued: { code: CODE, createdAt: T0 + 1 } }, SWITCHED);
    const panel = new SaveCodePanel(api, { canSwitch: true, reload: () => undefined });
    panel.open();
    await settle();
    click(en['saveCode.makeNew']);
    expect(root().textContent).toContain(en['saveCode.confirmNewAll']);
    expect(en['saveCode.confirmNewAll']).toContain('signed out');
    click(en['saveCode.keepOld']);
    await settle();
    expect(calls.make).toBe(0);
    click(en['saveCode.makeNew']);
    click(en['saveCode.makeNew']);
    await settle();
    expect(calls.make).toBe(1);
    expect(root().querySelector('.savecode-code')?.textContent).toBe(CODE);
  });

  it('says when too many codes were made', async () => {
    const { api } = fakeApi(null, { kind: 'limited' }, SWITCHED);
    const panel = new SaveCodePanel(api, { canSwitch: true, reload: () => undefined });
    panel.open();
    await settle();
    click(en['saveCode.make']);
    await settle();
    expect(root().textContent).toContain(en['saveCode.limitedMake']);
    expect(root().textContent).toContain(en['saveCode.make']);
  });

  it('switches straight away from a new profile, sending the code without separators', async () => {
    vi.useFakeTimers();
    const { api, calls } = fakeApi(null, { kind: 'failed' }, SWITCHED);
    const reload = vi.fn();
    const panel = new SaveCodePanel(api, { canSwitch: true, reload, reloadDelayMs: 50 });
    panel.setProfile(fresh());
    panel.open();
    typeCode(' k7qx 9mpr-w4tz 2hnb cdef ');
    click(en['saveCode.use']);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.use).toEqual(['K7QX9MPRW4TZ2HNBCDEF']);
    expect(root().textContent).toContain(en['saveCode.welcome']);
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('warns before leaving a profile with progress behind', async () => {
    const { api, calls } = fakeApi(null, { kind: 'failed' }, { kind: 'unknown' });
    const panel = new SaveCodePanel(api, { canSwitch: true, reload: () => undefined });
    panel.setProfile(played());
    panel.open();
    typeCode(CODE);
    click(en['saveCode.use']);
    expect(calls.use).toEqual([]);
    expect(root().textContent).toContain('will be left behind');
    click(en['saveCode.cancel']);
    expect(calls.use).toEqual([]);
    click(en['saveCode.use']);
    click(en['saveCode.switch']);
    await settle();
    expect(calls.use).toHaveLength(1);
    expect(root().textContent).toContain(en['saveCode.unknown']);
  });

  it('catches a mistyped code before sending it', async () => {
    const { api, calls } = fakeApi(null, { kind: 'failed' }, SWITCHED);
    const panel = new SaveCodePanel(api, { canSwitch: true, reload: () => undefined });
    panel.open();
    typeCode('K7QX-9MPR-W4TZ-2HNB-CDE0');
    click(en['saveCode.use']);
    await settle();
    expect(calls.use).toEqual([]);
    expect(root().textContent).toContain(en['saveCode.badFormat']);
  });

  it('offers only making a code where the host cannot keep a switch', async () => {
    const { api } = fakeApi(null, { kind: 'failed' }, SWITCHED);
    const panel = new SaveCodePanel(api, { canSwitch: false, reload: () => undefined });
    panel.open(true);
    await settle();
    expect(document.getElementById('savecode-use')?.hidden).toBe(true);
    expect(document.getElementById('savecode-mine')?.hidden).toBe(false);
    expect(root().textContent).toContain(en['saveCode.make']);
  });

  it('tells a signed-out browser why and leads with using its code', async () => {
    const { api, calls } = fakeApi(null, { kind: 'failed' }, SWITCHED);
    const panel = new SaveCodePanel(api, { canSwitch: true, reload: () => undefined });
    panel.setProfile(fresh());
    panel.open(true);
    await settle();
    const notice = document.getElementById('savecode-notice');
    expect(notice?.hidden).toBe(false);
    expect(notice?.textContent).toBe(en['saveCode.signedOut']);
    expect(document.getElementById('savecode-mine')?.hidden).toBe(true);
    expect(document.activeElement?.id).toBe('savecode-input');
    typeCode(CODE);
    click(en['saveCode.use']);
    await settle();
    expect(calls.use).toEqual(['K7QX9MPRW4TZ2HNBCDEF']);
    panel.close();
    panel.open();
    await settle();
    expect(document.getElementById('savecode-notice')?.hidden).toBe(true);
    expect(document.getElementById('savecode-mine')?.hidden).toBe(false);
  });
});

describe('save code window in Discord', () => {
  it('says the code\'s profile opens on every launch before leaving a profile with progress', async () => {
    const { api, calls } = fakeApi(null, { kind: 'failed' }, SWITCHED);
    const panel = new SaveCodePanel(api, { canSwitch: true, discord: true, reload: () => undefined });
    panel.setProfile(played());
    panel.open();
    typeCode(CODE);
    click(en['saveCode.use']);
    expect(calls.use).toEqual([]);
    expect(root().textContent).toContain('the game in Discord opens the code’s profile');
    click(en['saveCode.switch']);
    await settle();
    expect(calls.use).toHaveLength(1);
  });

  it('offers the way back to the player\'s own Discord profile while a code\'s profile is open', async () => {
    vi.useFakeTimers();
    const { api, calls } = fakeApi(T0, { kind: 'failed' }, SWITCHED, true);
    const reload = vi.fn();
    const panel = new SaveCodePanel(api, { canSwitch: true, discord: true, reload, reloadDelayMs: 50 });
    panel.open();
    await vi.advanceTimersByTimeAsync(0);
    expect(root().textContent).toContain(en['saveCode.linked']);
    click(en['saveCode.unlink']);
    expect(root().textContent).toContain(en['saveCode.confirmUnlink']);
    click(en['saveCode.cancel']);
    expect(calls.leave).toBe(0);
    click(en['saveCode.unlink']);
    click(en['saveCode.unlink']);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.leave).toBe(1);
    expect(root().textContent).toContain(en['saveCode.unlinked']);
    await vi.advanceTimersByTimeAsync(60);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('keeps the player where they are when going back fails, and hides the way back when not linked', async () => {
    const failing = fakeApi(T0, { kind: 'failed' }, SWITCHED, true, false);
    const panel = new SaveCodePanel(failing.api, { canSwitch: true, discord: true, reload: () => undefined });
    panel.open();
    await settle();
    click(en['saveCode.unlink']);
    click(en['saveCode.unlink']);
    await settle();
    expect(root().textContent).toContain(en['common.failedRetry']);
    expect(root().textContent).toContain(en['saveCode.confirmUnlink']);
    panel.close();
    const own = new SaveCodePanel(fakeApi(T0, { kind: 'failed' }, SWITCHED).api, { canSwitch: true, discord: true, reload: () => undefined });
    own.open();
    await settle();
    expect(root().textContent).not.toContain(en['saveCode.unlink']);
  });

  it('explains a sign-out from a code\'s profile in Discord words', async () => {
    const { api } = fakeApi(null, { kind: 'failed' }, SWITCHED);
    const panel = new SaveCodePanel(api, { canSwitch: true, discord: true, reload: () => undefined });
    panel.open(true);
    await settle();
    expect(document.getElementById('savecode-notice')?.textContent).toBe(en['saveCode.signedOutDiscord']);
  });
});

describe('save code calls', () => {
  it('post JSON with cookies and read each answer', async () => {
    const seen: RequestInit[] = [];
    const replies = [new Response(JSON.stringify({ code: CODE, createdAt: T0 }), { status: 200 }), new Response(JSON.stringify({ error: 'unknown_code' }), { status: 404 }), new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429 }), new Response(JSON.stringify({ createdAt: T0 }), { status: 200 })];
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      seen.push(init);
      return Promise.resolve(replies.shift() ?? new Response('{}', { status: 500 }));
    });
    const api = new ProfileApi('/colyseus');
    expect(await api.makeSaveCode()).toEqual({ kind: 'made', issued: { code: CODE, createdAt: T0 } });
    expect(await api.useSaveCode('K7QX9MPRW4TZ2HNBCDEF')).toEqual({ kind: 'unknown' });
    expect(await api.useSaveCode('K7QX9MPRW4TZ2HNBCDEF')).toEqual({ kind: 'limited' });
    expect(await api.saveCodeStatus()).toEqual({ createdAt: T0 });
    expect(seen[0]?.credentials).toBe('include');
    expect(seen[0]?.method).toBe('POST');
    expect((seen[0]?.headers as Record<string, string>)['content-type']).toBe('application/json');
    expect(JSON.parse(seen[1]?.body as string)).toEqual({ code: 'K7QX9MPRW4TZ2HNBCDEF' });
  });

  it('start a fresh guest after a sign-out and say so, without calling the sign-out hook', async () => {
    const guest = { balance: 500, notes: [500], look: DEFAULT_LOOK, owned: [], progress: toProgressView(newProgress(T0), T0), savings: { cold: 0, held: 0, cap: 5_000, hardware: false } };
    const replies = [new Response(JSON.stringify({ error: 'signed_out' }), { status: 401 }), new Response(JSON.stringify(guest), { status: 200 }), new Response(JSON.stringify(guest), { status: 200 })];
    vi.stubGlobal('fetch', () => Promise.resolve(replies.shift() ?? new Response('{}', { status: 500 })));
    const api = new ProfileApi('/colyseus');
    const hook = vi.fn();
    api.onSignedOut = hook;
    expect(await api.start()).toEqual({ profile: guest, signedOut: true });
    expect(await api.start()).toEqual({ profile: guest, signedOut: false });
    expect(hook).not.toHaveBeenCalled();
  });

  it('call the sign-out hook when any other call is told the session was signed out', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify({ error: 'signed_out' }), { status: 401 })));
    const api = new ProfileApi('/colyseus');
    const hook = vi.fn();
    api.onSignedOut = hook;
    expect(await api.profile()).toBeNull();
    expect(await api.saveCodeStatus()).toBeNull();
    expect(hook).toHaveBeenCalledTimes(2);
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify({ error: 'no_session' }), { status: 401 })));
    await api.profile();
    expect(hook).toHaveBeenCalledTimes(2);
  });

  it('pass a fresh token on to the host, sign in again when the token is signed out, and leave a linked profile', async () => {
    const guest = { balance: 500, notes: [500], look: DEFAULT_LOOK, owned: [], progress: toProgressView(newProgress(T0), T0), savings: { cold: 0, held: 0, cap: 5_000, hardware: false } };
    const fresh = `${'A'.repeat(22)}.1700000000.1.${'B'.repeat(22)}.${'c'.repeat(43)}`;
    const replies = [
      new Response(JSON.stringify({ code: CODE, createdAt: T0, token: fresh }), { status: 200 }),
      new Response(JSON.stringify({ error: 'signed_out' }), { status: 401 }),
      new Response(JSON.stringify(guest), { status: 200 }),
      new Response(null, { status: 204 }),
    ];
    const seen: string[] = [];
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      seen.push(`${url} ${(init.headers as Record<string, string>)['authorization'] ?? ''}`);
      return Promise.resolve(replies.shift() ?? new Response('{}', { status: 500 }));
    });
    let credential: Promise<Credential> = Promise.resolve({ kind: 'bearer', token: 'launch' });
    const network: PlatformNetwork = {
      get credential() {
        return credential;
      },
      renew: (token) => {
        credential = Promise.resolve({ kind: 'bearer', token });
      },
      refresh: () => {
        credential = Promise.resolve({ kind: 'bearer', token: 'again', signedOut: true });
        return credential;
      },
    };
    const api = new ProfileApi('/x', network);
    expect((await api.makeSaveCode()).kind).toBe('made');
    expect(await network.credential).toEqual({ kind: 'bearer', token: fresh });
    expect(await api.start()).toEqual({ profile: guest, signedOut: true });
    expect(await api.leaveLinkedProfile()).toBe(true);
    expect(seen).toEqual([`/x/api/save-code Bearer launch`, `/x/api/session Bearer ${fresh}`, '/x/api/session Bearer again', '/x/api/save-code/unlink Bearer again']);
  });

  it('report a dropped Discord link from the launch sign-in once', async () => {
    const guest = { balance: 500, notes: [500], look: DEFAULT_LOOK, owned: [], progress: toProgressView(newProgress(T0), T0), savings: { cold: 0, held: 0, cap: 5_000, hardware: false } };
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify(guest), { status: 200 })));
    const api = new ProfileApi('/x', { credential: Promise.resolve({ kind: 'bearer', token: 't', signedOut: true }) });
    expect(await api.start()).toEqual({ profile: guest, signedOut: true });
    expect(await api.start()).toEqual({ profile: guest, signedOut: false });
  });

  it('fail safely when offline', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const api = new ProfileApi('');
    expect(await api.makeSaveCode()).toEqual({ kind: 'failed' });
    expect(await api.useSaveCode('x')).toEqual({ kind: 'failed' });
    expect(await api.saveCodeStatus()).toBeNull();
    expect(await api.leaveLinkedProfile()).toBe(false);
    expect(await api.start()).toEqual({ profile: null, signedOut: false });
  });
});
