import type { Check, DeckFile, PuzzleDef, PuzzleId, PuzzleStep } from '../game/index';

const file = (path: string, line: string): DeckFile => ({ path, line });
const staged = (path: string, is = true): Check => ({ kind: 'staged', path, is });
const committed = (path: string, line: string | null): Check => ({ kind: 'committed', path, line });
const working = (path: string, line: string | null): Check => ({ kind: 'working', path, line });

const tip = (branch: string, path: string, line: string): Check => ({ kind: 'tip', branch, path, line });
const on = (branch: string): Check => ({ kind: 'on', branch });
const joined = (branch: string, is = true): Check => ({ kind: 'joined', branch, is });
const conflict = (path: string, is = true): Check => ({ kind: 'conflict', path, is });
const paused = (is = true): Check => ({ kind: 'paused', is });
const stashed = (count: number): Check => ({ kind: 'stashed', count });

const edit = (path: string, line: string): PuzzleStep => ({ kind: 'edit', path, line });
const run = (line: string): PuzzleStep => ({ kind: 'run', line });
const mate = (path: string, line: string, message: string): PuzzleStep => ({ kind: 'mate', path, line, message });
const fetched = (is = true): Check => ({ kind: 'fetched', is });
const count = (commits: number): Check => ({ kind: 'commits', count: commits });

const FIRE = ['fire/ember', 'fire/torch', 'fire/spark', 'fire/flare'] as const;
const GUARD = ['guard/oak', 'guard/iron', 'guard/shell', 'guard/wall'] as const;

