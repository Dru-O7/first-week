import type { Content, DeckFile, EnemyDef } from '../game/index';
import { DRAFTS } from './drafts';
import { PUZZLES } from './puzzles';
import { RELICS } from './relics';

const file = (path: string, line: string): DeckFile => ({ path, line });

const MAIN = ['main'] as const;

const deck: readonly DeckFile[] = [
  file('fire/ember', 'burn 4'),
  file('fire/torch', 'burn 4'),
  file('fire/spark', 'burn 4'),
  file('fire/flare', 'burn 4'),
  file('fire/cinder', 'burn 4'),
  file('fire/blaze', 'burn 5'),
  file('guard/oak', 'block 4'),
  file('guard/iron', 'block 4'),
  file('guard/shell', 'block 4'),
  file('guard/wall', 'block 4'),
];

const slime: EnemyDef = {
  id: 'slime',
  name: 'Sleepy Slime',
  hp: 10,
  armour: 0,
  stands: MAIN,
  prompt: 'slime',
  moves: [{ kind: 'strike', amount: 3 }],
  rooms: ['slime-puddle'],
  lair: 'slime-lake',
  needs: [],
  opening: {
    deck: deck.slice(0, 3),
    start: 'burn 1',
    draw: [file('fire/ember', 'burn 4'), file('fire/torch', 'burn 3'), file('fire/spark', 'burn 3')],
  },
};

const gremlin: EnemyDef = {
  id: 'gremlin',
  name: 'Typo Gremlin',
  hp: 24,
  armour: 0,
  stands: MAIN,
  prompt: 'gremlin',
  moves: [
    { kind: 'drop', name: 'typo.bug', line: 'hurt 3' },
    { kind: 'strike', amount: 12 },
    { kind: 'strike', amount: 12 },
  ],
  rooms: ['gremlin-nest', 'gremlin-den', 'gremlin-attic', 'gremlin-cellar'],
  lair: 'gremlin-court',
  needs: ['folder', 'clean'],
};

const imp: EnemyDef = {
  id: 'imp',
  name: 'Gust Imp',
  hp: 28,
  armour: 0,
  stands: MAIN,
  prompt: 'imp',
  moves: [
    { kind: 'strike', amount: 14 },
    { kind: 'git', command: 'git restore .' },
    { kind: 'strike', amount: 18 },
  ],
  rooms: ['windy-ledge', 'windy-stairs', 'windy-roof', 'windy-bridge'],
  lair: 'storm-tower',
  needs: ['folder'],
};

const mimic: EnemyDef = {
  id: 'mimic',
  name: 'Mimic',
  hp: 28,
  armour: 0,
  stands: MAIN,
  prompt: 'mimic',
  moves: [
    { kind: 'disguise', line: 'hurt 5' },
    { kind: 'strike', amount: 12 },
    { kind: 'strike', amount: 12 },
  ],
  rooms: ['old-chest', 'dusty-chest', 'locked-chest', 'odd-chest'],
  lair: 'hall-of-teeth',
  needs: ['diff', 'restore'],
};

const monolith: EnemyDef = {
  id: 'monolith',
  name: 'Monolith',
  hp: 78,
  armour: 4,
  stands: MAIN,
  prompt: 'monolith',
  moves: [
    { kind: 'strike', amount: 18 },
    { kind: 'git', command: 'git restore .' },
    { kind: 'strike', amount: 24 },
    { kind: 'git', command: 'git reset --hard' },
  ],
  rooms: ['monolith-hall'],
  lair: 'monolith-peak',
  needs: ['folder', 'unstage'],
};

// ---- Act 2 ----

const bats: EnemyDef = {
  id: 'bats',
  name: 'Echo Bats',
  body: 'Echo Bat',
  hp: 22,
  armour: 0,
  stands: ['bat-1', 'bat-2', 'bat-3'],
  start: 'bat-1',
  prompt: 'bat',
  moves: [{ kind: 'strike', amount: 5 }],
  rule: 'Each bat only feels commits on its own branch.',
  rooms: ['bat-cave', 'bat-belfry', 'bat-tunnel', 'bat-loft'],
  lair: 'bat-cathedral',
  needs: ['merge'],
};

const reaper: EnemyDef = {
  id: 'reaper',
  name: 'Reset Reaper',
  hp: 60,
  armour: 6,
  stands: MAIN,
  prompt: 'reaper',
  moves: [
    { kind: 'strike', amount: 16 },
    { kind: 'git', command: 'git reset --hard' },
  ],
  rooms: ['empty-crypt', 'swept-crypt', 'bare-crypt', 'silent-crypt'],
  lair: 'reaper-vault',
  needs: ['stash', 'pop'],
};

const saboteur: EnemyDef = {
  id: 'saboteur',
  name: 'Saboteur',
  hp: 65,
  armour: 0,
  stands: MAIN,
  prompt: 'saboteur',
  moves: [
    { kind: 'strike', amount: 14 },
    { kind: 'sabotage', name: 'oops.bug', line: 'hurt 4', message: 'tiny cleanup' },
    { kind: 'strike', amount: 14 },
  ],
  rooms: ['back-office', 'side-office', 'dark-office', 'night-office'],
  lair: 'head-office',
  needs: ['log'],
};

const knight: EnemyDef = {
  id: 'knight',
  name: 'Mirror Knight',
  hp: 45,
  armour: 0,
  stands: ['mirror'],
  locked: true,
  prompt: 'knight',
  moves: [{ kind: 'strike', amount: 12 }],
  always: { kind: 'crack', line: 'hurt 4' },
  rule: '`mirror` is protected, so changes only arrive there by merge.',
  rooms: ['mirror-hall', 'mirror-stairs', 'mirror-gallery', 'mirror-well'],
  lair: 'mirror-throne',
  needs: ['merge', 'sides', 'abort'],
};

const hydra: EnemyDef = {
  id: 'hydra',
  name: 'Merge Hydra',
  body: 'Hydra head',
  hp: 40,
  armour: 0,
  stands: ['head-1', 'head-2', 'head-3'],
  regrows: true,
  prompt: 'hydra',
  moves: [{ kind: 'strike', amount: 6 }],
  rule: 'A fallen head grows back at the end of the turn, unless all three are down.',
  rooms: ['hydra-lake'],
  lair: 'hydra-deep',
  needs: ['merge', 'amend'],
};

export const CONTENT: Content = {
  enemies: { slime, gremlin, imp, mimic, monolith, bats, reaper, saboteur, knight, hydra },
  firstEnemy: 'slime',
  acts: [
    {
      name: 'the Working Tree',
      enemies: ['gremlin', 'imp', 'mimic'],
      opener: 'gremlin',
      boss: 'monolith',
      incidents: ['secret', 'release'],
      camps: ['quiet-camp', 'warm-camp', 'hidden-camp'],
      campFirst: false,
      lastCamp: 'last-camp',
      chests: ['treasure-room', 'silver-vault'],
    },
    {
      name: 'the Branches',
      enemies: ['bats', 'reaper', 'saboteur', 'knight'],
      opener: 'bats',
      boss: 'hydra',
      incidents: ['wrong-branch', 'interrupted', 'truths'],
      camps: ['mossy-camp', 'hollow-camp', 'forked-camp'],
      campFirst: true,
      lastCamp: 'lakeside-camp',
      chests: ['root-cellar', 'amber-vault'],
    },
  ],
  deck,
  drafts: DRAFTS,
  relics: RELICS,
  puzzles: PUZZLES,
};
