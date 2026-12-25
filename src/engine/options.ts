/** Which options a command knows. The value is the option's main name; `takes` lists those with a value. */
export interface OptionSpec {
  readonly names: Readonly<Record<string, string>>;
  readonly takes?: readonly string[];
}

export interface Parsed {
  readonly flags: ReadonlySet<string>;
  readonly values: ReadonlyMap<string, readonly string[]>;
  readonly args: readonly string[]; // before `--`
  readonly paths: readonly string[] | null; // after `--`, or null without one
}

export type ParseResult =
  | { readonly ok: true; readonly parsed: Parsed }
  | { readonly ok: false; readonly option: string; readonly missingValue: boolean };

class Collector {
  readonly flags = new Set<string>();
  readonly values = new Map<string, string[]>();
  readonly args: string[] = [];
  constructor(readonly spec: OptionSpec) {}

  name(option: string): string | undefined {
    return Object.hasOwn(this.spec.names, option) ? this.spec.names[option] : undefined;
  }
  takesValue(name: string): boolean {
    return this.spec.takes?.includes(name) ?? false;
  }
  setValue(name: string, value: string): void {
    this.values.set(name, [...(this.values.get(name) ?? []), value]);
  }
}

type Step = { readonly used: number } | { readonly bad: string; readonly missingValue: boolean };

function readLong(into: Collector, word: string, next: string | undefined): Step {
  const equals = word.indexOf('=');
  const option = equals < 0 ? word : word.slice(0, equals);
  const name = into.name(option);
  if (name === undefined || (equals >= 0 && !into.takesValue(name))) return { bad: option, missingValue: false };
  if (!into.takesValue(name)) {
    into.flags.add(name);
    return { used: 1 };
  }
  const value = equals < 0 ? next : word.slice(equals + 1);
  if (value === undefined) return { bad: option, missingValue: true };
  into.setValue(name, value);
  return { used: equals < 0 ? 2 : 1 };
}

/** Reads grouped short options, such as `-am "message"`. */
function readShort(into: Collector, word: string, next: string | undefined): Step {
  for (let i = 1; i < word.length; i += 1) {
    const option = `-${word.charAt(i)}`;
    const name = into.name(option);
    if (name === undefined) return { bad: option, missingValue: false };
    if (into.takesValue(name)) {
      const rest = word.slice(i + 1);
      const value = rest === '' ? next : rest;
      if (value === undefined) return { bad: option, missingValue: true };
      into.setValue(name, value);
      return { used: rest === '' ? 2 : 1 };
    }
    into.flags.add(name);
  }
  return { used: 1 };
}

export function parseOptions(words: readonly string[], spec: OptionSpec): ParseResult {
  const into = new Collector(spec);
  let paths: readonly string[] | null = null;
  for (let i = 0; i < words.length; ) {
    const word = words[i] ?? '';
    if (word === '--') {
      paths = words.slice(i + 1);
      break;
    }
    if (!word.startsWith('-') || word === '-') {
      into.args.push(word);
      i += 1;
      continue;
    }
    const step = word.startsWith('--') ? readLong(into, word, words[i + 1]) : readShort(into, word, words[i + 1]);
    if ('bad' in step) return { ok: false, option: step.bad, missingValue: step.missingValue };
    i += step.used;
  }
  return { ok: true, parsed: { flags: into.flags, values: into.values, args: into.args, paths } };
}
