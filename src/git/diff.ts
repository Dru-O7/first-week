import { get } from './repo';
import type { Files } from './repo';

export interface DiffLine {
  readonly sign: ' ' | '+' | '-';
  readonly text: string;
}

const linesOf = (text: string): string[] => (text === '' ? [] : text.replace(/\n$/, '').split('\n'));

/** Compares two texts line by line. */
export function diffLines(before: string, after: string): readonly DiffLine[] {
  const [a, b] = [linesOf(before), linesOf(after)];
  // common[i][j]: how many lines a from i on and b from j on have in common
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  const at = (i: number, j: number): number => common[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) (common[i] ?? [])[j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  }
  const out: DiffLine[] = [];
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ sign: ' ', text: a[i] ?? '' });
      i += 1;
      j += 1;
    } else if (i < a.length && (j >= b.length || at(i + 1, j) >= at(i, j + 1))) {
      out.push({ sign: '-', text: a[i] ?? '' });
      i += 1;
    } else {
      out.push({ sign: '+', text: b[j] ?? '' });
      j += 1;
    }
  }
  return out;
}

export function count(before: Files, after: Files): { files: number; added: number; removed: number } {
  const names = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((name) => get(before, name) !== get(after, name));
  const lines = names.flatMap((name) => diffLines(get(before, name) ?? '', get(after, name) ?? ''));
  return { files: names.length, added: lines.filter(({ sign }) => sign === '+').length, removed: lines.filter(({ sign }) => sign === '-').length };
}

/** What `git diff` prints for one file. The files in the game are short, so one hunk holds all of it. */
export function showDiff(name: string, before: string, after: string | undefined): readonly string[] {
  const lines = diffLines(before, after ?? '');
  const span = (skip: '+' | '-'): string => {
    const size = lines.filter(({ sign }) => sign !== skip).length;
    return size === 1 ? '1' : `${size === 0 ? 0 : 1},${size}`;
  };
  return [
    `diff --git a/${name} b/${name}`,
    ...(after === undefined ? ['deleted file mode 100644'] : []),
    `--- a/${name}`,
    `+++ ${after === undefined ? '/dev/null' : `b/${name}`}`,
    `@@ -${span('+')} +${span('-')} @@`,
    ...lines.map(({ sign, text }) => sign + text),
  ];
}
