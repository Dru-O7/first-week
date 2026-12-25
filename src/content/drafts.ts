import type { DraftFile } from '../game/index';

// `stars` is how many banked stars bring a file into the pool. Later files are different, not stronger.

const file = (path: string, line: string, stars = 0): DraftFile => ({ path, line, stars });

export const DRAFTS: readonly DraftFile[] = [
  file('fire/coal', 'burn 5'),
  file('fire/lantern', 'burn 6'),
  file('fire/comet', 'burn 7'),
  file('fire/meteor', 'burn 8'),
  file('fire/forge', 'burn 4, block 3', 4),
  file('fire/kiln', 'burn 6', 8),
  file('fire/matches', 'burn 3, chill 3', 20),

  file('guard/gate', 'block 5'),
  file('guard/tower', 'block 6'),
  file('guard/bastion', 'block 8'),
  file('guard/thorns', 'block 4, burn 3', 6),
  file('guard/moat', 'block 4, chill 3', 12),
  file('guard/mirror', 'block 7', 24),

  file('ice/shard', 'chill 5'),
  file('ice/frost', 'chill 6'),
  file('ice/hail', 'burn 5'),
  file('ice/icicle', 'burn 4, chill 3'),
  file('ice/glacier', 'chill 8'),
  file('ice/sleet', 'burn 3, chill 4', 10),
  file('ice/floe', 'block 4, chill 4', 16),
];
