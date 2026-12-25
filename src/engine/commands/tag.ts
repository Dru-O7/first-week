import { parseOptions } from '../options';
import { done, fail } from '../result';
import { isValidBranchName, resolveRevision } from '../revisions';
import type { ExecResult, Repo } from '../types';
import { badOption } from './shared';
import type { Command } from './shared';

function remove(repo: Repo, names: readonly string[]): ExecResult {
  const tags = new Map(repo.tags);
  const output: string[] = [];
  for (const name of names) {
    const at = tags.get(name);
    if (at === undefined) return fail(tags.size === repo.tags.size ? repo : { ...repo, tags }, { kind: 'bad-revision', name }, ...output, `error: tag '${name}' not found.`);
    tags.delete(name);
    output.push(`Deleted tag '${name}' (was ${at})`);
  }
  return names.length === 0 ? done(repo) : done({ ...repo, tags }, output);
}

export const tag: Command = (repo, words) => {
  const options = parseOptions(words, {
    names: { '-d': 'delete', '--delete': 'delete', '-l': 'list', '--list': 'list', '-a': 'annotate', '-m': 'message', '-f': 'force', '--force': 'force' },
    takes: ['message'],
  });
  if (!options.ok) return badOption(repo, 'tag', options.option, options.missingValue);
  const { flags, args } = options.parsed;
  if (flags.has('delete')) return remove(repo, args);
  const [name, at = 'HEAD', extra] = args;
  if (name === undefined || flags.has('list')) return done(repo, [...repo.tags.keys()].sort());
  if (extra !== undefined) return fail(repo, { kind: 'usage', command: 'tag' }, 'fatal: too many arguments');
  if (!isValidBranchName(name)) return fail(repo, { kind: 'bad-branch-name', name }, `fatal: '${name}' is not a valid tag name.`);
  if (repo.tags.has(name) && !flags.has('force')) return fail(repo, { kind: 'tag-exists', name }, `fatal: tag '${name}' already exists`);
  const target = resolveRevision(repo, at);
  if (target === null) return fail(repo, { kind: 'bad-revision', name: at }, `fatal: Failed to resolve '${at}' as a valid ref.`);
  return done({ ...repo, tags: new Map(repo.tags).set(name, target) });
};
