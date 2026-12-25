import { isAncestor } from '../graph';
import { parseOptions } from '../options';
import { currentBranch, headId } from '../repo';
import { done, fail } from '../result';
import { conflictsOf } from '../trees';
import type { CommitId, ExecResult, Repo } from '../types';
import { bringIn, mergeBlocked } from './merge';
import { rebaseBlocked, rebaseOnto } from './rebase';
import { badOption } from './shared';
import type { Command } from './shared';

/** Copies what `origin` holds into `origin/*`. Your own branches and files stay as they are. */
function download(repo: Repo, only: string | undefined): ExecResult {
  const wanted = [...(repo.origin ?? [])].filter(([name]) => only === undefined || name === only);
  const fresh = wanted.filter(([name, at]) => repo.tracking.get(name) !== at);
  if (fresh.length === 0) return done(repo);
  const lines = fresh.map(([name, at]) => {
    const before = repo.tracking.get(name);
    return `${before === undefined ? ' * [new branch]     ' : `   ${before}..${at}`} ${name} -> origin/${name}`;
  });
  return done({ ...repo, tracking: new Map([...repo.tracking, ...fresh]) }, ['From origin', ...lines]);
}

function wrongRemote(repo: Repo, remote: string | undefined, name: string | undefined): ExecResult | null {
  if (remote === undefined) return null;
  if (remote !== 'origin' || !repo.origin) return fail(repo, { kind: 'no-remote' }, `fatal: '${remote}' does not appear to be a git repository`);
  if (name === undefined || repo.origin.has(name)) return null;
  return fail(repo, { kind: 'bad-revision', name }, `fatal: couldn't find remote ref ${name}`);
}

export const fetch: Command = (repo, words) => {
  const options = parseOptions(words, { names: { '--all': 'all', '-p': 'prune', '--prune': 'prune' } });
  if (!options.ok) return badOption(repo, 'fetch', options.option, options.missingValue);
  const [remote, name] = options.parsed.args;
  return wrongRemote(repo, remote, name) ?? download(repo, name);
};

const WAYS = { '--rebase': 'rebase', '-r': 'rebase', '--no-rebase': 'merge', '--ff-only': 'ff-only', '--ff': 'ff', '--no-ff': 'no-ff', '--no-edit': 'no-edit' };

function noTracking(repo: Repo, branch: string | null, output: readonly string[]): ExecResult {
  const why = branch === null ? 'You are not currently on a branch.' : 'There is no tracking information for the current branch.';
  return fail(repo, { kind: 'no-tracking', branch, command: 'pull' }, ...output, why, '    git pull <remote> <branch>');
}

function join(repo: Repo, name: string, target: CommitId, flags: ReadonlySet<string>): ExecResult {
  if (flags.has('rebase') && !isAncestor(repo, headId(repo), target)) return rebaseOnto(repo, target, `origin/${name}`);
  const into = currentBranch(repo) ?? 'HEAD';
  const message = `Merge branch '${name}' of origin${into === 'main' ? '' : ` into ${into}`}`;
  return mergeBlocked(repo) ?? bringIn(repo, { name: `origin/${name}`, target, message, action: 'pull' }, flags);
}

/** `git fetch`, and then a merge (or a rebase) of what came in. */
export const pull: Command = (repo, words) => {
  const options = parseOptions(words, { names: WAYS });
  if (!options.ok) return badOption(repo, 'pull', options.option, options.missingValue);
  const { flags, args } = options.parsed;
  const [remote, named] = args;
  const held = (repo.inProgress?.kind === 'cherry-pick' && conflictsOf(repo).size === 0 ? null : mergeBlocked(repo)) ?? (flags.has('rebase') ? rebaseBlocked(repo, 'pull') : null);
  if (held) return held;
  const wrong = wrongRemote(repo, remote, named);
  if (wrong) return wrong;
  const { repo: next, output } = download(repo, named);
  const branch = currentBranch(next);
  const name = named ?? (branch !== null && next.tracking.has(branch) ? branch : null);
  const target = name === null ? undefined : next.tracking.get(name);
  if (name === null || target === undefined) return noTracking(next, branch, output);
  const joined = join(next, name, target, flags);
  return { ...joined, output: [...output, ...joined.output] };
};
