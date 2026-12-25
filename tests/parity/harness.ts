import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, cp, mkdir, mkdtemp, readFile, readdir, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';
import { NO_MEMORY, commitById, commitElsewhere, conflictsOf, createRepo, editFiles, executeWords, headId } from '../../src/engine/index';
import type { CommitId, ExecResult, FileVersion, Repo, RepoOptions, Tree } from '../../src/engine/index';

/** `#3` in a command stands for the fourth commit HEAD has been on, so ids can differ between the two. */
export type Step =
  | { readonly kind: 'edit'; readonly path: string }
  | { readonly kind: 'delete'; readonly path: string }
  | { readonly kind: 'mate'; readonly path: string } // a teammate pushes a change to origin/main
  | { readonly kind: 'ignore' | 'autostash' | 'rerere' | 'remote' } // settings that hold for the whole script
  | { readonly kind: 'git'; readonly words: readonly string[] };
export type Script = readonly Step[];

export const START = ['fire/a', 'fire/b', 'guard/c'];

const sha1 = (data: string | Buffer): string => createHash('sha1').update(data).digest('hex');
/** Every edit has its own text, so files with the same text are the same version. */
const version = (n: number): FileVersion => ({ id: `v${n}`, line: `v${n}` });
const textOf = (file: FileVersion): string => `${file.id}\n`;
const blobId = (text: string): string => sha1(`blob ${Buffer.byteLength(text)}\0${text}`);

type Store = (type: 'blob' | 'tree' | 'commit', body: Buffer) => void;

/** The id real Git gives a tree with these files, so trees compare without asking Git. */
function treeId(files: ReadonlyMap<string, string>, store?: Store): string {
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
  for (const [name, inside] of folders) entries.push({ name, mode: '40000', id: treeId(inside, store) });
  const key = (e: { name: string; mode: string }): string => (e.mode === '40000' ? `${e.name}/` : e.name);
  entries.sort((a, b) => (key(a) < key(b) ? -1 : 1));
  const body = Buffer.concat(entries.map((e) => Buffer.concat([Buffer.from(`${e.mode} ${e.name}\0`), Buffer.from(e.id, 'hex')])));
  store?.('tree', body);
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
  readonly stash: readonly string[]; // the index and the files of every entry
  readonly rebase: readonly string[] | null; // the commits it still has to copy
  readonly tracking: Record<string, string>;
  readonly origin: Record<string, string>;
  readonly tags: Record<string, string>;
}

const sorted = <T>(entries: Iterable<readonly [string, T]>): Record<string, T> =>
  Object.fromEntries([...entries].sort(([a], [b]) => (a < b ? -1 : 1)));

