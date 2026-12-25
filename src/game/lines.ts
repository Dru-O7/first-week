import type { FileVersion, Path } from '../engine/index';

export type EffectName = 'burn' | 'block' | 'chill' | 'hurt';
export interface Effect {
  readonly name: EffectName;
  readonly amount: number;
}

const PART = /^(burn|block|chill|hurt) (\d{1,3})$/;

/** Reads "burn 3, block 2". Anything else, such as conflict markers, does nothing. */
export function readEffects(line: string): readonly Effect[] {
  return line.split(', ').flatMap((part) => {
    const found = PART.exec(part);
    return found ? [{ name: found[1] as EffectName, amount: Number(found[2]) }] : [];
  });
}

export function effect(line: string, name: EffectName): number {
  return readEffects(line).reduce((sum, e) => sum + (e.name === name ? e.amount : 0), 0);
}

/** The base line with every number moved up or down. */
export function shiftLine(line: string, by: number): string {
  return readEffects(line)
    .map(({ name, amount }) => `${name} ${Math.max(1, amount + by)}`)
    .join(', ');
}

/** The first number, raised. A camp does this to one file. */
export function raiseLine(line: string, by: number): string {
  return readEffects(line)
    .map(({ name, amount }, i) => `${name} ${i === 0 ? amount + by : amount}`)
    .join(', ');
}

/** The top folder, or the file's own name when it sits in the root. */
export function folderOf(path: Path): string {
  return path.split('/')[0] ?? path;
}

export type FileEntry = readonly [Path, FileVersion];

/** Adds up one effect over some files, with the same-folder bonus. */
export function total(files: readonly FileEntry[], name: EffectName): number {
  const sum = files.reduce((all, [, file]) => all + effect(file.line, name), 0);
  const oneFolder = files.length > 1 && new Set(files.map(([path]) => folderOf(path))).size === 1;
  return oneFolder ? Math.ceil(sum * 1.5) : sum;
}
