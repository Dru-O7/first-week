import type { Ports } from '../app/index';
import { sound } from './sound';
import { updates } from './updates';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const storage: Ports['storage'] = {
  read(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
};

const clipboard: Ports['clipboard'] = {
  async copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  },
};

/** Holds a Web Lock for as long as the page is open, so two tabs can't overwrite each other's saves. */
const lock: Ports['lock'] = {
  acquire() {
    if (!('locks' in navigator)) return Promise.resolve(true);
    return new Promise((resolve) => {
      navigator.locks
        .request('detached-head', { ifAvailable: true }, (held) => {
          resolve(held !== null);
          return held === null ? undefined : new Promise<void>(() => undefined);
        })
        .catch(() => resolve(true));
    });
  },
};

const seeds: Ports['seeds'] = {
  random() {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    return [...bytes].map((byte) => LETTERS[byte % LETTERS.length] ?? 'A').join('');
  },
  requested() {
    return new URLSearchParams(location.search).get('seed');
  },
};

const clock: Ports['clock'] = { now: () => new Date() };

export const browserPorts: Ports = { storage, clipboard, lock, seeds, sound, clock, updates };