/** A commit's identity without its id: its files, its title and its parents. */
const plainTitle = (title: string): string => title.replace(/'[0-9a-f]{7,40}'/, "'(id)'").replace(/^(Merge branch '\w+') of \S+/, '$1 of origin');
const canon = (tree: string, title: string, parents: readonly string[]): string => sha1([tree, plainTitle(title), ...parents].join('\n')).slice(0, 10);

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
    const files = (tree: Tree): string => treeId(new Map([...tree].map(([path, file]) => [path, blobId(textOf(file))])));
    const idOf = (file: FileVersion | null): string | null => (file ? blobId(textOf(file)) : null);
    const paused = repo.inProgress?.kind ?? null;
    const refs = (names: ReadonlyMap<string, CommitId>): Record<string, string> => sorted([...names].map(([name, id]) => [name, this.canonOf(id)]));
    return {
      head: repo.head.kind === 'branch' ? repo.head.name : `detached ${this.canonOf(repo.head.commit)}`,
      branches: refs(repo.branches),
      reflog: repo.reflog.map(({ commit }) => this.canonOf(commit)),
      index: sorted([...repo.index].map(([path, file]) => [path, blobId(textOf(file))])),
      conflicts: sorted([...conflictsOf(repo)].map(([path, c]) => [path, [idOf(c.ours), idOf(c.theirs)] as const])),
      workingTree: sorted([...repo.workingTree].map(([path, file]) => [path, file.id])),
      paused: paused === 'stash' || paused === 'rebase' ? null : paused,
      stash: repo.stash.map((entry) => `${files(entry.index)} ${files(entry.workingTree)}`),
      rebase: repo.rebase && repo.rebase.todo.map((id) => this.canonOf(id)),
      tracking: refs(repo.tracking),
      origin: refs(repo.origin ?? new Map<string, CommitId>()),
      tags: refs(repo.tags),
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
  readonly dir: string;
  readonly remote: string;
  constructor(readonly home: string, readonly settings: readonly string[]) {
    this.dir = join(home, 'work');
    this.remote = join(home, 'origin');
  }

  run(args: readonly string[]): Promise<{ ok: boolean; out: string; err: string }> {
    this.#clock += 1;
    const date = `${this.#clock} +0000`;
    const env = {
      PATH: process.env['PATH'], HOME: this.home, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_AUTHOR_NAME: 'p', GIT_AUTHOR_EMAIL: 'p@example.invalid', GIT_COMMITTER_NAME: 'p', GIT_COMMITTER_EMAIL: 'p@example.invalid',
      GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_EDITOR: 'true', LC_ALL: 'C', GIT_ADVICE: '0',
    };
    const settings = ['-c', 'init.defaultBranch=main', '-c', 'pull.rebase=false', '-c', 'core.fsync=none', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', ...this.settings.flatMap((setting) => ['-c', setting])];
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

  /** Makes `origin` out of a copy of this repository, which is quicker than cloning. */
  async addRemote(): Promise<void> {
    await cp(join(this.dir, '.git'), this.remote, { recursive: true });
    await writeFile(join(this.remote, 'config'), '[core]\n\trepositoryformatversion = 0\n\tbare = true\n');
    await appendFile(join(this.dir, '.git/config'), '[remote "origin"]\n\turl = ../origin\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n[branch "main"]\n\tremote = origin\n\tmerge = refs/heads/main\n');
    await mkdir(join(this.dir, '.git/refs/remotes/origin'), { recursive: true });
    await writeFile(join(this.dir, '.git/refs/remotes/origin/main'), `${await this.headId()}\n`);
  }

  /** What a teammate's push leaves behind: the new objects, and a branch that has moved on. */
  async pushed(texts: ReadonlyMap<string, string>, title: string): Promise<void> {
    this.#clock += 1;
    const made: Promise<void>[] = [];
    const store: Store = (type, body) => {
      const data = Buffer.concat([Buffer.from(`${type} ${body.length}\0`), body]);
      const id = sha1(data);
      const folder = join(this.remote, 'objects', id.slice(0, 2));
      made.push(mkdir(folder, { recursive: true }).then(() => writeFile(join(folder, id.slice(2)), deflateSync(data), { flag: 'wx' })).catch(() => undefined));
    };
    for (const text of texts.values()) store('blob', Buffer.from(text));
    const tree = treeId(new Map([...texts].map(([path, text]) => [path, blobId(text)])), store);
    const ref = join(this.remote, 'refs/heads/main');
    const who = `m <m@example.invalid> ${this.#clock} +0000`;
    const body = Buffer.from(`tree ${tree}\nparent ${(await readFile(ref, 'utf8')).trim()}\nauthor ${who}\ncommitter ${who}\n\n${title}\n`);
    store('commit', body);
    await Promise.all(made);
    await writeFile(ref, `${sha1(Buffer.concat([Buffer.from(`commit ${body.length}\0`), body]))}\n`);
  }

  /** Every ref in a folder, by name. */
  async #refs(folder: string): Promise<[string, string][]> {
    const names = await readdir(folder).catch(() => []);
    const refs = await Promise.all(names.filter((name) => name !== 'HEAD').map(async (name): Promise<[string, string]> => [name, (await readFile(join(folder, name), 'utf8')).trim()]));
    for (const [, id] of refs) await this.learn(id);
    return refs;
  }

  /** Reads a commit straight from Git's object files. */
  async #object(id: string): Promise<{ tree: string; parents: readonly string[]; title: string }> {
    const file = join('objects', id.slice(0, 2), id.slice(2));
    const data = await readFile(join(this.dir, '.git', file)).catch(() => readFile(join(this.remote, file)));
    const raw = inflateSync(data).toString('utf8');
    const text = raw.slice(raw.indexOf('\0') + 1);
    const split = text.indexOf('\n\n');
    const headers = text.slice(0, split).split('\n').map((line) => line.split(' '));
    const values = (name: string): string[] => headers.filter(([key]) => key === name).map(([, value = '']) => value);
    return { tree: values('tree')[0] ?? '', parents: values('parent'), title: text.slice(split + 2).split('\n')[0] ?? '' };
  }

  /** Learns a commit and everything behind it. */
  async learn(id: string): Promise<string> {
    const known = this.#canon.get(id);
    if (known !== undefined) return known;
    const { tree, parents: behind, title } = await this.#object(id);
    const parents: string[] = [];
    for (const parent of behind) parents.push(await this.learn(parent));
    const made = canon(tree, title, parents);
    this.#canon.set(id, made);
    return made;
  }

  /** A stash entry is a commit whose second parent holds the index. */
  async #stash(): Promise<readonly string[]> {
    const log = await readFile(join(this.dir, '.git/logs/refs/stash'), 'utf8').catch(() => '');
    const ids = log.split('\n').filter(Boolean).map((line) => line.split(' ')[1] ?? '').reverse();
    return Promise.all(ids.map(async (id) => {
      const { tree, parents } = await this.#object(id);
      return `${(await this.#object(parents[1] ?? '')).tree} ${tree}`;
    }));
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
    const [headText, logText, listed, files] = await Promise.all([
      readFile(join(git, 'HEAD'), 'utf8'),
      readFile(join(git, 'logs/HEAD'), 'utf8'),
      readFile(join(git, 'index')).then(readIndex),
      this.#files(),
    ]);
    const refs = await this.#refs(join(git, 'refs/heads'));
    const [tracking, origin, tags] = [await this.#refs(join(git, 'refs/remotes/origin')), await this.#refs(join(this.remote, 'refs/heads')), await this.#refs(join(git, 'refs/tags'))];
    const named = (found: readonly [string, string][]): Record<string, string> => sorted(found.map(([name, id]) => [name, this.canonOf(id)]));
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
    const paused = (['merge', 'revert', 'cherry-pick'] as const).find((kind) => existsSync(join(git, `${kind.replace('-', '_').toUpperCase()}_HEAD`))) ?? null;
    const todo = existsSync(join(git, 'rebase-merge')) ? await readFile(join(git, 'rebase-merge/git-rebase-todo'), 'utf8').catch(() => '') : null;
    return {
      head: head.startsWith('ref:') ? head.replace('ref: refs/heads/', '') : `detached ${this.canonOf(head)}`,
      branches: named(refs),
      reflog: log.map((id) => this.canonOf(id)),
      index: sorted(index),
      conflicts: sorted(conflicts),
      workingTree: sorted(working),
      paused,
      stash: await this.#stash(),
      rebase: todo === null ? null : todo.split('\n').filter((line) => line.startsWith('pick ')).map((line) => this.canonOf(line.split(' ')[1] ?? '')),
      tracking: named(tracking),
      origin: named(origin),
      tags: named(tags),
    };
  }

  async headId(): Promise<string> {
    const head = (await readFile(join(this.dir, '.git/HEAD'), 'utf8')).trim();
    return head.startsWith('ref: ') ? (await readFile(join(this.dir, '.git', head.slice(5)), 'utf8')).trim() : head;
  }
}

