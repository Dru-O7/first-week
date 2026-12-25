import { CONTENT, DUCK_RULES, whatComes } from '../content/index';
import type { DuckRule } from '../content/index';
import { preview, situationOf } from '../game/index';
import type { RunState, Situation } from '../game/index';

export interface Hint {
  readonly id: string;
  readonly coming: string; // what's about to happen
  readonly say: string; // which command helps, and why
  readonly command: string; // ready to run
  readonly urgent: boolean;
}

const lineOf = (rule: DuckRule, s: Situation): string => (typeof rule.say === 'string' ? rule.say : rule.say(s));

/** The first rule that fits. A rule whose command wouldn't work right now is skipped. */
export function hintFor(run: RunState, s: Situation = situationOf(CONTENT, run)): Hint | null {
  for (const rule of DUCK_RULES) {
    if (!rule.when(s)) continue;
    const command = rule.command(s);
    const { ok, pauses } = preview(CONTENT, run, command);
    if (ok || (pauses && rule.mayPause)) return { id: rule.id, coming: whatComes(s), say: lineOf(rule, s), command, urgent: rule.urgent ?? false };
  }
  return null;
}
