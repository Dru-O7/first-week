// Small pictures of commits. They're written as text, one word for each commit, oldest first:
//   A B C     three commits in a row
//   D:B/1     D comes after B, on the first line below
//   M:C+D     M joins C and D
//   E!        no branch leads to E any more
// A dash at the end (D') marks a new copy of an old commit.

export interface Dot {
  readonly id: string;
  readonly parents: readonly string[];
  readonly lane: number;
  readonly lost: boolean;
}
export interface Graph {
  readonly dots: readonly Dot[];
  /** Branches and tags, and the commit each one points to. */
  readonly labels: Readonly<Record<string, string>>;
  /** The branch you're on, or a commit when you're on none. Nobody is "on" the copy on GitHub. */
  readonly head: string | null;
}

export function graph(text: string, labels: Graph['labels'], head: string | null = 'main'): Graph {
  const dots: Dot[] = [];
  for (const word of text.split(' ').filter(Boolean)) {
    const [, id = '', from, lane = '0', lost] = /^([^:/!]+)(?::([^/!]+))?(?:\/(\d))?(!)?$/.exec(word) ?? [];
    const before = dots.at(-1)?.id;
    dots.push({ id, parents: from?.split('+') ?? (before === undefined ? [] : [before]), lane: Number(lane), lost: lost !== undefined });
  }
  return { dots, labels, head };
}

export const STEP = 46;
const LANE = 44;
const LETTER = 7.2;
const ROW = 21;

export interface Tag {
  readonly name: string;
  readonly on: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
}
export interface Drawing {
  readonly dots: readonly { readonly id: string; readonly x: number; readonly y: number; readonly lost: boolean }[];
  readonly lines: readonly { readonly path: string; readonly lost: boolean }[];
  readonly tags: readonly Tag[];
  /** Left, top, right and bottom. */
  readonly box: readonly [number, number, number, number];
}

/** Puts every commit to the right of the ones it comes from, and the labels where they don't cover each other. */
export function draw({ dots, labels, head }: Graph): Drawing {
  const column = new Map<string, number>();
  for (const { id, parents } of dots) column.set(id, Math.max(-1, ...parents.map((parent) => column.get(parent) ?? -1)) + 1);
  const at = new Map(dots.map(({ id, lane }) => [id, { x: (column.get(id) ?? 0) * STEP, y: lane * LANE }]));
  const placed = dots.map(({ id, lost }) => ({ id, lost, x: at.get(id)?.x ?? 0, y: at.get(id)?.y ?? 0 }));
  const lines = dots.flatMap(({ id, parents, lost }) => parents.map((parent) => {
    const [from, to] = [at.get(parent) ?? { x: 0, y: 0 }, at.get(id) ?? { x: 0, y: 0 }];
    // A line leaves its own row right away, so it never runs through the commits beside it.
    const path = from.y === to.y ? `M${from.x} ${from.y}H${to.x}` : from.y < to.y ? `M${from.x} ${from.y}C${from.x + 8} ${to.y} ${from.x + 20} ${to.y} ${to.x} ${to.y}` : `M${from.x} ${from.y}C${to.x - 20} ${from.y} ${to.x - 8} ${from.y} ${to.x} ${to.y}`;
    return { path, lost };
  }));
  const tags: Tag[] = [];
  const names = [...Object.entries(labels), ...(head !== null && !(head in labels) ? [['HEAD', head] as const] : [])];
  // The branch you're on sits closest to its commit.
  for (const [name, id] of names.sort(([a], [b]) => Number(b === (head ?? '')) - Number(a === (head ?? '')))) {
    const spot = at.get(id);
    if (!spot) continue;
    const width = name.length * LETTER + 12;
    const way = spot.y === 0 ? -1 : 1;
    let y = spot.y + way * 28;
    while (tags.some((tag) => Math.abs(tag.y - y) < ROW && Math.abs(tag.x - spot.x) < (tag.width + width) / 2 + 4)) y += way * ROW;
    tags.push({ name, on: name === head || name === 'HEAD', x: spot.x, y, width });
  }
  const box = [
    Math.min(-18, ...tags.map(({ x, width }) => x - width / 2 - 2)),
    Math.min(-18, ...tags.map(({ y }) => y - 12)),
    Math.max(18, ...placed.map(({ x }) => x + 18), ...tags.map(({ x, width }) => x + width / 2 + 2)),
    Math.max(18, ...placed.map(({ y }) => y + 18), ...tags.map(({ y }) => y + 12)),
  ] as const;
  return { dots: placed, lines, tags, box };
}
