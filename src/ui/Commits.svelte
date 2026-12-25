<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { fade } from 'svelte/transition';
  import { historyOf, titleOf } from '../git/index';
  import type { Commit } from '../git/index';

  // Commits as dots, newest on top. Each branch keeps a column of its own, and `main` has the first one.
  let { commits, branches, tags = {}, seen = {}, head = null, at, marks = {}, small = false, most = 5, sent = false, time, narrow }: { commits: readonly Commit[]; branches: Readonly<Record<string, string>>; tags?: Readonly<Record<string, string>>; /** Branches on GitHub, when they aren't where yours are. */ seen?: Readonly<Record<string, string>>; /** The branch you are on, or `HEAD` during a search. GitHub has none. */ head?: string | null; /** The commit you are on. */ at?: string | undefined; /** What a search knows already. */ marks?: Readonly<Record<string, 'good' | 'bad'>>; /** Saves room on a small screen, once "you are here" is nothing new. */ small?: boolean; most?: number; /** New dots arrive from your computer. */ sent?: boolean; time: (ms: number) => number; narrow: boolean } = $props();

  const size = $derived(narrow ? { dot: 7, column: 17, row: 18, label: 15 } : { dot: 10, column: 26, row: small ? 26 : 30, label: 20 });
  const columns = $derived([...new Set(['main', ...commits.map(({ branch }) => branch)])]);
  const wide = $derived(size.column * columns.length + 4);
  const reach = $derived(historyOf({ commits }, at));
  const arrive = (_node: Element): { duration: number; delay: number; easing: typeof cubicOut; css: (t: number, u: number) => string } => ({ duration: time(sent ? 700 : 420), delay: time(sent ? 0 : 240), easing: cubicOut, css: (t, u) => (sent ? `opacity:${Math.min(1, t * 3)};transform:translate(${narrow ? 0 : -u * 240}px,${narrow ? -u * 60 : 0}px)` : `transform:scale(${t})`) });

  interface Row {
    readonly commit: Commit;
    readonly names: readonly { readonly name: string; readonly kind: 'branch' | 'tag' | 'seen' }[];
    readonly here: boolean;
    /** On a small screen, short labels go in front of the message. */
    readonly beside: boolean;
    readonly x: number;
    readonly y: number;
    readonly height: number;
  }
  const rows = $derived.by((): readonly Row[] => {
    let top = 0;
    return commits.slice(-most).reverse().map((commit) => {
      const here = commit.id === at;
      const on = (refs: Readonly<Record<string, string>>): readonly string[] => Object.keys(refs).filter((name) => refs[name] === commit.id);
      const names = [
        ...on(branches).filter((name) => name !== head).map((name) => ({ name, kind: 'branch' as const })),
        ...on(seen).map((name) => ({ name: `origin/${name}`, kind: 'seen' as const })),
        ...on(tags).map((name) => ({ name, kind: 'tag' as const })),
      ];
      const letters = [...(here && head !== null ? [head] : []), ...names.map(({ name }) => name)].join('  ').length;
      const beside = (narrow && head === null) || (small && letters < 18);
      const height = size.row + (beside ? 0 : (here ? size.label : 0) + (names.length > 0 ? size.label : 0));
      const row: Row = { commit, names, here, beside, x: size.dot + 2 + columns.indexOf(commit.branch) * size.column, y: top + size.dot + 2, height };
      top += height;
      return row;
    });
  });
  const total = $derived(rows.reduce((all, { height }) => all + height, 0));
  const lines = $derived(
    rows.flatMap(({ commit, x, y }) =>
      commit.parents.map((id) => {
        const to = rows.find((row) => row.commit.id === id);
        const [toX, toY] = to ? [to.x, to.y] : [x, total];
        const path = x === toX ? `M${x} ${y}V${toY}` : `M${x} ${y}C${x} ${(y + toY) / 2} ${toX} ${(y + toY) / 2} ${toX} ${toY}`;
        return { key: `${commit.id}-${id}-${path}`, path };
      }),
    ),
  );
