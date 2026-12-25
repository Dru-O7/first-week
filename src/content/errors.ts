import type { GitProblem, Situation } from '../game/index';

export interface Help {
  readonly say: string;
  readonly fix: string | null; // a command, ready to run
}

/** Lookups the app provides, because content holds no logic of its own. */
export interface HelpContext {
  readonly situation: Situation;
  readonly line: string;
  readonly nearestCommand: (typed: string) => string | null;
  readonly nearestPath: (typed: string) => string | null;
  readonly nearestBranch: (typed: string) => string | null;
  readonly replace: (from: string, to: string) => string; // the typed line with one word changed
}

const help = (say: string, fix: string | null = null): Help => ({ say, fix });
const code = (text: string): string => `\`${text.replace(/`/g, "'")}\``;

type Explain<K extends GitProblem['kind']> = (problem: Extract<GitProblem, { kind: K }>, c: HelpContext) => Help;

function unknownPath(spec: string, command: string, c: HelpContext): Help {
  const near = c.nearestPath(spec);
  if (near !== null) return help(`There's no ${code(spec)}. Did you mean ${code(near)}?`, c.replace(spec, near));
  if (command === 'commit') return help('Put the whole message in quotes, like `git commit -m "take that"`.');
  if (command === 'restore' || command === 'checkout') return help(`Git isn't tracking ${code(spec)}, so it has no saved version to bring back.`);
  return help(`There's no file or folder called ${code(spec)}.`, command === 'add' ? 'git add .' : null);
}

function unknownRevision(name: string, c: HelpContext): Help {
  const near = c.nearestBranch(name);
  if (near !== null) return help(`There's no ${code(name)}. Did you mean ${code(near)}?`, c.replace(name, near));
  const path = c.nearestPath(name);
  if (path !== null) return help(`There's no ${code(name)}. Did you mean ${code(path)}?`, c.replace(name, path));
  return help(`Git doesn't know a branch or commit called ${code(name)}. List the branches to see what's there.`, 'git branch');
}

function nothingStaged(unstaged: number, untracked: number, s: Situation): Help {
  if (unstaged + untracked === 0) return help('Nothing has changed since your last commit. End the turn to get new files.', s.phase === 'fight' ? 'end' : null);
  return help('Nothing is staged yet. Use `git add` first.', 'git add .');
}

