import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { commitById, conflictsOf, createRepo, editFiles, executeWords, headId } from '../../src/engine/index';
import type { CommitId, ExecResult, FileVersion, Repo } from '../../src/engine/index';

/** `#3` in a command stands for the fourth commit HEAD has been on, so ids can differ between the two. */
export type Step =
  | { readonly kind: 'edit'; readonly path: string }
  | { readonly kind: 'delete'; readonly path: string }
  | { readonly kind: 'ignore' } // anywhere in a script: *.bug is ignored from the start
  | { readonly kind: 'git'; readonly words: readonly string[] };
export type Script = readonly Step[];

export const START = ['fire/a', 'fire/b', 'guard/c'];

const sha1 = (data: string | Buffer): string => createHash('sha1').update(data).digest('hex');
const textOf = (file: FileVersion): string => `${file.id}\n`;
const blobId = (text: string): string => sha1(`blob ${Buffer.byteLength(text)}\0${text}`);

/** The id real Git gives a tree with these files, so trees compare without asking Git. */
function treeId(files: ReadonlyMap<string, string>): string {
  const folders = new Map<string, Map<string, string>>();
  const entries: { name: string; mode: string; id: string }[] = [];
  for (const [path, id] of files) {
    const cut = path.indexOf('/');
    if (cut < 0) entries.push({ name: path, mode: '100644', id });
    else {
      const folder = path.slice(0, cut);
      folders.set(folder, (folders.get(folder) ?? new Map<string, string>()).set(path.slice(cut + 1), id));
    }
  }
  for (const [name, inside] of folders) entries.push({ name, mode: '40000', id: treeId(inside) });
  const key = (e: { name: string; mode: string }): string => (e.mode === '40000' ? `${e.name}/` : e.name);
  entries.sort((a, b) => (key(a) < key(b) ? -1 : 1));
  const body = Buffer.concat(entries.map((e) => Buffer.concat([Buffer.from(`${e.mode} ${e.name}\0`), Buffer.from(e.id, 'hex')])));
  return sha1(Buffer.concat([Buffer.from(`tree ${body.length}\0`), body]));
}

interface Snapshot {
  readonly head: string;
  readonly branches: Record<string, string>;
  readonly reflog: readonly string[];
  readonly index: Record<string, string>;
  readonly conflicts: Record<string, readonly [string | null, string | null]>;
  readonly workingTree: Record<string, string>;
  readonly paused: string | null;
}

const sorted = <T>(entries: Iterable<readonly [string, T]>): Record<string, T> =>
  Object.fromEntries([...entries].sort(([a], [b]) => (a < b ? -1 : 1)));

/** A commit's identity without its id: its files, its title and its parents. */
const canon = (tree: string, title: string, parents: readonly string[]): string => sha1([tree, title.replace(/'[0-9a-f]{7,40}'/, "'(id)'"), ...parents].join('\n')).slice(0, 10);

class Engine {
  readonly #canon = new Map<CommitId, string>();
  constructor(public repo: Repo) {}

  canonOf(id: CommitId): string {
    const known = this.#canon.get(id);
    if (known !== undefined) return known;
    const commit = commitById(this.repo, id);
    const tree = treeId(new Map([...commit.tree].map(([path, file]) => [path, blobId(textOf(file))])));
    const made = canon(tree, commit.message.split('\n')[0] ?? '', commit.parents.map((p) => this.canonOf(p)));
    this.#canon.set(id, made);
    return made;
  }

  snapshot(): Snapshot {
    const { repo } = this;
    const idOf = (file: FileVersion | null): string | null => (file ? blobId(textOf(file)) : null);
    const paused = repo.inProgress;
    return {
      head: repo.head.kind === 'branch' ? repo.head.name : `detached ${this.canonOf(repo.head.commit)}`,
      branches: sorted([...repo.branches].map(([name, id]) => [name, this.canonOf(id)])),
      reflog: repo.reflog.map(({ commit }) => this.canonOf(commit)),
      index: sorted([...repo.index].map(([path, file]) => [path, blobId(textOf(file))])),
      conflicts: sorted([...conflictsOf(repo)].map(([path, c]) => [path, [idOf(c.ours), idOf(c.theirs)] as const])),
      workingTree: sorted([...repo.workingTree].map(([path, file]) => [path, file.id])),
      paused: paused ? paused.kind : null,
    };
  }
}

