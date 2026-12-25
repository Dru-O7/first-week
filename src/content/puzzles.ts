import type { Check, DeckFile, PuzzleDef, PuzzleId } from '../game/index';

const file = (path: string, line: string): DeckFile => ({ path, line });
const staged = (path: string, is = true): Check => ({ kind: 'staged', path, is });
const committed = (path: string, line: string | null): Check => ({ kind: 'committed', path, line });
const working = (path: string, line: string | null): Check => ({ kind: 'working', path, line });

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
];

export const PUZZLES: Readonly<Record<PuzzleId, PuzzleDef>> = Object.fromEntries([...lessons, ...incidents].map((puzzle) => [puzzle.id, puzzle]));
