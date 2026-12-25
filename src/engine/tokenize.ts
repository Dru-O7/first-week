export type Tokens = { readonly ok: true; readonly commands: readonly (readonly string[])[] } | { readonly ok: false };

const DASHES = new Set(['\u2013', '\u2014']);

/** Phone keyboards turn straight quotes into curly ones. Turn them back. */
function plainQuotes(text: string): string {
  return text.replace(/[\u201c\u201d\u201e\u201f]/g, '"').replace(/[\u2018\u2019\u201a\u201b]/g, "'");
}

interface Reader {
  readonly text: string;
  at: number;
}

/** Reads one quoted section. Returns null when the closing quote is missing. */
function readQuoted(reader: Reader, quote: string): string | null {
  let out = '';
  for (reader.at += 1; reader.at < reader.text.length; reader.at += 1) {
    const char = reader.text.charAt(reader.at);
    if (char === quote) return out;
    const next = reader.text.charAt(reader.at + 1);
    if (quote === '"' && char === '\\' && (next === '"' || next === '\\')) {
      out += next;
      reader.at += 1;
    } else {
      out += char;
    }
  }
  return null;
}

const isSpace = (char: string): boolean => char === ' ' || char === '\t' || char === '\n' || char === '\u00a0';

/** Reads one word, starting at a character that isn't a space. */
function readWord(reader: Reader): string | null {
  let word = '';
  for (; reader.at < reader.text.length; reader.at += 1) {
    const char = reader.text.charAt(reader.at);
    if (isSpace(char) || reader.text.startsWith('&&', reader.at)) return word;
    if (char === '"' || char === "'") {
      const quoted = readQuoted(reader, char);
      if (quoted === null) return null;
      word += quoted;
    } else if (char === '\\' && reader.at + 1 < reader.text.length) {
      reader.at += 1;
      word += reader.text.charAt(reader.at);
    } else if (word === '' && DASHES.has(char)) {
      word += '--';
    } else {
      word += char;
    }
  }
  return word;
}

/** Splits input into commands at `&&`, and each command into words. */
export function tokenize(input: string): Tokens {
  const reader: Reader = { text: plainQuotes(input), at: 0 };
  const commands: string[][] = [[]];
  while (reader.at < reader.text.length) {
    if (isSpace(reader.text.charAt(reader.at))) {
      reader.at += 1;
    } else if (reader.text.startsWith('&&', reader.at)) {
      commands.push([]);
      reader.at += 2;
    } else {
      const word = readWord(reader);
      if (word === null) return { ok: false };
      commands.at(-1)?.push(word);
    }
  }
  return { ok: true, commands };
}

const SAFE = /^[A-Za-z0-9_./~^@{}=:*?-]+$/;

/** Writes words back as one command line that tokenizes to the same words. */
export function quoteWords(words: readonly string[]): string {
  return words
    .map((word) => (SAFE.test(word) ? word : `"${word.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`))
    .join(' ');
}
