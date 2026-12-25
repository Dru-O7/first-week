// Splits what was typed into words. A quoted message counts as one word.

export interface Typed {
  readonly words: readonly string[];
  /** The quote that was opened and never closed, if there is one. */
  readonly open: string | null;
}

/** Phones like to turn quotes and dashes into prettier ones. */
const plain = (line: string): string => line.replace(/[\u201c\u201d\u201e]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/(^|\s)[\u2013\u2014](?=[a-z])/g, '$1--');

export function split(line: string): Typed {
  const words: string[] = [];
  let word: string | null = null;
  let quote: string | null = null;
  for (const letter of plain(line)) {
    if (quote !== null) {
      if (letter === quote) quote = null;
      else word = (word ?? '') + letter;
    } else if (letter === '"' || (letter === "'" && (word === null || word === '-m'))) {
      quote = letter;
      word ??= '';
    } else if (/\s/.test(letter)) {
      if (word !== null) words.push(word);
      word = null;
    } else {
      word = (word ?? '') + letter;
    }
  }
  if (word !== null) words.push(word);
  return { words, open: quote };
}

/** Puts words back into one line, with quotes where they were needed. */
export const joined = (words: readonly string[]): string => words.map((word, i) => (word === '' || /\s/.test(word) || words[i - 1] === '-m' ? `"${word}"` : word)).join(' ');

/** How many letters have to change to turn one word into the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next.push(Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    row = next;
  }
  return row[b.length] ?? 0;
}

/** The option that was probably meant, if one is close enough. */
export function closest(word: string, options: readonly string[]): string | undefined {
  const near = options.map((option) => ({ option, far: distance(word.toLowerCase(), option.toLowerCase()) })).sort((a, b) => a.far - b.far)[0];
  return near && near.far <= Math.max(1, Math.floor(near.option.length / 3)) ? near.option : undefined;
}