const show = (step: Step): string => {
  if (step.kind === 'git') return `git ${step.words.join(' ')}`;
  return 'path' in step ? `${step.kind} ${step.path}` : `with ${step.kind}`;
};
export const showScript = (script: Script): string => script.map(show).join('\n');

export interface Coverage {
  readonly ok: Map<string, number>;
  readonly refused: Map<string, number>;
}

/** What a script reached besides the command itself. */
function happened(name: string, option: string, { ok, output, problem, repo }: ExecResult): readonly string[] {
  const all: readonly (readonly [boolean, string])[] = [
    [problem?.kind === 'conflict', `${name} conflict`],
    [problem?.kind === 'solved-before', 'solved by rerere'],
    [problem?.kind === 'push-rejected', 'push rejected'],
    [output.includes('Applied autostash.'), 'autostash'],
    [output.includes('Your changes are safe in the stash.'), 'autostash conflict'],
    [ok && option === '--abort', name === 'rebase' ? 'rebase --abort' : 'abort'],
    [ok && name === 'rebase' && ['--continue', '--skip'].includes(option), `rebase ${option}`],
    [ok && commitById(repo, headId(repo)).parents.length > 1, 'on a merge commit'],
  ];
  return all.flatMap(([yes, what]) => (yes ? [what] : []));
}

function count(into: Map<string, number>, key: string): void {
  into.set(key, (into.get(key) ?? 0) + 1);
}