interface IndexEntry {
  readonly path: string;
  readonly id: string;
  readonly stage: number;
}

/** Reads `.git/index` (version 2), so comparing doesn't need another Git process. */
function readIndex(data: Buffer): readonly IndexEntry[] {
  if (data.toString('latin1', 0, 4) !== 'DIRC' || data.readUInt32BE(4) !== 2) throw new Error('Unexpected index format');
  const entries: IndexEntry[] = [];
  let at = 12;
  for (let i = data.readUInt32BE(8); i > 0; i -= 1) {
    const flags = data.readUInt16BE(at + 60);
    const end = data.indexOf(0, at + 62);
    entries.push({ path: data.toString('utf8', at + 62, end), id: data.toString('hex', at + 40, at + 60), stage: (flags >> 12) & 3 });
    at += Math.ceil((end - at + 1) / 8) * 8;
  }
  return entries;
}

class RealGit {
  readonly #canon = new Map<string, string>();
  #clock = 1_700_000_000;
  constructor(readonly dir: string) {}

  run(args: readonly string[]): Promise<{ ok: boolean; out: string; err: string }> {
    this.#clock += 1;
    const date = `${this.#clock} +0000`;
    const env = {
      PATH: process.env['PATH'], HOME: this.dir, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_AUTHOR_NAME: 'p', GIT_AUTHOR_EMAIL: 'p@example.invalid', GIT_COMMITTER_NAME: 'p', GIT_COMMITTER_EMAIL: 'p@example.invalid',
      GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_EDITOR: 'true', LC_ALL: 'C', GIT_ADVICE: '0',
    };
    const settings = ['-c', 'init.defaultBranch=main', '-c', 'pull.rebase=false', '-c', 'core.fsync=none', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false'];
    return new Promise((resolve) => {
      execFile('git', [...settings, ...args], { cwd: this.dir, env }, (error, out, err) => resolve({ ok: !error, out, err }));
    });
  }

  async write(path: string, text: string): Promise<void> {
    await mkdir(dirname(join(this.dir, path)), { recursive: true });
    await writeFile(join(this.dir, path), text);
  }

  async remove(path: string): Promise<void> {
    await rm(join(this.dir, path), { force: true });
    // Git doesn't track empty folders, and the engine has none, so don't leave one behind.
    if (path.includes('/')) await rmdir(dirname(join(this.dir, path))).catch(() => undefined);
  }

  /** Learns a commit and everything behind it, straight from Git's object files. */
  async learn(id: string): Promise<string> {
    const known = this.#canon.get(id);
    if (known !== undefined) return known;
    const raw = inflateSync(await readFile(join(this.dir, '.git/objects', id.slice(0, 2), id.slice(2)))).toString('utf8');
    const text = raw.slice(raw.indexOf('\0') + 1);
    const split = text.indexOf('\n\n');
    const headers = text.slice(0, split).split('\n').map((line) => line.split(' '));
    const values = (name: string): string[] => headers.filter(([key]) => key === name).map(([, value = '']) => value);
    const parents: string[] = [];
    for (const parent of values('parent')) parents.push(await this.learn(parent));
    const made = canon(values('tree')[0] ?? '', text.slice(split + 2).split('\n')[0] ?? '', parents);
    this.#canon.set(id, made);
    return made;
  }

  canonOf(id: string): string {
    return this.#canon.get(id) ?? `unknown ${id}`;
  }

  async #files(folder = ''): Promise<string[]> {
    const entries = await readdir(join(this.dir, folder), { withFileTypes: true });
    const nested = entries
      .filter((e) => e.name !== '.git')
      .map((e) => (e.isDirectory() ? this.#files(`${folder}${e.name}/`) : Promise.resolve([`${folder}${e.name}`])));
    return (await Promise.all(nested)).flat();
  }

  async #workingFile(path: string): Promise<string> {
    const text = await readFile(join(this.dir, path), 'utf8');
    if (!text.startsWith('<<<<<<<')) return text.trim();
    const [ours = '', theirs = ''] = text.split('=======').map((part) => part.split('\n').filter((l) => /^[vc]/.test(l)).join('|'));
    return `conflict(${ours},${theirs})`;
  }

  async snapshot(): Promise<Snapshot> {
    const git = join(this.dir, '.git');
    const [headText, logText, names, listed, files] = await Promise.all([
      readFile(join(git, 'HEAD'), 'utf8'),
      readFile(join(git, 'logs/HEAD'), 'utf8'),
      readdir(join(git, 'refs/heads')),
      readFile(join(git, 'index')).then(readIndex),
      this.#files(),
    ]);
    const refs = await Promise.all(names.map(async (n) => [n, (await readFile(join(git, 'refs/heads', n), 'utf8')).trim()] as const));
    const log = logText.split('\n').filter(Boolean).map((line) => line.split(' ')[1] ?? '').reverse();
    const head = headText.trim();
    for (const id of [...refs.map(([, at]) => at), ...log, ...(head.startsWith('ref:') ? [] : [head])]) await this.learn(id);

    const index: [string, string][] = [];
    const conflicts = new Map<string, [string | null, string | null]>();
    for (const { path, id, stage } of listed) {
      if (stage === 0) index.push([path, id]);
      else {
        const pair = conflicts.get(path) ?? [null, null];
        if (stage === 2) pair[0] = id;
        if (stage === 3) pair[1] = id;
        conflicts.set(path, pair);
      }
    }
    const working = await Promise.all(files.map(async (path) => [path, await this.#workingFile(path)] as const));
    const paused = existsSync(join(git, 'MERGE_HEAD')) ? 'merge' : existsSync(join(git, 'REVERT_HEAD')) ? 'revert' : null;
    return {
      head: head.startsWith('ref:') ? head.replace('ref: refs/heads/', '') : `detached ${this.canonOf(head)}`,
      branches: sorted(refs.map(([name, id]) => [name, this.canonOf(id)])),
      reflog: log.map((id) => this.canonOf(id)),
      index: sorted(index),
      conflicts: sorted(conflicts),
      workingTree: sorted(working),
      paused,
    };
  }

  async headId(): Promise<string> {
    const head = (await readFile(join(this.dir, '.git/HEAD'), 'utf8')).trim();
    return head.startsWith('ref: ') ? (await readFile(join(this.dir, '.git', head.slice(5)), 'utf8')).trim() : head;
  }
}

const show = (step: Step): string => {
  if (step.kind === 'git') return `git ${step.words.join(' ')}`;
  return step.kind === 'ignore' ? 'ignore *.bug' : `${step.kind} ${step.path}`;
};
export const showScript = (script: Script): string => script.map(show).join('\n');

export interface Coverage {
  readonly ok: Map<string, number>;
  readonly refused: Map<string, number>;
}

function count(into: Map<string, number>, key: string): void {
  into.set(key, (into.get(key) ?? 0) + 1);
}

/** Plays a script in both. Returns what differed, or null when everything matched. */
export async function compare(script: Script, coverage?: Coverage): Promise<string | null> {
  const ignore = script.some((step) => step.kind === 'ignore') ? ['*.bug'] : [];
  const dir = await mkdtemp(join(tmpdir(), 'parity-'));
  try {
    return await play(script, new RealGit(dir), ignore, coverage);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

/** The same repository twice: once in the engine and once on disk. */
class Pair {
  readonly #ids: { mine: string; real: string }[] = [];
  #version = START.length;
  private constructor(readonly engine: Engine, readonly real: RealGit, readonly coverage: Coverage | undefined) {}

  static async start(real: RealGit, ignore: readonly string[], coverage?: Coverage): Promise<Pair> {
    const files = new Map(START.map((path, i) => [path, { id: `v${i}`, line: 'burn 1' }] as const));
    await real.run(['init', '-q']);
    // The same rules as .gitignore, without adding a file to the working tree.
    await real.write('.git/info/exclude', `${ignore.join('\n')}\n`);
    for (const [path, file] of files) await real.write(path, textOf(file));
    await real.run(['add', '.']);
    await real.run(['commit', '-q', '-m', 'start']);
    const pair = new Pair(new Engine(createRepo(files, 'start', false, ignore)), real, coverage);
    await pair.rememberHead();
    return pair;
  }

  async rememberHead(): Promise<void> {
    const mine = headId(this.engine.repo);
    if (!this.#ids.some((id) => id.mine === mine)) this.#ids.push({ mine, real: await this.real.headId() });
  }

  async touch(path: string, exists: boolean): Promise<void> {
    const file = exists ? { id: `v${this.#version}`, line: 'burn 1' } : null;
    this.#version += 1;
    this.engine.repo = editFiles(this.engine.repo, [[path, file]]);
    await (file ? this.real.write(path, textOf(file)) : this.real.remove(path));
  }

  #count(words: readonly string[], result: ExecResult): void {
    if (!this.coverage) return;
    const name = words[0] ?? '';
    count(result.ok ? this.coverage.ok : this.coverage.refused, name);
    if (result.problem?.kind === 'conflict') count(this.coverage.ok, `${name} conflict`);
    if (result.ok && words[1] === '--abort') count(this.coverage.ok, 'abort');
    if (result.ok && commitById(result.repo, headId(result.repo)).parents.length > 1) count(this.coverage.ok, 'on a merge commit');
  }

  /** Runs one command in both. Returns what differs. */
  async run(words: readonly string[]): Promise<string | null> {
    // Real Git can pause a revert inside a paused merge. The engine holds one paused operation.
    if (words[0] === 'revert' && words[1] === '--no-edit' && this.engine.repo.inProgress?.kind === 'merge') return null;
    const pick = (side: 'mine' | 'real'): string[] =>
      words.map((word) => word.replace(/#(\d+)/, (_, n: string) => this.#ids[Number(n) % this.#ids.length]?.[side] ?? ''));
    const mine = executeWords(this.engine.repo, ['git', ...pick('mine')]);
    const theirs = await this.real.run(pick('real'));
    this.engine.repo = mine.repo;
    this.#count(words, mine);
    const said = `\n\nGit said: ${theirs.out}${theirs.err}`;
    if (mine.ok !== theirs.ok) {
      const verdict = (ok: boolean): string => (ok ? 'accepted' : 'refused');
      return `engine ${verdict(mine.ok)}, Git ${verdict(theirs.ok)}\n\nengine: ${mine.output.join('\n')}${said}`;
    }
    if (this.hasStagedMarkers()) return null;
    const [a, b] = [this.engine.snapshot(), await this.real.snapshot()];
    const key = (Object.keys(a) as (keyof Snapshot)[]).find((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    if (key !== undefined) return `${key} differs\n\nengine: ${JSON.stringify(a[key])}\n\nGit:    ${JSON.stringify(b[key])}${said}`;
    await this.rememberHead();
    return null;
  }

  /** Once a file with conflict markers is staged it has several lines, which the engine's one-line files don't model. */
  hasStagedMarkers(): boolean {
    return [...this.engine.repo.index.values()].some((file) => file.id.startsWith('conflict('));
  }
}

async function play(script: Script, real: RealGit, ignore: readonly string[], coverage?: Coverage): Promise<string | null> {
  const pair = await Pair.start(real, ignore, coverage);
  for (const [at, step] of script.entries()) {
    if (step.kind === 'ignore') continue;
    if (step.kind !== 'git') {
      await pair.touch(step.path, step.kind === 'edit');
      continue;
    }
    const difference = await pair.run(step.words);
    if (difference !== null) return `${difference}\n\nafter:\n${showScript(script.slice(0, at + 1))}`;
    if (pair.hasStagedMarkers()) return null;
  }
  return null;
}

/** Drops steps one at a time for as long as the script still fails. */
export async function shrink(script: Script): Promise<Script> {
  let current = script;
  for (let i = 0; i < current.length; ) {
    const shorter = current.filter((_, at) => at !== i);
    if ((await compare(shorter)) === null) i += 1;
    else current = shorter;
  }
  return current;
}
