import { changes, folderChanges, get, historyOf, lastCommit, noted, put, resolve, savedFiles, tipOf } from './repo';
import type { Commit, Files, Merging, Repo } from './repo';
import { NOT_HERE, badName, beyond, done, look, plainName, refuse } from './result';
import type { Help, Result, Runner } from './result';
import { sinceGitHub, track } from './remote';
import { save, stat } from './save';
import { closest } from './words';

const simple = (name: string): boolean => /^[A-Za-z0-9][\w./-]*$/.test(name);

const noBranch = (repo: Repo, name: string, command: string): Help => {
  const near = closest(name, Object.keys(repo.branches).filter((branch) => branch !== repo.head));
  return { say: `There's no branch called \`${name}\`.`, ...(near === undefined ? {} : { fix: `${command} ${near}` }) };
};

interface Move {
  readonly folder: Files;
  readonly staged: Files;
  /** Files with unsaved changes, and new files, that would be lost. */
  readonly changed: readonly string[];
  readonly fresh: readonly string[];
}

/** Changes the folder from one commit to another, and takes unsaved work along where nothing gets lost. */
export function moveTo(repo: Repo, target: Files): Move {
  const from = savedFiles(repo);
  let { folder, staged } = repo;
  const [changed, fresh]: [string[], string[]] = [[], []];
  for (const { name } of changes(from, target)) {
    const [then, next, picked, now] = [get(from, name), get(target, name), get(staged, name), get(folder, name)];
    if (picked === next) continue;
    // A file that's missing in the folder has nothing to lose.
    if (picked === then && (now === picked || now === undefined)) {
      folder = put(folder, name, next);
      staged = put(staged, name, next);
    } else if (picked === undefined) fresh.push(name);
    else changed.push(name);
  }
  return { folder, staged, changed, fresh };
}

function blocked(repo: Repo, command: 'switch' | 'merge', { changed, fresh }: Move): Result | null {
  const verb = command === 'switch' ? 'checkout' : 'merge';
  const before = command === 'switch' ? 'switch branches' : 'merge';
  const names = [...changed, ...fresh];
  if (names.length === 0) return null;
  const output = [
    ...(changed.length > 0 ? [`error: Your local changes to the following files would be overwritten by ${verb}:`, ...changed.map((name) => `\t${name}`), `Please commit your changes or stash them before you ${before}.`] : []),
    ...(fresh.length > 0 ? [`error: The following untracked working tree files would be overwritten by ${verb}:`, ...fresh.map((name) => `\t${name}`), `Please move or remove them before you ${before}.`] : []),
    'Aborting',
  ];
  return refuse(repo, command, output, { say: `You would lose your changes in \`${names[0] ?? ''}\`. Save them first.` });
}

function create(repo: Repo, command: 'switch' | 'branch', name: string, at: string | undefined): Result {
  if (!badName(name) && !simple(name)) return plainName(repo, command);
  if (badName(name)) return refuse(repo, command, [`fatal: '${name}' is not a valid branch name`], { say: 'A branch name has no spaces. Use a dash, like `my-branch`.' });
  if (Object.hasOwn(repo.branches, name)) {
    return refuse(repo, command, [`fatal: a branch named '${name}' already exists`], { say: `There already is a branch called \`${name}\`.`, ...(name === repo.head ? {} : { fix: `git switch ${name}` }) });
  }
  const branches = at === undefined ? repo.branches : { ...repo.branches, [name]: at };
  return command === 'switch' ? done(noted({ ...repo, branches, head: name }, `checkout: moving from ${repo.head} to ${name}`), command, [`Switched to a new branch '${name}'`]) : done({ ...repo, branches }, command);
}

