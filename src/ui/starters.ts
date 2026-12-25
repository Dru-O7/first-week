import { suggestMessage } from '../app/index';
import type { RunView } from '../app/index';

/** A button that writes a command, or the start of one, into the box. */
export interface Starter {
  readonly label: string;
  readonly text: string;
}

const same = (line: string): Starter => ({ label: line, text: line });
const open = (label: string): Starter => ({ label, text: `${label} ` });

/** The commands that fit a room between fights. */
function inRoom({ offers, camp, phase, scene }: RunView): readonly Starter[] | null {
  if (offers.length > 0) return [...offers.map(({ path }) => same(`git add ${path}`)), same('skip')];
  if (camp?.pushed) return [same('rest'), open('edit'), open('git rm')];
  if (camp) return camp.behind ? [same('git pull'), same('git fetch'), same('git push')] : [same('git push')];
  if (phase === 'release') return [same('git tag v1.0'), same('git log --oneline')];
  return scene.kind === 'path' ? scene.doors.map((door) => same(`git switch ${door.branch}`)) : null;
}

/** The ways out of something that stopped halfway. */
function whilePaused({ paused }: RunView): readonly Starter[] | null {
  if (paused === null || paused === 'stash') return null;
  const goOn = paused === 'rebase' ? 'git rebase --continue' : 'git commit --no-edit';
  return [open('git add'), same(goOn), same(`git ${paused} --abort`), same('git status')];
}

export function startersFor(run: RunView, count: number): readonly Starter[] {
  const branching = run.act > 1 ? [open('git switch'), open('git merge'), same('git stash')] : [];
  const usual = [open('git add'), { label: 'git commit', text: `git commit -m "${suggestMessage(count)}"` }, ...branching, same('git diff'), same('git status')];
  return inRoom(run) ?? whilePaused(run) ?? usual;
}

const SHARING: readonly Starter[] = [same('git pull'), same('git fetch'), open('git cherry-pick'), open('git rebase'), same('git reflog')];
const MORE: readonly Starter[] = [
  open('git restore'),
  open('git restore --staged'),
  { label: 'git clean', text: 'git clean -f' },
  { label: 'git revert', text: 'git revert HEAD' },
  { label: 'git commit -am', text: 'git commit -am "fix"' },
  { label: 'git log', text: 'git log --oneline' },
  open('git switch'),
  open('git merge'),
  open('git reset'),
  same('git stash'),
  same('git stash pop'),
  { label: 'git commit --amend', text: 'git commit --amend --no-edit' },
];

/** Behind the "more" button. Act 3 puts its own commands first. */
export const extrasFor = (act: number): readonly Starter[] => (act > 2 ? [...SHARING, ...MORE] : MORE);
