// Gateway Dock: pick a route from the gateway to the shop where every channel can carry the payment.
import { ROUTE_EDGES, ROUTE_SOURCE, ROUTE_TARGET, type RouteChallenge } from '@byzantine-council/shared';
import { t } from '../../i18n/index.js';
import { h } from '../dom.js';
import { svg } from '../svg.js';
import { button, type MinigameHost } from './types.js';

// Node positions in the 400 x 220 drawing: gateway, three columns of two, then the shop.
const POS: readonly (readonly [number, number])[] = [
  [36, 110], [122, 46], [122, 174], [208, 46], [208, 174], [294, 46], [294, 174], [370, 110],
];
const NODE_LETTERS = ['', 'A', 'B', 'C', 'D', 'E', 'F', ''] as const;
const PILL_HEIGHT = 26;
const NODE_RADIUS = 15;
// Invisible touch target around each column node.
const HIT_RADIUS = 22;
// Channels that cross another one: their labels sit a third of the way along so they stay apart.
const CROSSING: ReadonlySet<string> = new Set(['1-4', '2-3', '3-6', '4-5']);

function at(i: number): readonly [number, number] {
  return POS[i] ?? [0, 0];
}

function nodeLabel(i: number): string {
  if (i === ROUTE_SOURCE) return t('taskRoute.gateway');
  if (i === ROUTE_TARGET) return t('taskRoute.shop');
  return NODE_LETTERS[i] ?? '';
}

function pillWidth(i: number, label: string): number | undefined {
  if (i !== ROUTE_SOURCE && i !== ROUTE_TARGET) return undefined;
  const base = i === ROUTE_SOURCE ? 66 : 54;
  return Math.max(base, Math.min(88, Math.ceil(label.length * 7.2 + 16)));
}

function capacityText(capacity: number): string {
  return `${String(capacity)}k`;
}

// What a screen reader says for a node: its name and the channels leaving it.
export function nodeDescription(c: RouteChallenge, node: number): string {
  const name = nodeLabel(node);
  if (node === ROUTE_TARGET) return t('taskRoute.nodeEnd', { name });
  const out = ROUTE_EDGES.flatMap(([from, to], i) =>
    from === node ? [{ name: nodeLabel(to), capacity: capacityText(c.capacities[i] ?? 0) }] : [],
  );
  const channels = out
    .map((ch, idx) => t(idx === 0 ? 'taskRoute.channelFirst' : 'taskRoute.channelNext', ch))
    .join(', ');
  const lead = node === ROUTE_SOURCE ? t('taskRoute.nodeStart', { name }) : name;
  return t('taskRoute.nodeInfo', { lead, channels });
}

export function routeGame(root: HTMLElement, c: RouteChallenge, host: MinigameHost): void {
  const prompt = h('p', 'prompt', t('taskRoute.prompt', { amount: String(c.amount) }));
  const drawing = svg('svg', { viewBox: '-12 0 424 220', class: 'route-map', role: 'group', 'aria-label': t('taskRoute.mapAria'), 'data-amount': c.amount });
  const edgeLayer = svg('g');
  const nodeLayer = svg('g');
  drawing.append(edgeLayer, nodeLayer);

  const lines = ROUTE_EDGES.map(([from, to], i) => {
    const [x1, y1] = at(from);
    const [x2, y2] = at(to);
    const line = svg('line', { x1, y1, x2, y2, class: 'channel' });
    const along = CROSSING.has(`${String(from)}-${String(to)}`) ? 0.36 : 0.5;
    const lx = x1 + (x2 - x1) * along;
    const ly = y1 + (y2 - y1) * along;
    const label = svg('g', { class: 'capacity', 'data-edge': i, 'data-capacity': c.capacities[i] ?? 0, 'aria-hidden': 'true' });
    label.append(svg('rect', { x: lx - 19, y: ly - 11, width: 38, height: 22, rx: 11 }));
    const text = svg('text', { x: lx, y: ly + 4.5, 'text-anchor': 'middle' });
    text.textContent = capacityText(c.capacities[i] ?? 0);
    label.append(text);
    edgeLayer.append(line);
    return { from, to, line, label };
  });
  for (const l of lines) edgeLayer.append(l.label);

  const path: number[] = [ROUTE_SOURCE];
  const action = button(t('taskRoute.send'), 'cta');
  const status = h('p', 'tally');
  status.setAttribute('aria-live', 'polite');

  const nodes = POS.map(([x, y], i) => {
    const label = nodeLabel(i);
    const g = svg('g', { class: 'node', tabindex: 0, role: 'button', 'data-node': i, 'aria-label': nodeDescription(c, i) });
    const pill = pillWidth(i, label);
    if (pill === undefined) {
      g.append(svg('circle', { class: 'hit', cx: x, cy: y, r: HIT_RADIUS }), svg('circle', { class: 'dot', cx: x, cy: y, r: NODE_RADIUS }));
    } else {
      g.append(svg('rect', { class: 'dot', x: x - pill / 2, y: y - PILL_HEIGHT / 2, width: pill, height: PILL_HEIGHT, rx: PILL_HEIGHT / 2 }));
    }
    const text = svg('text', { x, y: y + 4.5, 'text-anchor': 'middle', 'aria-hidden': 'true' });
    text.textContent = label;
    g.append(text);
    g.addEventListener('click', () => {
      tap(i);
    });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) tap(i);
      }
    });
    nodeLayer.append(g);
    return g;
  });

  const render = (): void => {
    nodes.forEach((g, i) => {
      const on = path.includes(i);
      g.classList.toggle('on', on);
      g.setAttribute('aria-pressed', String(on));
    });
    for (const l of lines) {
      const k = path.indexOf(l.from);
      l.line.classList.toggle('on', k >= 0 && path[k + 1] === l.to);
    }
    const done = path[path.length - 1] === ROUTE_TARGET;
    action.disabled = !done;
    status.textContent = done ? t('taskRoute.complete') : t('taskRoute.path', { path: path.map((n) => nodeLabel(n)).join(' → ') });
  };

  const tap = (i: number): void => {
    const k = path.indexOf(i);
    if (k >= 0) {
      path.length = k + 1;
    } else {
      const last = path[path.length - 1] ?? ROUTE_SOURCE;
      if (!ROUTE_EDGES.some(([from, to]) => from === last && to === i)) {
        status.textContent = t('taskRoute.noChannel');
        return;
      }
      path.push(i);
    }
    render();
  };

  action.addEventListener('click', () => {
    if (path[path.length - 1] !== ROUTE_TARGET) return;
    action.disabled = true;
    host.submit({ kind: 'route', path: [...path] });
  });
  render();
  root.append(prompt, drawing, status, action);
}
