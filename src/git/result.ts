import type { Repo } from './repo';
import { closest } from './words';

/** One plain sentence about what went wrong, and what to type instead. */
export interface Help {
  readonly say: string;
  readonly fix?: string;
}

export interface Result {
  readonly repo: Repo;
  /** `done` ran, `look` ran and only shows something, `refused` did nothing. */
  readonly kind: 'done' | 'look' | 'refused';
  readonly command: string | null;
  /** What Git prints. */
  readonly output: readonly string[];
  readonly help?: Help;
}

export type Runner = (repo: Repo, words: readonly string[]) => Result;

/** For things real Git would do and the game doesn't. It says so instead of pretending. */
export const beyond = (repo: Repo, command: string, say: string): Result => ({ repo, kind: 'refused', command, output: [], help: { say } });
export const NOT_HERE: Help = { say: "That's a real Git command, but you don't need it here." };

/** For names Git would take, but the game keeps simple. */
export const plainName = (repo: Repo, command: string): Result => beyond(repo, command, 'Real Git takes that name, but here only letters, digits, dots and dashes work.');
/** Names Git itself doesn't allow for a branch or a tag. */
export const badName = (name: string): boolean => /[\s~^:?*[\\]|\.\.|@\{|\/\/|^[-/.]|\/\.|[/.]$|\.lock(\/|$)|^HEAD$/.test(name) || name === '';

export const refuse = (repo: Repo, command: string | null, output: readonly string[], help: Help): Result => ({ repo, kind: 'refused', command, output, help });
export const done = (repo: Repo, command: string, output: readonly string[] = []): Result => ({ repo, kind: 'done', command, output });
export const look = (repo: Repo, command: string, output: readonly string[]): Result => ({ repo, kind: 'look', command, output });

/** Names like `*.html`, which stand for more than one file. */
export const hasStar = (name: string): boolean => /[*?[]/.test(name);
export const noFile = (repo: Repo, name: string, command: string): Help => {
  const near = closest(name, [...new Set([...Object.keys(repo.folder), ...Object.keys(repo.staged)])]);
  return { say: `There's no file called \`${name}\` here.`, ...(near === undefined ? {} : { fix: `${command} ${near}` }) };
};