export const switchTo: Runner = (repo, words) => {
  const [first, name, extra] = words;
  if (first === undefined) return refuse(repo, 'switch', ['fatal: missing branch or commit argument'], { say: 'Put a branch name after `git switch`.' });
  const merging = refuse(repo, 'switch', ['fatal: cannot switch branch while merging'], { say: 'Finish the merge first.' });
  if (first === '-c') {
    if (name === undefined) return refuse(repo, 'switch', ["error: switch `c' requires a value"], { say: 'Put a name for the branch after `git switch -c`.' });
    const from = extra === undefined || words.length > 3 ? undefined : resolve(repo, extra);
    if (from && repo.merging) return merging;
    if (from) {
      const made = create(repo, 'switch', name, from.id);
      const move = moveTo(repo, from.files);
      return made.kind !== 'done' ? made : (blocked(repo, 'switch', move) ?? arrive({ ...made.repo, folder: move.folder, staged: move.staged }, made.output));
    }
    if (extra !== undefined && /^HEAD@/.test(extra)) return beyond(repo, 'switch', "Git doesn't remember a step like that. Look at `git reflog`.");
    if (extra !== undefined) return refuse(repo, 'switch', [`fatal: invalid reference: ${extra}`], { say: 'A branch name has no spaces.', fix: `git switch -c ${words.slice(1).join('-')}` });
    const made = create(repo, 'switch', name, repo.branches[repo.head]);
    return repo.merging && made.kind === 'done' ? merging : made;
  }
  if (first.startsWith('-')) return refuse(repo, 'switch', [], NOT_HERE);
  if (name !== undefined) return refuse(repo, 'switch', ['fatal: only one reference expected'], { say: 'Name one branch only.' });
  if (first.startsWith('origin/') && Object.hasOwn(repo.tracking, first.slice(7))) return refuse(repo, 'switch', [`fatal: a branch is expected, got remote branch '${first}'`], { say: 'Leave out `origin/`.', fix: `git switch ${first.slice(7)}` });
  // A branch that's only on GitHub so far gets a copy here.
  const fresh = !Object.hasOwn(repo.branches, first) && Object.hasOwn(repo.tracking, first);
  const target = fresh ? repo.commits.find(({ id }) => id === repo.tracking[first]) : tipOf(repo, first);
  if (!target && resolve(repo, first)) return beyond(repo, 'switch', 'That is a commit, and `git switch` only goes to branches.');
  if (!target) return refuse(repo, 'switch', [`fatal: invalid reference: ${first}`], noBranch(repo, first, 'git switch'));
  if (first === repo.head && !repo.merging) return done(noted(repo, `checkout: moving from ${first} to ${first}`), 'switch', [...carried(repo), `Already on '${first}'`, ...sinceGitHub(repo)]);
  if (repo.merging) return merging;
  const move = moveTo(repo, target.files);
  const moved: Repo = { ...repo, head: first, folder: move.folder, staged: move.staged };
  const next = noted(fresh ? track({ ...moved, branches: { ...repo.branches, [first]: target.id } }, first) : moved, `checkout: moving from ${repo.head} to ${first}`);
  return blocked(repo, 'switch', move) ?? done(next, 'switch', [...carried(next), ...(fresh ? [`branch '${first}' set up to track 'origin/${first}'.`, `Switched to a new branch '${first}'`] : [`Switched to branch '${first}'`, ...sinceGitHub(next)])]);
};

const arrive = (repo: Repo, output: readonly string[]): Result => done(repo, 'switch', [...carried(repo), ...output]);
/** The unsaved work that came along, as Git lists it. */
export const carried = (repo: Repo): readonly string[] =>
  changes(savedFiles(repo), repo.folder).flatMap(({ name, kind }) => (get(repo.staged, name) === undefined && kind === 'new' ? [] : [`${{ new: 'A', changed: 'M', deleted: 'D' }[kind]}\t${name}`]));

export const branch: Runner = (repo, words) => {
  const [name, extra] = words;
  if (name === '-d' || name === '--delete') return remove(repo, words.slice(1));
  if (name?.startsWith('-') || extra !== undefined) return refuse(repo, 'branch', [], NOT_HERE);
  if (name === undefined) return look(repo, 'branch', Object.keys(repo.branches).sort().map((one) => `${one === repo.head ? '*' : ' '} ${one}`));
  const at = repo.branches[repo.head];
  if (at === undefined) return refuse(repo, 'branch', [`fatal: not a valid object name: '${repo.head}'`], { say: 'Make a first commit before you make a branch.' });
  return create(repo, 'branch', name, at);
};

