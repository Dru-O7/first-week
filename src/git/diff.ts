import { get } from './repo';
import type { Files, Repo } from './repo';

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
export function showDiff(name: string, before: string | undefined, after: string | undefined): readonly string[] {
  const lines = diffLines(before ?? '', after ?? '');
  const span = (skip: '+' | '-'): string => {
    const size = lines.filter(({ sign }) => sign !== skip).length;
    return size === 1 ? '1' : `${size === 0 ? 0 : 1},${size}`;
  };
  return [
    `diff --git a/${name} b/${name}`,
    ...(before === undefined ? ['new file mode 100644'] : after === undefined ? ['deleted file mode 100644'] : []),
    `--- ${before === undefined ? '/dev/null' : `a/${name}`}`,
    `+++ ${after === undefined ? '/dev/null' : `b/${name}`}`,
    `@@ -${span('+')} +${span('-')} @@`,
    ...lines.map(({ sign, text }) => sign + text),
  ];
}

/** What `git diff` prints while a clash in a file isn't settled: one column of signs for each side. */
export function showClash(name: string, repo: Repo): readonly string[] {
  const sides = repo.merging?.files[name];
  const now = get(repo.folder, name) ?? '';
  const head = [`diff --cc ${name}`, `--- a/${name}`, `+++ b/${name}`];
  if (!sides) return [];
  const [ours, theirs] = [linesOf(sides.ours), linesOf(sides.theirs)];
  if (now === sides.ours || now === sides.theirs) return head;
  let side: 'both' | 'ours' | 'theirs' = 'both';
  const body = linesOf(now).map((line) => {
    if (line.startsWith('<<<<<<<')) side = 'ours';
    else if (line === '=======') side = 'theirs';
    else if (line.startsWith('>>>>>>>')) side = 'both';
    else return `${{ both: '  ', ours: ' +', theirs: '+ ' }[side]}${line}`;
    return `++${line}`;
  });
  const span = (lines: readonly string[]): string => `${lines.length === 0 ? 0 : 1},${lines.length}`;
  return [...head, `@@@ -${span(ours)} -${span(theirs)} +${span(linesOf(now))} @@@`, ...body];
}
