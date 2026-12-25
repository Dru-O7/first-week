<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { fade, scale } from 'svelte/transition';
  import { historyOf } from '../git/index';
  import type { Commit, Repo } from '../git/index';

  // Commits as dots, newest on top. Each branch keeps a column of its own, and `main` has the first one.
  let { repo, time, narrow }: { repo: Repo; time: (ms: number) => number; narrow: boolean } = $props();

  const SHOWN = 5;
  const size = $derived(narrow ? { dot: 7, column: 17, row: 18, label: 15 } : { dot: 10, column: 26, row: 30, label: 20 });
  const columns = $derived([...new Set(['main', ...repo.commits.map(({ branch }) => branch)])]);
  const wide = $derived(size.column * columns.length + 4);
  const tip = $derived(repo.branches[repo.head]);
  const reach = $derived(historyOf(repo, tip));

  interface Row {
    readonly commit: Commit;
    readonly names: readonly string[];
    readonly here: boolean;
    readonly x: number;
    readonly y: number;
    readonly height: number;
  }
  const rows = $derived.by((): readonly Row[] => {
    let top = 0;
    return repo.commits.slice(-SHOWN).reverse().map((commit) => {
      const here = commit.id === tip;
      const names = Object.keys(repo.branches).filter((name) => name !== repo.head && repo.branches[name] === commit.id);
      const height = size.row + (here ? size.label : 0) + (names.length > 0 ? size.label : 0);
      const row: Row = { commit, names, here, x: size.dot + 2 + columns.indexOf(commit.branch) * size.column, y: top + size.dot + 2, height };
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
      <g class="dot" style:transform="translate({x}px, {y}px)"><circle class={{ here, away: !reach.has(commit.id) }} r={size.dot} in:scale={{ duration: time(420), delay: time(240), start: 0, easing: cubicOut }} /></g>
    {/each}
  </svg>
  <ol style:margin-left="{wide + 6}px">
    {#each rows as { commit, names, here, height } (commit.id)}
      <li style:height="{height}px" in:fade={{ duration: time(300), delay: time(260) }}>
        <span class="message" title={commit.message}>{commit.message}</span>
        {#if here}<span class="labels"><b class="branch on">{repo.head}</b> you are here</span>{/if}
        {#if names.length > 0}<span class="labels">{#each names as name (name)}<b class="branch">{name}</b>{' '}{/each}</span>{/if}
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
    stroke: var(--commits);
    stroke-width: 3;
  }
  .dot {
    transition: transform 300ms ease-out;
  }
  circle {
    fill: var(--paper);
    stroke: var(--commits);
    stroke-width: 3;
    transition: fill 300ms;
  }
  .here {
    fill: var(--commits);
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
    color: var(--commits);
    font-size: 15px;
    line-height: 20px;
    white-space: nowrap;
  }
  .branch {
    display: inline-block;
    padding: 0 6px;
    border: 1px solid var(--commits);
    border-radius: 6px;
    background: var(--paper);
    color: var(--commits);
    font-size: 14px;
    line-height: 18px;
  }
  .branch.on {
    background: var(--commits);
    color: #fff;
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