function remove(repo: Repo, names: readonly string[]): Result {
  const [name, extra] = names;
  if (name === undefined) return refuse(repo, 'branch', ['fatal: branch name required'], { say: 'Put a branch name after `git branch -d`.' });
  if (name.startsWith('-') || extra !== undefined) return refuse(repo, 'branch', [], NOT_HERE);
  if (name === repo.head) return refuse(repo, 'branch', [`error: cannot delete branch '${name}' used by worktree at '~/project'`], { say: "You can't delete the branch you're on. Go to another one first." });
  const tip = tipOf(repo, name);
  if (!tip) return refuse(repo, 'branch', [`error: branch '${name}' not found`], noBranch(repo, name, 'git branch -d'));
  const here = historyOf(repo, lastCommit(repo)?.id).has(tip.id);
  const partner = repo.upstream.includes(name) ? repo.tracking[name] : undefined;
  const sent = partner !== undefined && historyOf(repo, partner).has(tip.id);
  if (!(partner === undefined ? here : sent)) return refuse(repo, 'branch', [`error: the branch '${name}' is not fully merged`], { say: `\`${name}\` has commits that aren't merged yet, and they would get lost.` });
  const warning = partner !== undefined && !here ? [`warning: deleting branch '${name}' that has been merged to`, `         'refs/remotes/origin/${name}', but not yet merged to HEAD`] : [];
  const branches = Object.fromEntries(Object.entries(repo.branches).filter(([key]) => key !== name));
  return done({ ...repo, branches, upstream: repo.upstream.filter((one) => one !== name) }, 'branch-delete', [...warning, `Deleted branch ${name} (was ${tip.id.slice(0, 7)}).`]);
}

