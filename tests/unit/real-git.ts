import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { split } from '../../src/git/index';
import type { Files } from '../../src/git/index';

/** Real Git in a temporary folder, with settings of its own. */
export class RealGit {
  readonly folder = mkdtempSync(join(tmpdir(), 'first-week-'));
  readonly #env = {
    PATH: process.env['PATH'], HOME: this.folder, LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_EDITOR: 'true',
    GIT_CONFIG_COUNT: '3', GIT_CONFIG_KEY_0: 'init.defaultBranch', GIT_CONFIG_VALUE_0: 'main', GIT_CONFIG_KEY_1: 'user.name', GIT_CONFIG_VALUE_1: 'You', GIT_CONFIG_KEY_2: 'user.email', GIT_CONFIG_VALUE_2: 'you@example.com',
  };

  write(files: Files): void {
    for (const [name, content] of Object.entries(files)) writeFileSync(join(this.folder, name), content);
  }

  /** Runs a typed line, without a shell. */
  type(line: string): { ok: boolean; output: string } {
    const { status, stdout, stderr } = spawnSync('git', split(line).words.slice(1), { cwd: this.folder, env: this.#env, encoding: 'utf8' });
    return { ok: status === 0, output: stdout + stderr };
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

  remove(): void {
    rmSync(this.folder, { recursive: true, force: true });
  }
}
