import type { Path } from './types';

export interface Pathspec {
  readonly text: string;
  readonly path: string; // "" means everything
  readonly folderOnly: boolean;
  readonly glob: boolean;
}

export const isWildcard = (text: string): boolean => /[*?]/.test(text);

/** Returns null when the path climbs out of the repository. */
export function parsePathspec(text: string): Pathspec | null {
  if (text.startsWith('/')) return null;
  const parts: string[] = [];
  for (const part of text.split('/')) {
    if (part === '' || part === '.') continue;
    if (part !== '..') parts.push(part);
    else if (parts.pop() === undefined) return null;
  }
  return { text, path: parts.join('/'), folderOnly: text.endsWith('/'), glob: isWildcard(text) };
}

/** `*` matches any run of characters, slashes included, as in Git's pathspecs. */
export function globMatches(pattern: string, text: string): boolean {
  let p = 0;
  let t = 0;
  let star = -1;
  let mark = 0;
  while (t < text.length) {
    const char = pattern.charAt(p);
    if (char === '*') {
      star = p;
      mark = t;
      p += 1;
    } else if (p < pattern.length && (char === '?' || char === text.charAt(t))) {
      p += 1;
      t += 1;
    } else if (star >= 0) {
      p = star + 1;
      mark += 1;
      t = mark;
    } else {
      return false;
    }
  }
  while (pattern.charAt(p) === '*') p += 1;
  return p === pattern.length;
}

export function matches(spec: Pathspec, path: Path): boolean {
  if (spec.path === '') return true;
  if (path.startsWith(`${spec.path}/`)) return true;
  if (spec.folderOnly) return false;
  return path === spec.path || (spec.glob && globMatches(spec.path, path));
}

export type SpecMatch =
  | { readonly ok: true; readonly paths: readonly Path[] }
  | { readonly ok: false; readonly spec: string; readonly outside: boolean };

/** Every spec has to match at least one of `paths`, or the whole command is refused. With `rootOk`, `.` is fine in an empty repository. */
export function matchAll(specs: readonly string[], paths: readonly Path[], rootOk = false): SpecMatch {
  const found = new Set<Path>();
  for (const text of specs) {
    const spec = parsePathspec(text);
    if (!spec) return { ok: false, spec: text, outside: true };
    const hits = paths.filter((path) => matches(spec, path));
    if (hits.length === 0 && !(rootOk && spec.path === '')) return { ok: false, spec: text, outside: false };
    for (const hit of hits) found.add(hit);
  }
  return { ok: true, paths: [...found].sort() };
}