const lessons: readonly PuzzleDef[] = [
  {
    id: 'folder',
    kind: 'lesson',
    name: 'One folder at a time',
    story: 'A commit made of files from one folder hits 50% harder. Stage the fire, leave the guard.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4'), file('fire/torch', 'burn 4'), file('guard/oak', 'block 4')],
      steps: [
        { kind: 'edit', path: 'fire/ember', line: 'burn 5' },
        { kind: 'edit', path: 'fire/torch', line: 'burn 3' },
        { kind: 'edit', path: 'guard/oak', line: 'block 5' },
      ],
      goals: [
        { say: 'Both `fire/` files are staged', all: [staged('fire/ember'), staged('fire/torch')] },
        { say: '`guard/oak` is not staged', all: [staged('guard/oak', false)] },
      ],
      hints: [{ when: [staged('guard/oak', false)], say: '`git add` takes a folder too. Give it the one you want.', command: 'git add fire/' }],
    }),
  },
  {
    id: 'clean',
    kind: 'lesson',
    name: 'Sweep up',
    story: 'A bug lies on the floor. Git has never tracked this file, so it can simply be cleaned away.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4')],
      steps: [{ kind: 'edit', path: 'typo.bug', line: 'hurt 3' }],
      goals: [{ say: '`typo.bug` is gone', all: [working('typo.bug', null), { kind: 'never', path: 'typo.bug' }] }],
      hints: [{ when: [staged('typo.bug', false)], say: '`git clean -f` deletes files Git isn\'t tracking.', command: 'git clean -f' }],
    }),
  },
  {
    id: 'diff',
    kind: 'lesson',
    name: 'Look closer',
    story: 'One card shows ??? instead of its line. Never commit what you haven\'t read.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/spark', 'burn 4')],
      steps: [{ kind: 'edit', path: 'fire/spark', line: 'hurt 5', hidden: true }],
      goals: [{ say: 'You have read `fire/spark`', all: [{ kind: 'read' }] }],
      hints: [{ when: [staged('fire/spark', false)], say: '`git diff` shows what changed, line by line.', command: 'git diff' }],
    }),
  },
  {
    id: 'restore',
    kind: 'lesson',
    name: 'Throw it back',
    story: 'Someone turned `fire/spark` into a bug. The committed version is still fine.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/spark', 'burn 4')],
      steps: [{ kind: 'edit', path: 'fire/spark', line: 'hurt 5' }],
      goals: [{ say: '`fire/spark` says `burn 4` again', all: [working('fire/spark', 'burn 4'), committed('fire/spark', 'burn 4')] }],
      hints: [
        { when: [staged('fire/spark', false)], say: '`git restore` puts the last saved version back.', command: 'git restore fire/spark' },
      ],
    }),
  },
  {
    id: 'unstage',
    kind: 'lesson',
    name: 'Second thoughts',
    story: 'Everything is staged at once. Take `guard/wall` back out, without losing the change.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4'), file('fire/blaze', 'burn 5'), file('guard/wall', 'block 4')],
      steps: [
        { kind: 'edit', path: 'fire/ember', line: 'burn 5' },
        { kind: 'edit', path: 'fire/blaze', line: 'burn 6' },
        { kind: 'edit', path: 'guard/wall', line: 'block 5' },
        { kind: 'run', line: 'git add .' },
      ],
      goals: [
        { say: 'Both `fire/` files are still staged', all: [staged('fire/ember'), staged('fire/blaze')] },
        { say: '`guard/wall` is changed but not staged', all: [staged('guard/wall', false), working('guard/wall', 'block 5')] },
      ],
      hints: [
        {
          when: [staged('fire/ember'), staged('guard/wall'), working('guard/wall', 'block 5')],
          say: '`git restore --staged` unstages a file and keeps your change.',
          command: 'git restore --staged guard/wall',
        },
      ],
    }),
  },
  // ---- Act 2 ----
  {
    id: 'merge',
    kind: 'lesson',
    name: 'Bring it over',
    story: 'Good work was committed on `forge`, but you stand on `main`. Bring it here.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4')],
      steps: [run('git switch -c forge'), edit('fire/ember', 'burn 7'), run('git commit -am "hotter"'), run('git switch main')],
      goals: [{ say: '`main` has the commit from `forge`', all: [tip('main', 'fire/ember', 'burn 7')] }],
      hints: [
        { when: [on('main')], say: '`git merge` brings another branch\'s commits into the one you\'re on.', command: 'git merge forge' },
        { when: [on('forge')], say: 'A merge changes the branch you stand on, so go to `main` first.', command: 'git switch main' },
      ],
    }),
  },
  {
    id: 'sides',
    kind: 'lesson',
    name: 'Two versions',
    story: '`main` and `forge` both changed `fire/ember`, so this merge stopped halfway. Keep the line that burns.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4')],
      steps: [
        run('git switch -c forge'), edit('fire/ember', 'burn 7'), run('git commit -am "hotter"'), run('git switch main'),
        edit('fire/ember', 'hurt 4'), run('git commit -am "oops"'), run('git merge forge'),
      ],
      goals: [
        { say: '`main` says `burn 7`', all: [tip('main', 'fire/ember', 'burn 7')] },
        { say: 'The merge is finished', all: [paused(false), joined('forge')] },
      ],
      hints: [
        { when: [conflict('fire/ember'), working('fire/ember', 'burn 7')], say: 'That\'s the right line. Stage it, so Git knows you\'ve decided.', command: 'git add fire/ember' },
        { when: [conflict('fire/ember')], say: '`--ours` is the branch you\'re on. `--theirs` is the one coming in.', command: 'git checkout --theirs fire/ember' },
        { when: [paused(), staged('fire/ember')], say: 'Everything is settled. A commit finishes the merge.', command: 'git commit --no-edit' },
        { when: [paused(false), joined('forge', false)], say: 'Start the merge again. This time you know what to keep.', command: 'git merge forge' },
      ],
    }),
  },
  {
    id: 'abort',
    kind: 'lesson',
    name: 'Never mind',
    story: 'Someone started merging `swamp` into `main`. Both of its lines are bugs, so call the whole thing off.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4'), file('guard/oak', 'block 4')],
      steps: [
        run('git switch -c swamp'), edit('fire/ember', 'hurt 6'), edit('guard/oak', 'hurt 2'), run('git commit -am "smells funny"'), run('git switch main'),
        edit('fire/ember', 'burn 5'), run('git commit -am "fresh air"'), run('git merge swamp'),
      ],
      goals: [{ say: 'No merge is going on, and `main` is as it was', all: [paused(false), on('main'), committed('fire/ember', 'burn 5'), working('guard/oak', 'block 4')] }],
      hints: [{ when: [paused()], say: '`git merge --abort` goes back to before the merge.', command: 'git merge --abort' }],
    }),
  },
  {
    id: 'stash',
    kind: 'lesson',
    name: 'Out of sight',
    story: 'You have unfinished work, and something is about to sweep this room. Put the work away without committing it.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4'), file('fire/torch', 'burn 4')],
      steps: [edit('fire/ember', 'burn 6'), edit('fire/torch', 'burn 5')],
      goals: [
        { say: 'Your work is in the stash', all: [stashed(1)] },
        { say: 'The working tree is clean', all: [working('fire/ember', 'burn 4'), working('fire/torch', 'burn 4')] },
      ],
      hints: [{ when: [stashed(0), working('fire/ember', 'burn 6')], say: '`git stash` puts your uncommitted changes away and leaves a clean tree.', command: 'git stash' }],
    }),
  },
  {
    id: 'pop',
    kind: 'lesson',
    name: 'Back again',
    story: 'The sweeping is over. Your unfinished `fire/ember` is still in the stash.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4')],
      steps: [edit('fire/ember', 'burn 6'), run('git stash')],
      goals: [{ say: '`fire/ember` says `burn 6` again, and the stash is empty', all: [working('fire/ember', 'burn 6'), stashed(0)] }],
      hints: [{ when: [stashed(1)], say: '`git stash pop` brings back what you put away last.', command: 'git stash pop' }],
    }),
  },
  {
    id: 'log',
    kind: 'lesson',
    name: 'Who did this?',
    story: 'One of these commits brought in `oops.bug`. Find it in the log and undo that one, not the newest.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4'), file('fire/torch', 'burn 4')],
      steps: [
        edit('fire/ember', 'burn 5'), run('git commit -am "warmer"'),
        edit('oops.bug', 'hurt 4'), run('git add oops.bug'), run('git commit -m "tiny cleanup"'),
        edit('fire/torch', 'burn 6'), run('git commit -am "brighter"'),
      ],
      goals: [
        { say: '`oops.bug` is gone from your current commit', all: [committed('oops.bug', null)] },
        { say: 'The good commits still count', all: [committed('fire/ember', 'burn 5'), committed('fire/torch', 'burn 6'), { kind: 'kept' }] },
      ],
      hints: [
        {
          when: [{ kind: 'kept' }, committed('oops.bug', 'hurt 4')],
          say: '`git log` lists commits and their ids. "tiny cleanup" sits one before HEAD.',
          command: 'git revert HEAD~1',
        },
      ],
    }),
  },
  {
    id: 'amend',
    kind: 'lesson',
    name: 'One more thing',
    story: 'You committed `fire/ember` and forgot `fire/torch`. Make them one commit, without adding a second one.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4'), file('fire/torch', 'burn 4')],
      steps: [edit('fire/ember', 'burn 6'), run('git commit -am "big fire"'), edit('fire/torch', 'burn 5')],
      goals: [
        { say: 'Both files are in your last commit', all: [committed('fire/ember', 'burn 6'), committed('fire/torch', 'burn 5')] },
        { say: 'There are still only two commits', all: [{ kind: 'commits', count: 2 }] },
      ],
      hints: [
        { when: [{ kind: 'commits', count: 2 }, staged('fire/torch', false), working('fire/torch', 'burn 5')], say: 'Stage the file you forgot.', command: 'git add fire/torch' },
        { when: [{ kind: 'commits', count: 2 }, staged('fire/torch')], say: '`--amend` replaces your last commit with a better one.', command: 'git commit --amend --no-edit' },
      ],
    }),
  },
  // ---- Act 3 ----
  {
    id: 'pick',
    kind: 'lesson',
    name: 'Just that one',
    story: 'The branch `nest` holds a good commit between two bugs. Bring only the good one to `main`.',
    room: 'lesson',
    build: () => ({
      files: [file('guard/oak', 'block 4')],
      steps: [
        run('git switch -c nest'),
        edit('shiny.bug', 'hurt 3'), run('git add .'), run('git commit -m "shiny thing"'),
        edit('fire/stolen', 'burn 9'), run('git add .'), run('git commit -m "borrowed fire"'),
        edit('button.bug', 'hurt 3'), run('git add .'), run('git commit -m "another shiny thing"'),
        run('git switch main'),
      ],
      goals: [
        { say: '`main` has `fire/stolen`', all: [tip('main', 'fire/stolen', 'burn 9')] },
        { say: 'No bug came along', all: [on('main'), committed('shiny.bug', null), committed('button.bug', null)] },
      ],
      hints: [
        { when: [on('main'), committed('fire/stolen', null), committed('shiny.bug', null)], say: '`git cherry-pick` copies one commit. `nest~1` is the one before the last.', command: 'git cherry-pick nest~1' },
        { when: [on('nest')], say: 'The copy lands on the branch you stand on, so go to `main` first.', command: 'git switch main' },
      ],
    }),
  },
  {
    id: 'fetch',
    kind: 'lesson',
    name: 'Any news?',
    story: 'A teammate has pushed something to `origin`. Find out what it is, without changing any of your files.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4')],
      remote: true,
      steps: [mate('fire/gift', 'burn 8', 'a gift')],
      goals: [{ say: 'You know everything that\'s on `origin`', all: [fetched()] }],
      hints: [{ when: [fetched(false)], say: '`git fetch` updates `origin/main`, and leaves your own branch alone.', command: 'git fetch' }],
    }),
  },
  {
    id: 'pull',
    kind: 'lesson',
    name: 'Bring it home',
    story: 'You and a teammate both committed. Get their work into your `main`, next to your own.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4')],
      remote: true,
      steps: [mate('fire/gift', 'burn 8', 'a gift'), edit('fire/ember', 'burn 6'), run('git commit -am "my own work"')],
      goals: [
        { say: '`main` has `fire/gift`', all: [tip('main', 'fire/gift', 'burn 8')] },
        { say: 'Your own commit is still there', all: [tip('main', 'fire/ember', 'burn 6')] },
      ],
      hints: [{ when: [on('main'), committed('fire/gift', null)], say: '`git pull` fetches, and then merges what came in.', command: 'git pull' }],
    }),
  },
  {
    id: 'rebase',
    kind: 'lesson',
    name: 'One straight line',
    story: '`main` moved on while you worked on `feature`. Put your commit on top of it, without a merge commit.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4'), file('guard/oak', 'block 4')],
      steps: [
        run('git switch -c feature'), edit('fire/ember', 'burn 7'), run('git commit -am "hotter"'),
        run('git switch main'), edit('guard/oak', 'block 6'), run('git commit -am "thicker"'), run('git switch feature'),
      ],
      goals: [
        { say: '`feature` builds on the newest `main`', all: [joined('main'), tip('feature', 'fire/ember', 'burn 7'), tip('feature', 'guard/oak', 'block 6')] },
        { say: 'There is no merge commit', all: [{ kind: 'straight' }] },
      ],
      hints: [
        { when: [on('feature'), joined('main', false), { kind: 'straight' }], say: '`git rebase main` copies your commits onto the end of `main`.', command: 'git rebase main' },
        { when: [on('main'), { kind: 'straight' }, tip('main', 'fire/ember', 'burn 4')], say: 'A rebase moves the branch you stand on. Go back to `feature`.', command: 'git switch feature' },
      ],
    }),
  },
  {
    id: 'reflog',
    kind: 'lesson',
    name: 'Nothing is ever lost',
    story: 'Someone deleted the branch `storm`. Its commit still exists, but no branch leads to it. Give it a name again.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4')],
      steps: [run('git switch -c storm'), edit('fire/ember', 'burn 9'), run('git commit -am "lightning"'), run('git switch main'), run('git branch -D storm')],
      goals: [{ say: 'The branch `storm` is back, with its commit', all: [tip('storm', 'fire/ember', 'burn 9')] }],
      hints: [{ when: [on('main'), count(1)], say: '`git reflog` lists where HEAD has been. `HEAD@{1}` is one step ago.', command: 'git branch storm HEAD@{1}' }],
    }),
  },
  {
    id: 'rescue',
    kind: 'lesson',
    name: 'Off the map',
    story: 'HEAD is detached, and you committed like that. No branch holds your work. Make one that does.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4')],
      steps: [run('git checkout --detach'), edit('fire/ember', 'burn 8'), run('git commit -am "drifting"')],
      goals: [{ say: 'A branch called `rescue` holds your commit', all: [tip('rescue', 'fire/ember', 'burn 8')] }],
      hints: [
        { when: [count(2)], say: '`git switch -c` makes a branch right where you are.', command: 'git switch -c rescue' },
        { when: [on('main'), count(1)], say: 'The reflog still knows your commit. Name it from here.', command: 'git branch rescue HEAD@{1}' },
      ],
    }),
  },
  {
    id: 'rewind',
    kind: 'lesson',
    name: 'Undo the undo',
    story: 'Someone ran `git reset --hard HEAD~2` on your branch, and two good commits are gone. Take the branch back to where it was.',
    room: 'lesson',
    build: () => ({
      files: [file('fire/ember', 'burn 4'), file('fire/torch', 'burn 4')],
      steps: [
        edit('fire/ember', 'burn 7'), run('git commit -am "good"'), edit('fire/torch', 'burn 8'), run('git commit -am "better"'),
        run('git reset --hard HEAD~2'),
      ],
      goals: [{ say: '`main` has both commits again', all: [tip('main', 'fire/ember', 'burn 7'), tip('main', 'fire/torch', 'burn 8'), count(3)] }],
      hints: [{ when: [on('main'), count(1)], say: '`HEAD@{1}` is where HEAD was before its last move. Reset to that.', command: 'git reset --hard HEAD@{1}' }],
    }),
  },
];

