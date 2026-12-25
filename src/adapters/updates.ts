import { registerSW } from 'virtual:pwa-register';
import type { Ports } from '../app/index';

let apply: () => void = () => undefined;

/** Keeps the whole game for offline play. A new version waits until the player asks for it. */
export const updates: Ports['updates'] = {
  watch(ready) {
    const reload = registerSW({ onNeedRefresh: ready });
    apply = () => void reload();
  },
  apply: () => apply(),
};
