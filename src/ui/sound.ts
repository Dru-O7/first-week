import { isLastDay, isLaunchDay } from '../game';
import type { Game } from '../game';

export type Sound = 'move' | 'oops' | 'solved' | 'cup' | 'home' | 'day' | 'launch';

/** The sound that fits what just happened, if any. */
export function soundFor(before: Game, after: Game): Sound | null {
  if (after.screen !== before.screen) {
    if (after.screen === 'solved') return 'solved';
    if (after.screen === 'sent-home') return 'home';
    if (after.screen === 'day-done') return isLaunchDay(after) || isLastDay(after) ? 'launch' : 'day';
    return null;
  }
  if (after.screen !== 'task') return null;
  if (after.patience < before.patience) return 'cup';
  if (after.beat !== before.beat) return after.shown?.kind === 'refused' ? 'oops' : 'move';
  return after.repo === before.repo ? null : 'move';
}

/** Notes as [pitch in Hz, start, length in seconds]. No sound files, so there's nothing to download. */
const NOTES: Readonly<Record<Sound, readonly (readonly [number, number, number])[]>> = {
  move: [[520, 0, 0.09]],
  oops: [[196, 0, 0.16]],
  solved: [[659, 0, 0.14], [880, 0.1, 0.26]],
  cup: [[392, 0, 0.14], [311, 0.12, 0.24]],
  home: [[392, 0, 0.2], [330, 0.18, 0.2], [262, 0.36, 0.45]],
  day: [[523, 0, 0.16], [659, 0.12, 0.16], [784, 0.24, 0.4]],
  launch: [[523, 0, 0.16], [659, 0.12, 0.16], [784, 0.24, 0.16], [1047, 0.36, 0.3], [784, 0.6, 0.14], [1047, 0.72, 0.6]],
};
const LOUD = 0.07;

let context: AudioContext | undefined;
export function play(sound: Sound): void {
  try {
    context ??= new AudioContext();
    void context.resume();
    const now = context.currentTime + 0.01;
    for (const [pitch, start, length] of NOTES[sound]) {
      const [voice, volume] = [context.createOscillator(), context.createGain()];
      voice.type = 'triangle';
      voice.frequency.value = pitch;
      volume.gain.setValueAtTime(0, now + start);
      volume.gain.linearRampToValueAtTime(LOUD, now + start + 0.012);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + start + length);
      voice.connect(volume).connect(context.destination);
      voice.start(now + start);
      voice.stop(now + start + length + 0.02);
    }
  } catch {
    // a browser without sound still plays the game
  }
}
