/** Edit distance where a swap of two neighbouring letters counts as one mistake. */
function distance(a: string, b: string): number {
  const rows: number[][] = [];
  const at = (i: number, j: number): number => rows[i]?.[j] ?? Infinity;
  for (let i = 0; i <= a.length; i += 1) {
    const row: number[] = [];
    rows.push(row);
    for (let j = 0; j <= b.length; j += 1) {
      if (i === 0 || j === 0) {
        row.push(i + j);
        continue;
      }
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      let best = Math.min(at(i - 1, j) + 1, (row[j - 1] ?? Infinity) + 1, at(i - 1, j - 1) + cost);
      const swapped = i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1);
      if (swapped) best = Math.min(best, at(i - 2, j - 2) + 1);
      row.push(best);
    }
  }
  return at(a.length, b.length);
}

/** The option most like what was typed, or null when nothing is close. */
export function closest(typed: string, options: readonly string[]): string | null {
  const word = typed.slice(0, 40).toLowerCase();
  let best: string | null = null;
  let score = Math.max(1, Math.floor(word.length / 3)) + 1;
  for (const option of options) {
    const next = distance(word, option.toLowerCase());
    if (next < score) {
      score = next;
      best = option;
    }
  }
  return best;
}