/** Plays a script in both. Returns what differed, or null when everything matched. */
export async function compare(script: Script, coverage?: Coverage): Promise<string | null> {
  const uses = (kind: Step['kind']): boolean => script.some((step) => step.kind === kind);
  const options = { ignore: uses('ignore') ? ['*.bug'] : [], autostash: uses('autostash'), rerere: uses('rerere') ? NO_MEMORY : null, origin: uses('remote') };
  const settings = [...(options.autostash ? ['merge.autostash=true', 'rebase.autostash=true'] : []), `rerere.enabled=${uses('rerere')}`, 'rerere.autoupdate=true'];
  const dir = await mkdtemp(join(tmpdir(), 'parity-'));
  try {
    return await play(script, new RealGit(dir, settings), options, coverage);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

/** The same repository twice: once in the engine and once on disk. */
class Pair {
  readonly #ids: { mine: string; real: string }[] = [];
  #version = START.length;
  private constructor(readonly engine: Engine, readonly real: RealGit, readonly coverage: Coverage | undefined) {}

  static async start(real: RealGit, options: RepoOptions, coverage?: Coverage): Promise<Pair> {
    const files = new Map(START.map((path, i) => [path, version(i)] as const));
    await mkdir(real.dir);
    await real.run(['init', '-q']);
    // The same rules as .gitignore, without adding a file to the working tree.
    await real.write('.git/info/exclude', `${(options.ignore ?? []).join('\n')}\n`);
    for (const [path, file] of files) await real.write(path, textOf(file));
    await real.run(['add', '.']);
    await real.run(['commit', '-q', '-m', 'start']);
    if (options.origin) await real.addRemote();
    const pair = new Pair(new Engine(createRepo(files, 'start', options)), real, coverage);
    await pair.rememberHead();
    return pair;
  }

  async rememberHead(): Promise<void> {
    const mine = headId(this.engine.repo);
    if (!this.#ids.some((id) => id.mine === mine)) this.#ids.push({ mine, real: await this.real.headId() });
  }

  async touch(path: string, exists: boolean): Promise<void> {
    const file = exists ? version(this.#version) : null;
    this.#version += 1;
    this.engine.repo = editFiles(this.engine.repo, [[path, file]]);
    await (file ? this.real.write(path, textOf(file)) : this.real.remove(path));
  }

  /** A teammate pushes from their own clone. */
  async mate(path: string): Promise<void> {
    const file = version(this.#version);
    this.#version += 1;
    this.engine.repo = commitElsewhere(this.engine.repo, 'main', new Map([[path, file]]), 'mate', 'teammate');
    const at = this.engine.repo.origin?.get('main');
    if (at === undefined) return;
    await this.real.pushed(new Map([...commitById(this.engine.repo, at).tree].map(([name, version]) => [name, textOf(version)])), 'mate');
  }

  #count(words: readonly string[], result: ExecResult): void {
    if (!this.coverage) return;
    const name = words[0] ?? '';
    count(result.ok ? this.coverage.ok : this.coverage.refused, name);
    if (words[1] === 'pop') count(result.ok ? this.coverage.ok : this.coverage.refused, 'stash pop');
    for (const what of happened(name, words[1] ?? '', result)) count(this.coverage.ok, what);
  }

  /** Runs one command in both. Returns what differs. */
  async run(words: readonly string[]): Promise<string | null> {
    const pick = (side: 'mine' | 'real'): string[] =>
      words.map((word) => word.replace(/#(\d+)/, (_, n: string) => this.#ids[Number(n) % this.#ids.length]?.[side] ?? ''));
    const mine = executeWords(this.engine.repo, ['git', ...pick('mine')]);
    // Real Git can pause a revert inside a paused merge. The engine holds one paused operation, and says so.
    if (/^(This dungeon|Finish the)/.test(mine.output[0] ?? '')) return null;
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

  /** Once a file with conflict markers is staged or stashed it has several lines, which the engine's one-line files don't model. */
  hasStagedMarkers(): boolean {
    const { index, stash } = this.engine.repo;
    return [index, ...stash.map((entry) => entry.workingTree)].some((tree) => [...tree.values()].some(({ id }) => id.startsWith('conflict(')));
  }
}

async function play(script: Script, real: RealGit, options: RepoOptions, coverage?: Coverage): Promise<string | null> {
  const pair = await Pair.start(real, options, coverage);
  for (const [at, step] of script.entries()) {
    if (step.kind === 'edit' || step.kind === 'delete') await pair.touch(step.path, step.kind === 'edit');
    if (step.kind === 'mate') await pair.mate(step.path);
    if (step.kind !== 'git') continue;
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