</script>

<div class="graph" style:height="{total}px">
  <svg width={wide} height={total} aria-hidden="true">
    {#each lines as line (line.key)}<path d={line.path} in:fade={{ duration: time(300), delay: time(200) }} />{/each}
    {#each rows as { commit, x, y, here } (commit.id)}
      <g class="dot" style:transform="translate({x}px, {y}px)"><circle class={[marks[commit.id], { here, away: head !== null && !reach.has(commit.id) }]} r={size.dot} in:arrive />{#if marks[commit.id]}<path class="mark" d={marks[commit.id] === 'good' ? 'M-4.5 .5l3 3 6-7' : 'M-3.5-3.5l7 7M-3.5 3.5l7-7'} transform="scale({size.dot / 10})" />{/if}</g>
    {/each}
  </svg>
  <ol style:margin-left="{wide + 6}px">
    {#each rows as { commit, names, here, beside, height } (commit.id)}
      <li class={{ beside }} style:height="{height}px" in:fade={{ duration: time(300), delay: time(260) }}>
        <span class="message" title={titleOf(commit)}>{titleOf(commit)}</span>{#if marks[commit.id]}<span class="hidden">{marks[commit.id]}</span>{/if}
        {#if here}<span class={{ labels: !beside }}><b class="branch on">{head}</b> <span class={{ hidden: beside }}>you are here</span></span>{/if}
        {#if names.length > 0}<span class={{ labels: !beside }}>{#each names as { name, kind } (`${kind} ${name}`)}<b class={['branch', kind]}>{name}</b>{' '}{/each}</span>{/if}
      </li>
    {/each}
  </ol>
</div>

<style>
  .graph {
    position: relative;
    min-width: 0;
    transition: height 260ms ease-out;
  }
  svg {
    position: absolute;
    top: 0;
    left: 0;
    overflow: visible;
  }
  path {
    fill: none;
    stroke: var(--bright, var(--commits));
    stroke-width: 3;
  }
  .dot {
    transition: transform 300ms ease-out;
  }
  circle {
    fill: var(--paper);
    stroke: var(--bright, var(--commits));
    stroke-width: 3;
    transition: fill 300ms;
  }
  .here {
    fill: var(--bright, var(--commits));
  }
  .good {
    fill: var(--commits);
    stroke: var(--commits);
  }
  .bad {
    fill: var(--bad);
    stroke: var(--bad);
  }
  .mark {
    stroke: var(--on-bright);
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  /* Saved on another branch, so not in your folder right now. */
  .away {
    stroke-dasharray: 3 3;
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    align-items: center;
    gap: 0 6px;
    min-width: 0;
  }
  .beside {
    flex-wrap: nowrap;
  }
  .beside > span:not(.message, .hidden) {
    display: flex;
    gap: 4px;
    flex: none;
    order: -1;
  }
  .message {
    max-width: 100%;
    overflow: hidden;
    font-size: 17px;
    font-weight: 600;
    line-height: 24px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .labels {
    flex-basis: 100%;
    color: var(--bright, var(--commits));
    font-size: 15px;
    line-height: 20px;
    white-space: nowrap;
  }
  .branch {
    display: inline-block;
    padding: 0 6px;
    border: 1px solid var(--bright, var(--commits));
    border-radius: 6px;
    background: var(--paper);
    color: var(--bright, var(--commits));
    font-size: 14px;
    line-height: 18px;
  }
  .tag {
    border-radius: 99px;
    border-color: var(--mark);
    background: var(--mark);
    color: var(--on-mark);
  }
  .seen {
    border-style: dashed;
    border-color: var(--github);
    color: var(--github);
  }
  .branch.on {
    background: var(--bright, var(--commits));
    color: var(--on-bright);
  }
  @media (max-width: 700px) {
    .message {
      font-size: 14px;
      line-height: 18px;
    }
    .labels {
      font-size: 13px;
      line-height: 15px;
    }
    .branch {
      font-size: 12px;
      line-height: 13px;
    }
  }
</style>
