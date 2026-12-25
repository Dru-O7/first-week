import { siteAt } from '../github/site';
import type { Site } from '../github/site';
import { forward } from './branches';
import { historyOf, lastCommit, noted, tipOf } from './repo';
import type { Commit, Repo } from './repo';
import { NOT_HERE, beyond, done, refuse } from './result';
import type { Help, Result, Runner } from './result';

// The commands that talk to GitHub.

const short = (id: string): string => id.slice(0, 7);
const plural = (n: number): string => `${n} commit${n === 1 ? '' : 's'}`;
/** Git leaves out the ending when it says where something came from. */
const place = (url: string): string => url.replace(/\/+$/, '').replace(/\.git$/, '');

export const track = (repo: Repo, branch: string): Repo => (repo.upstream.includes(branch) ? repo : { ...repo, upstream: [...repo.upstream, branch] });

/** Adds the commits that belong to a branch and aren't here yet. */
function collect(have: readonly Commit[], from: readonly Commit[], tip: string | undefined, history: ReadonlySet<string>): readonly Commit[] {
  if (tip === undefined || have.some(({ id }) => id === tip)) return have;
  const missing = from.filter(({ id }) => history.has(id) && !have.some((commit) => commit.id === id));
  return [...have, ...missing].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** How a branch and its partner on GitHub differ, as `git status` and `git switch` say it. */
export function sinceGitHub(repo: Repo): readonly string[] {
  const theirs = repo.upstream.includes(repo.head) ? repo.tracking[repo.head] : undefined;
  const mine = repo.branches[repo.head];
  if (theirs === undefined || mine === undefined) return [];
  const [a, b] = [historyOf(repo, mine), historyOf(repo, theirs)];
  const [ahead, behind] = [[...a].filter((id) => !b.has(id)).length, [...b].filter((id) => !a.has(id)).length];
  const name = `'origin/${repo.head}'`;
  if (ahead > 0 && behind > 0) return [`Your branch and ${name} have diverged,`, `and have ${ahead} and ${behind} different commits each, respectively.`, '  (use "git pull" if you want to integrate the remote branch with yours)'];
  if (ahead > 0) return [`Your branch is ahead of ${name} by ${plural(ahead)}.`, '  (use "git push" to publish your local commits)'];
  if (behind > 0) return [`Your branch is behind ${name} by ${plural(behind)}, and can be fast-forwarded.`, '  (use "git pull" to update your local branch)'];
  return [`Your branch is up to date with ${name}.`];
}

const CONNECT: Help = { say: "This folder isn't connected to GitHub yet. Use `git remote add origin` and the address." };
const LOST = ["fatal: 'origin' does not appear to be a git repository"];

export const remote: Runner = (repo, words) => {
  const [verb, name, url, extra] = words;
  if (verb !== 'add' || extra !== undefined || name?.startsWith('-')) return refuse(repo, 'remote', [], NOT_HERE);
  const usage = 'usage: git remote add [<options>] <name> <url>';
  if (url === undefined) {
    const isUrl = name !== undefined && name.includes('/');
    return refuse(repo, 'remote', [usage], isUrl ? { say: 'Give the address a name first. Everyone uses `origin`.', fix: `git remote add origin ${name}` } : { say: 'Put `origin` and then the address after `git remote add`.' });
  }
  if (name !== 'origin') return refuse(repo, 'remote', [], { say: 'Call it `origin`, the name everyone uses.', fix: `git remote add origin ${url}` });
  if (repo.origin !== null) return refuse(repo, 'remote', ['error: remote origin already exists.'], { say: 'This folder is already connected.' });
  return done({ ...repo, origin: url }, 'remote');
};

const notFound = (repo: Repo, command: string, url: string): Result => refuse(repo, command, ['remote: Repository not found.', `fatal: repository '${url}/' not found`], { say: "GitHub has no repository at that address. Check it on the page." });

export const push: Runner = (repo, typed) => {
  const lease = typed.includes('--force-with-lease');
  const words = typed.filter((word) => word !== '--force-with-lease');
  if (words.includes('--force') || words.includes('-f')) return refuse(repo, 'push', [], { say: '`--force` never checks if somebody else pushed. `--force-with-lease` does.', fix: ['git push --force-with-lease', ...words.filter((word) => word !== '--force' && word !== '-f')].join(' ') });
  const flags = words.filter((word) => word.startsWith('-'));
  const [to, branch, extra] = words.filter((word) => !word.startsWith('-'));
  const { head, origin } = repo;
  if (flags.some((flag) => flag !== '-u' && flag !== '--set-upstream') || extra !== undefined || branch?.includes(':')) return refuse(repo, 'push', [], NOT_HERE);
  if (to !== undefined && to !== 'origin') return refuse(repo, 'push', [`fatal: '${to}' does not appear to be a git repository`], { say: 'Say where to send it first. GitHub is called `origin` here.', fix: `git push -u origin ${branch ?? (tipOf(repo, to) ? to : head)}` });
  if (branch === undefined) {
    if (origin === null) return refuse(repo, 'push', to === undefined ? ['fatal: No configured push destination.'] : LOST, CONNECT);
    if (!repo.upstream.includes(head)) return refuse(repo, 'push', [`fatal: The current branch ${head} has no upstream branch.`], { say: "This branch isn't on GitHub yet, so say where it goes.", fix: `git push -u origin ${head}` });
  }
  const name = branch ?? head;
  const mine = tipOf(repo, name);
  if (!mine) {
    if (name === 'HEAD') return beyond(repo, 'push', 'Real Git knows that too, but here you say the name of the branch.');
    if (Object.hasOwn(repo.tags, name)) return beyond(repo, 'push', NOT_HERE.say);
    const near = name === head ? { say: "There's nothing to send yet. Make a commit first." } : { say: `There's no branch called \`${name}\` here.`, fix: `git push -u origin ${head}` };
    return refuse(repo, 'push', [`error: src refspec ${name} does not match any`, `error: failed to push some refs to '${origin ?? 'origin'}'`], near);
  }
  if (origin === null) return refuse(repo, 'push', LOST, CONNECT);
  const [key, site] = siteAt(repo.online, origin) ?? [];
  if (key === undefined || site === undefined) return notFound(repo, 'push', origin);

  const theirs = Object.hasOwn(site.branches, name) ? site.branches[name] : undefined;
  const history = historyOf(repo, mine.id);
  const rewritten = theirs !== undefined && !history.has(theirs);
  if (rewritten && lease && repo.tracking[name] !== theirs) return refuse(repo, 'push', [`To ${origin}`, ` ! [rejected]        ${name} -> ${name} (stale info)`, `error: failed to push some refs to '${origin}'`], { say: 'Somebody else pushed to this branch, so Git stops here. That is what the lease is for.' });
  if (rewritten && !lease) {
    const seen = repo.commits.some(({ id }) => id === theirs);
    return refuse(repo, 'push', [`To ${origin}`, ` ! [rejected]        ${name} -> ${name} (${seen ? 'non-fast-forward' : 'fetch first'})`, `error: failed to push some refs to '${origin}'`], seen ? { say: 'You changed commits that GitHub already has, so a normal push would mix up both versions.' } : { say: "GitHub has commits that you don't have yet. Get them first.", fix: 'git pull' });
  }
  const linked = flags.length > 0 ? [`branch '${name}' set up to track 'origin/${name}'.`] : [];
  const next: Repo = { ...(flags.length > 0 ? track(repo, name) : repo), tracking: { ...repo.tracking, [name]: mine.id } };
  if (theirs === mine.id) return done(next, 'push', ['Everything up-to-date', ...linked]);
  const sent: Site = { ...site, commits: collect(site.commits, repo.commits, mine.id, history), branches: { ...site.branches, [name]: mine.id } };
  const row = rewritten ? ` + ${short(theirs)}...${short(mine.id)} ${name} -> ${name} (forced update)` : theirs === undefined ? ` * [new branch]      ${name} -> ${name}` : `   ${short(theirs)}..${short(mine.id)}  ${name} -> ${name}`;
  return done({ ...next, online: { ...repo.online, [key]: sent } }, 'push', [`To ${origin}`, row, ...linked]);
};

/** Brings the commits of some branches here, without touching the folder. */
function bring(repo: Repo, site: Site, names: readonly string[], origin: string, asked: string | undefined): { repo: Repo; output: readonly string[] } {
  const news = names.filter((name) => repo.tracking[name] !== site.branches[name]).sort();
  const wide = Math.max(10, ...news.map((name) => name.length), asked?.length ?? 0);
  let { commits } = repo;
  for (const name of news) commits = collect(commits, site.commits, site.branches[name], historyOf(site, site.branches[name]));
  const rows = news.map((name) => {
    const old = repo.tracking[name];
    return `${old === undefined ? ' * [new branch]     ' : `   ${short(old)}..${short(site.branches[name] ?? '')} `} ${name.padEnd(wide)} -> origin/${name}`;
  });
  const all = [...(asked === undefined ? [] : [` * branch            ${asked.padEnd(wide)} -> FETCH_HEAD`]), ...rows];
  return {
    repo: { ...repo, commits, tracking: { ...repo.tracking, ...Object.fromEntries(news.map((name) => [name, site.branches[name] ?? ''])) } },
    output: all.length > 0 ? [`From ${place(origin)}`, ...all] : [],
  };
}

export const fetch: Runner = (repo, words) => {
  const [from, extra] = words;
  const { origin } = repo;
  if (from?.startsWith('-') || extra !== undefined) return refuse(repo, 'fetch', [], NOT_HERE);
  if (origin === null) return from === undefined ? beyond(repo, 'fetch', CONNECT.say) : refuse(repo, 'fetch', [`fatal: '${from}' does not appear to be a git repository`], CONNECT);
  if (from !== undefined && from !== 'origin') return refuse(repo, 'fetch', [`fatal: '${from}' does not appear to be a git repository`], { say: 'GitHub is called `origin` here.', fix: 'git fetch' });
  const site = siteAt(repo.online, origin)?.[1];
  if (!site) return notFound(repo, 'fetch', origin);
  const got = bring(repo, site, Object.keys(site.branches), origin, undefined);
  return done(got.repo, 'fetch', got.output);
};

export const pull: Runner = (repo, words) => {
  const [from, branch, extra] = words;
  const { head, origin, merging } = repo;
  if (words.some((word) => word.startsWith('-')) || extra !== undefined) return refuse(repo, 'pull', [], NOT_HERE);
  if (merging) return refuse(repo, 'pull', [merging.open.length > 0 ? 'error: Pulling is not possible because you have unmerged files.' : 'fatal: You have not concluded your merge (MERGE_HEAD exists).'], { say: 'Finish the merge you started first.' });
  const lost = 'There is no tracking information for the current branch.';
  if (origin === null) return refuse(repo, 'pull', from === undefined ? [lost] : [`fatal: '${from}' does not appear to be a git repository`], CONNECT);
  if (from !== undefined && from !== 'origin') return refuse(repo, 'pull', [`fatal: '${from}' does not appear to be a git repository`], { say: 'GitHub is called `origin` here.', fix: `git pull origin ${branch ?? from}` });
  const site = siteAt(repo.online, origin)?.[1];
  if (!site) return notFound(repo, 'pull', origin);
  if (branch !== undefined && !Object.hasOwn(site.branches, branch)) return refuse(repo, 'pull', [`fatal: couldn't find remote ref ${branch}`], { say: `GitHub has no branch called \`${branch}\`.` });

  const got = bring(repo, site, branch === undefined ? Object.keys(site.branches) : [branch], origin, branch);
  if (branch === undefined && !repo.upstream.includes(head)) {
    const why = from === undefined ? lost : "You asked to pull from the remote 'origin', but did not specify";
    return refuse(got.repo, 'pull', [...got.output, why], Object.hasOwn(site.branches, 'main') ? { say: `GitHub doesn't know \`${head}\` yet, so there's nothing to get for it.` } : { say: 'GitHub has no commits yet. Send yours first.', fix: `git push -u origin ${head}` });
  }
  const theirs = got.repo.commits.find(({ id }) => id === site.branches[branch ?? head]);
  const mine = lastCommit(got.repo);
  if (!theirs || !mine) return refuse(repo, 'pull', [], NOT_HERE);
  if (historyOf(got.repo, mine.id).has(theirs.id)) return done(got.repo, 'pull', [...got.output, 'Already up to date.']);
  if (!historyOf(got.repo, theirs.id).has(mine.id)) return refuse(got.repo, 'pull', [...got.output, 'fatal: Need to specify how to reconcile divergent branches.'], { say: 'You and GitHub both have new commits, so Git stops here.' });
  const moved = forward(got.repo, 'pull', mine, theirs, ['pull', ...words].join(' '));
  return { ...moved, command: 'pull', output: [...got.output, ...moved.output] };
};

export const clone: Runner = (repo, words) => {
  const [url, named, extra] = words;
  if (words.some((word) => word.startsWith('-')) || extra !== undefined) return refuse(repo, 'clone', [], NOT_HERE);
  if (url === undefined) return refuse(repo, 'clone', ['fatal: You must specify a repository to clone.'], { say: 'Put the address of the project after `git clone`.' });
  const [key, site] = siteAt(repo.online, url) ?? [];
  if (key === undefined || site === undefined) return notFound(repo, 'clone', url);
  if (repo.started) return refuse(repo, 'clone', [], { say: "You're already inside a project, so you don't need another copy." });
  const main = site.branches['main'];
  const files = site.commits.find(({ id }) => id === main)?.files ?? {};
  const output = [`Cloning into '${named ?? site.name}'...`, ...(main === undefined ? ['warning: You appear to have cloned an empty repository.'] : [])];
  const copy: Repo = { ...repo, started: true, folder: files, staged: files, commits: site.commits, branches: main === undefined ? {} : { main }, head: 'main', merging: null, origin: url, tracking: site.branches, upstream: ['main'] };
  return done(noted(copy, `clone: from ${url}`), 'clone', output);
};