const incidents: readonly PuzzleDef[] = [
  {
    id: 'secret',
    kind: 'incident',
    name: 'Leaked secret',
    story: 'Someone ran `git add .` with a password file in the folder. Commit the fire, keep the secret out.',
    room: 'leaky-vault',
    build: (pick) => {
      const fire = pick(FIRE);
      const line = `burn ${pick([5, 6, 7])}`;
      return {
        files: [file(fire, 'burn 4'), file(pick(GUARD), 'block 4')],
        steps: [
          { kind: 'edit', path: fire, line },
          { kind: 'edit', path: 'secrets.env', line: `password=${pick(['hunter2', 'letmein', 'qwerty'])}` },
          { kind: 'run', line: 'git add .' },
        ],
        goals: [
          { say: `\`${fire}\` is committed as \`${line}\``, all: [committed(fire, line)] },
          { say: '`secrets.env` is in no commit, and not staged', all: [{ kind: 'never', path: 'secrets.env' }, staged('secrets.env', false)] },
        ],
        hints: [
          {
            when: [staged('secrets.env'), { kind: 'never', path: 'secrets.env' }],
            say: 'The secret is staged. Take it out before you commit.',
            command: 'git restore --staged secrets.env',
          },
          {
            when: [staged(fire), { kind: 'never', path: 'secrets.env' }],
            say: 'Only the fire is staged now, so it\'s safe to commit.',
            command: 'git commit -m "no secrets here"',
          },
          {
            when: [staged(fire, false), working(fire, line), { kind: 'never', path: 'secrets.env' }],
            say: 'Stage the fire on its own.',
            command: `git add ${fire}`,
          },
        ],
      };
    },
  },
  {
    id: 'release',
    kind: 'incident',
    name: 'Bad release',
    story: 'An old commit shipped a bug, and good work came after it. Undo that one commit without erasing history.',
    room: 'broken-altar',
    build: (pick) => {
      const bad = pick(FIRE);
      const later = pick(GUARD);
      const line = `hurt ${pick([3, 4, 5])}`;
      const twice = pick([true, false]);
      const back = twice ? 'HEAD~2' : 'HEAD~1';
      return {
        files: [file(bad, 'burn 4'), file(later, 'block 4'), file('ice/shard', 'chill 5')],
        steps: [
          { kind: 'edit', path: bad, line },
          { kind: 'run', line: `git commit -am "${pick(['faster fire', 'quick fix', 'trust me'])}"` },
          { kind: 'edit', path: later, line: 'block 6' },
          { kind: 'run', line: 'git commit -am "thicker walls"' },
          ...(twice ? ([{ kind: 'edit', path: 'ice/shard', line: 'chill 6' }, { kind: 'run', line: 'git commit -am "colder ice"' }] as const) : []),
        ],
        goals: [
          { say: `\`${bad}\` says \`burn 4\` in your current commit`, all: [committed(bad, 'burn 4')] },
          { say: `\`${later}\` still says \`block 6\``, all: [committed(later, 'block 6')] },
          { say: 'Every old commit is still in the history', all: [{ kind: 'kept' }] },
        ],
        hints: [
          {
            when: [{ kind: 'kept' }, committed(bad, line), committed(later, 'block 6'), staged(bad, false)],
            say: `\`git revert\` undoes one commit. \`${back}\` is ${twice ? 'two commits' : 'one commit'} before HEAD.`,
            command: `git revert ${back}`,
          },
        ],
      };
    },
  },
  // ---- Act 2 ----
  {
    id: 'wrong-branch',
    kind: 'incident',
    name: 'Wrong branch',
    story: 'The last commit on `main` was meant for `feature`. Move it there, and leave `main` as it was before.',
    room: 'crooked-bridge',
    build: (pick) => {
      const moved = pick(FIRE);
      const other = pick(GUARD);
      const line = `burn ${pick([6, 7, 8])}`;
      const ahead = pick([true, false]);
      const own: readonly PuzzleStep[] = ahead ? [edit(other, 'block 6'), run('git commit -am "started the feature"')] : [];
      const mine: readonly Check[] = ahead ? [tip('feature', other, 'block 6')] : [];
      return {
        files: [file(moved, 'burn 4'), file(other, 'block 4')],
        steps: [run('git switch -c feature'), ...own, run('git switch main'), edit(moved, line), run(`git commit -am "${pick(['new fire', 'half a feature', 'wrong window'])}"`)],
        goals: [
          { say: `\`feature\` has \`${moved}\` as \`${line}\``, all: [tip('feature', moved, line), ...mine] },
          { say: `\`main\` says \`burn 4\` again`, all: [tip('main', moved, 'burn 4')] },
        ],
        hints: [
          { when: [on('main'), tip('main', moved, line), tip('feature', moved, 'burn 4')], say: 'Go where the commit belongs.', command: 'git switch feature' },
          { when: [on('feature'), tip('main', moved, line), tip('feature', moved, 'burn 4')], say: '`main` holds the commit you want, so merge it in here.', command: 'git merge main' },
          { when: [on('feature'), tip('main', moved, line), tip('feature', moved, line)], say: 'It arrived. Now go back and clean up `main`.', command: 'git switch main' },
          { when: [on('main'), tip('main', moved, line), tip('feature', moved, line)], say: '`git reset --hard HEAD~1` moves the branch back one commit. `feature` keeps it.', command: 'git reset --hard HEAD~1' },
        ],
      };
    },
  },
  {
    id: 'interrupted',
    kind: 'incident',
    name: 'Interrupted work',
    story: 'You\'re halfway through something when `hotfix` breaks. Undo its last commit, then pick up your work where you left it.',
    room: 'ringing-hall',
    build: (pick) => {
      const work = pick(GUARD);
      const broken = pick(FIRE);
      const half = `block ${pick([6, 7, 8])}`;
      const bug = `hurt ${pick([3, 4, 5])}`;
      return {
        files: [file(broken, 'burn 4'), file(work, 'block 4')],
        steps: [
          run('git switch -c hotfix'), edit(work, 'block 5'), run('git commit -am "thicker"'),
          edit(broken, bug), run(`git commit -am "${pick(['ship it', 'should be fine', 'friday release'])}"`),
          run('git switch main'), edit(work, half),
        ],
        goals: [
          { say: `\`hotfix\` says \`burn 4\` in \`${broken}\``, all: [tip('hotfix', broken, 'burn 4'), tip('hotfix', work, 'block 5')] },
          { say: `You're on \`main\`, and \`${work}\` says \`${half}\`, not committed`, all: [on('main'), working(work, half), committed(work, 'block 4')] },
        ],
        hints: [
          { when: [on('main'), tip('hotfix', broken, bug), working(work, half), stashed(0)], say: 'Git won\'t switch while that file is in the way. Put your work aside.', command: 'git stash' },
          { when: [on('main'), tip('hotfix', broken, bug), stashed(1)], say: 'Your work is safe. Now go and fix `hotfix`.', command: 'git switch hotfix' },
          { when: [on('hotfix'), tip('hotfix', broken, bug)], say: 'The newest commit broke it, and that\'s HEAD.', command: 'git revert HEAD' },
          { when: [on('hotfix'), tip('hotfix', broken, 'burn 4'), stashed(1)], say: 'Fixed. Go back to where you were working.', command: 'git switch main' },
          { when: [on('main'), tip('hotfix', broken, 'burn 4'), stashed(1)], say: 'Take your work out of the stash.', command: 'git stash pop' },
        ],
      };
    },
  },
  {
    id: 'truths',
    kind: 'incident',
    name: 'Two truths',
    story: 'Two branches disagree about one file. A note on the wall says which line is right. Merge both and keep that one.',
    room: 'hall-of-truths',
    build: (pick) => {
      const path = pick(FIRE);
      const left = `burn ${pick([5, 6])}`;
      const right = `burn ${pick([7, 8])}`;
      const side = pick(['left', 'right'] as const);
      const wanted = side === 'left' ? left : right;
      const flag = side === 'left' ? '--ours' : '--theirs';
      return {
        files: [file(path, 'burn 4'), file('guard/oak', 'block 4')],
        steps: [
          run('git switch -c left'), edit(path, left), run('git commit -am "the left truth"'),
          run('git switch main'), run('git switch -c right'), edit(path, right), run('git commit -am "the right truth"'), run('git switch main'),
        ],
        goals: [
          { say: '`left` and `right` are both merged into `main`', all: [on('main'), joined('left'), joined('right')] },
          { say: `The note: \`${path}\` must say \`${wanted}\``, all: [committed(path, wanted)] },
        ],
        hints: [
          { when: [on('main'), joined('left', false), joined('right', false), paused(false)], say: 'Start with one side. Nothing is in its way yet.', command: 'git merge left' },
          { when: [on('main'), joined('left'), joined('right', false), paused(false)], say: 'Now the other side. Both changed one file, so this one will stop.', command: 'git merge right' },
          { when: [conflict(path), working(path, wanted)], say: 'That\'s what the note says. Stage it.', command: `git add ${path}` },
          { when: [conflict(path), joined('left')], say: `You already have \`left\`, so \`${flag}\` is the line the note asks for.`, command: `git checkout ${flag} ${path}` },
          { when: [paused(), conflict(path, false)], say: 'Nothing is left to settle. Finish the merge.', command: 'git commit --no-edit' },
        ],
      };
    },
  },
  // ---- Act 3 ----
  {
    id: 'lost',
    kind: 'incident',
    name: 'Lost and found',
    story: 'The branch `feature` was deleted before anyone merged it. Bring it back with every commit it had.',
    room: 'lost-and-found',
    build: (pick) => {
      const work = pick(FIRE);
      const line = `burn ${pick([6, 7, 8])}`;
      const [last, message] = pick([['block 7', 'finish the feature'], ['block 8', 'ready to ship']] as const);
      const since = pick([1, 2]);
      const later = [run('git commit --allow-empty -m "tidy up"'), run('git commit --allow-empty -m "tidy up more"')].slice(0, since);
      const back = `HEAD@{${since + 1}}`;
      return {
        files: [file(work, 'burn 4'), file('guard/oak', 'block 4')],
        steps: [
          run('git switch -c feature'), edit(work, line), run('git commit -am "start the feature"'), edit('guard/oak', last), run(`git commit -am "${message}"`),
          run('git switch main'), ...later, run('git branch -D feature'),
        ],
        goals: [
          { say: '`feature` exists again, with both of its commits', all: [tip('feature', work, line), tip('feature', 'guard/oak', last)] },
          { say: '`main` is as you found it', all: [tip('main', work, 'burn 4'), tip('main', 'guard/oak', 'block 4')] },
        ],
        hints: [
          { when: [on('main'), committed(work, 'burn 4')], say: `In \`git reflog\`, "${message}" is \`${back}\`. Point a new branch at it.`, command: `git branch feature ${back}` },
        ],
      };
    },
  },
];

export const PUZZLES: Readonly<Record<PuzzleId, PuzzleDef>> = Object.fromEntries([...lessons, ...incidents].map((puzzle) => [puzzle.id, puzzle]));
