import type { Ports, SoundName } from '../app/index';

// ZzFX makes every sound from these numbers, so there are no audio files. In order: volume, randomness,
// frequency, attack, sustain, release, shape, curve, slide, delta slide, pitch jump, pitch jump time, repeat, noise.
const SOUNDS: Readonly<Record<SoundName, readonly (number | undefined)[]>> = {
  stage: [0.5, 0, 520, 0, 0.01, 0.05, 1],
  commit: [1, 0, 150, 0.004, 0.04, 0.14, 1, 1.4, -3],
  hit: [1, 0.03, 120, 0, 0.03, 0.17, 1, 1.8, -3, 0, 0, 0, 0, 1.2],
  merge: [0.7, 0, 294, 0.004, 0.03, 0.13, 1, 1.2],
  conflict: [0.6, 0, 208, 0.008, 0.12, 0.16, 2, 0.7, 0, 0, -45, 0.09],
  block: [0.6, 0.02, 310, 0, 0.02, 0.12, 2, 1.6, -1],
  hurt: [0.8, 0.02, 190, 0.008, 0.05, 0.24, 2, 1.3, -5],
  win: [0.8, 0, 523, 0.008, 0.16, 0.34, 1, 1.3, 0, 0, 262, 0.1],
  lose: [0.9, 0, 220, 0.02, 0.24, 0.5, 1, 1, -0.6, 0, -55, 0.16],
};
const FREQUENCY = 2;

let touched = false;
const touch = (): void => {
  touched = true;
};
addEventListener('keydown', touch, { once: true, capture: true });
addEventListener('pointerdown', touch, { once: true, capture: true });

// Importing ZzFX opens the audio device, and browsers only allow that after a key press or a tap.
let player: Promise<typeof import('zzfx') | null> | null = null;
const load = (): NonNullable<typeof player> => (player ??= import('zzfx').catch(() => null)); // no Web Audio: a silent game

function start(zzfx: typeof import('zzfx') | null, name: SoundName, step: number): void {
  if (!zzfx) return;
  const numbers = SOUNDS[name].map((value, i) => (i === FREQUENCY ? (value ?? 220) * 2 ** (step / 12) : value));
  const { audioContext } = zzfx.ZZFX;
  if (audioContext.state !== 'running') void audioContext.resume().catch(() => undefined);
  zzfx.zzfx(...numbers);
}

let waiting: ReturnType<typeof setTimeout>[] = [];

export const sound: Ports['sound'] = {
  play(cues) {
    waiting.forEach(clearTimeout);
    waiting = [];
    if (!touched || cues.length === 0) return;
    void load().then((zzfx) => {
      waiting.push(...cues.map(({ name, at, step }) => setTimeout(() => start(zzfx, name, step), at)));
    });
  },
};