const EXPLAIN: { readonly [K in GitProblem['kind']]: Explain<K> } = {
  'not-git': ({ typed }) => help(`This dungeon only speaks Git, and ${code(typed)} isn't Git. Commands start with ${code('git')}.`, 'git status'),
  'bad-quotes': () => help('A quote was opened and never closed. Put one at the end of your message.'),
  'unknown-command': ({ typed }, c) => {
    const near = c.nearestCommand(typed);
    return near === null ? help(`Git has no command called ${code(typed)}.`, 'git status') : help(`Did you mean ${code(`git ${near}`)}?`, c.replace(typed, near));
  },
  'unused-command': () => help("You won't need it to win here."),
  'unsupported-option': () => help('Try the command without that option.'),
  usage: ({ command }) => command === 'add' ? help('Say what to add. A dot means everything.', 'git add .') : help(command === 'stash' ? 'Here the stash knows `push`, `pop`, `drop` and `list`.' : 'Something is missing from that command.'),
  'ignored-path': ({ path }) => help(`${code(path)} is on the ignore list, so Git leaves it alone.`),
  pathspec: ({ spec, command }, c) => unknownPath(spec, command, c),
  'bad-revision': ({ name }, c) => unknownRevision(name, c),
  'needs-detach': ({ name }) => help(`${code(name)} is a commit, not a branch. \`--detach\` lets you visit it without a branch.`, `git switch --detach ${name}`),
  'nothing-staged': ({ unstaged, untracked }, c) => nothingStaged(unstaged, untracked, c.situation),
  'empty-message': () => help('Every commit needs a message. Add one with `-m`.'),
  'amend-empty': () => help('Amending would leave this commit with no changes in it.'),
  'would-overwrite': ({ paths, untracked, by }) => {
    const file = code(paths[0] ?? 'a file');
    if (untracked) return help(`${file} isn't tracked, and this would overwrite it. Commit it or remove it first.`);
    if (by === 'checkout') return help(`${file} is different on that branch. Commit it or stash it, then switch.`, 'git stash');
    if (by === 'stash') return help(`You've changed ${file} again since you stashed it. Commit the new change, then pop.`);
    return help(`You have uncommitted changes in ${file}. Commit them or stash them first.`, 'git stash');
  },
  conflict: ({ paths }) => help(`Both sides changed ${code(paths[0] ?? 'a file')}. Pick the line you want to keep.`),
  'solved-before': () => help('You solved this conflict before, so Git did it for you. Commit to finish.', 'git commit --no-edit'),
  'no-stash': () => help('The stash is empty. `git stash` puts uncommitted changes there.'),
  unmerged: ({ paths }) => help(`${code(paths[0] ?? 'A file')} still has two versions. Pick one, stage it, then commit.`),
  'in-progress': ({ operation }) => help(`A ${operation} is only half done. Finish it with ${operation === 'rebase' ? '`--continue`' : 'a commit'}, or go back.`, `git ${operation} --abort`),
  'nothing-in-progress': ({ operation }) => help(`There's no ${operation} going on, so there's nothing to finish or abort.`),
  'index-not-clean': () => help('You have staged changes. Commit them or stash them, then try again.', 'git stash'),
  'clean-needs-force': () => help('Deleted files are gone for good, so Git wants `-f` to be sure.', 'git clean -f'),
  'branch-exists': ({ name }) => help(`There's already a branch called ${code(name)}. You can switch to it.`, `git switch ${name}`),
  'bad-branch-name': () => help("Branch names can't have spaces or special characters. Try dashes."),
  'branch-in-use': ({ name }) => help(`You're standing on ${code(name)}. Switch to another branch first.`),
  'branch-not-merged': ({ name }) => help(`${code(name)} has commits that aren't here yet. \`-D\` deletes it anyway.`, `git branch -D ${name}`),
  'not-fast-forward': () => help('Both branches have new commits, so this needs a real merge.'),
  'unrelated-histories': () => help('These two share no commits, so Git has nothing to compare.'),
  'empty-revert': () => help('That change is already gone, so there is nothing to undo.'),
  'revert-merge': () => help('Undoing a merge needs extra options that this dungeon leaves out.'),
  'empty-pick': () => help('That change is already here, so there is nothing to commit. Skip it.', 'git cherry-pick --skip'),
  'pick-merge': () => help('That one is a merge commit. Pick one of the commits it brought together.'),
  'not-clean': ({ staged, command }) => help(`A ${command === 'pull' ? 'pull with `--rebase`' : 'rebase'} needs a clean working tree. ${staged ? 'You have staged changes.' : 'You have uncommitted changes.'} Stash them first.`, 'git stash'),
  'rebase-goes-on': () => help('Nothing is left to commit here. Let the rebase go on.', 'git rebase --continue'),
  'no-tracking': ({ branch, command }) => branch === null
    ? help("You're not on a branch, so Git doesn't know what to bring in.", 'git switch main')
    : help(`${code(branch)} has no partner on the remote. Name a branch${command === 'pull' ? ', like `git pull origin main`' : ''}.`),
  'tag-exists': ({ name }) => help(`${code(name)} is taken, and tags don't move. Pick another name.`),
  'rm-has-changes': ({ path }) => help(`${code(path)} has changes that aren't saved anywhere. Use \`-f\` to delete it anyway.`, `git rm -f ${path}`),
  'push-rejected': () => help('Someone pushed before you. Run `git pull`, then push again.', 'git pull'),
  'no-remote': () => help("This repository has no remote, so there's nowhere to push."),
  'no-upstream': ({ branch }) => help("This branch isn't on the remote yet.", `git push --set-upstream origin ${branch}`),
  'detached-push': () => help("You're not on a branch, so Git doesn't know what to push."),
};

export function explainProblem(problem: GitProblem, context: HelpContext): Help {
  const explain = EXPLAIN[problem.kind] as Explain<GitProblem['kind']>;
  return explain(problem, context);
}
