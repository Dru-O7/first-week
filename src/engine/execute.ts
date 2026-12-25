import { commit } from './commands/commit';
import { add, clean, restore, rm } from './commands/files';
import { diff, init, log, reflog, show } from './commands/look';
import { merge } from './commands/merge';
import { branch, checkout, reset, switchTo } from './commands/move';
import { cherryPick, revert } from './commands/pick';
import { fetch, pull } from './commands/pull';
import { push } from './commands/push';
import { rebase } from './commands/rebase';
import { stash } from './commands/stash';
import type { Command } from './commands/shared';
import { status } from './commands/status';
import { tag } from './commands/tag';
import { closest } from './closest';
import { done, fail } from './result';
import { tokenize } from './tokenize';
import type { ExecResult, Repo } from './types';

const COMMANDS: Readonly<Record<string, Command>> = {
  init, status, add, restore, rm, clean, commit, log, diff, show, branch, switch: switchTo, checkout, merge, revert, reset, reflog, push, stash,
  'cherry-pick': cherryPick, rebase, fetch, pull, tag,
};

export const COMMAND_NAMES: readonly string[] = Object.keys(COMMANDS);

const REAL_BUT_UNUSED = new Set(
  `am apply archive bisect blame bundle cat-file cherry citool clone config describe difftool
  filter-branch format-patch fsck gc grep gui help hook ls-files ls-remote ls-tree maintenance mergetool mv notes
  range-diff remote replace request-pull rerere rev-list rev-parse send-email shortlog sparse-checkout
  submodule verify-commit whatchanged worktree`.split(/\s+/),
);

function unknownCommand(repo: Repo, name: string): ExecResult {
  if (REAL_BUT_UNUSED.has(name)) {
    return fail(repo, { kind: 'unused-command', name }, `git ${name} is a real Git command, but this dungeon doesn't use it.`);
  }
  const near = closest(name, COMMAND_NAMES);
  return fail(
    repo,
    { kind: 'unknown-command', typed: name },
    `git: '${name}' is not a git command. See 'git --help'.`,
    ...(near === null ? [] : ['The most similar command is', `    ${near}`]),
  );
}

/** Runs one command, given as words. The first word has to be `git`. */
export function executeWords(repo: Repo, words: readonly string[]): ExecResult {
  const [program, name, ...rest] = words;
  if (program === undefined) return done(repo);
  if (program !== 'git') {
    return fail(repo, { kind: 'not-git', typed: program }, `command not found: ${program}`);
  }
  if (name === undefined) return fail(repo, { kind: 'usage', command: '' }, 'usage: git <command> [<args>]');
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  return command ? command(repo, rest) : unknownCommand(repo, name);
}

/** Runs a line of input. `&&` chains commands and stops at the first failure. */
export function execute(repo: Repo, line: string): ExecResult {
  const tokens = tokenize(line);
  if (!tokens.ok) return fail(repo, { kind: 'bad-quotes' }, 'unexpected end of line while looking for a matching quote');
  let result = done(repo);
  for (const words of tokens.commands) {
    const next = executeWords(result.repo, words);
    result = { ...next, output: [...result.output, ...next.output], shown: [...result.shown, ...next.shown] };
    if (!result.ok) break;
  }
  return result;
}
