import { folderChanges, get, stagedChanges } from './repo';
import type { Change, Repo } from './repo';
import { sinceGitHub } from './remote';

const row = ({ name, kind }: Change): string => `\t${{ new: 'new file:   ', changed: 'modified:   ', deleted: 'deleted:    ' }[kind]}${name}`;

export function status(repo: Repo): readonly string[] {
  const { merging } = repo;
  const staged = stagedChanges(repo);
  const loose = folderChanges(repo).filter(({ kind }) => kind !== 'new');
  const fresh = folderChanges(repo).filter(({ kind }) => kind === 'new');
  const open = merging?.open ?? [];
  const first = !Object.hasOwn(repo.branches, repo.head);
  const ahead = sinceGitHub(repo);
  const searching = repo.bisect ? [`You are currently bisecting, started from branch '${repo.head}'.`, '  (use "git bisect reset" to get back to the original branch)', ''] : [];
  const out = [repo.loose === null ? `On branch ${repo.head}` : `HEAD detached at ${repo.loose.slice(0, 7)}`, ...(repo.loose === null ? ahead : []), ...(ahead.length > 0 && repo.loose === null ? [''] : []), ...searching];
  if (first) out.push('', 'No commits yet', '');
  if (merging && open.length > 0) out.push('You have unmerged paths.', '  (fix conflicts and run "git commit")', '  (use "git merge --abort" to abort the merge)', '');
  else if (merging) out.push('All conflicts fixed but you are still merging.', '  (use "git commit" to conclude merge)', '');
  if (staged.length > 0) out.push('Changes to be committed:', ...(merging ? [] : [`  (use "git ${first ? 'rm --cached' : 'restore --staged'} <file>..." to unstage)`]), ...staged.map(row), '');
  if (open.length > 0) out.push('Unmerged paths:', '  (use "git add <file>..." to mark resolution)', ...open.map((name) => `\tboth ${get(merging?.files[name]?.base === undefined ? {} : repo.folder, name) === undefined ? 'added:     ' : 'modified:  '} ${name}`), '');
  if (loose.length > 0) {
    const verb = loose.some(({ kind }) => kind === 'deleted') ? 'add/rm' : 'add';
    out.push('Changes not staged for commit:', `  (use "git ${verb} <file>..." to update what will be committed)`, '  (use "git restore <file>..." to discard changes in working directory)', ...loose.map(row), '');
  }
  if (fresh.length > 0) out.push('Untracked files:', '  (use "git add <file>..." to include in what will be committed)', ...fresh.map(({ name }) => `\t${name}`), '');
  if (staged.length === 0 && !(merging && open.length === 0)) out.push(nothingStaged(first, loose.length + open.length > 0, fresh.length > 0));
  return out.at(-1) === '' ? out.slice(0, -1) : out;
}

function nothingStaged(first: boolean, loose: boolean, fresh: boolean): string {
  if (loose) return 'no changes added to commit (use "git add" and/or "git commit -a")';
  if (fresh) return 'nothing added to commit but untracked files present (use "git add" to track)';
  return first ? 'nothing to commit (create/copy files and use "git add" to track)' : 'nothing to commit, working tree clean';
}