/** Joins two versions of a file. The game's files only ever clash in one place, so what's equal around it is kept. */
function clash(ours: string, theirs: string, name: string): string {
  const [a, b] = [ours.split('\n'), theirs.split('\n')];
  let start = 0;
  while (start < Math.min(a.length, b.length) - 1 && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end += 1;
  const middle = (lines: readonly string[]): readonly string[] => lines.slice(start, lines.length - end);
  return [...a.slice(0, start), '<<<<<<< HEAD', ...middle(a), '=======', ...middle(b), `>>>>>>> ${name}`, ...a.slice(a.length - end)].join('\n');
}

/** Moves the branch along to a newer commit that already holds everything it has. */
export function forward(repo: Repo, command: 'merge' | 'pull', ours: Commit, other: Commit, what: string): Result {
  const move = moveTo(repo, other.files);
  const next = noted({ ...repo, folder: move.folder, staged: move.staged, branches: { ...repo.branches, [repo.head]: other.id } }, `${what}: Fast-forward`);
  return blocked(repo, 'merge', move) ?? done(next, command, [`Updating ${ours.id.slice(0, 7)}..${other.id.slice(0, 7)}`, 'Fast-forward', ...stat(ours.files, other.files)]);
}

export const merge: Runner = (repo, words) => {
  const [name, extra] = words;
  if (name === '--abort' && extra === undefined) return abort(repo);
  if (name?.startsWith('-') || extra !== undefined) return refuse(repo, 'merge', [], NOT_HERE);
  if (name === undefined) return refuse(repo, 'merge', ['fatal: No remote for the current branch.'], { say: 'Put a branch name after `git merge`.' });
  if (repo.merging) return refuse(repo, 'merge', [repo.merging.open.length > 0 ? 'error: Merging is not possible because you have unmerged files.' : 'fatal: You have not concluded your merge (MERGE_HEAD exists).'], { say: 'Finish the merge you started first.' });
  const other = name.startsWith('origin/') ? resolve(repo, name) : tipOf(repo, name);
  const ours = lastCommit(repo);
  if (!other && resolve(repo, name)) return beyond(repo, 'merge', 'Real Git can merge any commit, but here you merge a branch by its name.');
  if (!other) return refuse(repo, 'merge', [`merge: ${name} - not something we can merge`], noBranch(repo, name, 'git merge'));
  if (!ours) return refuse(repo, 'merge', [], NOT_HERE);
  const [mine, others] = [historyOf(repo, ours.id), historyOf(repo, other.id)];
  if (mine.has(other.id)) return done(repo, 'merge', ['Already up to date.']);

  if (others.has(ours.id)) return forward(repo, 'merge', ours, other, `merge ${name}`);

  const picked = changes(ours.files, repo.staged).map((change) => change.name);
  if (picked.length > 0) return refuse(repo, 'merge', ['error: Your local changes to the following files would be overwritten by merge:', `  ${picked.join(' ')}`], { say: 'Something is still staged. Commit it before you merge.' });
  const shared = repo.commits.filter(({ id }) => mine.has(id) && others.has(id)).at(-1);
  if (!shared) return refuse(repo, 'merge', ['fatal: refusing to merge unrelated histories'], { say: 'These two have no commit in common.' });
  const base = shared.files;
  let merged = ours.files;
  const files: Record<string, Merging['files'][string]> = {};
  for (const { name: file } of changes(ours.files, other.files)) {
    const [before, a, b] = [get(base, file), get(ours.files, file), get(other.files, file)];
    if (before === b) continue;
    if (before !== a && before !== undefined && (a === undefined || b === undefined)) return beyond(repo, 'merge', `One side deleted \`${file}\` and the other changed it. We don't need that here.`);
    if (before === a) merged = put(merged, file, b);
    else {
      merged = put(merged, file, clash(a ?? '', b ?? '', name));
      files[file] = { ...(before === undefined ? {} : { base: before }), ours: a ?? '', theirs: b ?? '' };
    }
  }
  const move = moveTo(repo, merged);
  const stop = blocked(repo, 'merge', move);
  if (stop) return stop;
  const open = Object.keys(files).sort();
  if (open.length === 0) {
    const saved = save({ ...repo, folder: move.folder, staged: move.staged }, `Merge ${name.startsWith('origin/') ? 'remote-tracking ' : ''}branch '${name}'${repo.head === 'main' ? '' : ` into ${repo.head}`}`, other.id, `merge ${name}: Merge made by the 'ort' strategy.`);
    return done(saved.repo, 'merge', ["Merge made by the 'ort' strategy.", ...stat(ours.files, merged)]);
  }
  const staged = open.reduce((all, file) => put(all, file, get(ours.files, file)), move.staged);
  return done({ ...repo, folder: move.folder, staged, merging: { other: other.id, name, files, open } }, 'merge', [
    ...open.flatMap((file) => [`Auto-merging ${file}`, `CONFLICT (${files[file]?.base === undefined ? 'add/add' : 'content'}): Merge conflict in ${file}`]),
    'Automatic merge failed; fix conflicts and then commit the result.',
  ]);
};

function abort(repo: Repo): Result {
  if (!repo.merging) return refuse(repo, 'merge', ['fatal: There is no merge to abort (MERGE_HEAD missing).'], { say: "You aren't in the middle of a merge." });
  const saved = savedFiles(repo);
  const { open } = repo.merging;
  const touched = changes(saved, repo.staged).map(({ name }) => name).filter((name) => !open.includes(name));
  const unsafe = touched.find((name) => folderChanges(repo).some((change) => change.name === name));
  if (unsafe !== undefined) return refuse(repo, 'merge', [`error: Entry '${unsafe}' not uptodate. Cannot merge.`, "fatal: Could not reset index file to revision 'HEAD'."], { say: `You changed \`${unsafe}\` after adding it. Add it again first.`, fix: `git add ${unsafe}` });
  const folder = [...open, ...touched].reduce((all, name) => put(all, name, get(saved, name)), repo.folder);
  return done(noted({ ...repo, folder, staged: saved, merging: null }, 'reset: moving to HEAD'), 'merge');
}
