import type { Content, DeckFile, EnemyDef } from '../game/index';
import { DRAFTS } from './drafts';
import { PUZZLES } from './puzzles';
import { RELICS } from './relics';

const file = (path: string, line: string): DeckFile => ({ path, line });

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

export const CONTENT: Content = {
  enemies: { slime, gremlin, imp, mimic, monolith },
  firstEnemy: 'slime',
  act: {
    enemies: ['gremlin', 'imp', 'mimic'],
    opener: 'gremlin',
    boss: 'monolith',
    incidents: ['secret', 'release'],
    camps: ['quiet-camp', 'warm-camp', 'hidden-camp'],
    lastCamp: 'last-camp',
    chests: ['treasure-room', 'silver-vault'],
  },
  deck,
  drafts: DRAFTS,
  relics: RELICS,
  puzzles: PUZZLES,
};
