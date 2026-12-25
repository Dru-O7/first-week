import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { split } from '../../src/git/index';
import { COMMANDS, TOPICS, matches } from '../../src/guide/commands';
import type { Command, Scene } from '../../src/guide/commands';
import { draw } from '../../src/guide/graph';
import type { Graph } from '../../src/guide/graph';
import { plainLine } from '../../src/sheet';

// Runs every command of the picture page in real Git, and compares the result with what is drawn.

const ADDRESS = 'https://github.com/you/plants.git';
const PAGE = ['<h1>Plants</h1>\n', '<p>Water me</p>\n', '<p>Water me now</p>\n'] as const;

class Lab {
  readonly #root = mkdtempSync(join(tmpdir(), 'first-week-guide-'));
  readonly #server = join(this.#root, 'server');
  me = join(this.#root, 'me');
  #day = 0;

  constructor() {
    for (const folder of [this.#server, this.me]) mkdirSync(folder);
  }

  git(line: string, { cwd = this.me, who = 'Sam', ...more }: Record<string, string> = {}): { ok: boolean; out: string } {
    const day = `2026-01-0${Math.max(1, this.#day)} 09:00 +0000`;
    const settings = { 'init.defaultBranch': 'main', [`url.${this.#server}/.insteadOf`]: 'https://github.com/you/' };
    const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'], HOME: this.#root, LC_ALL: 'C', TZ: 'UTC', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_EDITOR: 'true', GIT_AUTHOR_NAME: who, GIT_COMMITTER_NAME: who, GIT_AUTHOR_EMAIL: 'x@example.com', GIT_COMMITTER_EMAIL: 'x@example.com', GIT_AUTHOR_DATE: day, GIT_COMMITTER_DATE: day, GIT_CONFIG_COUNT: String(Object.keys(settings).length), ...more };
    for (const [i, [key, value]] of Object.entries(settings).entries()) Object.assign(env, { [`GIT_CONFIG_KEY_${i}`]: key, [`GIT_CONFIG_VALUE_${i}`]: more[`GIT_CONFIG_VALUE_${i}`] ?? value });
    const { status, stdout, stderr } = spawnSync('git', split(line).words.slice(1), { cwd, env, encoding: 'utf8' });
    return { ok: status === 0, out: (stdout + stderr).replaceAll(`${this.#server}/`, 'https://github.com/you/') };
  }
  must(line: string, more: Record<string, string> = {}): string {
    const { ok, out } = this.git(line, more);
    if (!ok) throw new Error(`${line}: ${out}`);
    return out;
  }
  write(name: string, text: string): void {
    writeFileSync(join(this.me, name), text);
  }
  save(message: string, who = 'Sam', cwd = this.me): void {
    this.#day += 1;
    this.must('git add .', { cwd });
    this.must(`git commit -m "${message}"`, { cwd, who });
  }
  /** Commits called A, B, C ..., each with a file of its own. */
  dots(names: string, cwd = this.me): void {
    for (const name of names) {
      writeFileSync(join(cwd, `${name}.txt`), `${name}\n`);
      this.save(name, 'Sam', cwd);
    }
  }
  start(names = ''): void {
    this.must('git init');
    this.dots(names);
  }
  hub(): void {
    this.must('git init --bare plants.git', { cwd: this.#server });
  }
  /** A project that's on GitHub already. */
  shared(names: string): void {
    this.start(names);
    this.hub();
    this.must(`git remote add origin ${ADDRESS}`);
    this.must('git push -u origin main');
  }
  /** Someone else pushes a commit. */
  mate(name: string): void {
    const cwd = join(this.#root, 'mate');
    this.must(`git clone ${ADDRESS} mate`, { cwd: this.#root });
    this.dots(name, cwd);
    this.must('git push', { cwd });
  }
  /** main has A B C, and search has D E, which come after B. */
  fork(): void {
    this.start('AB');
    this.must('git switch -c search');
    this.dots('DE');
    this.must('git switch main');
    this.dots('C');
  }
  /** The project that the commands for looking are shown with. */
  story(): void {
    this.must('git init');
    this.write('page.html', PAGE[0]);
    this.save('Add page', 'Leo');
    this.write('page.html', PAGE[0] + PAGE[1]);
    this.save('Add text');
    this.must('git switch -c search');
    this.write('search.html', 's\n');
    this.save('Add search', 'Leo');
    this.must('git switch main');
    this.write('help.html', 'h\n');
    this.save('Add help');
  }
  page(changed = true): void {
    this.must('git init');
    this.write('page.html', PAGE[0]);
    this.save('Add page');
    if (changed) this.write('page.html', PAGE[0] + PAGE[1]);
  }
  /** main has C and search has D, and both changed the same line. */
  clash(): void {
    this.must('git init');
    this.dots('A');
    this.write('page.html', '<p>Water me</p>\n');
    this.save('B');
    this.must('git switch -c search');
    this.write('page.html', '<p>Water me weekly</p>\n');
    this.save('D');
    this.must('git switch main');
    this.write('page.html', '<p>Water me daily</p>\n');
    this.save('C');
  }
  read(name: string): string {
    return readFileSync(join(this.me, name), 'utf8');
  }
  has(name: string): boolean {
    return existsSync(join(this.me, name));
  }
  edit(name: string): void {
    appendFileSync(join(this.me, name), 'more\n');
  }
  id(name: string): string {
    return this.must('git reflog --format="%h %s"').split('\n').find((line) => line.endsWith(` ${name}`))?.slice(0, 7) ?? '';
  }

  /** The commits that a branch or a tag leads to, with their labels, in words that can be compared. */
  graph(where: 'me' | 'server', alias: Readonly<Record<string, string>>): unknown {
    const cwd = where === 'me' ? this.me : join(this.#server, 'plants.git');
    if (!existsSync(cwd) || !this.git('git rev-parse --git-dir', { cwd, GIT_CEILING_DIRECTORIES: this.#root }).ok) return null;
    const nick = (subject: string): string => Object.entries(alias).find(([, real]) => real === subject)?.[0] ?? subject;
    const lines = (line: string): string[] => this.must(line, { cwd }).split('\n').filter(Boolean);
    if (lines('git for-each-ref refs/heads').length === 0) return null;
    const rows = lines(`git log ${where === 'me' ? 'HEAD' : ''} --branches --tags --remotes --format=%H|%P|%s`).map((line) => line.split('|'));
    const names = new Map(rows.map(([hash = '', , subject = '']) => [hash, nick(subject)]));
    const labels = lines('git for-each-ref refs/heads refs/tags refs/remotes --format=%(refname)|%(objectname)').filter((line) => !line.includes('/HEAD|')).map((line) => line.replace(/^refs\/(heads|tags|remotes)\//, '').split('|'));
    const branch = this.git('git symbolic-ref --short -q HEAD', { cwd });
    return {
      dots: rows.map(([hash = '', parents = '']) => `${names.get(hash)}<${parents.split(' ').filter(Boolean).map((one) => names.get(one)).join('+')}`).sort(),
      labels: Object.fromEntries(labels.map(([name = '', hash = '']) => [name, names.get(hash)])),
      head: where === 'server' ? null : branch.ok ? branch.out.trim() : names.get(this.must('git rev-parse HEAD').trim()),
    };
  }
  cards(): string[] {
    const status = this.git('git status --porcelain');
    if (!status.ok) return ['not watched'];
    const cards = status.out.split('\n').filter(Boolean).flatMap((line) => {
      const [staged = ' ', folder = ' ', name] = [line[0], line[1], line.slice(3)];
      if (staged === 'U') return [`${name} folder conflict`];
      const is = (letter: string): string => (letter === 'A' || letter === '?' ? 'new' : letter === 'D' ? 'removed' : 'changed');
      return [...(folder === ' ' ? [] : [`${name} folder ${is(folder)}`]), ...(staged === ' ' || staged === '?' ? [] : [`${name} staged ${is(staged)}`])];
    });
    const stash = this.git('git stash show --name-only');
    return [...cards, ...(stash.ok ? stash.out.split('\n').filter(Boolean).map((name) => `${name} stash put aside`) : [])].sort();
  }
  linked(): boolean {
    return this.git('git remote').out.trim() === 'origin';
  }
  remove(): void {
    rmSync(this.#root, { recursive: true, force: true });
  }
}

/** How each project gets to its first picture, and what to put in for the yellow parts where they need a real id. */
interface Try {
  readonly start: (lab: Lab) => void;
  readonly line?: (lab: Lab) => string;
  /** The real name of a commit that is drawn with a letter. */
  readonly alias?: Readonly<Record<string, string>>;
  readonly more?: Record<string, string>;
  /** Tries the other lines of the command, and what its instructions promise. */
  readonly then?: (lab: Lab, command: Command) => void;
}
const NEW_HOME = { GIT_CONFIG_GLOBAL: join(tmpdir(), `first-week-config-${process.pid}`), GIT_CONFIG_COUNT: '0' };
const TRIES: Readonly<Record<string, Try>> = {
  config: {
    start: () => {},
    more: NEW_HOME,
    then: (lab, { also = [], says = [] }) => {
      const out = also.map(({ line }) => lab.must(plainLine(line), NEW_HOME)).join('');
      rmSync(NEW_HOME.GIT_CONFIG_GLOBAL);
      expect(out).toBe(`${says.join('\n')}\n`);
    },
  },
  gitignore: {
    start: (lab) => { lab.must('git init'); lab.write('.env', 'KEY=1\n'); lab.write('page.html', PAGE[0]); },
    then: (lab) => {
      for (const name of ['.DS_Store', 'debug.log']) expect(lab.git(`git check-ignore ${name}`).ok, name).toBe(true);
      mkdirSync(join(lab.me, 'node_modules'));
      expect(lab.git('git check-ignore node_modules').ok).toBe(true);
      expect(lab.git('git check-ignore page.html').ok).toBe(false);
      lab.must('git add .gitignore');
      lab.must('git commit -m "Add gitignore"');
    },
  },
  untrack: { start: (lab) => { lab.must('git init'); lab.write('.env', 'KEY=1\n'); lab.save('Oops'); }, then: (lab) => { expect(lab.has('.env')).toBe(true); lab.must('git commit -m "Untrack"'); expect(lab.must('git show HEAD~1:.env')).toBe('KEY=1\n'); } },
  clean: { start: (lab) => { lab.page(); lab.write('new.html', 'n\n'); }, then: (lab, { also = [] }) => { expect(lab.has('new.html')).toBe(true); lab.must(also[0]?.line ?? ''); expect([lab.has('new.html'), lab.has('page.html')]).toEqual([false, true]); } },
  'merge-abort': { start: (lab) => { lab.clash(); lab.git('git merge search'); } },
  remotes: { start: (lab) => lab.shared('A') },
  'log-short': { start: (lab) => lab.story() },
  'rebase-continue': {
    start: (lab) => { lab.clash(); lab.must('git switch search'); lab.git('git rebase main'); lab.write('page.html', '<p>Both</p>\n'); lab.must('git add page.html'); },
    then: (_, { also = [], before }) => {
      const other = new Lab();
      try {
        other.clash();
        other.must('git switch search');
        const was = other.graph('me', {});
        other.git('git rebase main');
        check(other, { ...before }, {});
        other.must(also[0]?.line ?? '');
        expect(other.graph('me', {})).toEqual(was);
      } finally {
        other.remove();
      }
    },
  },
  // Also on a computer where the first branch would get another name.
  init: { start: (lab) => lab.write('page.html', PAGE[0]), more: { GIT_CONFIG_VALUE_0: 'master' }, then: (lab) => expect(lab.must('git symbolic-ref --short HEAD')).toBe('main\n') },
  clone: { start: (lab) => { lab.shared('AB'); rmSync(lab.me, { recursive: true }); mkdirSync(lab.me); }, line: () => `git clone ${ADDRESS} .` },
  status: { start: (lab) => { lab.story(); lab.write('page.html', PAGE[0] + PAGE[2]); lab.write('new.html', 'n\n'); } },
  add: { start: (lab) => { lab.page(); lab.write('new.html', 'n\n'); } },
  'add-all': { start: (lab) => { lab.page(); lab.write('new.html', 'n\n'); } },
  commit: { start: (lab) => { lab.page(); lab.must('git add page.html'); } },
  diff: { start: (lab) => { lab.story(); lab.write('page.html', PAGE[0] + PAGE[2]); } },
  log: { start: (lab) => lab.story() },
  restore: { start: (lab) => lab.page() },
  unstage: { start: (lab) => { lab.page(); lab.must('git add page.html'); } },
  branch: { start: (lab) => lab.start('AB') },
  switch: { start: (lab) => { lab.fork(); lab.must('git switch search'); } },
  merge: {
    start: (lab) => lab.fork(),
    alias: { M: "Merge branch 'search'" },
    then: (_, { how }) => {
      // The conflict in the instructions is what Git really writes, and the steps solve it.
      const other = new Lab();
      try {
        other.clash();
        expect(other.git('git merge search').ok).toBe(false);
        expect(other.read('page.html')).toBe(`${how?.file?.join('\n')}\n`);
        other.write('page.html', '<p>Water me daily</p>\n');
        other.must('git add page.html');
        other.must('git commit');
      } finally {
        other.remove();
      }
    },
  },
  'merge-fast': { start: (lab) => { lab.start('AB'); lab.must('git switch -c search'); lab.dots('DE'); lab.must('git switch main'); } },
  remote: { start: (lab) => { lab.start('AB'); lab.hub(); }, line: () => `git remote add origin ${ADDRESS}` },
  'push-first': { start: (lab) => { lab.start('AB'); lab.hub(); lab.must(`git remote add origin ${ADDRESS}`); } },
  push: { start: (lab) => { lab.shared('AB'); lab.dots('C'); } },
  pull: {
    start: (lab) => { lab.shared('AB'); lab.mate('C'); },
    then: (_, { also = [] }) => {
      // When both sides have something new, the plain one stops and the other one works.
      const other = new Lab();
      try {
        other.shared('AB');
        other.mate('C');
        other.dots('D');
        expect(other.git('git pull')).toMatchObject({ ok: false, out: expect.stringContaining('Need to specify how to reconcile divergent branches') as string });
        other.must(also[0]?.line ?? '');
        expect([other.has('C.txt'), other.has('D.txt')]).toEqual([true, true]);
      } finally {
        other.remove();
      }
    },
  },
  amend: { start: (lab) => lab.start('ABC'), alias: { "C'": 'Better note' } },
  revert: { start: (lab) => lab.start('ABC'), alias: { R: 'Revert "C"' } },
  'reset-soft': { start: (lab) => lab.start('ABC') },
  stash: { start: (lab) => lab.page() },
  'stash-pop': { start: (lab) => { lab.page(); lab.must('git stash'); } },
  graph: { start: (lab) => lab.story() },
  show: { start: (lab) => lab.story() },
  'diff-staged': { start: (lab) => { lab.story(); lab.write('page.html', PAGE[0] + PAGE[2]); lab.must('git add .'); } },
  branches: { start: (lab) => lab.story() },
  fetch: { start: (lab) => { lab.shared('AB'); lab.mate('C'); } },
  'branch-delete': { start: (lab) => { lab.fork(); lab.must('git merge search'); }, alias: { M: "Merge branch 'search'" } },
  tag: { start: (lab) => lab.start('ABC') },
  rebase: { start: (lab) => { lab.fork(); lab.must('git switch search'); } },
  squash: { start: (lab) => lab.start('ABC'), alias: { BC: 'B' }, more: { GIT_SEQUENCE_EDITOR: "sed -i.bak '2s/^pick/squash/'" } },
  'cherry-pick': { start: (lab) => lab.fork(), line: (lab) => `git cherry-pick ${lab.id('D')}` },
  force: { start: (lab) => { lab.shared('ABC'); lab.must('git commit --amend -m "Better note"'); }, alias: { "C'": 'Better note' } },
  'reset-hard': { start: (lab) => { lab.start('ABC'); lab.edit('A.txt'); }, then: () => { const other = new Lab(); try { other.start('AB'); other.write('new.txt', 'n\n'); other.must('git reset --hard HEAD~1'); expect(other.has('new.txt')).toBe(true); } finally { other.remove(); } } },
  reflog: { start: (lab) => lab.story() },
  rescue: { start: (lab) => { lab.start('ABC'); lab.must('git reset --hard HEAD~1'); }, line: (lab) => `git switch -c rescue ${lab.id('C')}` },
  'old-file': { start: (lab) => { lab.page(); lab.save('Add text'); }, then: (lab, { line }) => { lab.write('page.html', 'unsaved\n'); lab.must(plainLine(line)); expect(lab.read('page.html')).toBe(PAGE[0]); } },
  blame: { start: (lab) => lab.story() },
  detach: { start: (lab) => lab.start('ABC'), line: (lab) => `git switch --detach ${lab.id('B')}` },
  bisect: {
    start: (lab) => { lab.start('A'); lab.must('git tag v1.0'); lab.dots('BCDE'); },
    then: (lab, { also = [] }) => {
      const [good = '', bad = '', reset = ''] = also.map(({ line }) => line);
      lab.must(good); // C works
      expect(lab.must(bad)).toMatch(/is the first '?bad'? commit/); // D doesn't. Newer versions of Git put quotes around the word
      lab.must(reset);
      expect(lab.must('git symbolic-ref --short HEAD')).toBe('main\n');
    },
  },
};

/** A drawn graph in the same words. A copied commit has the message of the old one, so both lose their dash. */
function drawn({ dots, labels, head }: Graph, alias: Readonly<Record<string, string>>): unknown {
  const plain = (id: string): string => (id in alias ? id : id.replace("'", ''));
  return {
    dots: dots.filter(({ lost }) => !lost).map(({ id, parents }) => `${plain(id)}<${parents.map(plain).join('+')}`).sort(),
    labels: Object.fromEntries(Object.entries(labels).map(([name, id]) => [name, plain(id)])),
    head: head === null || head in labels ? head : plain(head),
  };
}

let lab: Lab | undefined;
afterEach(() => {
  lab?.remove();
  lab = undefined;
});

function check(now: Lab, scene: Scene, names: Readonly<Record<string, string>>): void {
  // Only the names that are in this picture.
  const alias = Object.fromEntries(Object.entries(names).filter(([id]) => scene.graph?.dots.some((dot) => dot.id === id)));
  if (scene.graph !== undefined) expect(now.graph('me', alias)).toEqual(scene.graph && drawn(scene.graph, alias));
  if (scene.hub) {
    expect(now.graph('server', alias)).toEqual(scene.hub.graph && drawn(scene.hub.graph, alias));
    expect(now.linked()).toBe(scene.hub.linked);
  }
  if (scene.files) {
    const { cards, watched } = scene.files;
    // A saved file has nothing left to report. It has to be in the last commit.
    expect(now.cards()).toEqual(watched ? cards.filter(({ at, is }) => at !== 'commits' && is !== 'ignored').map(({ name, at, is }) => `${name} ${at} ${is}`).sort() : ['not watched']);
    for (const { name } of cards.filter(({ is }) => is === 'ignored')) expect(now.git(`git check-ignore ${name}`).ok && now.has(name)).toBe(true);
    for (const { name } of cards.filter(({ at }) => at === 'commits')) expect(now.must('git show --name-only --format=')).toContain(name);
  }
}

describe('the pictures are true', () => {
  test('every command has a test, a picture or an example, and an id of its own', () => {
    expect(COMMANDS.map(({ id }) => id).sort()).toEqual(Object.keys(TRIES).sort());
    for (const { id, before, after, says } of COMMANDS) expect(says ? !before && !after : before && after, id).toBeTruthy();
  });
  test.each(COMMANDS.map((command): [string, Command] => [command.id, command]))('%s', (id, command) => {
    const { line, before, after, says, makes, also } = command;
    const { start, line: real, alias = {}, more, then } = TRIES[id] as Try;
    expect(also === undefined || then !== undefined, 'the other lines need a test too').toBe(true);
    lab = new Lab();
    start(lab);
    if (before) check(lab, before, alias);
    if (makes) {
      lab.write(line, `${makes.join('\n')}\n`);
      if (after) check(lab, after, alias);
      then?.(lab, command);
      return;
    }
    const typed = real?.(lab) ?? plainLine(line);
    // What was put in still is the command on the page.
    expect(typed.startsWith(plainLine(line.split('{')[0] ?? '').trim())).toBe(true);
    const out = lab.must(typed, more);
    if (after) check(lab, after, alias);
    if (says && id !== 'config') {
      const lines = out.split('\n');
      let from = 0;
      for (const shown of says) {
        const found = lines.indexOf(shown, from);
        expect(found, `${shown}\n---\n${out}`).toBeGreaterThanOrEqual(0);
        from = found + 1;
      }
    }
    then?.(lab, command);
  });
  test('commits that are drawn as lost are really out of reach, and nothing points to them', () => {
    for (const { id, before, after } of COMMANDS) for (const scene of [before, after]) for (const one of [scene?.graph, scene?.hub?.graph]) {
      if (!one) continue;
      const lost = one.dots.filter((dot) => dot.lost).map((dot) => dot.id);
      for (const target of Object.values(one.labels)) expect(lost, id).not.toContain(target);
    }
  });
});

describe('drawing', () => {
  const scenes = COMMANDS.flatMap(({ id, before, after }) => [before, after].flatMap((scene) => [scene?.graph, scene?.hub?.graph]).flatMap((one) => (one ? [[id, one] as const] : [])));
  test.each(scenes)('%s: nothing covers anything else', (_id, one) => {
    const { dots, tags } = draw(one);
    for (const [i, a] of dots.entries()) for (const b of dots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} ${b.id}`).toBeGreaterThan(30);
    for (const [i, a] of tags.entries()) {
      for (const b of tags.slice(i + 1)) expect(Math.abs(a.y - b.y) >= 20 || Math.abs(a.x - b.x) >= (a.width + b.width) / 2, `${a.name} ${b.name}`).toBe(true);
      for (const dot of dots) expect(Math.abs(a.y - dot.y) >= 24 || Math.abs(a.x - dot.x) >= a.width / 2 + 13, `${a.name} ${dot.id}`).toBe(true);
    }
  });
});

test('searching finds a command by what it does', () => {
  const found = (search: string): string[] => COMMANDS.filter((command) => matches(command, search)).map(({ id }) => id);
  expect(found('')).toHaveLength(COMMANDS.length);
  expect(found('undo commit')).toEqual(expect.arrayContaining(['revert', 'reset-soft', 'reset-hard']));
  expect(found('LOST')).toEqual(expect.arrayContaining(['reflog', 'rescue']));
  expect(found('git stash pop')).toContain('stash-pop');
  expect(found('password')).toEqual(expect.arrayContaining(['gitignore', 'untrack']));
  expect(found('squash')).toEqual(['squash']);
  expect(found('banana')).toEqual([]);
  expect(new Set([...TOPICS, ...COMMANDS].map(({ id }) => id)).size).toBe(TOPICS.length + COMMANDS.length); // they're all on one page
});
