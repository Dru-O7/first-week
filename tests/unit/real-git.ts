import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { split } from '../../src/git/index';
import type { Files, Word } from '../../src/git/index';
import { repoName, urlOf } from '../../src/github/site';
import type { Act, Online, Team } from '../../src/github/site';

/** Real Git in a temporary folder, with settings of its own, and a second folder that plays GitHub. */
export class RealGit {
  readonly #root = mkdtempSync(join(tmpdir(), 'first-week-'));
  readonly #server = join(this.#root, 'server');
  folder = join(this.#root, 'me');

  constructor() {
    mkdirSync(this.folder);
    mkdirSync(this.#server);
  }

  #git(cwd: string, words: readonly string[], who = 'You', more: NodeJS.ProcessEnv = {}): { ok: boolean; output: string } {
    const settings = { 'init.defaultBranch': 'main', 'user.name': who, 'user.email': `${who.toLowerCase()}@example.com`, [`url.${this.#server}/.insteadOf`]: 'https://github.example/team/' };
    const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'], HOME: this.#root, LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_EDITOR: 'true', GIT_CONFIG_COUNT: String(Object.keys(settings).length), ...more };
    for (const [i, [key, value]] of Object.entries(settings).entries()) Object.assign(env, { [`GIT_CONFIG_KEY_${i}`]: key, [`GIT_CONFIG_VALUE_${i}`]: value });
    const { status, stdout, stderr } = spawnSync('git', words, { cwd, env, encoding: 'utf8' });
    return { ok: status === 0, output: (stdout + stderr).replaceAll(`${this.#server}/`, 'https://github.example/team/') };
  }

  write(files: Files): void {
    for (const [name, content] of Object.entries(files)) writeFileSync(join(this.folder, name), content);
  }

  /** Runs a typed line, without a shell. */
  type(line: string): { ok: boolean; output: string } {
    const result = this.#git(this.folder, split(line).words.slice(1));
    // Git clones into a new folder, and the game goes on inside it.
    if (line.startsWith('git clone') && result.ok) this.folder = join(this.folder, /into '(.+)'/.exec(result.output)?.[1] ?? '');
    return result;
  }

  /** `git rebase -i`, with an editor that writes a word in front of each commit in the list. */
  rebase(line: string, words: readonly Word[]): { ok: boolean; output: string } {
    const editor = join(this.#root, 'editor.sh');
    writeFileSync(editor, `#!/bin/sh\nawk -v words="${words.join(' ')}" 'BEGIN { split(words, w, " ") } /^pick / { n++; sub(/^pick/, w[n]) } { print }' "$1" > "$1.new" && mv "$1.new" "$1"\n`);
    chmodSync(editor, 0o755);
    return this.#git(this.folder, split(line).words.slice(1), 'You', { GIT_SEQUENCE_EDITOR: editor });
  }

  /** The id a commit with this title has here. Ids are never the same as in the game. */
  idOf(title: string): string {
    const lines = this.type('git log --all --reflog --format="%h %s"').output.split('\n');
    return lines.find((line) => line.slice(line.indexOf(' ') + 1) === title)?.split(' ')[0] ?? '';
  }
  /** Names, and the work that was put aside. */
  readMore(): { tags: string[]; stash: string[] } {
    const lines = (text: string): string[] => text.split('\n').filter(Boolean);
    return { tags: lines(this.type('git for-each-ref refs/tags --format="%(refname:short): %(subject)"').output), stash: lines(this.type('git stash list --format=%s').output).map((line) => line.replace(/\b[0-9a-f]{7}\b/, 'ID')) };
  }

  /** What a click on GitHub or a coworker does, done with another copy of the project. Issues and reviews aren't part of Git. */
  act(step: Act | Team, before: Online): void {
    if (step.act === 'new-repo') {
      if (!this.#git(this.#server, ['init', '--bare', '-q', `${repoName(step.name)}.git`]).ok) throw new Error(step.name);
      return;
    }
    if (step.act !== 'commit' && step.act !== 'merge-pull') return;
    const team = join(this.#root, 'team');
    this.#git(this.#root, ['clone', '-q', step.url, team]);
    if (step.act === 'commit') {
      for (const [name, content] of Object.entries(step.files)) writeFileSync(join(team, name), content);
      this.#git(team, ['add', '.']);
      this.#git(team, ['commit', '-m', step.message], step.by);
    } else {
      const branch = before[step.url]?.pulls.find(({ number }) => number === step.number)?.branch ?? '';
      this.#git(team, ['merge', '--no-ff', '-m', `Merge pull request #${step.number} from team/${branch}`, `origin/${branch}`]);
    }
    const sent = this.#git(team, ['push', 'origin', 'main']);
    if (!sent.ok) throw new Error(sent.output);
    rmSync(team, { recursive: true });
  }

  read(): { folder: Files; staged: Files; saved: Files; messages: string[]; branch: string; branches: string[] } {
    const names = readdirSync(this.folder).filter((name) => name !== '.git');
    const show = (at: string, list: string): Files => Object.fromEntries(this.type(list).output.split('\n').filter(Boolean).map((name) => [name, this.type(`git show ${at}:${name}`).output]));
    const born = this.type('git rev-parse --verify HEAD').ok;
    return {
      folder: Object.fromEntries(names.sort().map((name) => [name, readFileSync(join(this.folder, name), 'utf8')])),
      staged: show('', 'git ls-files'),
      saved: born ? show('HEAD', 'git ls-tree --name-only HEAD') : {},
      messages: born ? this.type('git log --reverse --topo-order --format=%s').output.trim().split('\n') : [],
      branch: this.type('git symbolic-ref --short HEAD').output.trim(),
      branches: this.type('git for-each-ref refs/heads --format="%(refname:short): %(subject)"').output.split('\n').filter(Boolean),
    };
  }

  /** What Git knows about GitHub, and what is really there. */
  readOnline(online: Online): { origin: string | null; tracking: string[]; upstream: string[]; sites: Record<string, string[]> } {
    const lines = (text: string): string[] => text.split('\n').filter(Boolean);
    const origin = this.type('git config remote.origin.url');
    return {
      origin: origin.ok ? origin.output.trim() : null,
      tracking: lines(this.type('git for-each-ref refs/remotes --format="%(refname:lstrip=3): %(subject)"').output).filter((line) => !line.startsWith('HEAD')),
      upstream: lines(this.type('git for-each-ref refs/heads --format="%(refname:short) %(upstream:short)"').output).flatMap((line) => (line.includes(' origin/') ? [line.split(' ')[0] ?? ''] : [])),
      sites: Object.fromEntries(Object.values(online).map(({ name }) => {
        const at = join(this.#server, `${name}.git`);
        const branches = lines(this.#git(at, ['for-each-ref', 'refs/heads', '--format=%(refname:short): %(subject)']).output);
        const files = branches.flatMap((line) => {
          const branch = line.split(':')[0] ?? '';
          return lines(this.#git(at, ['ls-tree', '--name-only', branch]).output).map((file) => `${branch}/${file}: ${this.#git(at, ['show', `${branch}:${file}`]).output}`);
        });
        return [urlOf(name), [...branches, ...files]];
      })),
    };
  }

  remove(): void {
    rmSync(this.#root, { recursive: true, force: true });
  }
}
