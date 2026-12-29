// Lets the client's drawings run outside a browser: they need nothing Phaser's engine or the pictures do, so stand-ins answer.
import { registerHooks } from 'node:module';

const STAND_IN = `const any = new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : any),
  construct: () => ({}),
  apply: () => any,
});
export default any;`;

const module = (source: string): { url: string; shortCircuit: true } => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });

registerHooks({
  resolve: (name, context, next) => {
    if (name === 'phaser') return module(STAND_IN);
    return name.endsWith('.webp') ? module("export default '';") : next(name, context);
  },
});
