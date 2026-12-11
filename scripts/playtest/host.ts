// Hosts a playtest from this laptop for friends on the same Wi-Fi: a production client build tagged for the session,
// the game server with feedback on, and one address that serves the game and proxies the server.
// Run: npm run playtest -- --build pt1   (then share the printed address). Never for production.
import { randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { createGameServer } from '../../apps/server/src/app.js';
import { normalizeIp } from '../../apps/server/src/clientIp.js';
import { fileFeedbackSink } from '../../apps/server/src/feedback.js';
import { MemoryProfileStore } from '../../apps/server/src/profile/store.js';

if (process.env['NODE_ENV'] === 'production') {
  console.error('the playtest host is for a local network and refuses to run in production');
  process.exit(1);
}

const repo = fileURLToPath(new URL('../../', import.meta.url));
const clientRoot = path.join(repo, 'apps/client');
const OUT_DIR = 'dist-playtest';
const SERVER_PATH = '/colyseus';
const LOOPBACK = '127.0.0.1';

/** The value after `--name` or in `--name=value`, if given. */
function arg(name: string): string | undefined {
  const argv = process.argv.slice(2);
  const inline = argv.find((a) => a.startsWith(`--${name}=`));
  if (inline !== undefined) return inline.slice(name.length + 3);
  const at = argv.indexOf(`--${name}`);
  return at === -1 ? undefined : argv[at + 1];
}

/** A port from the environment, or the fallback. */
function port(name: string, fallback: number): number {
  const raw = process.env[name];
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < 1024 || value > 65_535) throw new Error(`${name} must be a port from 1024 to 65535`);
  return value;
}

/** True for 10/8, 172.16/12 and 192.168/16: addresses only the local network can reach. */
function isPrivateV4(ip: string): boolean {
  const [a = 0, b = 0] = ip.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** This machine's Wi-Fi or Ethernet address, preferring the usual interface names. */
function lanAddress(): string {
  const override = process.env['PLAYTEST_HOST']?.trim();
  if (override !== undefined && override !== '') return override;
  const found: { name: string; ip: string }[] = [];
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    for (const a of addrs ?? []) if (a.family === 'IPv4' && !a.internal && isPrivateV4(a.address)) found.push({ name, ip: a.address });
  }
  const preferred = found.find((f) => /^(en|eth|wlan|wl)/.test(f.name)) ?? found[0];
  if (preferred === undefined) throw new Error('no local network address found: join a Wi-Fi network or set PLAYTEST_HOST');
  return preferred.ip;
}

const tag = arg('build') ?? `pt-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}`;
if (!/^[A-Za-z0-9._-]{1,40}$/.test(tag)) throw new Error('--build may use letters, digits, ".", "_" and "-" (at most 40)');
const webPort = port('PLAYTEST_PORT', 5190);
const gamePort = port('PLAYTEST_GAME_PORT', 2570);
const lan = lanAddress();
const feedbackDir = path.resolve(process.env['FEEDBACK_DIR'] ?? path.join(repo, '.scratch/playtest/feedback'));
const origins = new Set([lan, LOOPBACK, 'localhost'].map((h) => `http://${h}:${String(webPort)}`));

const game = createGameServer({
  allowedOrigins: origins,
  // Only the proxy below, on this machine, may say who a player is.
  ipPolicy: { trustedProxies: new Set([LOOPBACK]) },
  profiles: { store: new MemoryProfileStore(), keys: { current: randomBytes(32), previous: null, secure: false } },
  bots: {},
  feedback: { sink: fileFeedbackSink(feedbackDir) },
  gracefullyShutdown: true,
});
// Loopback only: friends reach it through the proxy, never directly.
await game.listen(gamePort, LOOPBACK);

process.env['VITE_SERVER_URL'] = SERVER_PATH;
process.env['VITE_BUILD'] = tag;
console.log(`building the client as "${tag}"…`);
await build({ root: clientRoot, logLevel: 'warn', build: { outDir: OUT_DIR, emptyOutDir: true } });

/** Tells the game server which player sent a request: their own address, overwriting anything they sent. */
function stampPlayer(proxyReq: { setHeader(name: string, value: string): unknown; removeHeader(name: string): unknown }, req: IncomingMessage): void {
  proxyReq.setHeader('X-Real-IP', normalizeIp(req.socket.remoteAddress));
  for (const name of ['X-Forwarded-For', 'X-Client-IP', 'Forwarded']) proxyReq.removeHeader(name);
}

const web = await preview({
  root: clientRoot,
  logLevel: 'warn',
  build: { outDir: OUT_DIR },
  preview: {
    host: '0.0.0.0',
    port: webPort,
    strictPort: true,
    proxy: {
      [SERVER_PATH]: {
        target: `http://${LOOPBACK}:${String(gamePort)}`,
        ws: true,
        rewrite: (p: string) => p.slice(SERVER_PATH.length) || '/',
        configure(proxy) {
          proxy.on('proxyReq', (proxyReq, req) => {
            stampPlayer(proxyReq, req);
          });
          proxy.on('proxyReqWs', (proxyReq, req) => {
            stampPlayer(proxyReq, req);
          });
        },
      },
    },
  },
});

const share = `http://${lan}:${String(webPort)}`;
console.log(`
Playtest "${tag}" is running.
  Friends on this Wi-Fi open:  ${share}
  You can open:                http://${LOOPBACK}:${String(webPort)}
  Feedback lands in:           ${feedbackDir}
Progress is kept in memory: stopping this ends every guest's session. Press Ctrl+C to stop.
If friends cannot connect, allow incoming connections for node in macOS System Settings → Network → Firewall.`);

process.once('SIGINT', () => {
  void web.close();
});
