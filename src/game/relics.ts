import { NO_MEMORY } from '../engine/index';
import type { RepoOptions } from '../engine/index';
import { FILES_PER_TURN, MAX_CHANGED } from './modes';
import type { Content, FightRules, Powers, RelicDef, RelicId, RunCore } from './types';

export function relicDef(content: Content, id: RelicId): RelicDef {
  const def = content.relics[id];
  if (!def) throw new Error(`No relic ${id}`);
  return def;
}

const powersOf = (content: Content, relics: readonly RelicId[]): readonly Powers[] => relics.map((id) => relicDef(content, id).powers);

const add = (powers: readonly Powers[], name: 'files' | 'space' | 'ci'): number => powers.reduce((all, power) => all + (power[name] ?? 0), 0);

export function rulesFor(content: Content, relics: readonly RelicId[], focus: number): FightRules {
  const powers = powersOf(content, relics);
  return {
    focus,
    files: FILES_PER_TURN + add(powers, 'files'),
    space: MAX_CHANGED + add(powers, 'space'),
    ci: add(powers, 'ci'),
    hook: powers.some((power) => power.hook),
    signed: powers.some((power) => power.signed),
    foresight: powers.some((power) => power.foresight),
  };
}

/** Some relics are plain Git settings, so the engine handles those. */
export function settingsFor(content: Content, relics: readonly RelicId[], solved: RunCore['solved']): RepoOptions {
  const powers = powersOf(content, relics);
  const known = new Map(solved.map(([key, line], i) => [key, { id: `s${i}`, line }]));
  return {
    ignore: powers.flatMap((power) => power.ignore ?? []),
    autostash: powers.some((power) => power.autostash),
    rerere: powers.some((power) => power.rerere) ? { ...NO_MEMORY, known } : null,
  };
}

export const hasCharm = (content: Content, relics: readonly RelicId[]): boolean => powersOf(content, relics).some((power) => power.charm);
